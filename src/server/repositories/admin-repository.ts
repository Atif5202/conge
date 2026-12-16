import type { Database } from '../db/connection';
import type {
  AppConfigItem,
  AuditLogItem,
  HolidayItem,
  PaginatedResult,
  RoleCode,
  TeamItem,
  UserProfile,
} from '../../shared/types';
import { getMonthBoundsUtc } from '../../shared/working-days';
import { escapeLikePattern } from '../db/connection';

export class AdminRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async getConfigValue(key: string): Promise<string | null> {
    const row = (await this.db
      .prepare("SELECT value FROM app_config WHERE `key` = ?")
      .get([key])) as { value: string } | undefined;
    return row ? row.value : null;
  }

  async setConfigValue(key: string, value: string, updatedAtUtc: string): Promise<void> {
    await this.db
      .prepare("INSERT INTO app_config (`key`, value, updated_at_utc) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at_utc = VALUES(updated_at_utc)")
      .run([key, value, updatedAtUtc]);
  }

  getAppConfig(defaultMonthlyAccrual: number, lockoutMaxAttempts: number, lockoutMinutes: number): AppConfigItem {
    // Note: synchronous getters that call async DB would need refactoring in callers.
    // Kept synchronous for now; callers must ensure config is preloaded or use async variant.
    throw new Error('getAppConfig is now async; use getAppConfigAsync instead.');
  }

  async getAppConfigAsync(
    defaultMonthlyAccrual: number,
    lockoutMaxAttempts: number,
    lockoutMinutes: number,
  ): Promise<AppConfigItem> {
    const rawRate = await this.getConfigValue('monthly_accrual_days');
    const parsedRate = rawRate ? Number(rawRate) : defaultMonthlyAccrual;
    const lastPeriod = await this.getConfigValue('last_accrual_period');
    return {
      monthlyAccrualDays: Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : defaultMonthlyAccrual,
      lastAccrualPeriod: lastPeriod && lastPeriod.length > 0 ? lastPeriod : null,
      lockoutMaxAttempts,
      lockoutMinutes,
    };
  }

  async listHolidays(month?: string): Promise<HolidayItem[]> {
    if (month) {
      const bounds = getMonthBoundsUtc(month);
      if (bounds) {
        const rows = (await this.db
          .prepare(
            'SELECT id, holiday_date AS holidayDate, label FROM holidays WHERE holiday_date >= ? AND holiday_date <= ? ORDER BY holiday_date ASC',
          )
          .all([bounds.startDate, bounds.endDate])) as Array<{ id: number; holidayDate: string; label: string }>;
        return rows;
      }
    }
    const rows = (await this.db
      .prepare('SELECT id, holiday_date AS holidayDate, label FROM holidays ORDER BY holiday_date ASC')
      .all()) as Array<{ id: number; holidayDate: string; label: string }>;
    return rows;
  }

  async listHolidayDates(): Promise<string[]> {
    const rows = (await this.db.prepare('SELECT holiday_date AS holidayDate FROM holidays').all()) as Array<{
      holidayDate: string;
    }>;
    return rows.map((r) => r.holidayDate);
  }

  async createHoliday(holidayDate: string, label: string): Promise<HolidayItem> {
    const result = await this.db
      .prepare('INSERT INTO holidays (holiday_date, label) VALUES (?, ?)')
      .run([holidayDate, label]);
    return { id: Number(result.lastInsertRowid), holidayDate, label };
  }

  async deleteHoliday(holidayId: number): Promise<number> {
    const result = await this.db.prepare('DELETE FROM holidays WHERE id = ?').run([holidayId]);
    return Number(result.changes);
  }

  async findHolidayById(holidayId: number): Promise<HolidayItem | null> {
    const row = (await this.db
      .prepare('SELECT id, holiday_date AS holidayDate, label FROM holidays WHERE id = ?')
      .get([holidayId])) as { id: number; holidayDate: string; label: string } | undefined;
    return row ? { id: row.id, holidayDate: row.holidayDate, label: row.label } : null;
  }

  async findHolidayByDate(holidayDate: string): Promise<HolidayItem | null> {
    const row = (await this.db
      .prepare('SELECT id, holiday_date AS holidayDate, label FROM holidays WHERE holiday_date = ?')
      .get([holidayDate])) as { id: number; holidayDate: string; label: string } | undefined;
    return row ? { id: row.id, holidayDate: row.holidayDate, label: row.label } : null;
  }

  async updateHoliday(holidayId: number, holidayDate: string, label: string): Promise<HolidayItem> {
    await this.db
      .prepare('UPDATE holidays SET holiday_date = ?, label = ? WHERE id = ?')
      .run([holidayDate, label, holidayId]);
    return { id: holidayId, holidayDate, label };
  }

  async listTeams(): Promise<TeamItem[]> {
    const rows = (await this.db
      .prepare(`
        SELECT
          t.id,
          t.name,
          t.manager_user_id AS managerUserId,
          m.matricule AS managerMatricule,
          CASE WHEN m.id IS NOT NULL THEN m.first_name || ' ' || m.last_name ELSE NULL END AS managerName,
          (SELECT COUNT(*) FROM users u WHERE u.team_id = t.id AND u.is_active = 1) AS memberCount
        FROM teams t
        LEFT JOIN users m ON m.id = t.manager_user_id
        ORDER BY t.name ASC
      `)
      .all()) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      managerUserId: row.managerUserId !== null ? Number(row.managerUserId) : null,
      managerMatricule: row.managerMatricule !== null ? String(row.managerMatricule) : null,
      managerName: row.managerName !== null ? String(row.managerName) : null,
      memberCount: Number(row.memberCount),
    }));
  }

  async findTeamById(teamId: number): Promise<{ id: number; name: string } | null> {
    const row = (await this.db
      .prepare('SELECT id, name FROM teams WHERE id = ?')
      .get([teamId])) as { id: number; name: string } | undefined;
    return row ?? null;
  }

  async findManagerCandidateById(userId: number): Promise<{ id: number; role: RoleCode; isActive: boolean } | null> {
    const row = (await this.db
      .prepare(`
        SELECT u.id, r.code AS role, u.is_active AS isActive
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        WHERE u.id = ?
      `)
      .get([userId])) as { id: number; role: RoleCode; isActive: number } | undefined;
    if (!row) {
      return null;
    }
    return {
      id: Number(row.id),
      role: row.role,
      isActive: Number(row.isActive) === 1,
    };
  }

  async createTeam(name: string, managerUserId: number | null): Promise<number> {
    const result = await this.db
      .prepare('INSERT INTO teams (name, manager_user_id) VALUES (?, ?)')
      .run([name, managerUserId]);
    return Number(result.lastInsertRowid);
  }

  async listUsers(filter: { matricule?: string; page: number; pageSize: number }): Promise<PaginatedResult<UserProfile>> {
    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (filter.matricule && filter.matricule.trim().length > 0) {
      conditions.push("u.matricule LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLikePattern(filter.matricule.trim().toUpperCase())}%`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const totalRow = (await this.db
      .prepare(`SELECT COUNT(*) AS count FROM users u ${whereClause}`)
      .get(params)) as { count: number };
    const total = Number(totalRow.count);
    const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
    const offset = (filter.page - 1) * filter.pageSize;

    const rows = (await this.db
      .prepare(`
        SELECT
          u.id,
          u.matricule,
          u.first_name AS firstName,
          u.last_name AS lastName,
          u.email,
          r.code AS role,
          u.team_id AS teamId,
          t.name AS teamName,
          u.time_zone AS timeZone,
          u.is_active AS isActive,
          u.created_at_utc AS createdAtUtc
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        LEFT JOIN teams t ON t.id = u.team_id
        ${whereClause}
        ORDER BY u.matricule ASC
        LIMIT ? OFFSET ?
      `)
      .all([...params, filter.pageSize, offset])) as Array<Record<string, unknown>>;

    const items: UserProfile[] = rows.map((row) => ({
      id: Number(row.id),
      matricule: String(row.matricule),
      firstName: String(row.firstName),
      lastName: String(row.lastName),
      email: String(row.email),
      role: String(row.role) as RoleCode,
      teamId: row.teamId !== null ? Number(row.teamId) : null,
      teamName: row.teamName !== null ? String(row.teamName) : null,
      timeZone: String(row.timeZone),
      isActive: Number(row.isActive) === 1,
      createdAtUtc: String(row.createdAtUtc),
    }));

    return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages };
  }

  async createUser(input: {
    matricule: string;
    firstName: string;
    lastName: string;
    email: string;
    role: RoleCode;
    teamId: number | null;
    timeZone: string;
    passwordHash: string;
    createdAtUtc: string;
  }): Promise<number> {
    const roleRow = (await this.db
      .prepare('SELECT id FROM roles WHERE code = ?')
      .get([input.role])) as { id: number } | undefined;
    if (!roleRow) {
      throw new Error(`Unknown role: ${input.role}`);
    }

    const result = await this.db
      .prepare(`
        INSERT INTO users (matricule, first_name, last_name, email, role_id, team_id, time_zone, password_hash, is_active, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      .run([
        input.matricule,
        input.firstName,
        input.lastName,
        input.email,
        roleRow.id,
        input.teamId,
        input.timeZone,
        input.passwordHash,
        input.createdAtUtc,
      ]);

    return Number(result.lastInsertRowid);
  }

  async updateTeam(teamId: number, fields: { name?: string; managerUserId?: number | null }): Promise<void> {
    const updates: string[] = [];
    const params: Array<string | number | null> = [];
    if (fields.name !== undefined) {
      updates.push('name = ?');
      params.push(fields.name);
    }
    if (fields.managerUserId !== undefined) {
      updates.push('manager_user_id = ?');
      params.push(fields.managerUserId);
    }
    if (updates.length === 0) {
      return;
    }
    await this.db.prepare(`UPDATE teams SET ${updates.join(', ')} WHERE id = ?`).run([...params, teamId]);
  }

  async updateUser(
    userId: number,
    fields: {
      firstName?: string;
      lastName?: string;
      email?: string;
      roleId?: number;
      teamId?: number | null;
      timeZone?: string;
      isActive?: boolean;
      unlockAccount?: boolean;
    },
  ): Promise<void> {
    const updates: string[] = [];
    const params: Array<string | number | null> = [];
    if (fields.firstName !== undefined) {
      updates.push('first_name = ?');
      params.push(fields.firstName);
    }
    if (fields.lastName !== undefined) {
      updates.push('last_name = ?');
      params.push(fields.lastName);
    }
    if (fields.email !== undefined) {
      updates.push('email = ?');
      params.push(fields.email);
    }
    if (fields.roleId !== undefined) {
      updates.push('role_id = ?');
      params.push(fields.roleId);
    }
    if (fields.teamId !== undefined) {
      updates.push('team_id = ?');
      params.push(fields.teamId);
    }
    if (fields.timeZone !== undefined) {
      updates.push('time_zone = ?');
      params.push(fields.timeZone);
    }
    if (fields.isActive !== undefined) {
      updates.push('is_active = ?');
      params.push(fields.isActive ? 1 : 0);
    }
    if (fields.unlockAccount) {
      updates.push('failed_attempts = 0', 'locked_until_utc = NULL');
    }
    if (updates.length === 0) {
      return;
    }
    await this.db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run([...params, userId]);
  }

  async findRoleIdByCode(role: RoleCode): Promise<number | null> {
    const row = (await this.db
      .prepare('SELECT id FROM roles WHERE code = ?')
      .get([role])) as { id: number } | undefined;
    return row ? Number(row.id) : null;
  }

  async insertAuditLog(input: {
    actorUserId: number | null;
    actorMatricule: string | null;
    action: string;
    targetType: string;
    targetId: string;
    details: string;
    createdAtUtc: string;
  }): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO audit_logs (actor_user_id, actor_matricule, action, target_type, target_id, details, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run([
        input.actorUserId,
        input.actorMatricule,
        input.action,
        input.targetType,
        input.targetId,
        input.details,
        input.createdAtUtc,
      ]);
  }

  async listAuditLogs(page: number, pageSize: number): Promise<PaginatedResult<AuditLogItem>> {
    const totalRow = (await this.db.prepare('SELECT COUNT(*) AS count FROM audit_logs').get()) as { count: number };
    const total = Number(totalRow.count);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const offset = (page - 1) * pageSize;

    const rows = (await this.db
      .prepare(`
        SELECT
          id,
          actor_matricule AS actorMatricule,
          action,
          target_type AS targetType,
          target_id AS targetId,
          details,
          created_at_utc AS createdAtUtc
        FROM audit_logs
        ORDER BY id DESC
        LIMIT ? OFFSET ?
      `)
      .all([pageSize, offset])) as Array<Record<string, unknown>>;

    return {
      items: rows.map((row) => ({
        id: Number(row.id),
        actorMatricule: row.actorMatricule !== null ? String(row.actorMatricule) : null,
        action: String(row.action),
        targetType: String(row.targetType),
        targetId: String(row.targetId),
        details: String(row.details),
        createdAtUtc: String(row.createdAtUtc),
      })),
      total,
      page,
      pageSize,
      totalPages,
    };
  }
}
