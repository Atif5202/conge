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

      const result = await leaveRequestService.listTeamRequests({
        teamId: req.user!.teamId,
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
      if (req.user!.teamId === null) {
        res.json({ items: [], total: 0, page, pageSize, totalPages: 1 });
        return;
      }
      const result = await balanceService.listTeamBalances({
        teamId: req.user!.teamId,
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
      if (req.user!.teamId === null) {
        res.json({ items: [], total: 0, page, pageSize, totalPages: 1 });
        return;
      }
      const result = await balanceService.listTeamTransactions({
        teamId: req.user!.teamId,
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
