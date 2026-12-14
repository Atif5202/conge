import { Router, type RequestHandler } from 'express';
import { createLeaveRequestSchema } from '../../shared/schemas';
import type { LeaveStatus } from '../../shared/types';
import type { AuthenticatedRequest } from '../middleware/auth-middleware';
import type { LeaveRequestService } from '../services/leave-request-service';
import { ValidationError } from '../shared/errors';
import { parsePaginationParams } from './balance-routes';

export function createLeaveRequestRouter(
  leaveRequestService: LeaveRequestService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.get('/types', requireAuth, async (_req, res) => {
    res.json({ items: await leaveRequestService.listLeaveTypes() });
  });

  router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month } = parsePaginationParams(req.query as Record<string, unknown>);
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus === 'pending' ||
        rawStatus === 'approved' ||
        rawStatus === 'rejected' ||
        rawStatus === 'cancelled'
          ? (rawStatus as LeaveStatus)
          : undefined;

      const result = await leaveRequestService.listUserRequests({
        userId: req.user!.id,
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

  router.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createLeaveRequestSchema.parse(req.body);
      const created = await leaveRequestService.createRequest(req.user!, parsed);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        throw new ValidationError('Identifiant de demande invalide.');
      }
      const result = await leaveRequestService.cancelRequest(req.user!, requestId);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
