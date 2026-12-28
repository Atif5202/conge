import { Router, type RequestHandler } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth-middleware';
import type { BalanceService } from '../services/balance-service';

export function parsePaginationParams(query: Record<string, unknown>): {
  page: number;
  pageSize: number;
  month?: string;
  matricule?: string;
} {
  const rawPage = Number(query.page ?? 1);
  const rawSize = Number(query.pageSize ?? 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize =
    Number.isFinite(rawSize) && rawSize >= 1 && rawSize <= 100 ? Math.floor(rawSize) : 10;
  const month = typeof query.month === 'string' && /^\d{4}-\d{2}$/.test(query.month) ? query.month : undefined;
  const matricule =
    typeof query.matricule === 'string' && query.matricule.trim().length > 0
      ? query.matricule.trim()
      : undefined;

  return { page, pageSize, month, matricule };
}

export function createBalanceRouter(
  balanceService: BalanceService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page, pageSize, month } = parsePaginationParams(req.query as Record<string, unknown>);
      const overview = await balanceService.getUserBalanceOverview({
        userId: req.user!.id,
        organizationId: req.user!.organizationId,
        month,
        page,
        pageSize,
      });
      res.json(overview);
    } catch (error) {
      next(error);
    }
  });

  router.get('/me/by-type', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const balances = await balanceService.getBalanceByLeaveTypeForUser(
        req.user!.id,
        req.user!.organizationId,
      );
      res.json({ items: balances });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
