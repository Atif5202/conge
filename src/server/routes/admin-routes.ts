import { Router, type RequestHandler } from 'express';
import {
  createHolidaySchema,
  createTeamSchema,
  createUserSchema,
  runAccrualSchema,
  updateConfigSchema,
  updateTeamSchema,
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
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  const hrOrAdmin = requireRole('hr', 'admin', 'superadmin');

  router.get('/balances', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await balanceService.listAllBalances({ matricule, page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/requests', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await leaveRequestService.listAllRequests({ matricule, month, page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/history', requireAuth, hrOrAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await balanceService.listAllTransactions({ matricule, month, page, pageSize }));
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
      const csv = await leaveRequestService.exportAllRequestsCsv({ matricule, month, status });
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
  const adminOnly = requireRole('admin', 'superadmin');

  router.get('/balances', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await balanceService.listAllBalances({ matricule, page, pageSize }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/requests', requireAuth, adminOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      res.json(await leaveRequestService.listAllRequests({ matricule, month, page, pageSize }));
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
      const csv = await leaveRequestService.exportAllRequestsCsv({ matricule, month, status });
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
      res.json(await adminService.listUsers({ matricule, page, pageSize }));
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

  router.get('/teams', requireAuth, adminOnly, async (_req, res) => {
    res.json({ items: await adminService.listTeams() });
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

  router.get('/holidays', requireAuth, async (req: AuthenticatedRequest, res) => {
    const month =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : undefined;
    res.json({ items: await adminService.listHolidays(month) });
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
      const { page, pageSize } = parsePaginationParams(req.query as Record<string, unknown>);
      res.json(await adminService.listAuditLogs(page, pageSize));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
