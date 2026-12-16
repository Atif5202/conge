import type { Database } from '../db/connection';
import type { AppEnvConfig } from '../config/env';
import { runInTransaction } from '../db/connection';
import { AdminRepository } from '../repositories/admin-repository';
import { AuthRepository } from '../repositories/auth-repository';
import { BalanceRepository } from '../repositories/balance-repository';
import { ConflictError, NotFoundError, ValidationError } from '../shared/errors';
import type {
  AppConfigItem,
  ApprovalWorkflowConfigItem,
  AuditLogItem,
  HolidayItem,
  ManualBalanceAdjustmentItem,
  PaginatedResult,
  RoleCode,
  TeamItem,
  UserProfile,
} from '../../shared/types';
import { hashPassword } from './auth-service';

export class AdminService {
  private readonly db: Database;
  private readonly adminRepo: AdminRepository;
  private readonly authRepo: AuthRepository;
  private readonly balanceRepo: BalanceRepository;
  private readonly config: AppEnvConfig;

  constructor(db: Database, config: AppEnvConfig) {
    this.db = db;
    this.adminRepo = new AdminRepository(db);
    this.authRepo = new AuthRepository(db);
    this.balanceRepo = new BalanceRepository(db);
    this.config = config;
  }

  async getConfig(): Promise<AppConfigItem> {
    return this.adminRepo.getAppConfigAsync(
      this.config.defaultMonthlyAccrual,
      this.config.lockoutMaxAttempts,
      this.config.lockoutMinutes,
    );
  }

  async updateMonthlyAccrualRate(actor: UserProfile, monthlyAccrualDays: number): Promise<AppConfigItem> {
    const nowUtc = new Date().toISOString();
    await this.adminRepo.setConfigValue('monthly_accrual_days', String(monthlyAccrualDays), nowUtc);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      action: 'config_monthly_accrual_updated',
      targetType: 'app_config',
      targetId: 'monthly_accrual_days',
      details: `Taux d'acquisition mensuel défini à ${monthlyAccrualDays} jour(s).`,
      createdAtUtc: nowUtc,
    });
    return this.getConfig();
  }

  async listHolidays(month?: string): Promise<HolidayItem[]> {
    return this.adminRepo.listHolidays(month);
  }

  async createHoliday(actor: UserProfile, holidayDate: string, label: string): Promise<HolidayItem> {
    const existing = await this.adminRepo.listHolidayDates();
    if (existing.includes(holidayDate)) {
      throw new ConflictError('Un jour férié existe déjà à cette date.');
    }

    const created = await this.adminRepo.createHoliday(holidayDate, label);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      action: 'holiday_created',
      targetType: 'holiday',
      targetId: String(created.id),
      details: `${holidayDate} : ${label}`,
      createdAtUtc: new Date().toISOString(),
    });
    return created;
  }

  async deleteHoliday(actor: UserProfile, holidayId: number): Promise<void> {
    const deleted = await this.adminRepo.deleteHoliday(holidayId);
    if (deleted === 0) {
      throw new ValidationError('Jour férié introuvable.');
    }
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      action: 'holiday_deleted',
      targetType: 'holiday',
      targetId: String(holidayId),
      details: `Suppression jour férié #${holidayId}`,
      createdAtUtc: new Date().toISOString(),
    });
  }

  async updateHoliday(
    actor: UserProfile,
    holidayId: number,
    holidayDate: string,
    label: string,
  ): Promise<HolidayItem> {
    const existing = await this.adminRepo.findHolidayById(holidayId);
    if (!existing) {
      throw new NotFoundError('Jour férié introuvable.');
    }
    const dateConflict = await this.adminRepo.findHolidayByDate(holidayDate);
    if (dateConflict && dateConflict.id !== holidayId) {
      throw new ConflictError('Un jour férié existe déjà à cette date.');
    }
    const updated = await this.adminRepo.updateHoliday(holidayId, holidayDate, label);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      action: 'holiday_updated',
      targetType: 'holiday',
      targetId: String(holidayId),
      details: `${holidayDate} : ${label}`,
      createdAtUtc: new Date().toISOString(),
    });
    return updated;
  }

  async listTeams(): Promise<TeamItem[]> {
    return this.adminRepo.listTeams();
  }

  async createTeam(actor: UserProfile, name: string, managerUserId: number | null): Promise<TeamItem[]> {
    if (managerUserId !== null) {
      const candidate = await this.adminRepo.findManagerCandidateById(managerUserId);
      if (!candidate || !candidate.isActive) {
        throw new ValidationError('Le manager spécifié est introuvable ou inactif.');
      }
      if (candidate.role !== 'manager' && candidate.role !== 'admin') {
        throw new ValidationError('Le responsable d\'équipe doit avoir le rôle Manager ou Administrateur.');
      }
    }

    try {
      const id = await this.adminRepo.createTeam(name, managerUserId);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        action: 'team_created',
        targetType: 'team',
        targetId: String(id),
        details: `Équipe créée : ${name}`,
        createdAtUtc: new Date().toISOString(),
      });
    } catch {
      throw new ConflictError('Une équipe porte déjà ce nom.');
    }
    return this.adminRepo.listTeams();
  }

  async listUsers(filter: { matricule?: string; page: number; pageSize: number }): Promise<PaginatedResult<UserProfile>> {
    return this.adminRepo.listUsers(filter);
  }

  async createUser(
    actor: UserProfile,
    input: {
      matricule: string;
      firstName: string;
      lastName: string;
      email: string;
      role: RoleCode;
      teamId: number | null;
      timeZone: string;
      initialPassword: string;
    },
  ): Promise<UserProfile> {
    if (await this.authRepo.findUserByMatricule(input.matricule)) {
      throw new ConflictError('Ce matricule est déjà attribué.');
    }

    if (input.teamId !== null && !(await this.adminRepo.findTeamById(input.teamId))) {
      throw new ValidationError('L\'équipe sélectionnée est introuvable.');
    }

    const nowUtc = new Date().toISOString();
    const passwordHash = hashPassword(input.initialPassword);

    const userId = await runInTransaction(this.db, async () => {
      let newId: number;
      try {
        newId = await this.adminRepo.createUser({
          matricule: input.matricule,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          role: input.role,
          teamId: input.teamId,
          timeZone: input.timeZone,
          passwordHash,
          createdAtUtc: nowUtc,
        });
      } catch {
        throw new ConflictError('Matricule ou adresse e-mail déjà utilisé.');
      }

      await this.balanceRepo.setBalanceForUser(newId, 0, nowUtc);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        action: 'user_created',
        targetType: 'user',
        targetId: String(newId),
        details: `Création agent ${input.matricule} (${input.role})`,
        createdAtUtc: nowUtc,
      });

      return newId;
    });

    const created = await this.authRepo.findUserById(userId);
    if (!created) {
      throw new Error('Created user could not be loaded.');
    }
    return {
      id: created.id,
      matricule: created.matricule,
      firstName: created.firstName,
      lastName: created.lastName,
      email: created.email,
      role: created.role,
      teamId: created.teamId,
      teamName: created.teamName,
      timeZone: created.timeZone,
      isActive: created.isActive,
      createdAtUtc: created.createdAtUtc,
    };
  }

  async listAuditLogs(page: number, pageSize: number): Promise<PaginatedResult<AuditLogItem>> {
    return this.adminRepo.listAuditLogs(page, pageSize);
  }

  async updateTeam(
    actor: UserProfile,
    teamId: number,
    input: { name?: string; managerUserId?: number | null },
  ): Promise<TeamItem[]> {
    const existing = await this.adminRepo.findTeamById(teamId);
    if (!existing) {
      throw new NotFoundError('Équipe introuvable.');
    }

    if (input.managerUserId !== undefined && input.managerUserId !== null) {
      const candidate = await this.adminRepo.findManagerCandidateById(input.managerUserId);
      if (!candidate || !candidate.isActive) {
        throw new ValidationError('Le manager spécifié est introuvable ou inactif.');
      }
      if (candidate.role !== 'manager' && candidate.role !== 'admin') {
        throw new ValidationError('Le responsable d\'équipe doit avoir le rôle Manager ou Administrateur.');
      }
    }

    try {
      await this.adminRepo.updateTeam(teamId, input);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        action: 'team_updated',
        targetType: 'team',
        targetId: String(teamId),
        details: `Mise à jour équipe #${teamId}${input.name ? ` (${input.name})` : ''}.`,
        createdAtUtc: new Date().toISOString(),
      });
    } catch {
      throw new ConflictError('Une équipe porte déjà ce nom.');
    }

    return this.adminRepo.listTeams();
  }

  async updateUser(
    actor: UserProfile,
    targetUserId: number,
    input: {
      firstName?: string;
      lastName?: string;
      email?: string;
      role?: RoleCode;
      teamId?: number | null;
      timeZone?: string;
      isActive?: boolean;
      unlockAccount?: boolean;
    },
  ): Promise<UserProfile> {
    const target = await this.authRepo.findUserById(targetUserId);
    if (!target) {
      throw new NotFoundError('Agent introuvable.');
    }

    if (target.id === actor.id && input.isActive === false) {
      throw new ValidationError('Un administrateur ne peut pas désactiver son propre compte.');
    }

    if (target.id === actor.id && input.role && input.role !== 'admin') {
      throw new ValidationError('Un administrateur ne peut pas rétrograder son propre rôle.');
    }

    if (input.teamId !== undefined && input.teamId !== null && !(await this.adminRepo.findTeamById(input.teamId))) {
      throw new ValidationError('L\'équipe sélectionnée est introuvable.');
    }

    let roleId: number | undefined;
    if (input.role !== undefined) {
      const foundRoleId = await this.adminRepo.findRoleIdByCode(input.role);
      if (foundRoleId === null) {
        throw new ValidationError('Rôle invalide.');
      }
      roleId = foundRoleId;
    }

    const nowUtc = new Date().toISOString();
    await runInTransaction(this.db, async () => {
      try {
        await this.adminRepo.updateUser(targetUserId, {
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          roleId,
          teamId: input.teamId,
          timeZone: input.timeZone,
          isActive: input.isActive,
          unlockAccount: input.unlockAccount,
        });
      } catch {
        throw new ConflictError('Adresse e-mail déjà utilisée par un autre agent.');
      }

      if (input.isActive === false) {
        await this.authRepo.deleteAllSessionsForUser(targetUserId);
      }

      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        action: 'user_updated',
        targetType: 'user',
        targetId: String(targetUserId),
        details: `Mise à jour agent ${target.matricule}${input.unlockAccount ? ' (déverrouillé)' : ''}${input.isActive === false ? ' (désactivé)' : ''}.`,
        createdAtUtc: nowUtc,
      });
    });

    const updated = await this.authRepo.findUserById(targetUserId);
    if (!updated) {
      throw new NotFoundError('Agent introuvable après mise à jour.');
    }

    return {
      id: updated.id,
      matricule: updated.matricule,
      firstName: updated.firstName,
      lastName: updated.lastName,
      email: updated.email,
      role: updated.role,
      teamId: updated.teamId,
      teamName: updated.teamName,
      timeZone: updated.timeZone,
      isActive: updated.isActive,
      createdAtUtc: updated.createdAtUtc,
    };
  }

  async resetUserPassword(
    actor: UserProfile,
    targetUserId: number,
    newPassword: string,
  ): Promise<{ userId: number; matricule: string }> {
    if (targetUserId === actor.id) {
      throw new ValidationError('Un administrateur ne peut pas réinitialiser son propre mot de passe ici.');
    }

    const target = await this.authRepo.findUserById(targetUserId);
    if (!target) {
      throw new NotFoundError('Utilisateur cible introuvable.');
    }

    const nowUtc = new Date().toISOString();
    const passwordHash = hashPassword(newPassword);

    await this.authRepo.updatePasswordHash(targetUserId, passwordHash);
    await this.authRepo.deleteAllSessionsForUser(targetUserId);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      action: 'user_password_reset',
      targetType: 'user',
      targetId: String(targetUserId),
      details: `Réinitialisation mot de passe pour ${target.matricule}`,
      createdAtUtc: nowUtc,
    });

    return { userId: targetUserId, matricule: target.matricule };
  }

  async getWorkflowConfig(): Promise<ApprovalWorkflowConfigItem[]> {
    const rows = (await this.adminRepo['db']
      .prepare('SELECT config_key AS configKey, config_value AS configValue, updated_at_utc AS updatedAtUtc, updated_by_user_id AS updatedByUserId FROM approval_workflow_config ORDER BY config_key ASC')
      .all()) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      configKey: String(row.configKey),
      configValue: String(row.configValue),
      updatedAtUtc: String(row.updatedAtUtc),
      updatedByUserId: row.updatedByUserId !== null ? Number(row.updatedByUserId) : null,
    }));
  }

  async setWorkflowConfig(
    actor: UserProfile,
    configKey: string,
    configValue: string,
  ): Promise<ApprovalWorkflowConfigItem> {
    const nowUtc = new Date().toISOString();
    await this.adminRepo['db']
      .prepare(`
        INSERT INTO approval_workflow_config (config_key, config_value, updated_at_utc, updated_by_user_id)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          config_value = VALUES(config_value),
          updated_at_utc = VALUES(updated_at_utc),
          updated_by_user_id = VALUES(updated_by_user_id)
      `)
      .run([configKey, configValue, nowUtc, actor.id]);

    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      action: 'approval_workflow_config_updated',
      targetType: 'app_config',
      targetId: configKey,
      details: `Configuration ${configKey} = ${configValue}`,
      createdAtUtc: nowUtc,
    });

    return {
      configKey,
      configValue,
      updatedAtUtc: nowUtc,
      updatedByUserId: actor.id,
    };
  }
}
