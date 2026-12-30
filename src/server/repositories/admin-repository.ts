import type { Database } from '../db/connection';
import type {
  AppConfigItem,
  AuditLogItem,
  HolidayItem,
  LeaveStatus,
  OrganizationItem,
  PaginatedResult,
  RoleCode,
  TeamItem,
  UserProfile,
} from '../../shared/types';
import { getMonthBoundsUtc } from '../../shared/working-days';
import { escapeLikePattern } from '../db/connection';
import { ConflictError } from '../shared/errors';

export class AdminRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async listOrganizations(): Promise<OrganizationItem[]> {
    const rows = await this.db
      .prepare(`
        SELECT id, name, code, slug, is_active AS isActive, created_at_utc AS createdAtUtc
        FROM organizations
        WHERE code <> 'DEFAULT'
        ORDER BY name ASC, id ASC
      `)
      .all();
    return rows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      code: String(row.code),
      slug: String(row.slug),
      isActive: Number(row.isActive) === 1,
      createdAtUtc: String(row.createdAtUtc),
    }));
  }

  async createOrganization(name: string, code: string, slug: string, createdAtUtc: string): Promise<number> {
    const result = await this.db
      .prepare('INSERT INTO organizations (name, code, slug, is_active, created_at_utc) VALUES (?, ?, ?, 1, ?)')
      .run([name, code, slug, createdAtUtc]);
    return Number(result.lastInsertRowid);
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

  async listHolidays(month?: string, organizationId?: number): Promise<HolidayItem[]> {
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (month) {
      const bounds = getMonthBoundsUtc(month);
      if (bounds) {
        conditions.push('holiday_date >= ? AND holiday_date <= ?');
        params.push(bounds.startDate, bounds.endDate);
      }
    }
    if (organizationId !== undefined) {
      conditions.push('organization_id = ?');
      params.push(organizationId);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await this.db
      .prepare(
        `SELECT id, holiday_date AS holidayDate, label, organization_id AS organizationId, (SELECT o.name FROM organizations o WHERE o.id = holidays.organization_id) AS organizationName FROM holidays ${where} ORDER BY holiday_date ASC`,
      )
      .all(params)) as Array<{ id: number; holidayDate: string; label: string; organizationId: number | null; organizationName: string | null }>;
    return rows.map((r) => ({
      id: r.id,
      holidayDate: r.holidayDate,
      label: r.label,
      organizationId: r.organizationId,
      organizationName: r.organizationName,
    }));
  }

  async listHolidayDates(organizationId?: number): Promise<string[]> {
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (organizationId !== undefined) {
      conditions.push('organization_id = ?');
      params.push(organizationId);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await this.db.prepare(`SELECT holiday_date AS holidayDate FROM holidays ${where}`).all(params)) as Array<{
      holidayDate: string;
    }>;
    return rows.map((r) => r.holidayDate);
  }

  async createHoliday(holidayDate: string, label: string, organizationId: number | null): Promise<HolidayItem> {
    const result = await this.db
      .prepare('INSERT INTO holidays (holiday_date, label, organization_id) VALUES (?, ?, ?)')
      .run([holidayDate, label, organizationId]);
    return { id: Number(result.lastInsertRowid), holidayDate, label, organizationId, organizationName: null };
  }

  async deleteHoliday(holidayId: number): Promise<number> {
    const result = await this.db.prepare('DELETE FROM holidays WHERE id = ?').run([holidayId]);
    return Number(result.changes);
  }

  async findHolidayById(holidayId: number): Promise<HolidayItem | null> {
    const row = (await this.db
      .prepare('SELECT id, holiday_date AS holidayDate, label, organization_id AS organizationId, (SELECT o.name FROM organizations o WHERE o.id = holidays.organization_id) AS organizationName FROM holidays WHERE id = ?')
      .get([holidayId])) as { id: number; holidayDate: string; label: string; organizationId: number | null; organizationName: string | null } | undefined;
    return row ? { id: row.id, holidayDate: row.holidayDate, label: row.label, organizationId: row.organizationId, organizationName: row.organizationName } : null;
  }

  async findHolidayByDate(holidayDate: string, organizationId?: number): Promise<HolidayItem | null> {
    const organizationCondition = organizationId === undefined ? '' : ' AND organization_id = ?';
    const params: Array<string | number> = [holidayDate];
    if (organizationId !== undefined) params.push(organizationId);
    const row = (await this.db
      .prepare(`SELECT id, holiday_date AS holidayDate, label, organization_id AS organizationId, (SELECT o.name FROM organizations o WHERE o.id = holidays.organization_id) AS organizationName FROM holidays WHERE holiday_date = ?${organizationCondition}`)
      .get(params)) as { id: number; holidayDate: string; label: string; organizationId: number | null; organizationName: string | null } | undefined;
    return row ? { id: row.id, holidayDate: row.holidayDate, label: row.label, organizationId: row.organizationId, organizationName: row.organizationName } : null;
  }

  async updateHoliday(holidayId: number, holidayDate: string, label: string): Promise<HolidayItem> {
    await this.db
      .prepare('UPDATE holidays SET holiday_date = ?, label = ? WHERE id = ?')
      .run([holidayDate, label, holidayId]);
    const row = await this.findHolidayById(holidayId);
    return row ?? { id: holidayId, holidayDate, label, organizationId: null, organizationName: null };
  }

  async listTeams(organizationId?: number): Promise<TeamItem[]> {
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (organizationId !== undefined) {
      conditions.push('t.organization_id = ?');
      params.push(organizationId);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await this.db
      .prepare(`
        SELECT
          t.id,
          t.name,
          t.manager_user_id AS managerUserId,
          m.matricule AS managerMatricule,
          CASE WHEN m.id IS NOT NULL THEN CONCAT(m.first_name, ' ', m.last_name) ELSE NULL END AS managerName,
          mr.code AS managerRole,
          m.is_active AS managerIsActive,
          t.organization_id AS organizationId,
          (SELECT o.name FROM organizations o WHERE o.id = t.organization_id) AS organizationName,
          (
            SELECT COUNT(*)
            FROM users u
            INNER JOIN roles r ON r.id = u.role_id
            WHERE u.team_id = t.id AND u.is_active = 1 AND r.code = 'agent'
          ) AS memberCount
        FROM teams t
        LEFT JOIN users m ON m.id = t.manager_user_id AND m.organization_id <=> t.organization_id
        LEFT JOIN roles mr ON mr.id = m.role_id
        ${where}
        ORDER BY t.name ASC
      `)
      .all(params)) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      managerUserId: row.managerUserId !== null ? Number(row.managerUserId) : null,
      managerMatricule: row.managerMatricule !== null ? String(row.managerMatricule) : null,
      managerName: row.managerName !== null ? String(row.managerName) : null,
      managerRole: row.managerRole !== null ? row.managerRole as RoleCode : null,
      managerIsActive: Number(row.managerIsActive) === 1,
      organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
      organizationName: row.organizationName !== null ? String(row.organizationName) : null,
      memberCount: Number(row.memberCount),
    }));
  }

  async getDashboardSummary(organizationId?: number): Promise<{
    totalAgents: number;
    totalManagers: number;
    totalRequests: number;
    requestsByStatus: Record<LeaveStatus, number>;
    leaveTypeCounts: Array<{ label: string; count: number }>;
  }> {
    const orgUserWhere = organizationId !== undefined ? 'AND u.organization_id = ?' : '';
    const orgReqWhere = organizationId !== undefined ? 'WHERE lr.organization_id = ?' : '';
    const orgReqWherePlain = organizationId !== undefined ? 'WHERE organization_id = ?' : '';
    const userParams = organizationId !== undefined ? [organizationId] : [];
    const reqParams = organizationId !== undefined ? [organizationId] : [];

    const userRows = (await this.db
      .prepare(`
        SELECT r.code AS role, COUNT(*) AS count
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        WHERE u.is_active = 1 AND r.code IN ('agent', 'manager') ${orgUserWhere}
        GROUP BY r.code
      `)
      .all(userParams)) as Array<{ role: string; count: number }>;
    const requestStatusRows = (await this.db
      .prepare(`SELECT status, COUNT(*) AS count FROM leave_requests ${orgReqWherePlain} GROUP BY status`)
      .all(reqParams)) as Array<{ status: string; count: number }>;
    const leaveTypeCounts = (await this.db
      .prepare(`
        SELECT lt.label, COUNT(*) AS count
        FROM leave_requests lr
        INNER JOIN leave_types lt ON lt.id = lr.leave_type_id
        ${orgReqWhere}
        GROUP BY lt.id, lt.label
        ORDER BY count DESC, lt.label ASC
      `)
      .all(reqParams)) as Array<{ label: string; count: number }>;

    const countsByRole = new Map(userRows.map((row) => [row.role, Number(row.count)]));
    const requestsByStatus: Record<LeaveStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
      cancelled: 0,
    };
    for (const row of requestStatusRows) {
      if (row.status in requestsByStatus) {
        requestsByStatus[row.status as LeaveStatus] = Number(row.count);
      }
    }

    return {
      totalAgents: countsByRole.get('agent') ?? 0,
      totalManagers: countsByRole.get('manager') ?? 0,
      totalRequests: Object.values(requestsByStatus).reduce((total, count) => total + count, 0),
      requestsByStatus,
      leaveTypeCounts: leaveTypeCounts.map((row) => ({
        label: row.label,
        count: Number(row.count),
      })),
    };
  }

  async listManagedTeams(managerUserId: number, fallbackTeamId: number | null): Promise<TeamItem[]> {
    const rows = (await this.db
      .prepare(`
        SELECT
          t.id,
          t.name,
          t.manager_user_id AS managerUserId,
          m.matricule AS managerMatricule,
          CASE WHEN m.id IS NOT NULL THEN CONCAT(m.first_name, ' ', m.last_name) ELSE NULL END AS managerName,
          mr.code AS managerRole,
          m.is_active AS managerIsActive,
          t.organization_id AS organizationId,
          (SELECT o.name FROM organizations o WHERE o.id = t.organization_id) AS organizationName,
          (
            SELECT COUNT(*)
            FROM users u
            INNER JOIN roles r ON r.id = u.role_id
            WHERE u.team_id = t.id AND u.is_active = 1 AND r.code = 'agent'
          ) AS memberCount
        FROM teams t
        LEFT JOIN users m ON m.id = t.manager_user_id
        LEFT JOIN roles mr ON mr.id = m.role_id
        WHERE (t.manager_user_id = ?
          OR (
            t.id = ?
            AND (t.manager_user_id IS NULL OR t.manager_user_id = ?)
            AND NOT EXISTS (SELECT 1 FROM teams managed WHERE managed.manager_user_id = ?)
          ))
          AND t.organization_id = (
            SELECT u2.organization_id FROM users u2 WHERE u2.id = ?
          )
        ORDER BY t.name ASC
      `)
      .all([managerUserId, fallbackTeamId, managerUserId, managerUserId, managerUserId])) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      managerUserId: row.managerUserId !== null ? Number(row.managerUserId) : null,
      managerMatricule: row.managerMatricule !== null ? String(row.managerMatricule) : null,
      managerName: row.managerName !== null ? String(row.managerName) : null,
      managerRole: row.managerRole !== null ? row.managerRole as RoleCode : null,
      managerIsActive: Number(row.managerIsActive) === 1,
      organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
      organizationName: row.organizationName !== null ? String(row.organizationName) : null,
      memberCount: Number(row.memberCount),
    }));
  }

  async findTeamById(teamId: number): Promise<{ id: number; name: string; organizationId: number | null } | null> {
    const row = (await this.db
      .prepare('SELECT id, name, organization_id AS organizationId FROM teams WHERE id = ?')
      .get([teamId])) as { id: number; name: string; organizationId: number | null } | undefined;
    return row ? {
      id: Number(row.id),
      name: String(row.name),
      organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
    } : null;
  }

  async isTeamAssignableToAgent(teamId: number, organizationId: number | null): Promise<boolean> {
    const row = await this.db
      .prepare(`
        SELECT t.id
        FROM teams t
        INNER JOIN users m ON m.id = t.manager_user_id AND m.organization_id <=> t.organization_id
        INNER JOIN roles r ON r.id = m.role_id AND r.code IN ('manager', 'admin')
        WHERE t.id = ?
          AND t.organization_id <=> ?
          AND m.is_active = 1
      `)
      .get([teamId, organizationId]);
    return row !== undefined;
  }

  async findManagerCandidateById(userId: number): Promise<{ id: number; role: RoleCode; isActive: boolean; organizationId: number | null } | null> {
    const row = (await this.db
      .prepare(`
        SELECT u.id, r.code AS role, u.is_active AS isActive, u.organization_id AS organizationId
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        WHERE u.id = ?
      `)
      .get([userId])) as { id: number; role: RoleCode; isActive: number; organizationId: number | null } | undefined;
    if (!row) {
      return null;
    }
    return {
      id: Number(row.id),
      role: row.role,
      isActive: Number(row.isActive) === 1,
      organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
    };
  }

  async createTeam(name: string, managerUserId: number | null, organizationId: number | null = null): Promise<number> {
    const result = await this.db
      .prepare('INSERT INTO teams (name, manager_user_id, organization_id) VALUES (?, ?, ?)')
      .run([name, managerUserId, organizationId]);
    return Number(result.lastInsertRowid);
  }

  async updateTeamMembers(teamId: number, agentUserIds: number[]): Promise<void> {
    const currentRows = (await this.db
      .prepare(`
        SELECT u.id
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        WHERE u.team_id = ? AND r.code = 'agent'
      `)
      .all([teamId])) as Array<{ id: number }>;
    const selectedIds = new Set(agentUserIds);

    for (const row of currentRows) {
      if (!selectedIds.has(Number(row.id))) {
        await this.db.prepare('UPDATE users SET team_id = NULL WHERE id = ? AND team_id = ?').run([row.id, teamId]);
      }
    }

    for (const userId of agentUserIds) {
      await this.db.prepare(`
        UPDATE users
        SET team_id = ?
        WHERE id = ? AND is_active = 1
          AND role_id = (SELECT id FROM roles WHERE code = 'agent')
      `).run([teamId, userId]);
    }
  }

  async deleteTeam(teamId: number): Promise<number> {
    const members = (await this.db
      .prepare('SELECT COUNT(*) AS count FROM users WHERE team_id = ?')
      .get([teamId])) as { count: number };
    if (Number(members.count) > 0) {
      throw new ConflictError('Retirez les utilisateurs de cette équipe avant de la supprimer.');
    }
    const result = await this.db.prepare('DELETE FROM teams WHERE id = ?').run([teamId]);
    return Number(result.changes);
  }

  async listUsers(filter: { matricule?: string; organizationId?: number; page: number; pageSize: number }): Promise<PaginatedResult<UserProfile>> {
    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (filter.organizationId !== undefined) {
      conditions.push('u.organization_id = ?');
      params.push(filter.organizationId);
    }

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
          u.organization_id AS organizationId,
          (SELECT o.name FROM organizations o WHERE o.id = u.organization_id) AS organizationName,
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
      organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
      organizationName: row.organizationName !== null ? String(row.organizationName) : null,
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
    organizationId: number | null;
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
        INSERT INTO users (matricule, first_name, last_name, email, role_id, team_id, organization_id, time_zone, password_hash, is_active, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      .run([
        input.matricule,
        input.firstName,
        input.lastName,
        input.email,
        roleRow.id,
        input.teamId,
        input.organizationId,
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
    organizationId?: number | null;
    action: string;
    targetType: string;
    targetId: string;
    details: string;
    createdAtUtc: string;
  }): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO audit_logs (actor_user_id, actor_matricule, organization_id, action, target_type, target_id, details, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run([
        input.actorUserId,
        input.actorMatricule,
        input.organizationId ?? null,
        input.action,
        input.targetType,
        input.targetId,
        input.details,
        input.createdAtUtc,
      ]);
  }

  async listAuditLogs(
    page: number,
    pageSize: number,
    organizationId?: number,
    matricule?: string,
  ): Promise<PaginatedResult<AuditLogItem>> {
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (organizationId !== undefined) {
      conditions.push('organization_id = ?');
      params.push(organizationId);
    }
    if (matricule && matricule.trim().length > 0) {
      conditions.push("UPPER(COALESCE(actor_matricule, '')) LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLikePattern(matricule.trim().toUpperCase())}%`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const totalRow = (await this.db.prepare(`SELECT COUNT(*) AS count FROM audit_logs ${where}`).get(params)) as { count: number };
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
        ${where}
        ORDER BY id DESC
        LIMIT ? OFFSET ?
      `)
      .all([...params, pageSize, offset])) as Array<Record<string, unknown>>;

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
