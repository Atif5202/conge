import { Router, type RequestHandler } from 'express';
import {
  approvalWorkflowConfigSchema,
  companySettingsSchema,
  createHolidaySchema,
  createEstablishmentSchema,
  createHrUserSchema,
  createLeaveTypeSchema,
  createTeamSchema,
  createUserSchema,
  importLegalHolidaysSchema,
  manualBalanceAdjustmentSchema,
  runAccrualSchema,
  updateConfigSchema,
  updateLeaveTypeSchema,
  updateTeamSchema,
  updateTeamMembersSchema,
  updateUserSchema,
} from '../../shared/schemas';
import type { LeaveStatus } from '../../shared/types';
import { getCurrentYearMonthUtc } from '../../shared/working-days';
import { requireRole, type AuthenticatedRequest } from '../middleware/auth-middleware';
import type { AdminService } from '../services/admin-service';
import type { BalanceService } from '../services/balance-service';
import type { LeaveRequestService } from '../services/leave-request-service';
import type { NotificationService } from '../services/notification-service';
import { ValidationError } from '../shared/errors';
import { parsePaginationParams } from './balance-routes';

export function createHrRouter(
  balanceService: BalanceService,
  leaveRequestService: LeaveRequestService,
  adminService: AdminService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  const hrOrAdmin = requireRole('hr', 'admin');

  /* ---------- Création d'agents par le RH ---------- */
  router.post('/users', requireAuth, requireRole('hr'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createHrUserSchema.parse(req.body);
      const created = await adminService.createUserByHr(req.user!, {
        matricule: parsed.matricule,
        firstName: parsed.firstName,
        lastName: parsed.lastName,
        email: parsed.email,
        teamId: parsed.teamId,
        timeZone: parsed.timeZone,
        initialPassword: parsed.initialPassword,
      });
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Équipes gérées (pour l'affectation d'agents) ---------- */
  router.get('/teams', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ items: await adminService.listTeams(req.user!.organizationId ?? undefined) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/balances', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await balanceService.listAllBalances({ matricule, organizationId: req.user!.organizationId ?? null, role: 'agent', page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/requests', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await leaveRequestService.listAllRequests({ matricule, month, role: 'agent', organizationId: req.user!.organizationId ?? null, page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/history', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await balanceService.listAllTransactions({ matricule, month, organizationId: req.user!.organizationId ?? null, role: 'agent', page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/requests/export', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { month, matricule } = parsePaginationParams(req.query as Record<string, unknown>);
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus === 'pending' ||
        rawStatus === 'approved' ||
        rawStatus === 'rejected' ||
        rawStatus === 'cancelled'
          ? (rawStatus as LeaveStatus)
          : undefined;
      const csv = await leaveRequestService.exportAllRequestsCsv({ matricule, month, status, role: 'agent', organizationId: req.user!.organizationId ?? null });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="conges-export.csv"');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createAdminRouter(
  adminService: AdminService,
  balanceService: BalanceService,
  leaveRequestService: LeaveRequestService,
  notificationService: NotificationService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  const adminOnly = requireRole('admin');

  router.get('/dashboard-summary', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await adminService.getDashboardSummary(req.user!.organizationId ?? undefined));
    } catch (error) {
      next(error);
    }
  });

  router.get('/balances', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await balanceService.listAllBalances({ matricule, organizationId: req.user!.organizationId ?? null, page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/requests', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await leaveRequestService.listAllRequests({ matricule, month, organizationId: req.user!.organizationId ?? null, page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/requests/export', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { month, matricule } = parsePaginationParams(req.query as Record<string, unknown>);
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus === 'pending' ||
        rawStatus === 'approved' ||
        rawStatus === 'rejected' ||
        rawStatus === 'cancelled'
          ? (rawStatus as LeaveStatus)
          : undefined;
      const csv = await leaveRequestService.exportAllRequestsCsv({ matricule, month, status, organizationId: req.user!.organizationId ?? null });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="conges-admin-export.csv"');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  router.get('/users', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await adminService.listUsers({ matricule, organizationId: req.user!.organizationId ?? undefined, page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.post('/users', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createUserSchema.parse(req.body);
      const created = await adminService.createUser(req.user!, parsed);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/users/:id', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const targetUserId = Number(req.params.id);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        throw new ValidationError('Identifiant utilisateur invalide.');
      }
      const parsed = updateUserSchema.parse(req.body);
      const updated = await adminService.updateUser(req.user!, targetUserId, parsed);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.post('/users/:id/reset-password', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const targetUserId = Number(req.params.id);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        throw new ValidationError('Identifiant utilisateur invalide.');
      }
      const { newPassword } = req.body;
      if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
        throw new ValidationError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      }
      const updated = await adminService.resetUserPassword(req.user!, targetUserId, newPassword);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.get('/teams', requireAuth, adminOnly, async (req: AuthenticatedRequest, res) => {
    res.json({ items: await adminService.listTeams(req.user!.organizationId ?? undefined) });
  });

  router.post('/teams', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createTeamSchema.parse(req.body);
      const teams = await adminService.createTeam(req.user!, parsed.name, parsed.managerUserId);
      res.status(201).json({ items: teams });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/teams/:id', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const teamId = Number(req.params.id);
      if (!Number.isInteger(teamId) || teamId <= 0) {
        throw new ValidationError('Identifiant d\'équipe invalide.');
      }
      const parsed = updateTeamSchema.parse(req.body);
      const teams = await adminService.updateTeam(req.user!, teamId, parsed);
      res.json({ items: teams });
    } catch (error) {
      next(error);
    }
  });

  router.put('/teams/:id/members', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const teamId = Number(req.params.id);
      if (!Number.isInteger(teamId) || teamId <= 0) {
        throw new ValidationError('Identifiant d\'équipe invalide.');
      }
      const parsed = updateTeamMembersSchema.parse(req.body);
      await adminService.updateTeamMembers(req.user!, teamId, parsed.agentUserIds);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.delete('/teams/:id', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const teamId = Number(req.params.id);
      if (!Number.isInteger(teamId) || teamId <= 0) {
        throw new ValidationError('Identifiant d\'équipe invalide.');
      }
      await adminService.deleteTeam(req.user!, teamId);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.get('/holidays', requireAuth, async (req: AuthenticatedRequest, res) => {
    const month =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : undefined;
    res.json({ items: await adminService.listHolidays(month, req.user?.organizationId ?? undefined) });
  });

  router.post('/holidays', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createHolidaySchema.parse(req.body);
      const created = await adminService.createHoliday(req.user!, parsed.holidayDate, parsed.label);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  router.post('/holidays/import-legal', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = importLegalHolidaysSchema.parse(req.body ?? {});
      const result = await adminService.importLegalHolidays(
        req.user!,
        parsed.year,
        parsed.includeAlsaceMoselle,
      );
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/holidays/:id', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const holidayId = Number(req.params.id);
      if (!Number.isInteger(holidayId) || holidayId <= 0) {
        throw new ValidationError('Identifiant invalide.');
      }
      await adminService.deleteHoliday(req.user!, holidayId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.get('/config', requireAuth, adminOnly, async (_req, res) => {
    res.json(await adminService.getConfig());
  });

  router.patch('/config', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = updateConfigSchema.parse(req.body);
      const updated = await adminService.updateMonthlyAccrualRate(req.user!, parsed.monthlyAccrualDays);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.post('/accrual/run', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = runAccrualSchema.parse(req.body ?? {});
      const periodKey = parsed.periodKey ?? getCurrentYearMonthUtc();
      const result = await balanceService.runMonthlyAccrual(periodKey, {
        userId: req.user!.id,
        matricule: req.user!.matricule,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/notifications', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize } = parsePaginationParams(req.query as Record<string, unknown>);
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus === 'queued' || rawStatus === 'sent' || rawStatus === 'failed'
          ? rawStatus
          : undefined;
      res.json(await notificationService.listLogs(page, pageSize, status));
    } catch (error) {
      next(error);
    }
  });

  router.post('/notifications/retry', requireAuth, adminOnly, async (_req, res, next) => {
    try {
      const result = await notificationService.retryFailed();
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/audit-logs', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, matricule } = parsePaginationParams(req.query as Record<string, unknown>);
      res.json(await adminService.listAuditLogs(page, pageSize, req.user!.organizationId ?? undefined, matricule));
    } catch (error) {
      next(error);
    }
  });

  router.get('/audit-logs/export', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { matricule } = parsePaginationParams(req.query as Record<string, unknown>);
      const csv = await adminService.exportAuditLogsCsv(req.user!.organizationId ?? undefined, matricule);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="journal-audit.csv"');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  router.get('/company-settings', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await adminService.getCompanySettings(req.user!.organizationId ?? undefined));
    } catch (error) {
      next(error);
    }
  });

  router.patch('/company-settings', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = companySettingsSchema.parse(req.body);
      const updated = await adminService.updateCompanySettings(req.user!, parsed);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Leave Types ---------- */
  router.get('/leave-types', requireAuth, adminOnly, async (req: AuthenticatedRequest, res) => {
    res.json({ items: await leaveRequestService.listAllLeaveTypes(req.user?.organizationId ?? undefined) });
  });

  router.post('/leave-types', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createLeaveTypeSchema.parse(req.body);
      const created = await leaveRequestService.createLeaveType({
        ...parsed,
        organizationId: req.user!.organizationId ?? null,
      });
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/leave-types/:id', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const leaveTypeId = Number(req.params.id);
      if (!Number.isInteger(leaveTypeId) || leaveTypeId <= 0) {
        throw new ValidationError('Identifiant de type de congé invalide.');
      }
      const visible = await leaveRequestService.listAllLeaveTypes(req.user?.organizationId ?? undefined);
      if (!visible.some((t) => t.id === leaveTypeId)) {
        throw new ValidationError('Type de congé introuvable.');
      }
      const parsed = updateLeaveTypeSchema.parse(req.body);
      const updated = await leaveRequestService.updateLeaveType(leaveTypeId, parsed);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/leave-types/:id', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const leaveTypeId = Number(req.params.id);
      if (!Number.isInteger(leaveTypeId) || leaveTypeId <= 0) {
        throw new ValidationError('Identifiant de type de congé invalide.');
      }
      const visible = await leaveRequestService.listAllLeaveTypes(req.user?.organizationId ?? undefined);
      if (!visible.some((t) => t.id === leaveTypeId)) {
        throw new ValidationError('Type de congé introuvable.');
      }
      await leaveRequestService.deleteLeaveType(leaveTypeId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Manual Balance Adjustment ---------- */
  router.post('/balances/adjust', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = manualBalanceAdjustmentSchema.parse(req.body);
      const result = await balanceService.createManualAdjustment(req.user!, parsed);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/balances/adjustments', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize } = parsePaginationParams(req.query as Record<string, unknown>);
      const rawUserId = typeof req.query.userId === 'string' ? Number(req.query.userId) : undefined;
      const result = await balanceService.listManualAdjustments({
        userId: rawUserId,
        organizationId: req.user!.organizationId!,
        page,
        pageSize,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Approval Workflow Config ---------- */
  router.get('/workflow-config', requireAuth, adminOnly, async (_req, res) => {
    res.json(await adminService.getWorkflowConfig());
  });

  router.patch('/workflow-config', requireAuth, adminOnly, async (req, res, next) => {
    try {
      const parsed = approvalWorkflowConfigSchema.parse(req.body);
      const updated = await adminService.setWorkflowConfig((req as AuthenticatedRequest).user!, parsed.configKey, parsed.configValue);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Holiday Edit ---------- */
  router.patch('/holidays/:id', requireAuth, adminOnly, async (req, res, next) => {
    try {
      const holidayId = Number(req.params.id);
      if (!Number.isInteger(holidayId) || holidayId <= 0) {
        throw new ValidationError('Identifiant invalide.');
      }
      const parsed = createHolidaySchema.parse(req.body);
      const updated = await adminService.updateHoliday((req as AuthenticatedRequest).user!, holidayId, parsed.holidayDate, parsed.label);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createSuperAdminRouter(
  adminService: AdminService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  const superAdminOnly = requireRole('superadmin');

  router.get('/organizations', requireAuth, superAdminOnly, async (_req, res, next) => {
    try {
      res.json({ items: await adminService.listOrganizations() });
    } catch (error) {
      next(error);
    }
  });

  router.post('/organizations', requireAuth, superAdminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createEstablishmentSchema.parse(req.body);
      res.status(201).json(await adminService.createEstablishment(req.user!, parsed));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
