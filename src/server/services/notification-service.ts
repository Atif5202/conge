import nodemailer from 'nodemailer';
import type { Database } from '../db/connection';
import type { AppEnvConfig } from '../config/env';
import { NotificationRepository } from '../repositories/notification-repository';
import { logError } from '../shared/logger';
import { formatIsoDateLabel } from '../../shared/working-days';
import type { NotificationLogItem, PaginatedResult } from '../../shared/types';

export interface EmailPayload {
  to: string;
  subject: string;
  bodyText: string;
}

export type EmailTransport = (payload: EmailPayload) => Promise<void>;

export interface DecisionEmailInput {
  recipientEmail: string;
  recipientMatricule: string;
  agentName: string;
  leaveRequestId: number;
  decision: 'approve' | 'reject';
  leaveTypeLabel: string;
  startDate: string;
  endDate: string;
  workingDays: number;
  remainingBalance: number;
  comment: string | null;
}

export function buildDecisionEmailContent(input: DecisionEmailInput): {
  eventType: 'request_approved' | 'request_rejected';
  subject: string;
  bodyText: string;
} {
  const startLabel = formatIsoDateLabel(input.startDate);
  const endLabel = formatIsoDateLabel(input.endDate);
  const isApproved = input.decision === 'approve';
  const eventType = isApproved ? 'request_approved' : 'request_rejected';
  const subject = isApproved
    ? `Congé validé : ${input.leaveTypeLabel} (${startLabel} - ${endLabel})`
    : `Congé refusé : ${input.leaveTypeLabel} (${startLabel} - ${endLabel})`;

  const lines = [
    `Bonjour ${input.agentName} (${input.recipientMatricule}),`,
    '',
    isApproved
      ? 'Votre demande de congé a été validée.'
      : 'Votre demande de congé a été refusée.',
    `Type de congé : ${input.leaveTypeLabel}`,
    `Période : du ${startLabel} au ${endLabel}`,
    `Nombre de jours ouvrés : ${input.workingDays}`,
    `Solde restant : ${input.remainingBalance} jour(s)`,
  ];

  if (input.comment && input.comment.trim().length > 0) {
    lines.push(`Commentaire : ${input.comment.trim()}`);
  }

  return {
    eventType,
    subject,
    bodyText: lines.join('\n'),
  };
}

function sanitizeSmtpHeader(value: string): string {
  return value.replace(/[\r\n\0]+/g, ' ').trim();
}

function isSafeEmailAddress(email: string): boolean {
  return !/[\r\n\0<>]/.test(email) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function createSmtpTransport(config: AppEnvConfig): EmailTransport {
  const transporter = config.smtpHost
    ? nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        auth:
          config.smtpUser && config.smtpPass
            ? {
                user: config.smtpUser,
                pass: config.smtpPass,
              }
            : undefined,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10_000,
      })
    : null;

  return async (payload: EmailPayload) => {
    const safeTo = sanitizeSmtpHeader(payload.to);
    const safeFrom = sanitizeSmtpHeader(config.smtpFrom);
    const safeSubject = sanitizeSmtpHeader(payload.subject);

    if (!isSafeEmailAddress(safeTo)) {
      throw new Error('Adresse e-mail destinataire invalide.');
    }

    if (!transporter) {
      return;
    }

    await transporter.sendMail({
      from: safeFrom,
      to: safeTo,
      subject: safeSubject,
      text: payload.bodyText,
    });
  };
}

export class NotificationService {
  private readonly repo: NotificationRepository;
  private readonly transport: EmailTransport;

  constructor(db: Database, config: AppEnvConfig, customTransport?: EmailTransport) {
    this.repo = new NotificationRepository(db);
    this.transport = customTransport ?? createSmtpTransport(config);
  }

  async enqueueDecisionEmail(input: DecisionEmailInput): Promise<number> {
    const content = buildDecisionEmailContent(input);
    return this.repo.enqueue({
      recipientEmail: input.recipientEmail,
      recipientMatricule: input.recipientMatricule,
      leaveRequestId: input.leaveRequestId,
      eventType: content.eventType,
      subject: content.subject,
      bodyText: content.bodyText,
      createdAtUtc: new Date().toISOString(),
    });
  }

  async sendDirectEmail(payload: EmailPayload): Promise<void> {
    const safeTo = sanitizeSmtpHeader(payload.to);
    if (!isSafeEmailAddress(safeTo)) {
      throw new Error('Adresse e-mail destinataire invalide.');
    }
    await this.transport({
      to: safeTo,
      subject: sanitizeSmtpHeader(payload.subject),
      bodyText: payload.bodyText,
    });
  }

  async processQueue(options?: { includeRetryableFailed?: boolean }): Promise<{
    sent: number;
    failed: number;
  }> {
    const queued = await this.repo.listQueued(50);
    const retryable = options?.includeRetryableFailed ? await this.repo.listRetryableFailed(3, 25) : [];
    const batch = [...queued, ...retryable];

    let sent = 0;
    let failed = 0;

    for (const item of batch) {
      const attempts = item.attempts + 1;
      const nowUtc = new Date().toISOString();
      try {
        await this.transport({
          to: item.recipientEmail,
          subject: item.subject,
          bodyText: item.bodyText,
        });
        await this.repo.markSent(item.id, attempts, nowUtc);
        sent += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Erreur d\'envoi inconnue';
        await this.repo.markFailed(item.id, attempts, message, nowUtc);
        failed += 1;
        logError('notification_delivery_failed', {
          notificationId: item.id,
          recipientMatricule: item.recipientMatricule,
          attempts,
          message,
        });
      }
    }

    return { sent, failed };
  }

  async retryFailed(maxAttempts = 5): Promise<{ requeued: number; sent: number; failed: number }> {
    const requeued = await this.repo.requeueFailed(maxAttempts);
    const result = await this.processQueue();
    return { requeued, ...result };
  }

  async listLogs(
    page: number,
    pageSize: number,
    status?: 'queued' | 'sent' | 'failed',
  ): Promise<PaginatedResult<NotificationLogItem>> {
    return this.repo.listLogs(page, pageSize, status);
  }
}
