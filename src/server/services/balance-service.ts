import type { Database } from '../db/connection';
import type { AppEnvConfig } from '../config/env';
import { runInTransaction } from '../db/connection';
import { AdminRepository } from '../repositories/admin-repository';
import { BalanceRepository } from '../repositories/balance-repository';
import { ValidationError } from '../shared/errors';
import type { BalanceSummary, BalanceTransactionItem, PaginatedResult } from '../../shared/types';
import { getCurrentYearMonthUtc } from '../../shared/working-days';

export class BalanceService {
  private readonly db: Database;
  private readonly balanceRepo: BalanceRepository;
  private readonly adminRepo: AdminRepository;
  private readonly config: AppEnvConfig;

  constructor(db: Database, config: AppEnvConfig) {
    this.db = db;
    this.balanceRepo = new BalanceRepository(db);
    this.adminRepo = new AdminRepository(db);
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
    const transactions = await this.balanceRepo.listTransactions({
      userId: input.userId,
      month: input.month,
      page: input.page,
      pageSize: input.pageSize,
    });

    return { availableDays, monthlyAccrualDays, transactions };
  }

  async listTeamBalances(input: {
    teamId: number;
    matricule?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceSummary>> {
    return this.balanceRepo.listBalances(input);
  }

  async listTeamTransactions(input: {
    teamId: number;
    matricule?: string;
    month?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceTransactionItem>> {
    return this.balanceRepo.listTransactions(input);
  }

  async listAllBalances(input: {
    matricule?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceSummary>> {
    return this.balanceRepo.listBalances(input);
  }

  async listAllTransactions(input: {
    matricule?: string;
    month?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<BalanceTransactionItem>> {
    return this.balanceRepo.listTransactions(input);
  }

  async runMonthlyAccrual(
    periodKey = getCurrentYearMonthUtc(),
    actor: { userId: number | null; matricule: string } = { userId: null, matricule: 'SCHEDULER' },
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
        action: 'monthly_accrual_run',
        targetType: 'app_config',
        targetId: periodKey,
        details: `${creditedCount} agent(s) crédité(s) de ${rate} jour(s).`,
        createdAtUtc: nowUtc,
      });
    });

    return { periodKey, creditedCount, rate };
  }
}
