import type { Database } from '../db/connection';
import { runInTransaction } from '../db/connection';
import { AdminRepository } from '../repositories/admin-repository';
import { AuthRepository } from '../repositories/auth-repository';
import { BalanceRepository } from '../repositories/balance-repository';
import { LeaveRequestRepository } from '../repositories/leave-request-repository';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../shared/errors';
import { formatMessage, getMessages } from '../../shared/i18n';
import type {
  HalfDayOption,
  LeaveRequestItem,
  LeaveStatus,
  LeaveTypeItem,
  ManagerDashboardSummary,
  PaginatedResult,
  TeamItem,
  UserProfile,
} from '../../shared/types';
import {
  calculateWorkingDays,
  datesOverlap,
  getCurrentIsoDateInTimeZone,
  getNextWorkingDay,
} from '../../shared/working-days';
import type { NotificationService } from './notification-service';
import fs from 'node:fs';
import path from 'node:path';
import { REQUESTABLE_LEAVE_TYPE_CODES } from '../../shared/leave-types';

export class LeaveRequestService {
  private readonly db: Database;
  private readonly leaveRepo: LeaveRequestRepository;
  private readonly balanceRepo: BalanceRepository;
  private readonly adminRepo: AdminRepository;
  private readonly authRepo: AuthRepository;
  private readonly notificationService: NotificationService;

  constructor(db: Database, notificationService: NotificationService) {
    this.db = db;
    this.leaveRepo = new LeaveRequestRepository(db);
    this.balanceRepo = new BalanceRepository(db);
    this.adminRepo = new AdminRepository(db);
    this.authRepo = new AuthRepository(db);
    this.notificationService = notificationService;
  }

  async listLeaveTypes(organizationId?: number): Promise<LeaveTypeItem[]> {
    return this.leaveRepo.listLeaveTypes(organizationId);
  }

  async listAllLeaveTypes(organizationId?: number): Promise<LeaveTypeItem[]> {
    // Keep admin view org-scoped when org is known.
    const items = await this.leaveRepo.listAllLeaveTypes();
    if (organizationId === undefined) return items;
    return items.filter((i) => i.organizationId === organizationId || i.organizationId === null);
  }

  async createLeaveType(input: {
    code: string;
    label: string;
    isActive: boolean;
    isSystem: boolean;
    organizationId?: number | null;
  }): Promise<LeaveTypeItem> {
    return this.leaveRepo.createLeaveType(input);
  }

  async updateLeaveType(leaveTypeId: number, input: {
    label?: string;
    isActive?: boolean;
    isSystem?: boolean;
  }): Promise<LeaveTypeItem> {
    return this.leaveRepo.updateLeaveType(leaveTypeId, input);
  }

  async deleteLeaveType(leaveTypeId: number): Promise<void> {
    return this.leaveRepo.deleteLeaveType(leaveTypeId);
  }

  async listUserRequests(input: {
    userId: number;
    organizationId: number | null;
    month?: string;
    status?: LeaveStatus;
    search?: string;
    startDate?: string;
    endDate?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<LeaveRequestItem>> {
    return this.leaveRepo.listRequests({
      userId: input.userId,
      organizationId: input.organizationId,
      month: input.month,
      status: input.status,
      search: input.search,
      startDate: input.startDate,
      endDate: input.endDate,
      page: input.page,
      pageSize: input.pageSize,
    });
  }

  async listTeamRequests(input: {
    teamIds: number[];
    organizationId: number | null;
    matricule?: string;
    month?: string;
    status?: LeaveStatus;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<LeaveRequestItem>> {
    if (input.teamIds.length === 0) {
      return { items: [], total: 0, page: input.page, pageSize: input.pageSize, totalPages: 1 };
    }
    return this.leaveRepo.listRequests({
      teamIds: input.teamIds,
      organizationId: input.organizationId,
      matricule: input.matricule,
      month: input.month,
      status: input.status,
      role: 'agent',
      page: input.page,
      pageSize: input.pageSize,
    });
  }

  async listManagedTeams(manager: UserProfile): Promise<TeamItem[]> {
    return this.adminRepo.listManagedTeams(manager.id, manager.teamId);
  }

  async getManagerDashboardSummary(manager: UserProfile): Promise<ManagerDashboardSummary> {
    const teams = await this.listManagedTeams(manager);
    const teamIds = teams.map((team) => team.id);
    const [agentStats, requestsByStatus] = await Promise.all([
      this.balanceRepo.getTeamAgentBalanceStats(teamIds),
      this.leaveRepo.countRequestsByStatusForTeams(teamIds),
    ]);

    return {
      teams,
      ...agentStats,
      requestsByStatus,
    };
  }

  async listAllRequests(input: {
    matricule?: string;
    month?: string;
    status?: LeaveStatus;
    role?: 'agent' | 'manager' | 'hr' | 'admin' | 'superadmin';
    organizationId?: number | null;
    page: number;
    pageSize: number;
  }): Promise<PaginatedResult<LeaveRequestItem>> {
    return this.leaveRepo.listRequests(input);
  }

  async exportAllRequestsCsv(input: {
    matricule?: string;
    month?: string;
    status?: LeaveStatus;
    role?: 'agent' | 'manager' | 'hr' | 'admin' | 'superadmin';
    organizationId?: number | null;
  }): Promise<string> {
    const sanitizeCsvCell = (raw: string | number | null | undefined): string => {
      const text = raw === null || raw === undefined ? '' : String(raw);
      const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };

    const rows: LeaveRequestItem[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const batch = await this.leaveRepo.listRequests({
        ...input,
        page,
        pageSize: 100,
      });
      rows.push(...batch.items);
      totalPages = batch.totalPages;
      page += 1;
    } while (page <= totalPages && page <= 50);

    const header = [
      'ID',
      'Matricule',
      'Agent',
      'Equipe',
      'Type',
      'Debut',
      'Fin',
      'DemiJournee',
      'JoursOuvres',
      'Statut',
      'Motif',
      'CommentaireDecision',
      'DateCreationUTC',
    ].join(';');

    const lines = rows.map((row) =>
      [
        row.id,
        row.matricule,
        row.agentName,
        row.teamName ?? '',
        row.leaveTypeLabel,
        row.startDate,
        row.endDate,
        row.halfDay,
        row.workingDays,
        row.status,
        row.reason,
        row.decisionComment ?? '',
        row.createdAtUtc,
      ]
        .map(sanitizeCsvCell)
        .join(';'),
    );

    return `\uFEFF${[header, ...lines].join('\r\n')}`;
  }

  async createRequest(
    actor: UserProfile,
    input: {
      leaveTypeId: number;
      startDate: string;
      endDate: string;
      halfDay: HalfDayOption;
      reason: string;
    },
    files?: Express.Multer.File[],
  ): Promise<LeaveRequestItem> {
    const messages = getMessages('fr');
    const leaveType = await this.leaveRepo.findLeaveTypeById(input.leaveTypeId);
    if (!leaveType) {
      throw new ValidationError('Type de congé invalide.');
    }
    if (!REQUESTABLE_LEAVE_TYPE_CODES.has(leaveType.code)) {
      throw new ValidationError('Seuls les types Congé payé, Permission exceptionnelle et Permission maladie sont autorisés.');
    }

    const holidayDates = await this.adminRepo.listHolidayDates(actor.organizationId ?? undefined);
    const workingDays = calculateWorkingDays({
      startDate: input.startDate,
      endDate: input.endDate,
      halfDay: input.halfDay,
      holidayDates,
    });

    if (workingDays <= 0) {
      throw new ValidationError(messages.leaveRequests.zeroWorkingDaysError);
    }

    const minimumStartDate = getNextWorkingDay(
      getCurrentIsoDateInTimeZone(actor.timeZone),
      holidayDates,
    );
    if (!minimumStartDate || input.startDate < minimumStartDate) {
      throw new ValidationError('La date de début doit être au moins le jour ouvré suivant (délai de préavis d\'un jour).');
    }

    // Durée maximale par demande : 30 jours ouvrés.
    if (workingDays > 30) {
      throw new ValidationError(`La durée maximale d'une demande est de 30 jours ouvrés.`);
    }

    const activeRequests = await this.leaveRepo.listActiveRequestsForUser(actor.id);
    const hasOverlap = activeRequests.some((req) =>
      datesOverlap(input.startDate, input.endDate, req.startDate, req.endDate),
    );
    if (hasOverlap) {
      throw new ConflictError('Cette demande chevauche une autre demande active sur la même période.');
    }

    const availableDays = await this.balanceRepo.getBalanceForUser(actor.id);
    if (availableDays < workingDays) {
      throw new ValidationError(
        formatMessage(messages.leaveRequests.insufficientBalanceError, {
          available: availableDays,
          requested: workingDays,
        }),
      );
    }

    const nowUtc = new Date().toISOString();
    const uploadDir = path.resolve(process.cwd(), 'uploads', 'leave-attachments');
    fs.mkdirSync(uploadDir, { recursive: true });

    const requestId = await runInTransaction(this.db, async () => {
      const id = await this.leaveRepo.create({
        userId: actor.id,
        organizationId: actor.organizationId ?? null,
        leaveTypeId: input.leaveTypeId,
        startDate: input.startDate,
        endDate: input.endDate,
        halfDay: input.halfDay,
        workingDays,
        reason: input.reason,
        createdAtUtc: nowUtc,
      });

      // Enregistre les pièces jointes
      if (files && files.length > 0) {
        const insertAttachment = this.db.prepare(`
          INSERT INTO leave_request_attachments
          (leave_request_id, original_name, stored_name, mime_type, size_bytes, storage_path, created_at_utc)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        for (const f of files) {
          await insertAttachment.run([
            id,
            f.originalname,
            f.filename,
            f.mimetype,
            f.size,
            f.path,
            nowUtc,
          ]);
        }
      }

      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'leave_request_created',
        targetType: 'leave_request',
        targetId: String(id),
        details: `Demande ${leaveType.code} du ${input.startDate} au ${input.endDate} (${workingDays} j).`,
        createdAtUtc: nowUtc,
      });

      return id;
    });

    const created = await this.leaveRepo.findById(requestId);
    if (!created) {
      throw new NotFoundError('Demande créée introuvable.');
    }
    return created;
  }

  async updateRequest(
    actor: UserProfile,
    requestId: number,
    input: {
      leaveTypeId?: number;
      startDate?: string;
      endDate?: string;
      halfDay?: HalfDayOption;
      reason?: string;
    },
  ): Promise<LeaveRequestItem> {
    const messages = getMessages('fr');
    const existing = await this.leaveRepo.findById(requestId);
    if (!existing) {
      throw new NotFoundError('Demande introuvable.');
    }

    if (existing.userId !== actor.id) {
      throw new ForbiddenError('Vous ne pouvez modifier que vos propres demandes.');
    }

    if (existing.status !== 'pending') {
      throw new ConflictError('Seule une demande en attente peut être modifiée.');
    }

    const startDate = input.startDate ?? existing.startDate;
    const endDate = input.endDate ?? existing.endDate;
    const halfDay = input.halfDay ?? existing.halfDay;
    const reason = input.reason ?? existing.reason;
    const leaveTypeId = input.leaveTypeId ?? existing.leaveTypeId;

    const leaveType = await this.leaveRepo.findLeaveTypeById(leaveTypeId);
    if (!leaveType) {
      throw new ValidationError('Type de congé invalide.');
    }

    const holidayDates = await this.adminRepo.listHolidayDates(actor.organizationId ?? undefined);
    const workingDays = calculateWorkingDays({
      startDate,
      endDate,
      halfDay,
      holidayDates,
    });

    if (workingDays <= 0) {
      throw new ValidationError(messages.leaveRequests.zeroWorkingDaysError);
    }

    // Délai de préavis : la date de début doit être au moins 1 jour ouvré dans le futur.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().slice(0, 10);
    if (startDate < tomorrowStr) {
      throw new ValidationError('La date de début doit être au moins le jour ouvré suivant (délai de préavis d\'un jour).');
    }

    // Durée maximale par demande : 30 jours ouvrés.
    if (workingDays > 30) {
      throw new ValidationError(`La durée maximale d'une demande est de 30 jours ouvrés.`);
    }

    const activeRequests = await this.leaveRepo.listActiveRequestsForUser(actor.id);
    const hasOverlap = activeRequests.some((req) =>
      req.id !== requestId && datesOverlap(startDate, endDate, req.startDate, req.endDate),
    );
    if (hasOverlap) {
      throw new ConflictError('Cette demande chevauche une autre demande active sur la même période.');
    }

    const availableDays = await this.balanceRepo.getBalanceForUser(actor.id);
    if (availableDays < workingDays) {
      throw new ValidationError(
        formatMessage(messages.leaveRequests.insufficientBalanceError, {
          available: availableDays,
          requested: workingDays,
        }),
      );
    }

    const nowUtc = new Date().toISOString();

    await this.leaveRepo.updateStatus({
      requestId: existing.id,
      status: existing.status,
      decisionComment: existing.decisionComment,
      decidedByUserId: existing.decidedByMatricule ? null : null,
      decidedAtUtc: existing.decidedAtUtc,
      updatedAtUtc: nowUtc,
    });

    await this.db
      .prepare(`
        UPDATE leave_requests
        SET leave_type_id = ?,
            start_date = ?,
            end_date = ?,
            half_day = ?,
            working_days = ?,
            reason = ?,
            updated_at_utc = ?
        WHERE id = ?
      `)
      .run([leaveTypeId, startDate, endDate, halfDay, workingDays, reason, nowUtc, requestId]);

    await this.adminRepo.insertAuditLog({
      actorUserId: actor.id,
      actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
      action: 'leave_request_updated',
      targetType: 'leave_request',
      targetId: String(requestId),
      details: `Modification demande ${leaveType.code} du ${startDate} au ${endDate} (${workingDays} j).`,
      createdAtUtc: nowUtc,
    });

    const updated = await this.leaveRepo.findById(requestId);
    if (!updated) {
      throw new NotFoundError('Demande introuvable après mise à jour.');
    }
    return updated;
  }

  async cancelRequest(
    actor: UserProfile,
    requestId: number,
  ): Promise<{ request: LeaveRequestItem; refunded: boolean }> {
    const existing = await this.leaveRepo.findById(requestId);
    if (!existing) {
      throw new NotFoundError('Demande introuvable.');
    }

    if (existing.userId !== actor.id) {
      throw new ForbiddenError('Vous ne pouvez annuler que vos propres demandes.');
    }

    if (existing.status !== 'pending' && existing.status !== 'approved') {
      throw new ConflictError('Seule une demande en attente ou validée peut être annulée.');
    }

    const wasApproved = existing.status === 'approved';
    const nowUtc = new Date().toISOString();

    await runInTransaction(this.db, async () => {
      await this.leaveRepo.updateStatus({
        requestId: existing.id,
        status: 'cancelled',
        decisionComment: existing.decisionComment,
        decidedByUserId: existing.decidedByMatricule ? null : null,
        decidedAtUtc: existing.decidedAtUtc,
        updatedAtUtc: nowUtc,
      });

      if (wasApproved) {
        const currentBalance = await this.balanceRepo.getBalanceForUser(existing.userId);
        const restoredBalance = Number((currentBalance + existing.workingDays).toFixed(2));
        await this.balanceRepo.setBalanceForUser(existing.userId, restoredBalance, nowUtc);

        // Recrédite aussi le solde par type de congé
        const ltbRow = (await this.db
          .prepare('SELECT available_days AS availableDays FROM leave_type_balances WHERE user_id = ? AND leave_type_id = ?')
          .get([existing.userId, existing.leaveTypeId])) as { availableDays: number } | undefined;
        const currentLtb = ltbRow ? Number(ltbRow.availableDays) : 0;
        const newLtb = Number((currentLtb + existing.workingDays).toFixed(2));
        await this.balanceRepo.setBalanceByLeaveTypeForUser(existing.userId, existing.leaveTypeId, newLtb, nowUtc);

        await this.balanceRepo.insertTransaction({
          userId: existing.userId,
          leaveRequestId: existing.id,
          transactionType: 'request_cancellation',
          daysDelta: existing.workingDays,
          balanceAfter: restoredBalance,
          periodKey: null,
          description: `Recrédit suite à annulation (#${existing.id})`,
          createdByUserId: actor.id,
          createdAtUtc: nowUtc,
        });
      }

      await this.adminRepo.insertAuditLog({
        actorUserId: actor.id,
        actorMatricule: actor.matricule,
      organizationId: actor.organizationId ?? null,
        action: 'leave_request_cancelled',
        targetType: 'leave_request',
        targetId: String(existing.id),
        details: wasApproved
          ? `Annulation avec recrédit de ${existing.workingDays} jour(s).`
          : 'Annulation d\'une demande en attente.',
        createdAtUtc: nowUtc,
      });
    });

    const updated = await this.leaveRepo.findById(requestId);
    if (!updated) {
      throw new NotFoundError('Demande introuvable après mise à jour.');
    }
    return { request: updated, refunded: wasApproved };
  }

  async processDecision(
    manager: UserProfile,
    requestId: number,
    decision: 'approve' | 'reject',
    comment: string,
  ): Promise<LeaveRequestItem> {
    const existing = await this.leaveRepo.findById(requestId);
    if (!existing) {
      throw new NotFoundError('Demande introuvable.');
    }

    if (existing.userId === manager.id) {
      throw new ForbiddenError('Un manager ne peut pas valider ou refuser sa propre demande.');
    }

    const managedTeams = await this.listManagedTeams(manager);
    if (
      existing.teamId === null ||
      !managedTeams.some((team) => team.id === existing.teamId)
    ) {
      throw new ForbiddenError('Vous ne pouvez traiter que les demandes des agents de votre équipe.');
    }

    if (existing.status !== 'pending') {
      throw new ConflictError('Cette demande a déjà été traitée.');
    }

    const trimmedComment = comment.trim();
    if (decision === 'reject' && trimmedComment.length < 2) {
      throw new ValidationError('Un commentaire est obligatoire pour motiver un refus.');
    }

    const requester = await this.authRepo.findUserById(existing.userId);
    if (!requester) {
      throw new NotFoundError('Agent demandeur introuvable.');
    }

    const nowUtc = new Date().toISOString();
    const nextStatus = decision === 'approve' ? 'approved' : 'rejected';

    const remainingBalance = await runInTransaction(this.db, async () => {
      let balanceAfter = await this.balanceRepo.getBalanceForUserForUpdate(existing.userId);

      if (decision === 'approve') {
        if (balanceAfter < existing.workingDays) {
          throw new ValidationError(
            `Solde insuffisant pour valider : solde actuel ${balanceAfter} j, demandé ${existing.workingDays} j.`,
          );
        }
        balanceAfter = Number((balanceAfter - existing.workingDays).toFixed(2));
        await this.balanceRepo.setBalanceForUser(existing.userId, balanceAfter, nowUtc);

        // Déduit aussi du solde par type de congé
        const ltbRow = (await this.db
          .prepare('SELECT available_days AS availableDays FROM leave_type_balances WHERE user_id = ? AND leave_type_id = ?')
          .get([existing.userId, existing.leaveTypeId])) as { availableDays: number } | undefined;
        const currentLtb = ltbRow ? Number(ltbRow.availableDays) : 0;
        const newLtb = Number((currentLtb - existing.workingDays).toFixed(2));
        await this.balanceRepo.setBalanceByLeaveTypeForUser(existing.userId, existing.leaveTypeId, newLtb, nowUtc);

        await this.balanceRepo.insertTransaction({
          userId: existing.userId,
          leaveRequestId: existing.id,
          transactionType: 'request_consumption',
          daysDelta: -existing.workingDays,
          balanceAfter,
          periodKey: null,
          description: `Décompte congé validé (#${existing.id})`,
          createdByUserId: manager.id,
          createdAtUtc: nowUtc,
        });
      }

      const updatedCount = await this.leaveRepo.updateStatusIfPending({
        requestId: existing.id,
        status: nextStatus,
        decisionComment: trimmedComment.length > 0 ? trimmedComment : null,
        decidedByUserId: manager.id,
        decidedAtUtc: nowUtc,
        updatedAtUtc: nowUtc,
      });
      if (updatedCount !== 1) {
        throw new ConflictError('Cette demande a déjà été traitée.');
      }

      await this.adminRepo.insertAuditLog({
        actorUserId: manager.id,
        actorMatricule: manager.matricule,
        action: decision === 'approve' ? 'leave_request_approved' : 'leave_request_rejected',
        targetType: 'leave_request',
        targetId: String(existing.id),
        details: `${nextStatus} pour ${existing.matricule} (${existing.workingDays} j).`,
        createdAtUtc: nowUtc,
      });

      await this.notificationService.enqueueDecisionEmail({
        recipientEmail: requester.email,
        recipientMatricule: requester.matricule,
        agentName: existing.agentName,
        leaveRequestId: existing.id,
        decision,
        leaveTypeLabel: existing.leaveTypeLabel,
        startDate: existing.startDate,
        endDate: existing.endDate,
        workingDays: existing.workingDays,
        remainingBalance: balanceAfter,
        comment: trimmedComment.length > 0 ? trimmedComment : null,
      });

      return balanceAfter;
    });

    await this.notificationService.processQueue();

    const updated = await this.leaveRepo.findById(requestId);
    if (!updated) {
      throw new NotFoundError('Demande introuvable après traitement.');
    }
    void remainingBalance;
    return updated;
  }

  async exportUserRequestsCsv(input: {
    userId: number;
    month?: string;
    status?: LeaveStatus;
    search?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<string> {
    const sanitizeCsvCell = (raw: string | number | null | undefined): string => {
      const text = raw === null || raw === undefined ? '' : String(raw);
      const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };

    const rows: LeaveRequestItem[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const batch = await this.leaveRepo.listRequests({
        userId: input.userId,
        month: input.month,
        status: input.status,
        search: input.search,
        startDate: input.startDate,
        endDate: input.endDate,
        page,
        pageSize: 100,
      });
      rows.push(...batch.items);
      totalPages = batch.totalPages;
      page += 1;
    } while (page <= totalPages && page <= 50);

    const header = [
      'ID',
      'Matricule',
      'Agent',
      'Type',
      'Date debut',
      'Date fin',
      'Demi journee',
      'Jours ouvres',
      'Statut',
      'Motif',
      'Date creation UTC',
    ].join(';');

    const lines = rows.map((row) =>
      [
        row.id,
        row.matricule,
        row.agentName,
        row.leaveTypeLabel,
        row.startDate,
        row.endDate,
        row.halfDay,
        row.workingDays,
        row.status,
        row.reason,
        row.createdAtUtc,
      ]
        .map(sanitizeCsvCell)
        .join(';'),
    );

    return `\uFEFF${[header, ...lines].join('\r\n')}`;
  }
}
