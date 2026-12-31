import type { Database } from '../db/connection';
import type { AppEnvConfig } from '../config/env';
import { runInTransaction } from '../db/connection';
import { AdminRepository } from '../repositories/admin-repository';
import { AuthRepository } from '../repositories/auth-repository';
import { BalanceRepository } from '../repositories/balance-repository';
import { LeaveRequestRepository } from '../repositories/leave-request-repository';
import { ValidationError } from '../shared/errors';
import type {
  BalanceSummary,
  BalanceTransactionItem,
  ManualBalanceAdjustmentItem,
  PaginatedResult,
  RoleCode,
  UserProfile,
} from '../../shared/types';
import { getCurrentYearMonthUtc } from '../../shared/working-days';

export class BalanceService {
  private readonly db: Database;
  private readonly balanceRepo: BalanceRepository;
  private readonly adminRepo: AdminRepository;
  private readonly authRepo: AuthRepository;
  private readonly leaveRepo: LeaveRequestRepository;
  private readonly config: AppEnvConfig;

  constructor(db: Database, config: AppEnvConfig) {
    this.db = db;
    this.balanceRepo = new BalanceRepository(db);
    this.adminRepo = new AdminRepository(db);
    this.authRepo = new AuthRepository(db);
    this.leaveRepo = new LeaveRequestRepository(db);
    this.config = config;
  }

  async getMonthlyAccrualRate(): Promise<number> {
    const appCfg = await this.adminRepo.getAppConfigAsync(
      this.config.defaultMonthlyAccrual,
      this.config.lockoutMaxAttempts,
      this.config.lockoutMinutes,
    );
    return appCfg.monthlyAccrualDays;
  }

  async getUserBalanceOverview(input: {
    userId: number;
    organizationId?: number | null;
    month?: string;
    page: number;
    pageSize: number;
  }): Promise<{
    availableDays: number;
    monthlyAccrualDays: number;
    transactions: PaginatedResult<BalanceTransactionItem>;
  }> {
    const availableDays = await this.balanceRepo.getBalanceForUser(input.userId);
    const monthlyAccrualDays = await this.getMonthlyAccrualRate();
    await this.ensureLeaveTypeBalancesForUser(input.userId, input.organizationId);
    const transactions = await this.balanceRepo.listTransactions({
      userId: input.userId,
      month: input.month,
      page: input.page,
      pageSize: input.pageSize,
    });

    return { availableDays, monthlyAccrualDays, transactions };
  }

  /** Initialise les soldes par type de congé pour un utilisateur (lazy init). */
  async ensureLeaveTypeBalancesForUser(
    userId: number,
    organizationId?: number | null,
  ): Promise<void> {
    const leaveTypes = await this.leaveRepo.listLeaveTypes(organizationId);
    const existing = await this.balanceRepo.getBalanceByLeaveTypeForUser(userId, organizationId);
    const existingTypeIds = new Set(existing.map((t) => t.leaveTypeId));
    const nowUtc = new Date().toISOString();
    for (const lt of leaveTypes) {
      if (!existingTypeIds.has(lt.id)) {
        await this.balanceRepo.setBalanceByLeaveTypeForUser(userId, lt.id, 0, nowUtc);
      }
    }
  }

  async getBalanceByLeaveTypeForUser(
    userId: number,
    organizationId?: number | null,
  ): Promise<Array<{ leaveTypeId: number; leaveTypeCode: string; leaveTypeLabel: string; availableDays: number }>> {
    return this.balanceRepo.getBalanceByLeaveTypeForUser(userId, organizationId);
  }

  async listTeamBalances(input: {
    teamIds: number[];
    organizationId: number | null;
    matricule?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceSummary>> {
    return this.balanceRepo.listBalances({ ...input, role: 'agent', includeHireDate: false });
  }

  async listTeamTransactions(input: {
    teamIds: number[];
    organizationId: number | null;
    includeUserId?: number;
    matricule?: string;
    month?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceTransactionItem>> {
    return this.balanceRepo.listTransactions({ ...input, role: 'agent' });
  }

  async listAllBalances(input: {
    matricule?: string;
    organizationId: number | null;
    role?: RoleCode;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceSummary>> {
    return this.balanceRepo.listBalances({ ...input, organizationId: input.organizationId });
  }

  async listAllTransactions(input: {
    matricule?: string;
    organizationId: number | null;
    month?: string;
    role?: RoleCode;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceTransactionItem>> {
    return this.balanceRepo.listTransactions({ ...input, organizationId: input.organizationId });
  }

  async runMonthlyAccrual(
    periodKey = getCurrentYearMonthUtc(),
    actor: { userId: number | null; matricule: string; organizationId?: number | null } = { userId: null, matricule: 'SCHEDULER' },
  ): Promise<{ periodKey: string; creditedCount: number; rate: number }> {
    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      throw new ValidationError('Période invalide (format attendu : YYYY-MM).');
    }

    const rate = await this.getMonthlyAccrualRate();
    const nowUtc = new Date().toISOString();
    let creditedCount = 0;

    await runInTransaction(this.db, async () => {
      const eligibleUsers = await this.balanceRepo.listActiveUsersWithoutMonthlyCredit(periodKey);
      if (eligibleUsers.length > 0) {
        const batchEntries = eligibleUsers.map((entry) => ({
          userId: entry.userId,
          // Balances accumulate indefinitely without annual reset or cap.
          nextBalance: Number((entry.currentBalance + rate).toFixed(2)),
          rate,
          periodKey,
          description: `Crédit mensuel automatique (${periodKey})`,
          createdByUserId: actor.userId,
          createdAtUtc: nowUtc,
        }));
        await this.balanceRepo.applyMonthlyCreditsBatch(batchEntries);
        creditedCount = batchEntries.length;
      }

      await this.adminRepo.setConfigValue('last_accrual_period', periodKey, nowUtc);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.userId,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'monthly_accrual_run',
        targetType: 'app_config',
        targetId: periodKey,
        details: `${creditedCount} agent(s) crédité(s) de ${rate} jour(s).`,
        createdAtUtc: nowUtc,
      });
    });

    return { periodKey, creditedCount, rate };
  }

  /**
   * Exécute l'accréditation mensuelle pour toutes les périodes manquantes depuis
   * la dernière période créditée jusqu'au mois courant. Appelé au démarrage du
   * serveur pour rattraper les crédits manqués après un redémarrage.
   */
  async runMissedAccruals(
    actor: { userId: number | null; matricule: string } = { userId: null, matricule: 'SCHEDULER' },
  ): Promise<{ lastPeriod: string; results: Array<{ periodKey: string; creditedCount: number }> }> {
    const currentPeriod = getCurrentYearMonthUtc();
    const config = await this.adminRepo.getAppConfigAsync(
      this.config.defaultMonthlyAccrual,
      this.config.lockoutMaxAttempts,
      this.config.lockoutMinutes,
    );
    const lastPeriod = config.lastAccrualPeriod ?? currentPeriod;

    const results: Array<{ periodKey: string; creditedCount: number }> = [];

    // Génère toutes les périodes entre lastPeriod (exclusive) et currentPeriod (inclusive).
    const [lastY, lastM] = lastPeriod.split('-').map(Number);
    const [currY, currM] = currentPeriod.split('-').map(Number);

    let y = lastY;
    let m = lastM;
    while (y < currY || (y === currY && m < currM)) {
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      const periodKey = `${y}-${String(m).padStart(2, '0')}`;
      const result = await this.runMonthlyAccrual(periodKey, actor);
      results.push({ periodKey: result.periodKey, creditedCount: result.creditedCount });
    }

    return { lastPeriod: currentPeriod, results };
  }

  async createManualAdjustment(
    actor: UserProfile,
    input: {
      userId: number;
      daysDelta: number;
      reason: string;
    },
  ): Promise<{ adjustmentId: number; newBalance: number }> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ValidationError('Seul l’administrateur d’un établissement peut ajuster les soldes.');
    }
    const targetUser = await this.authRepo.findUserById(input.userId);
    if (!targetUser) {
      throw new ValidationError('Utilisateur cible introuvable.');
    }
    if (targetUser.organizationId !== actor.organizationId) {
      throw new ValidationError('L’utilisateur cible doit appartenir à votre établissement.');
    }
    if (targetUser.role !== 'agent' || !targetUser.isActive) {
      throw new ValidationError('Seul un agent actif peut recevoir un ajustement de solde.');
    }
    const nowUtc = new Date().toISOString();

    const result = await runInTransaction(this.db, async () => {
      const currentBalance = await this.balanceRepo.getBalanceForUserForUpdate(input.userId);
      const newBalance = Number((currentBalance + input.daysDelta).toFixed(2));
      if (newBalance < 0) {
        throw new ValidationError('Un ajustement ne peut pas rendre le solde négatif.');
      }
      await this.balanceRepo.setBalanceForUser(input.userId, newBalance, nowUtc);
      const id = await this.balanceRepo.createManualAdjustment({
        userId: input.userId,
        adjustedByUserId: actor.id,
        daysDelta: input.daysDelta,
        balanceAfter: newBalance,
        reason: input.reason,
        createdAtUtc: nowUtc,
      });
      await this.balanceRepo.insertTransaction({
        userId: input.userId,
        leaveRequestId: null,
        transactionType: 'manual_adjustment',
        daysDelta: input.daysDelta,
        balanceAfter: newBalance,
        periodKey: null,
        description: `Ajustement manuel : ${input.reason}`,
        createdByUserId: actor.id,
        createdAtUtc: nowUtc,
      });
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'manual_balance_adjustment',
        targetType: 'user',
        targetId: String(input.userId),
        details: `Ajustement de ${input.daysDelta} j pour ${targetUser.matricule} : ${input.reason}`,
        createdAtUtc: nowUtc,
      });
      return { id, newBalance };
    });

    return { adjustmentId: result.id, newBalance: result.newBalance };
  }

  async listManualAdjustments(input: {
    userId?: number;
    organizationId: number;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<ManualBalanceAdjustmentItem>> {
    return this.balanceRepo.listManualAdjustments(input);
  }
}
