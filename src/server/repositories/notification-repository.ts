import type { Database } from '../db/connection';
import type { NotificationLogItem, PaginatedResult } from '../../shared/types';

export class NotificationRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async enqueue(input: {
    recipientEmail: string;
    recipientMatricule: string;
    leaveRequestId: number;
    eventType: 'request_approved' | 'request_rejected';
    subject: string;
    bodyText: string;
    createdAtUtc: string;
  }): Promise<number> {
    const result = await this.db
      .prepare(`
        INSERT INTO notifications
        (organization_id, recipient_email, recipient_matricule, leave_request_id, event_type, subject, body_text, status, attempts, error_message, created_at_utc, processed_at_utc)
        VALUES ((SELECT organization_id FROM leave_requests WHERE id = ?), ?, ?, ?, ?, ?, ?, 'queued', 0, NULL, ?, NULL)
      `)
      .run([
        input.leaveRequestId,
        input.recipientEmail,
        input.recipientMatricule,
        input.leaveRequestId,
        input.eventType,
        input.subject,
        input.bodyText,
        input.createdAtUtc,
      ]);
    return Number(result.lastInsertRowid);
  }

  async listQueued(limit = 20): Promise<NotificationLogItem[]> {
    const rows = (await this.db
      .prepare(`
        SELECT
          id,
          recipient_email AS recipientEmail,
          recipient_matricule AS recipientMatricule,
          leave_request_id AS leaveRequestId,
          event_type AS eventType,
          subject,
          body_text AS bodyText,
          status,
          attempts,
          error_message AS errorMessage,
          created_at_utc AS createdAtUtc,
          processed_at_utc AS processedAtUtc
        FROM notifications
        WHERE status = 'queued'
        ORDER BY id ASC
        LIMIT ?
      `)
      .all([limit])) as Array<Record<string, unknown>>;

    return rows.map(mapNotificationRow);
  }

  async markSent(notificationId: number, attempts: number, processedAtUtc: string): Promise<void> {
    await this.db
      .prepare(`
        UPDATE notifications
        SET status = 'sent', attempts = ?, error_message = NULL, processed_at_utc = ?
        WHERE id = ?
      `)
      .run([attempts, processedAtUtc, notificationId]);
  }

  async markFailed(
    notificationId: number,
    attempts: number,
    errorMessage: string,
    processedAtUtc: string,
  ): Promise<void> {
    await this.db
      .prepare(`
        UPDATE notifications
        SET status = 'failed', attempts = ?, error_message = ?, processed_at_utc = ?
        WHERE id = ?
      `)
      .run([attempts, errorMessage, processedAtUtc, notificationId]);
  }

  async listRetryableFailed(maxAttempts = 3, limit = 50): Promise<NotificationLogItem[]> {
    const rows = (await this.db
      .prepare(`
        SELECT
          id,
          recipient_email AS recipientEmail,
          recipient_matricule AS recipientMatricule,
          leave_request_id AS leaveRequestId,
          event_type AS eventType,
          subject,
          body_text AS bodyText,
          status,
          attempts,
          error_message AS errorMessage,
          created_at_utc AS createdAtUtc,
          processed_at_utc AS processedAtUtc
        FROM notifications
        WHERE status = 'failed' AND attempts < ?
        ORDER BY id ASC
        LIMIT ?
      `)
      .all([maxAttempts, limit])) as Array<Record<string, unknown>>;

    return rows.map(mapNotificationRow);
  }

  async requeueFailed(maxAttempts = 5): Promise<number> {
    const result = await this.db
      .prepare(`
        UPDATE notifications
        SET status = 'queued'
        WHERE status = 'failed' AND attempts < ?
      `)
      .run([maxAttempts]);
    return Number(result.changes);
  }

  async listLogs(
    page: number,
    pageSize: number,
    status?: 'queued' | 'sent' | 'failed',
  ): Promise<PaginatedResult<NotificationLogItem>> {
    const whereClause = status ? 'WHERE status = ?' : '';
    const params = status ? [status] : [];
    const totalRow = (await this.db
      .prepare(`SELECT COUNT(*) AS count FROM notifications ${whereClause}`)
      .get(params)) as { count: number };
    const total = Number(totalRow.count);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const offset = (page - 1) * pageSize;

    const rows = (await this.db
      .prepare(`
        SELECT
          id,
          recipient_email AS recipientEmail,
          recipient_matricule AS recipientMatricule,
          leave_request_id AS leaveRequestId,
          event_type AS eventType,
          subject,
          body_text AS bodyText,
          status,
          attempts,
          error_message AS errorMessage,
          created_at_utc AS createdAtUtc,
          processed_at_utc AS processedAtUtc
        FROM notifications
        ${whereClause}
        ORDER BY id DESC
        LIMIT ? OFFSET ?
      `)
      .all([...params, pageSize, offset])) as Array<Record<string, unknown>>;

    return {
      items: rows.map(mapNotificationRow),
      total,
      page,
      pageSize,
      totalPages,
    };
  }
}

function mapNotificationRow(row: Record<string, unknown>): NotificationLogItem {
  return {
    id: Number(row.id),
    recipientEmail: String(row.recipientEmail),
    recipientMatricule: String(row.recipientMatricule),
    leaveRequestId: Number(row.leaveRequestId),
    eventType: String(row.eventType) as 'request_approved' | 'request_rejected',
    subject: String(row.subject),
    bodyText: String(row.bodyText),
    status: String(row.status) as 'queued' | 'sent' | 'failed',
    attempts: Number(row.attempts),
    errorMessage: row.errorMessage !== null ? String(row.errorMessage) : null,
    createdAtUtc: String(row.createdAtUtc),
    processedAtUtc: row.processedAtUtc !== null ? String(row.processedAtUtc) : null,
  };
}
