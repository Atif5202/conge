import { Router, type RequestHandler } from 'express';
import { processApprovalSchema } from '../../shared/schemas';
import type { LeaveStatus } from '../../shared/types';
import { requireRole, type AuthenticatedRequest } from '../middleware/auth-middleware';
import type { BalanceService } from '../services/balance-service';
import type { LeaveRequestService } from '../services/leave-request-service';
import { ValidationError } from '../shared/errors';
import { parsePaginationParams } from './balance-routes';

export function createApprovalRouter(
  leaveRequestService: LeaveRequestService,
  balanceService: BalanceService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  const managerOnly = requireRole('manager');

  router.get('/summary', requireAuth, managerOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await leaveRequestService.getManagerDashboardSummary(req.user!));
    } catch (error) {
      next(error);
    }
  });

  router.get('/teams', requireAuth, managerOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ items: await leaveRequestService.listManagedTeams(req.user!) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/requests', requireAuth, managerOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus === 'pending' ||
        rawStatus === 'approved' ||
        rawStatus === 'rejected' ||
        rawStatus === 'cancelled'
          ? (rawStatus as LeaveStatus)
          : undefined;

      const managedTeams = await leaveRequestService.listManagedTeams(req.user!);
      const result = await leaveRequestService.listTeamRequests({
        teamIds: managedTeams.map((team) => team.id),
        organizationId: req.user!.organizationId ?? null,
        matricule,
        month,
        status,
        page,
        pageSize,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/balances', requireAuth, managerOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      const managedTeams = await leaveRequestService.listManagedTeams(req.user!);
      const result = await balanceService.listTeamBalances({
        teamIds: managedTeams.map((team) => team.id),
        organizationId: req.user!.organizationId ?? null,
        matricule,
        page,
        pageSize,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/history', requireAuth, managerOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month, matricule } = parsePaginationParams(
        req.query as Record<string, unknown>,
      );
      const managedTeams = await leaveRequestService.listManagedTeams(req.user!);
      const result = await balanceService.listTeamTransactions({
        teamIds: managedTeams.map((team) => team.id),
        organizationId: req.user!.organizationId ?? null,
        includeUserId: req.user!.id,
        matricule,
        month,
        page,
        pageSize,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/requests/:id/decision', requireAuth, managerOnly, async (req: AuthenticatedRequest, res, next) => {
    try {
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        throw new ValidationError('Identifiant de demande invalide.');
      }
      const parsed = processApprovalSchema.parse(req.body);
      const updated = await leaveRequestService.processDecision(
        req.user!,
        requestId,
        parsed.decision,
        parsed.comment,
      );
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
