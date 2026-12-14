import { Router, type RequestHandler } from 'express';
import { getCurrentYearMonthUtc } from '../../shared/working-days';
import type { AuthenticatedRequest } from '../middleware/auth-middleware';
import type { CalendarService } from '../services/calendar-service';

export function createCalendarRouter(
  calendarService: CalendarService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const rawMonth = typeof req.query.month === 'string' ? req.query.month : getCurrentYearMonthUtc();
      const data = await calendarService.getMonthCalendar(req.user!, rawMonth);
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
