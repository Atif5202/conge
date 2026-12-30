import type { Database } from '../db/connection';
import type { AppEnvConfig } from '../config/env';
import { escapeLikePattern, runInTransaction } from '../db/connection';
import { AdminRepository } from '../repositories/admin-repository';
import { AuthRepository } from '../repositories/auth-repository';
import { BalanceRepository } from '../repositories/balance-repository';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../shared/errors';
import type {
  AppConfigItem,
  ApprovalWorkflowConfigItem,
  CompanySettings,
  AuditLogItem,
  HolidayItem,
  ManualBalanceAdjustmentItem,
  OrganizationItem,
  PaginatedResult,
  RoleCode,
  TeamItem,
  UserProfile,
} from '../../shared/types';
import { hashPassword } from './auth-service';

function isDuplicateEntryError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ER_DUP_ENTRY'
  );
}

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
      organizationId: actor.organizationId ?? null,
      action: 'config_monthly_accrual_updated',
      targetType: 'app_config',
      targetId: 'monthly_accrual_days',
      details: `Taux d'acquisition mensuel défini à ${monthlyAccrualDays} jour(s).`,
      createdAtUtc: nowUtc,
    });
    return this.getConfig();
  }

  async listHolidays(month?: string, organizationId?: number): Promise<HolidayItem[]> {
    return this.adminRepo.listHolidays(month, organizationId);
  }

  async createHoliday(actor: UserProfile, holidayDate: string, label: string): Promise<HolidayItem> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut gérer ses jours fériés.');
    }
    const existing = await this.adminRepo.listHolidayDates(actor.organizationId ?? undefined);
    if (existing.includes(holidayDate)) {
      throw new ConflictError('Un jour férié existe déjà à cette date.');
    }

    const created = await this.adminRepo.createHoliday(holidayDate, label, actor.organizationId ?? null);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
      action: 'holiday_created',
      targetType: 'holiday',
      targetId: String(created.id),
      details: `${holidayDate} : ${label}`,
      createdAtUtc: new Date().toISOString(),
    });
    return created;
  }

  async importLegalHolidays(
    actor: UserProfile,
    year: number,
    includeAlsaceMoselle = false,
  ): Promise<{ imported: number; skipped: number; items: HolidayItem[] }> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut importer les jours fériés.');
    }
    const { getFrenchLegalHolidays } = await import('../../shared/french-holidays');
    const legal = getFrenchLegalHolidays(year, { includeAlsaceMoselle });
    const existing = new Set(await this.adminRepo.listHolidayDates(actor.organizationId ?? undefined));
    const nowUtc = new Date().toISOString();
    let imported = 0;
    let skipped = 0;
    const created: HolidayItem[] = [];

    for (const entry of legal) {
      if (existing.has(entry.holidayDate)) {
        skipped += 1;
        continue;
      }
      created.push(await this.adminRepo.createHoliday(entry.holidayDate, entry.label, actor.organizationId));
      imported += 1;
    }

    if (imported > 0) {
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        organizationId: actor.organizationId ?? null,
        action: 'legal_holidays_imported',
        targetType: 'holiday',
        targetId: String(year),
        details: `${imported} jour(s) férié(s) légal(aux) importé(s) pour ${year}${includeAlsaceMoselle ? ' (régime Alsace-Moselle)' : ''}.`,
        createdAtUtc: nowUtc,
      });
    }
    return { imported, skipped, items: created };
  }

  async deleteHoliday(actor: UserProfile, holidayId: number): Promise<void> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut gérer ses jours fériés.');
    }
    const existing = await this.adminRepo.findHolidayById(holidayId);
    if (!existing || actor.organizationId === null || existing.organizationId !== actor.organizationId) {
      throw new ValidationError('Jour férié introuvable.');
    }
    const deleted = await this.adminRepo.deleteHoliday(holidayId);
    if (deleted === 0) {
      throw new ValidationError('Jour férié introuvable.');
    }
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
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
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut gérer ses jours fériés.');
    }
    const existing = await this.adminRepo.findHolidayById(holidayId);
    if (!existing || actor.organizationId === null || existing.organizationId !== actor.organizationId) {
      throw new NotFoundError('Jour férié introuvable.');
    }
    const dateConflict = await this.adminRepo.findHolidayByDate(holidayDate, actor.organizationId);
    if (dateConflict && dateConflict.id !== holidayId) {
      throw new ConflictError('Un jour férié existe déjà à cette date.');
    }
    const updated = await this.adminRepo.updateHoliday(holidayId, holidayDate, label);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
      action: 'holiday_updated',
      targetType: 'holiday',
      targetId: String(holidayId),
      details: `${holidayDate} : ${label}`,
      createdAtUtc: new Date().toISOString(),
    });
    return updated;
  }

  async listTeams(organizationId?: number): Promise<TeamItem[]> {
    return this.adminRepo.listTeams(organizationId);
  }

  async getDashboardSummary(organizationId?: number) {
    return this.adminRepo.getDashboardSummary(organizationId);
  }

  async createTeam(actor: UserProfile, name: string, managerUserId: number | null): Promise<TeamItem[]> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut gérer ses équipes.');
    }
    if (managerUserId !== null) {
      const candidate = await this.adminRepo.findManagerCandidateById(managerUserId);
      if (!candidate || !candidate.isActive || candidate.organizationId !== actor.organizationId) {
        throw new ValidationError('Le manager spécifié est introuvable ou inactif.');
      }
      if (candidate.role !== 'manager' && candidate.role !== 'admin') {
        throw new ValidationError('Le responsable d\'équipe doit avoir le rôle Manager ou Administrateur.');
      }
    }

    await runInTransaction(this.db, async () => {
      let id: number;
      try {
        id = await this.adminRepo.createTeam(name, managerUserId, actor.organizationId ?? null);
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictError('Une équipe porte déjà ce nom.');
        }
        throw error;
      }
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'team_created',
        targetType: 'team',
        targetId: String(id),
        details: `Équipe créée : ${name}`,
        createdAtUtc: new Date().toISOString(),
      });
    });
    return this.adminRepo.listTeams(actor.organizationId ?? undefined);
  }

  async createUserByHr(
    actor: UserProfile,
    input: {
      matricule: string;
      firstName: string;
      lastName: string;
      email: string;
      teamId: number | null;
      timeZone: string;
      initialPassword: string;
    },
  ): Promise<UserProfile> {
    if (actor.role !== 'hr' || actor.organizationId === null) {
      throw new ForbiddenError('Seul le responsable RH peut créer des agents.');
    }

    if (input.teamId === null) {
      throw new ValidationError('Un agent doit être associé à une équipe.');
    }

    const team = await this.adminRepo.findTeamById(input.teamId);
    if (!team || team.organizationId !== actor.organizationId) {
      throw new ValidationError('L\'équipe sélectionnée est introuvable dans votre établissement.');
    }

    if (!(await this.adminRepo.isTeamAssignableToAgent(input.teamId, actor.organizationId))) {
      throw new ValidationError('L\'équipe doit être gérée par un manager ou un administrateur actif de votre établissement.');
    }

    if (await this.authRepo.findUserByMatricule(input.matricule)) {
      throw new ConflictError('Ce matricule est déjà attribué.');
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
          role: 'agent',
          teamId: input.teamId,
          organizationId: actor.organizationId,
          timeZone: input.timeZone,
          passwordHash,
          createdAtUtc: nowUtc,
        });
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictError('Matricule ou adresse e-mail déjà utilisé.');
        }
        throw error;
      }

      await this.balanceRepo.setBalanceForUser(newId, 0, nowUtc);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        organizationId: actor.organizationId,
        action: 'user_created_by_hr',
        targetType: 'user',
        targetId: String(newId),
        details: `Création agent ${input.matricule} par le RH`,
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
      organizationId: created.organizationId,
      organizationName: created.organizationName,
      timeZone: created.timeZone,
      isActive: created.isActive,
      createdAtUtc: created.createdAtUtc,
    };
  }

  async listUsers(filter: { matricule?: string; organizationId?: number; page: number; pageSize: number }): Promise<PaginatedResult<UserProfile>> {
    return this.adminRepo.listUsers(filter);
  }

  async listOrganizations(): Promise<OrganizationItem[]> {
    return this.adminRepo.listOrganizations();
  }

  async createEstablishment(
    actor: UserProfile,
    input: {
      name: string;
      code: string;
      admin: {
        matricule: string;
        firstName: string;
        lastName: string;
        email: string;
        initialPassword: string;
      };
    },
  ): Promise<{ organization: OrganizationItem; admin: UserProfile }> {
    if (actor.role !== 'superadmin') {
      throw new ForbiddenError('Seul un superadministrateur peut créer un établissement.');
    }

    const existingAdmin = await this.db
      .prepare('SELECT id FROM users WHERE matricule = ? OR email = ? LIMIT 1')
      .get([input.admin.matricule, input.admin.email]);
    if (existingAdmin) {
      throw new ConflictError('Le matricule ou l’adresse e-mail de l’administrateur est déjà utilisé.');
    }

    const nowUtc = new Date().toISOString();
    const slug = input.code.toLowerCase();
    const created = await runInTransaction(this.db, async () => {
      let organizationId: number;
      try {
        organizationId = await this.adminRepo.createOrganization(input.name, input.code, slug, nowUtc);
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictError('Un établissement utilise déjà ce code.');
        }
        throw error;
      }

      const defaultOrganization = await this.db
        .prepare("SELECT id FROM organizations WHERE code = 'DEFAULT'")
        .get();
      const defaultOrganizationId = defaultOrganization ? Number(defaultOrganization.id) : null;
      const templateOrganizationFor = async (table: 'leave_types' | 'holidays'): Promise<number | null> => {
        const globalCount = await this.db
          .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE organization_id IS NULL`)
          .get();
        if (Number(globalCount?.count ?? 0) > 0) {
          return null;
        }
        if (defaultOrganizationId === null) {
          return null;
        }
        const defaultCount = await this.db
          .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE organization_id = ?`)
          .get([defaultOrganizationId]);
        return Number(defaultCount?.count ?? 0) > 0 ? defaultOrganizationId : null;
      };
      const leaveTypeTemplateId = await templateOrganizationFor('leave_types');
      const holidayTemplateId = await templateOrganizationFor('holidays');
      await this.db.prepare(`
        INSERT INTO leave_types (code, label, is_active, is_system, organization_id)
        SELECT code, label, is_active, is_system, ?
        FROM leave_types
        WHERE organization_id <=> ?
      `).run([organizationId, leaveTypeTemplateId]);
      await this.db.prepare(`
        INSERT INTO holidays (holiday_date, label, organization_id)
        SELECT holiday_date, label, ?
        FROM holidays
        WHERE organization_id <=> ?
      `).run([organizationId, holidayTemplateId]);

      let adminId: number;
      try {
        adminId = await this.adminRepo.createUser({
          matricule: input.admin.matricule,
          firstName: input.admin.firstName,
          lastName: input.admin.lastName,
          email: input.admin.email,
          role: 'admin',
          teamId: null,
          organizationId,
          timeZone: 'Europe/Paris',
          passwordHash: hashPassword(input.admin.initialPassword),
          createdAtUtc: nowUtc,
        });
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictError('Le matricule ou l’adresse e-mail de l’administrateur est déjà utilisé.');
        }
        throw error;
      }
      await this.balanceRepo.setBalanceForUser(adminId, 0, nowUtc);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
        organizationId,
        action: 'establishment_created',
        targetType: 'organization',
        targetId: String(organizationId),
        details: `Création de l’établissement ${input.name} et de son administrateur ${input.admin.matricule}.`,
        createdAtUtc: nowUtc,
      });
      return { organizationId, adminId };
    });

    const organization = (await this.adminRepo.listOrganizations())
      .find((item) => item.id === created.organizationId);
    const createdAdmin = await this.authRepo.findUserById(created.adminId);
    if (!organization || !createdAdmin) {
      throw new Error('L’établissement ou son administrateur créé n’a pas pu être rechargé.');
    }
    return {
      organization,
      admin: {
        id: createdAdmin.id,
        matricule: createdAdmin.matricule,
        firstName: createdAdmin.firstName,
        lastName: createdAdmin.lastName,
        email: createdAdmin.email,
        role: createdAdmin.role,
        teamId: createdAdmin.teamId,
        teamName: createdAdmin.teamName,
        organizationId: createdAdmin.organizationId,
        organizationName: createdAdmin.organizationName,
        timeZone: createdAdmin.timeZone,
        isActive: createdAdmin.isActive,
        createdAtUtc: createdAdmin.createdAtUtc,
      },
    };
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
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut créer ses utilisateurs.');
    }
    if (input.role === 'admin' || input.role === 'superadmin') {
      throw new ValidationError('Un administrateur peut uniquement créer des managers, des agents ou des comptes RH.');
    }
    if (await this.authRepo.findUserByMatricule(input.matricule)) {
      throw new ConflictError('Ce matricule est déjà attribué.');
    }

    if (input.role === 'agent') {
      if (input.teamId === null) {
        throw new ValidationError('Un agent doit être associé à une équipe gérée par un manager ou un administrateur.');
      }
      if (!(await this.adminRepo.isTeamAssignableToAgent(input.teamId, actor.organizationId ?? null))) {
        throw new ValidationError('L\'équipe doit être gérée par un manager ou un administrateur actif de votre établissement.');
      }
    } else if (input.teamId !== null) {
      const team = await this.adminRepo.findTeamById(input.teamId);
      if (!team || team.organizationId !== actor.organizationId) {
        throw new ValidationError('L\'équipe sélectionnée est introuvable dans votre établissement.');
      }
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
          organizationId: actor.organizationId ?? null,
          timeZone: input.timeZone,
          passwordHash,
          createdAtUtc: nowUtc,
        });
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictError('Matricule ou adresse e-mail déjà utilisé.');
        }
        throw error;
      }

      await this.balanceRepo.setBalanceForUser(newId, 0, nowUtc);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'user_created',
        targetType: 'user',
        targetId: String(newId),
        details: `Création utilisateur ${input.matricule} (${input.role})`,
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
      organizationId: created.organizationId,
      organizationName: created.organizationName,
      timeZone: created.timeZone,
      isActive: created.isActive,
      createdAtUtc: created.createdAtUtc,
    };
  }

  async listAuditLogs(
    page: number,
    pageSize: number,
    organizationId?: number,
    matricule?: string,
  ): Promise<PaginatedResult<AuditLogItem>> {
    return this.adminRepo.listAuditLogs(page, pageSize, organizationId, matricule);
  }

  async exportAuditLogsCsv(organizationId?: number, matricule?: string): Promise<string> {
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (organizationId !== undefined) {
      conditions.push('a.organization_id = ?');
      params.push(organizationId);
    }
    if (matricule && matricule.trim().length > 0) {
      conditions.push("UPPER(COALESCE(a.actor_matricule, '')) LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLikePattern(matricule.trim().toUpperCase())}%`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await this.db.prepare(`
      SELECT a.id, a.actor_matricule, a.action, a.target_type, a.target_id, a.details, a.created_at_utc
      FROM audit_logs a
      ${where}
      ORDER BY a.id DESC
    `).all(params);
    const escape = (value: unknown): string => {
      const text = value === null || value === undefined ? '' : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };
    const header = ['ID', 'Matricule', 'Action', 'Cible', 'Identifiant cible', 'Détails', 'Date UTC'];
    const lines = rows.map((row) => [
      row.id, row.actor_matricule, row.action, row.target_type,
      row.target_id, row.details, row.created_at_utc,
    ].map(escape).join(';'));
    return `\uFEFF${[header.map(escape).join(';'), ...lines].join('\r\n')}\r\n`;
  }

  async getCompanySettings(organizationId?: number): Promise<CompanySettings | null> {
    if (!organizationId) {
      return null;
    }
    const row = await this.db
      .prepare('SELECT * FROM organization_settings WHERE organization_id = ?')
      .get([organizationId]);
    if (!row) {
      return null;
    }
    let workingDays: number[] = [1, 2, 3, 4, 5];
    try {
      const parsed = JSON.parse(String(row.working_days));
      if (Array.isArray(parsed)) {
        workingDays = parsed.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      }
    } catch {
      // Valeur par défaut conservée si le JSON est corrompu.
    }
    return {
      organizationId: Number(row.organization_id),
      companyName: String(row.company_name),
      legalForm: String(row.legal_form ?? ''),
      siret: String(row.siret ?? ''),
      address: String(row.address ?? ''),
      phone: String(row.phone ?? ''),
      contactEmail: String(row.contact_email ?? ''),
      timeZone: String(row.time_zone ?? 'Europe/Paris'),
      workingDays,
      startTime: String(row.start_time ?? '09:00'),
      endTime: String(row.end_time ?? '17:00'),
      dailyHours: Number(row.daily_hours ?? 7),
      accrualRule: String(row.accrual_rule ?? ''),
      privacyContactEmail: String(row.privacy_contact_email ?? ''),
      dpoName: String(row.dpo_name ?? ''),
      customDomain: String(row.custom_domain ?? ''),
      brandColor: String(row.brand_color ?? '#141517'),
      logoUrl: String(row.logo_url ?? ''),
      updatedAtUtc: row.updated_at_utc ? String(row.updated_at_utc) : null,
    };
  }

  async updateCompanySettings(
    actor: UserProfile,
    input: Omit<CompanySettings, 'organizationId' | 'updatedAtUtc'>,
  ): Promise<CompanySettings> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut configurer la société.');
    }
    const nowUtc = new Date().toISOString();
    const orgId = actor.organizationId;
    await this.db.prepare(`
      INSERT INTO organization_settings (
        organization_id, company_name, legal_form, siret, address, phone, contact_email,
        time_zone, working_days, start_time, end_time, daily_hours, accrual_rule,
        privacy_contact_email, dpo_name, custom_domain, brand_color, logo_url,
        updated_at_utc, updated_by_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        company_name = VALUES(company_name), legal_form = VALUES(legal_form), siret = VALUES(siret),
        address = VALUES(address), phone = VALUES(phone), contact_email = VALUES(contact_email),
        time_zone = VALUES(time_zone), working_days = VALUES(working_days),
        start_time = VALUES(start_time), end_time = VALUES(end_time), daily_hours = VALUES(daily_hours),
        accrual_rule = VALUES(accrual_rule), privacy_contact_email = VALUES(privacy_contact_email),
        dpo_name = VALUES(dpo_name), custom_domain = VALUES(custom_domain),
        brand_color = VALUES(brand_color), logo_url = VALUES(logo_url),
        updated_at_utc = VALUES(updated_at_utc), updated_by_user_id = VALUES(updated_by_user_id)
    `).run([
      orgId, input.companyName, input.legalForm, input.siret, input.address, input.phone,
      input.contactEmail, input.timeZone, JSON.stringify(input.workingDays),
      input.startTime, input.endTime, input.dailyHours, input.accrualRule,
      input.privacyContactEmail, input.dpoName, input.customDomain, input.brandColor,
      input.logoUrl, nowUtc, actor.id,
    ]);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      organizationId: orgId,
      action: 'company_settings_updated',
      targetType: 'organization_settings',
      targetId: String(orgId),
      details: `Paramètres de société mis à jour : ${input.companyName}, horaires ${input.startTime}-${input.endTime}, fuseau ${input.timeZone}.`,
      createdAtUtc: nowUtc,
    });
    return (await this.getCompanySettings(orgId)) as CompanySettings;
  }

  async updateTeam(
    actor: UserProfile,
    teamId: number,
    input: { name?: string; managerUserId?: number | null },
  ): Promise<TeamItem[]> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut gérer ses équipes.');
    }
    const existing = await this.adminRepo.findTeamById(teamId);
    if (!existing || existing.organizationId !== actor.organizationId) {
      throw new NotFoundError('Équipe introuvable.');
    }

    if (input.managerUserId !== undefined && input.managerUserId !== null) {
      const candidate = await this.adminRepo.findManagerCandidateById(input.managerUserId);
      if (!candidate || !candidate.isActive || candidate.organizationId !== actor.organizationId) {
        throw new ValidationError('Le manager spécifié est introuvable ou inactif.');
      }
      if (candidate.role !== 'manager' && candidate.role !== 'admin') {
        throw new ValidationError('Le responsable d\'équipe doit avoir le rôle Manager ou Administrateur.');
      }
    }

    await runInTransaction(this.db, async () => {
      try {
        await this.adminRepo.updateTeam(teamId, input);
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictError('Une équipe porte déjà ce nom.');
        }
        throw error;
      }
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'team_updated',
        targetType: 'team',
        targetId: String(teamId),
        details: `Mise à jour équipe #${teamId}${input.name ? ` (${input.name})` : ''}.`,
        createdAtUtc: new Date().toISOString(),
      });
    });

    return this.adminRepo.listTeams(actor.organizationId);
  }

  async updateTeamMembers(actor: UserProfile, teamId: number, agentUserIds: number[]): Promise<void> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut gérer ses équipes.');
    }
    const team = await this.adminRepo.findTeamById(teamId);
    if (!team || team.organizationId !== actor.organizationId) {
      throw new NotFoundError('Équipe introuvable.');
    }

    const candidates = await Promise.all(
      agentUserIds.map((userId) => this.adminRepo.findManagerCandidateById(userId)),
    );
    if (candidates.some((candidate) => !candidate || !candidate.isActive || candidate.role !== 'agent' || candidate.organizationId !== actor.organizationId)) {
      throw new ValidationError('Tous les membres sélectionnés doivent être des agents actifs.');
    }

    const nowUtc = new Date().toISOString();
    await runInTransaction(this.db, async () => {
      await this.adminRepo.updateTeamMembers(teamId, agentUserIds);
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'team_members_updated',
        targetType: 'team',
        targetId: String(teamId),
        details: `Membres de l’équipe mis à jour (${agentUserIds.length} agent(s)).`,
        createdAtUtc: nowUtc,
      });
    });
  }

  async deleteTeam(actor: UserProfile, teamId: number): Promise<void> {
    if (actor.role !== 'admin' || actor.organizationId === null) {
      throw new ForbiddenError('Seul l’administrateur d’un établissement peut gérer ses équipes.');
    }
    const nowUtc = new Date().toISOString();
    await runInTransaction(this.db, async () => {
      const team = await this.adminRepo.findTeamById(teamId);
      if (!team || team.organizationId !== actor.organizationId) {
        throw new NotFoundError('Équipe introuvable.');
      }
      const deleted = await this.adminRepo.deleteTeam(teamId);
      if (deleted === 0) {
        throw new NotFoundError('Équipe introuvable.');
      }
      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'team_deleted',
        targetType: 'team',
        targetId: String(teamId),
        details: `Suppression de l’équipe #${teamId}.`,
        createdAtUtc: nowUtc,
      });
    });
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
    if (actor.role !== 'admin' || actor.organizationId === null || target.organizationId !== actor.organizationId) {
      throw new ForbiddenError('Vous pouvez uniquement gérer les utilisateurs de votre établissement.');
    }

    if (target.id === actor.id && input.isActive === false) {
      throw new ValidationError('Un administrateur ne peut pas désactiver son propre compte.');
    }

    if (target.id === actor.id && input.role && input.role !== 'admin') {
      throw new ValidationError('Un administrateur ne peut pas rétrograder son propre rôle.');
    }

    if (input.teamId !== undefined && input.teamId !== null) {
      const team = await this.adminRepo.findTeamById(input.teamId);
      if (!team || team.organizationId !== actor.organizationId) {
        throw new ValidationError('L\'équipe sélectionnée est introuvable dans votre établissement.');
      }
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
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictError('Adresse e-mail déjà utilisée par un autre agent.');
        }
        throw error;
      }

      if (input.isActive === false) {
        await this.authRepo.deleteAllSessionsForUser(targetUserId);
      }

      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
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
      organizationId: updated.organizationId,
      organizationName: updated.organizationName,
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
    if (actor.role !== 'admin' || actor.organizationId === null || target.organizationId !== actor.organizationId) {
      throw new ForbiddenError('Vous pouvez uniquement gérer les utilisateurs de votre établissement.');
    }

    const nowUtc = new Date().toISOString();
    const passwordHash = hashPassword(newPassword);

    await this.authRepo.updatePasswordHash(targetUserId, passwordHash);
    await this.authRepo.deleteAllSessionsForUser(targetUserId);
    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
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
      organizationId: actor.organizationId ?? null,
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
