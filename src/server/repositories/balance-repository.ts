import type { Database } from '../db/connection';
import type {
  BalanceSummary,
  BalanceTransactionItem,
  BalanceTransactionType,
  PaginatedResult,
  RoleCode,
} from '../../shared/types';
import { getMonthBoundsUtc } from '../../shared/working-days';
import { escapeLikePattern } from '../db/connection';

export interface BalanceFilter {
  teamId?: number;
  matricule?: string;
  page: number;
  pageSize: number;
}

export interface TransactionFilter {
  userId?: number;
  teamId?: number;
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

  async setBalanceForUser(userId: number, availableDays: number, updatedAtUtc: string): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO leave_balances (user_id, available_days, updated_at_utc)
        VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE
          available_days = VALUES(available_days),
          updated_at_utc = VALUES(updated_at_utc)
      `)
      .run([userId, availableDays, updatedAtUtc]);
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
        (user_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run([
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
      INSERT INTO leave_balances (user_id, available_days, updated_at_utc)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE
        available_days = VALUES(available_days),
        updated_at_utc = VALUES(updated_at_utc)
    `);
    const insertTxStmt = this.db.prepare(`
      INSERT INTO balance_transactions
      (user_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
      VALUES (?, NULL, 'monthly_credit', ?, ?, ?, ?, ?, ?)
    `);

    for (const entry of entries) {
      await upsertBalanceStmt.run([entry.userId, entry.nextBalance, entry.createdAtUtc]);
      await insertTxStmt.run([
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

    if (filter.teamId !== undefined) {
      conditions.push('u.team_id = ?');
      params.push(filter.teamId);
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
          u.id AS userId,
          u.matricule,
          u.first_name || ' ' || u.last_name AS agentName,
          u.team_id AS teamId,
          t.name AS teamName,
          r.code AS role,
          COALESCE(lb.available_days, 0) AS availableDays,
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

    const items: BalanceSummary[] = rows.map((row) => ({
      userId: Number(row.userId),
      matricule: String(row.matricule),
      agentName: String(row.agentName),
      teamId: row.teamId !== null ? Number(row.teamId) : null,
      teamName: row.teamName !== null ? String(row.teamName) : null,
      role: String(row.role) as RoleCode,
      availableDays: Number(row.availableDays),
      updatedAtUtc: String(row.updatedAtUtc),
    }));

    return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages };
  }

  async listTransactions(filter: TransactionFilter): Promise<PaginatedResult<BalanceTransactionItem>> {
    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (filter.userId !== undefined) {
      conditions.push('bt.user_id = ?');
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
          u.first_name || ' ' || u.last_name AS agentName,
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

  async getBalanceByLeaveTypeForUser(userId: number): Promise<Array<{ leaveTypeId: number; leaveTypeCode: string; leaveTypeLabel: string; availableDays: number }>> {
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
        ORDER BY lt.id ASC
      `)
      .all([userId])) as Array<Record<string, unknown>>;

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
        INSERT INTO leave_type_balances (user_id, leave_type_id, available_days, updated_at_utc)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          available_days = VALUES(available_days),
          updated_at_utc = VALUES(updated_at_utc)
      `)
      .run([userId, leaveTypeId, availableDays, updatedAtUtc]);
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
        INSERT INTO manual_balance_adjustments (user_id, adjusted_by_user_id, days_delta, balance_after, reason, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run([input.userId, input.adjustedByUserId, input.daysDelta, input.balanceAfter, input.reason, input.createdAtUtc]);
    return Number(result.lastInsertRowid);
  }

  async listManualAdjustments(filter: {
    userId?: number;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<any>> {
    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];
    if (filter.userId !== undefined) {
      conditions.push('mba.user_id = ?');
      params.push(filter.userId);
    }
    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const totalRow = (await this.db
      .prepare(`SELECT COUNT(*) AS count FROM manual_balance_adjustments mba ${whereClause}`)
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
          u.first_name || ' ' || u.last_name AS agentName,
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
