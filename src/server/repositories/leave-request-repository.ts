import type { Database } from '../db/connection';
import type {
  CalendarAbsenceItem,
  HalfDayOption,
  LeaveRequestItem,
  LeaveStatus,
  LeaveTypeItem,
  PaginatedResult,
} from '../../shared/types';
import { getMonthBoundsUtc } from '../../shared/working-days';
import { escapeLikePattern } from '../db/connection';

export interface LeaveRequestFilter {
  userId?: number;
  teamId?: number;
  matricule?: string;
  month?: string;
  status?: LeaveStatus;
  search?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  pageSize: number;
}

const REQUEST_SELECT_SQL = `
  SELECT
    lr.id,
    lr.user_id AS userId,
    u.matricule,
    u.first_name || ' ' || u.last_name AS agentName,
    u.team_id AS teamId,
    t.name AS teamName,
    lr.leave_type_id AS leaveTypeId,
    lt.code AS leaveTypeCode,
    lt.label AS leaveTypeLabel,
    lr.start_date AS startDate,
    lr.end_date AS endDate,
    lr.half_day AS halfDay,
    lr.working_days AS workingDays,
    lr.reason,
    lr.status,
    lr.decision_comment AS decisionComment,
    decider.matricule AS decidedByMatricule,
    CASE WHEN decider.id IS NOT NULL THEN decider.first_name || ' ' || decider.last_name ELSE NULL END AS decidedByName,
    lr.decided_at_utc AS decidedAtUtc,
    lr.created_at_utc AS createdAtUtc,
    lr.updated_at_utc AS updatedAtUtc
  FROM leave_requests lr
  INNER JOIN users u ON u.id = lr.user_id
  LEFT JOIN teams t ON t.id = u.team_id
  INNER JOIN leave_types lt ON lt.id = lr.leave_type_id
  LEFT JOIN users decider ON decider.id = lr.decided_by_user_id
`;

function mapRequestRow(row: Record<string, unknown>): LeaveRequestItem {
  return {
    id: Number(row.id),
    userId: Number(row.userId),
    matricule: String(row.matricule),
    agentName: String(row.agentName),
    teamId: row.teamId !== null ? Number(row.teamId) : null,
    teamName: row.teamName !== null ? String(row.teamName) : null,
    leaveTypeId: Number(row.leaveTypeId),
    leaveTypeCode: String(row.leaveTypeCode),
    leaveTypeLabel: String(row.leaveTypeLabel),
    startDate: String(row.startDate),
    endDate: String(row.endDate),
    halfDay: String(row.halfDay) as HalfDayOption,
    workingDays: Number(row.workingDays),
    reason: String(row.reason),
    status: String(row.status) as LeaveStatus,
    decisionComment: row.decisionComment !== null ? String(row.decisionComment) : null,
    decidedByMatricule: row.decidedByMatricule !== null ? String(row.decidedByMatricule) : null,
    decidedByName: row.decidedByName !== null ? String(row.decidedByName) : null,
    decidedAtUtc: row.decidedAtUtc !== null ? String(row.decidedAtUtc) : null,
    createdAtUtc: String(row.createdAtUtc),
    updatedAtUtc: String(row.updatedAtUtc),
  };
}

export class LeaveRequestRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async listLeaveTypes(): Promise<LeaveTypeItem[]> {
    const rows = (await this.db
      .prepare('SELECT id, code, label, is_active AS isActive, is_system AS isSystem FROM leave_types WHERE is_active = 1 ORDER BY id ASC')
      .all()) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: Number(row.id),
      code: String(row.code),
      label: String(row.label),
      isActive: Number(row.isActive) === 1,
      isSystem: Number(row.isSystem) === 1,
    }));
  }

  async findLeaveTypeById(leaveTypeId: number): Promise<LeaveTypeItem | null> {
    const row = (await this.db
      .prepare('SELECT id, code, label, is_active AS isActive, is_system AS isSystem FROM leave_types WHERE id = ? AND is_active = 1')
      .get([leaveTypeId])) as Record<string, unknown> | undefined;
    if (!row) {
      return null;
    }
    return {
      id: Number(row.id),
      code: String(row.code),
      label: String(row.label),
      isActive: Number(row.isActive) === 1,
      isSystem: Number(row.isSystem) === 1,
    };
  }

  async findById(requestId: number): Promise<LeaveRequestItem | null> {
    const row = (await this.db
      .prepare(`${REQUEST_SELECT_SQL} WHERE lr.id = ?`)
      .get([requestId])) as Record<string, unknown> | undefined;
    return row ? mapRequestRow(row) : null;
  }

  async listActiveRequestsForUser(userId: number): Promise<Array<{ id: number; startDate: string; endDate: string }>> {
    const rows = (await this.db
      .prepare(`
        SELECT id, start_date AS startDate, end_date AS endDate
        FROM leave_requests
        WHERE user_id = ? AND status IN ('pending', 'approved')
      `)
      .all([userId])) as Array<{ id: number; startDate: string; endDate: string }>;
    return rows;
  }

  async create(input: {
    userId: number;
    leaveTypeId: number;
    startDate: string;
    endDate: string;
    halfDay: HalfDayOption;
    workingDays: number;
    reason: string;
    createdAtUtc: string;
  }): Promise<number> {
    const result = await this.db
      .prepare(`
        INSERT INTO leave_requests
        (user_id, leave_type_id, start_date, end_date, half_day, working_days, reason, status, created_at_utc, updated_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
      `)
      .run([
        input.userId,
        input.leaveTypeId,
        input.startDate,
        input.endDate,
        input.halfDay,
        input.workingDays,
        input.reason,
        input.createdAtUtc,
        input.createdAtUtc,
      ]);
    return Number(result.lastInsertRowid);
  }

  async updateStatus(input: {
    requestId: number;
    status: LeaveStatus;
    decisionComment: string | null;
    decidedByUserId: number | null;
    decidedAtUtc: string | null;
    updatedAtUtc: string;
  }): Promise<void> {
    await this.db
      .prepare(`
        UPDATE leave_requests
        SET status = ?,
            decision_comment = ?,
            decided_by_user_id = ?,
            decided_at_utc = ?,
            updated_at_utc = ?
        WHERE id = ?
      `)
      .run([
        input.status,
        input.decisionComment,
        input.decidedByUserId,
        input.decidedAtUtc,
        input.updatedAtUtc,
        input.requestId,
      ]);
  }

  async listRequests(filter: LeaveRequestFilter): Promise<PaginatedResult<LeaveRequestItem>> {
    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (filter.userId !== undefined) {
      conditions.push('lr.user_id = ?');
      params.push(filter.userId);
    }

    if (filter.teamId !== undefined) {
      conditions.push('u.team_id = ?');
      params.push(filter.teamId);
    }

    if (filter.matricule && filter.matricule.trim().length > 0) {
      conditions.push("u.matricule LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLikePattern(filter.matricule.trim().toUpperCase())}%`);
    }

    if (filter.status) {
      conditions.push('lr.status = ?');
      params.push(filter.status);
    }

    if (filter.search && filter.search.trim().length > 0) {
      const escape = escapeLikePattern(filter.search.trim());
      conditions.push(
        '(lt.label LIKE ? ESCAPE \\\\\\\\ OR lr.reason LIKE ? ESCAPE \\\\\\\\ OR u.first_name || \' \' || u.last_name LIKE ? ESCAPE \\\\\\\\)',
      );
      params.push(`%${escape}%`, `%${escape}%`, `%${escape}%`);
    }

    if (filter.startDate) {
      conditions.push('lr.start_date >= ?');
      params.push(filter.startDate);
    }

    if (filter.endDate) {
      conditions.push('lr.end_date <= ?');
      params.push(filter.endDate);
    }

    if (filter.month) {
      const bounds = getMonthBoundsUtc(filter.month);
      if (bounds) {
        conditions.push('lr.start_date <= ? AND lr.end_date >= ?');
        params.push(bounds.endDate, bounds.startDate);
      }
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const totalRow = (await this.db
      .prepare(`
        SELECT COUNT(*) AS count
        FROM leave_requests lr
        INNER JOIN users u ON u.id = lr.user_id
        ${whereClause}
      `)
      .get(params)) as { count: number };
    const total = Number(totalRow.count);
    const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
    const offset = (filter.page - 1) * filter.pageSize;

    const rows = (await this.db
      .prepare(`
        ${REQUEST_SELECT_SQL}
        ${whereClause}
        ORDER BY lr.created_at_utc DESC, lr.id DESC
        LIMIT ? OFFSET ?
      `)
      .all([...params, filter.pageSize, offset])) as Array<Record<string, unknown>>;

    return {
      items: rows.map(mapRequestRow),
      total,
      page: filter.page,
      pageSize: filter.pageSize,
      totalPages,
    };
  }

  async listApprovedAbsencesForMonth(month: string, scope: { teamId?: number; userId?: number }): Promise<CalendarAbsenceItem[]> {
    const bounds = getMonthBoundsUtc(month);
    if (!bounds) {
      return [];
    }

    const conditions = ["lr.status = 'approved'", 'lr.start_date <= ?', 'lr.end_date >= ?'];
    const params: Array<string | number> = [bounds.endDate, bounds.startDate];

    if (scope.teamId !== undefined) {
      conditions.push('u.team_id = ?');
      params.push(scope.teamId);
    } else if (scope.userId !== undefined) {
      conditions.push('lr.user_id = ?');
      params.push(scope.userId);
    }

    const rows = (await this.db
      .prepare(`
        SELECT
          lr.id AS requestId,
          lr.user_id AS userId,
          u.matricule,
          u.first_name || ' ' || u.last_name AS agentName,
          lt.label AS leaveTypeLabel,
          lr.start_date AS startDate,
          lr.end_date AS endDate,
          lr.half_day AS halfDay,
          lr.working_days AS workingDays
        FROM leave_requests lr
        INNER JOIN users u ON u.id = lr.user_id
        INNER JOIN leave_types lt ON lt.id = lr.leave_type_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY lr.start_date ASC, u.matricule ASC
      `)
      .all(params)) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      requestId: Number(row.requestId),
      userId: Number(row.userId),
      matricule: String(row.matricule),
      agentName: String(row.agentName),
      leaveTypeLabel: String(row.leaveTypeLabel),
      startDate: String(row.startDate),
      endDate: String(row.endDate),
      halfDay: String(row.halfDay) as HalfDayOption,
      workingDays: Number(row.workingDays),
    }));
  }
}
