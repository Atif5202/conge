import type { Database } from '../db/connection';
import type {
  BalanceSummary,
  BalanceTransactionItem,
  BalanceTransactionType,
  ManualBalanceAdjustmentItem,
  PaginatedResult,
  RoleCode,
} from '../../shared/types';
import { getMonthBoundsUtc } from '../../shared/working-days';
import { escapeLikePattern } from '../db/connection';

export interface BalanceFilter {
  teamId?: number;
  teamIds?: number[];
  organizationId?: number | null;
  role?: RoleCode;
  matricule?: string;
  includeHireDate?: boolean;
  page: number;
  pageSize: number;
}

export interface TransactionFilter {
  userId?: number;
  teamId?: number;
  teamIds?: number[];
  organizationId?: number | null;
  role?: RoleCode;
  includeUserId?: number;
  matricule?: string;
  month?: string;
  page: number;
  pageSize: number;
}

export class BalanceRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async getBalanceForUser(userId: number): Promise<number> {
    const row = (await this.db
      .prepare('SELECT available_days AS availableDays FROM leave_balances WHERE user_id = ?')
      .get([userId])) as { availableDays: number } | undefined;
    return row ? Number(row.availableDays) : 0;
  }

  async getBalanceForUserForUpdate(userId: number): Promise<number> {
    await this.db.prepare('SELECT id FROM users WHERE id = ? FOR UPDATE').get([userId]);
    return this.getBalanceForUser(userId);
  }

  async setBalanceForUser(userId: number, availableDays: number, updatedAtUtc: string): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO leave_balances (user_id, organization_id, available_days, updated_at_utc)
        VALUES (?, (SELECT organization_id FROM users WHERE id = ?), ?, ?)
        ON DUPLICATE KEY UPDATE
          organization_id = VALUES(organization_id),
          available_days = VALUES(available_days),
          updated_at_utc = VALUES(updated_at_utc)
      `)
      .run([userId, userId, availableDays, updatedAtUtc]);
  }

  async insertTransaction(input: {
    userId: number;
    leaveRequestId: number | null;
    transactionType: BalanceTransactionType;
    daysDelta: number;
    balanceAfter: number;
    periodKey: string | null;
    description: string;
    createdByUserId: number | null;
    createdAtUtc: string;
  }): Promise<number> {
    const result = await this.db
      .prepare(`
        INSERT INTO balance_transactions
        (user_id, organization_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
        VALUES (?, (SELECT organization_id FROM users WHERE id = ?), ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run([
        input.userId,
        input.userId,
        input.leaveRequestId,
        input.transactionType,
        input.daysDelta,
        input.balanceAfter,
        input.periodKey,
        input.description,
        input.createdByUserId,
        input.createdAtUtc,
      ]);
    return Number(result.lastInsertRowid);
  }

  async hasMonthlyCreditForPeriod(userId: number, periodKey: string): Promise<boolean> {
    const row = (await this.db
      .prepare(
        "SELECT 1 as found FROM balance_transactions WHERE user_id = ? AND transaction_type = 'monthly_credit' AND period_key = ? LIMIT 1",
      )
      .get([userId, periodKey])) as { found: number } | undefined;
    return Boolean(row);
  }

  async listActiveUserIds(): Promise<number[]> {
    const rows = (await this.db
      .prepare('SELECT id FROM users WHERE is_active = 1 ORDER BY id ASC')
      .all()) as Array<{ id: number }>;
    return rows.map((r) => r.id);
  }

  async listActiveUsersWithoutMonthlyCredit(
    periodKey: string,
  ): Promise<Array<{ userId: number; currentBalance: number }>> {
    const rows = (await this.db
      .prepare(`
        SELECT
          u.id AS userId,
          COALESCE(lb.available_days, 0) AS currentBalance
        FROM users u
        LEFT JOIN leave_balances lb ON lb.user_id = u.id
        WHERE u.is_active = 1
          AND NOT EXISTS (
            SELECT 1
            FROM balance_transactions bt
            WHERE bt.user_id = u.id
              AND bt.transaction_type = 'monthly_credit'
              AND bt.period_key = ?
          )
        ORDER BY u.id ASC
      `)
      .all([periodKey])) as Array<{ userId: number; currentBalance: number }>;

    return rows.map((row) => ({
      userId: Number(row.userId),
      currentBalance: Number(row.currentBalance),
    }));
  }

  async applyMonthlyCreditsBatch(
    entries: Array<{
      userId: number;
      nextBalance: number;
      rate: number;
      periodKey: string;
      description: string;
      createdByUserId: number | null;
      createdAtUtc: string;
    }>,
  ): Promise<void> {
    const upsertBalanceStmt = this.db.prepare(`
      INSERT INTO leave_balances (user_id, organization_id, available_days, updated_at_utc)
      VALUES (?, (SELECT organization_id FROM users WHERE id = ?), ?, ?)
      ON DUPLICATE KEY UPDATE
        organization_id = VALUES(organization_id),
        available_days = VALUES(available_days),
        updated_at_utc = VALUES(updated_at_utc)
    `);
    const insertTxStmt = this.db.prepare(`
      INSERT INTO balance_transactions
      (user_id, organization_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
      VALUES (?, (SELECT organization_id FROM users WHERE id = ?), NULL, 'monthly_credit', ?, ?, ?, ?, ?, ?)
    `);

    for (const entry of entries) {
      await upsertBalanceStmt.run([entry.userId, entry.userId, entry.nextBalance, entry.createdAtUtc]);
      await insertTxStmt.run([
        entry.userId,
        entry.userId,
        entry.rate,
        entry.nextBalance,
        entry.periodKey,
        entry.description,
        entry.createdByUserId,
        entry.createdAtUtc,
      ]);
    }
  }

  async listBalances(filter: BalanceFilter): Promise<PaginatedResult<BalanceSummary>> {
    const conditions: string[] = ['u.is_active = 1'];
    const params: Array<string | number> = [];
    const includeHireDate = filter.includeHireDate !== false;

    if (filter.teamIds !== undefined) {
      if (filter.teamIds.length === 0) {
        conditions.push('1 = 0');
      } else {
        conditions.push(`u.team_id IN (${filter.teamIds.map(() => '?').join(', ')})`);
        params.push(...filter.teamIds);
      }
    } else if (filter.teamId !== undefined) {
      conditions.push('u.team_id = ?');
      params.push(filter.teamId);
    }

    if (filter.role !== undefined) {
      conditions.push('r.code = ?');
      params.push(filter.role);
    }

    if (filter.organizationId !== undefined && filter.organizationId !== null) {
      conditions.push('u.organization_id = ?');
      params.push(filter.organizationId);
    }

    if (filter.matricule && filter.matricule.trim().length > 0) {
      conditions.push("u.matricule LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLikePattern(filter.matricule.trim().toUpperCase())}%`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const totalRow = (await this.db
      .prepare(`
        SELECT COUNT(*) AS count
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        ${whereClause}
      `)
      .get(params)) as { count: number };
    const total = Number(totalRow.count);
    const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
    const offset = (filter.page - 1) * filter.pageSize;

    const rows = (await this.db
      .prepare(`
        SELECT
          u.id AS userId,
          u.matricule,
          CONCAT(u.first_name, ' ', u.last_name) AS agentName,
          u.team_id AS teamId,
          t.name AS teamName,
          r.code AS role,
          COALESCE(lb.available_days, 0) AS availableDays,
          u.created_at_utc AS hireDate,
          COALESCE(lb.updated_at_utc, u.created_at_utc) AS updatedAtUtc
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        LEFT JOIN teams t ON t.id = u.team_id
        LEFT JOIN leave_balances lb ON lb.user_id = u.id
        ${whereClause}
        ORDER BY u.matricule ASC
        LIMIT ? OFFSET ?
      `)
      .all([...params, filter.pageSize, offset])) as Array<Record<string, unknown>>;

    const items: BalanceSummary[] = rows.map((row) => {
      const item: BalanceSummary = {
        userId: Number(row.userId),
        matricule: String(row.matricule),
        agentName: String(row.agentName),
        teamId: row.teamId !== null ? Number(row.teamId) : null,
        teamName: row.teamName !== null ? String(row.teamName) : null,
        organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
        organizationName: row.organizationName !== null ? String(row.organizationName) : null,
        role: String(row.role) as RoleCode,
        availableDays: Number(row.availableDays),
        hireDate: String(row.hireDate),
        updatedAtUtc: String(row.updatedAtUtc),
      };
      if (!includeHireDate) {
        const { hireDate: _omit, ...rest } = item;
        return rest as BalanceSummary;
      }
      return item;
    });

    return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages };
  }

  async listTransactions(filter: TransactionFilter): Promise<PaginatedResult<BalanceTransactionItem>> {
    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (filter.userId !== undefined) {
      conditions.push('bt.user_id = ?');
      params.push(filter.userId);
    }

    if (filter.teamIds !== undefined) {
      if (filter.teamIds.length === 0) {
        if (filter.includeUserId === undefined) {
          conditions.push('1 = 0');
        } else {
          conditions.push('u.id = ?');
          params.push(filter.includeUserId);
        }
      } else if (filter.includeUserId !== undefined) {
        conditions.push(`(u.team_id IN (${filter.teamIds.map(() => '?').join(', ')}) OR u.id = ?)`);
        params.push(...filter.teamIds, filter.includeUserId);
      } else {
        conditions.push(`u.team_id IN (${filter.teamIds.map(() => '?').join(', ')})`);
        params.push(...filter.teamIds);
      }
    } else if (filter.teamId !== undefined) {
      conditions.push('u.team_id = ?');
      params.push(filter.teamId);
    }

    if (filter.role !== undefined && filter.includeUserId !== undefined) {
      conditions.push('(r.code = ? OR u.id = ?)');
      params.push(filter.role, filter.includeUserId);
    } else if (filter.role !== undefined) {
      conditions.push('r.code = ?');
      params.push(filter.role);
    } else if (filter.includeUserId !== undefined) {
      conditions.push('u.id = ?');
      params.push(filter.includeUserId);
    }

    if (filter.organizationId !== undefined && filter.organizationId !== null) {
      conditions.push('u.organization_id = ?');
      params.push(filter.organizationId);
    }

    if (filter.matricule && filter.matricule.trim().length > 0) {
      conditions.push("u.matricule LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLikePattern(filter.matricule.trim().toUpperCase())}%`);
    }

    if (filter.month) {
      const bounds = getMonthBoundsUtc(filter.month);
      if (bounds) {
        conditions.push('SUBSTR(bt.created_at_utc, 1, 10) >= ? AND SUBSTR(bt.created_at_utc, 1, 10) <= ?');
        params.push(bounds.startDate, bounds.endDate);
      }
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const totalRow = (await this.db
      .prepare(`
        SELECT COUNT(*) AS count
        FROM balance_transactions bt
        INNER JOIN users u ON u.id = bt.user_id
        INNER JOIN roles r ON r.id = u.role_id
        ${whereClause}
      `)
      .get(params)) as { count: number };
    const total = Number(totalRow.count);
    const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
    const offset = (filter.page - 1) * filter.pageSize;

    const rows = (await this.db
      .prepare(`
        SELECT
          bt.id,
          bt.user_id AS userId,
          u.matricule,
          CONCAT(u.first_name, ' ', u.last_name) AS agentName,
          u.team_id AS teamId,
          t.name AS teamName,
          u.organization_id AS organizationId,
          (SELECT o.name FROM organizations o WHERE o.id = u.organization_id) AS organizationName,
          bt.leave_request_id AS leaveRequestId,
          bt.transaction_type AS transactionType,
          bt.days_delta AS daysDelta,
          bt.balance_after AS balanceAfter,
          bt.period_key AS periodKey,
          bt.description,
          actor.matricule AS createdByMatricule,
          bt.created_at_utc AS createdAtUtc
        FROM balance_transactions bt
        INNER JOIN users u ON u.id = bt.user_id
        INNER JOIN roles r ON r.id = u.role_id
        LEFT JOIN teams t ON t.id = u.team_id
        LEFT JOIN users actor ON actor.id = bt.created_by_user_id
        ${whereClause}
        ORDER BY bt.id DESC
        LIMIT ? OFFSET ?
      `)
      .all([...params, filter.pageSize, offset])) as Array<Record<string, unknown>>;

    const items: BalanceTransactionItem[] = rows.map((row) => ({
      id: Number(row.id),
      userId: Number(row.userId),
      matricule: String(row.matricule),
      agentName: String(row.agentName),
      teamId: row.teamId !== null ? Number(row.teamId) : null,
      teamName: row.teamName !== null ? String(row.teamName) : null,
      organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
      organizationName: row.organizationName !== null ? String(row.organizationName) : null,
      leaveRequestId: row.leaveRequestId !== null ? Number(row.leaveRequestId) : null,
      transactionType: String(row.transactionType) as BalanceTransactionType,
      daysDelta: Number(row.daysDelta),
      balanceAfter: Number(row.balanceAfter),
      periodKey: row.periodKey !== null ? String(row.periodKey) : null,
      description: String(row.description),
      createdByMatricule: row.createdByMatricule !== null ? String(row.createdByMatricule) : null,
      createdAtUtc: String(row.createdAtUtc),
    }));

    return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages };
  }

  async getTeamAgentBalanceStats(teamIds: number[]): Promise<{
    totalAgents: number;
    totalAvailableDays: number;
  }> {
    if (teamIds.length === 0) {
      return { totalAgents: 0, totalAvailableDays: 0 };
    }

    const row = (await this.db
      .prepare(`
        SELECT
          COUNT(*) AS totalAgents,
          COALESCE(SUM(COALESCE(lb.available_days, 0)), 0) AS totalAvailableDays
        FROM users u
        INNER JOIN roles r ON r.id = u.role_id
        LEFT JOIN leave_balances lb ON lb.user_id = u.id
        WHERE u.is_active = 1
          AND r.code = 'agent'
          AND u.team_id IN (${teamIds.map(() => '?').join(', ')})
      `)
      .get(teamIds)) as { totalAgents: number; totalAvailableDays: number };

    return {
      totalAgents: Number(row.totalAgents),
      totalAvailableDays: Number(row.totalAvailableDays),
    };
  }

  async getBalanceByLeaveTypeForUser(
    userId: number,
    organizationId?: number | null,
  ): Promise<Array<{ leaveTypeId: number; leaveTypeCode: string; leaveTypeLabel: string; availableDays: number }>> {
    const organizationCondition =
      organizationId === undefined ? '' : 'AND lt.organization_id <=> ?';
    const params: Array<number | null> =
      organizationId === undefined ? [userId] : [userId, organizationId];
    const rows = (await this.db
      .prepare(`
        SELECT
          lt.id AS leaveTypeId,
          lt.code AS leaveTypeCode,
          lt.label AS leaveTypeLabel,
          COALESCE(ltb.available_days, 0) AS availableDays
        FROM leave_types lt
        LEFT JOIN leave_type_balances ltb ON ltb.user_id = ? AND ltb.leave_type_id = lt.id
        WHERE lt.is_active = 1
          ${organizationCondition}
        ORDER BY lt.id ASC
      `)
      .all(params)) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      leaveTypeId: Number(row.leaveTypeId),
      leaveTypeCode: String(row.leaveTypeCode),
      leaveTypeLabel: String(row.leaveTypeLabel),
      availableDays: Number(row.availableDays),
    }));
  }

  async setBalanceByLeaveTypeForUser(userId: number, leaveTypeId: number, availableDays: number, updatedAtUtc: string): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO leave_type_balances (user_id, organization_id, leave_type_id, available_days, updated_at_utc)
        VALUES (?, (SELECT organization_id FROM users WHERE id = ?), ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          organization_id = VALUES(organization_id),
          available_days = VALUES(available_days),
          updated_at_utc = VALUES(updated_at_utc)
      `)
      .run([userId, userId, leaveTypeId, availableDays, updatedAtUtc]);
  }

  async createManualAdjustment(input: {
    userId: number;
    adjustedByUserId: number;
    daysDelta: number;
    balanceAfter: number;
    reason: string;
    createdAtUtc: string;
  }): Promise<number> {
    const result = await this.db
      .prepare(`
        INSERT INTO manual_balance_adjustments (user_id, organization_id, adjusted_by_user_id, days_delta, balance_after, reason, created_at_utc)
        VALUES (?, (SELECT organization_id FROM users WHERE id = ?), ?, ?, ?, ?, ?)
      `)
      .run([input.userId, input.userId, input.adjustedByUserId, input.daysDelta, input.balanceAfter, input.reason, input.createdAtUtc]);
    return Number(result.lastInsertRowid);
  }

  async listManualAdjustments(filter: {
    userId?: number;
    organizationId: number;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<ManualBalanceAdjustmentItem>> {
    const conditions: string[] = ['u.organization_id = ?'];
    const params: Array<string | number> = [filter.organizationId];
    if (filter.userId !== undefined) {
      conditions.push('mba.user_id = ?');
      params.push(filter.userId);
    }
    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const totalRow = (await this.db
      .prepare(`SELECT COUNT(*) AS count FROM manual_balance_adjustments mba INNER JOIN users u ON u.id = mba.user_id ${whereClause}`)
      .get(params)) as { count: number };
    const total = Number(totalRow.count);
    const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
    const offset = (filter.page - 1) * filter.pageSize;
    const rows = (await this.db
      .prepare(`
        SELECT
          mba.id,
          mba.user_id AS userId,
          u.matricule,
          CONCAT(u.first_name, ' ', u.last_name) AS agentName,
          u.organization_id AS organizationId,
          (SELECT o.name FROM organizations o WHERE o.id = u.organization_id) AS organizationName,
          mba.adjusted_by_user_id AS adjustedByUserId,
          adj.matricule AS adjustedByMatricule,
          mba.days_delta AS daysDelta,
          mba.balance_after AS balanceAfter,
          mba.reason,
          mba.created_at_utc AS createdAtUtc
        FROM manual_balance_adjustments mba
        INNER JOIN users u ON u.id = mba.user_id
        LEFT JOIN users adj ON adj.id = mba.adjusted_by_user_id
        ${whereClause}
        ORDER BY mba.id DESC
        LIMIT ? OFFSET ?
      `)
      .all([...params, filter.pageSize, offset])) as Array<Record<string, unknown>>;
    return {
      items: rows.map((row) => ({
        id: Number(row.id),
        userId: Number(row.userId),
        matricule: String(row.matricule),
        agentName: String(row.agentName),
        organizationId: row.organizationId !== null ? Number(row.organizationId) : null,
        organizationName: row.organizationName !== null ? String(row.organizationName) : null,
        adjustedByUserId: Number(row.adjustedByUserId),
        adjustedByMatricule: row.adjustedByMatricule !== null ? String(row.adjustedByMatricule) : null,
        daysDelta: Number(row.daysDelta),
        balanceAfter: Number(row.balanceAfter),
        reason: String(row.reason),
        createdAtUtc: String(row.createdAtUtc),
      })),
      total,
      page: filter.page,
      pageSize: filter.pageSize,
      totalPages,
    };
  }
}
