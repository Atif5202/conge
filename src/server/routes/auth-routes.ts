import { Router, type RequestHandler } from 'express';
import {
  bootstrapSchema,
  changePasswordSchema,
  loginSchema,
  resetConfirmSchema,
  resetRequestSchema,
} from '../../shared/schemas';
import type { AuthenticatedRequest } from '../middleware/auth-middleware';
import type { AuthService } from '../services/auth-service';
import type { NotificationService } from '../services/notification-service';
import { createRateLimiter } from '../shared/rate-limit';

export function createAuthRouter(
  authService: AuthService,
  requireAuth: RequestHandler,
  authRateLimiter: RequestHandler,
  notificationService: NotificationService,
): Router {
  const router = Router();
  const accountRateLimiter = createRateLimiter(60_000, 20, {
    keyGenerator: (req) => {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const rawMatricule =
        req.body && typeof req.body === 'object' && typeof (req.body as { matricule?: unknown }).matricule === 'string'
          ? (req.body as { matricule: string }).matricule.trim().toUpperCase().slice(0, 32)
          : '';
      return rawMatricule ? `${ip}:${rawMatricule}` : ip;
    },
  });

  router.get('/bootstrap-status', async (_req, res) => {
    res.json(await authService.getBootstrapStatus());
  });

  router.post('/bootstrap', authRateLimiter, async (req, res, next) => {
    try {
      const parsed = bootstrapSchema.parse(req.body);
      const result = await authService.bootstrapAdministrator(parsed);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', authRateLimiter, accountRateLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const session = await authService.login(parsed.matricule, parsed.password);
      res.status(200).json(session);
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (req.authToken) {
      await authService.logout(req.authToken);
    }
    res.status(204).send();
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const profile = await authService.getProfileWithBalance(req.user!.id);
      res.json(profile);
    } catch (error) {
      next(error);
    }
  });

  router.post('/change-password', requireAuth, accountRateLimiter, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = changePasswordSchema.parse(req.body);
      await authService.changePassword(
        req.user!.id,
        req.authToken ?? '',
        parsed.currentPassword,
        parsed.newPassword,
      );
      res.json({ updated: true });
    } catch (error) {
      next(error);
    }
  });

  router.post('/password-reset/request', authRateLimiter, accountRateLimiter, async (req, res, next) => {
    try {
      const parsed = resetRequestSchema.parse(req.body);
      const result = await authService.requestPasswordReset(parsed.matricule);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/password-reset/confirm', authRateLimiter, accountRateLimiter, async (req, res, next) => {
    try {
      const parsed = resetConfirmSchema.parse(req.body);
      await authService.confirmPasswordReset(parsed.matricule, parsed.token, parsed.newPassword);
      res.json({ updated: true });
    } catch (error) {
      next(error);
    }
  });

  router.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { page = 1, pageSize = 20 } = req.query;
      const matricule = req.user!.matricule;
      const result = await notificationService.listUserNotifications(
        matricule,
        Number(page),
        Number(pageSize),
      );
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const notificationId = Number(req.params.id);
      const matricule = req.user!.matricule;
      await notificationService.markNotificationRead(matricule, notificationId);
      res.json({ updated: true });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matricule = req.user!.matricule;
      await notificationService.markAllNotificationsRead(matricule);
      res.json({ updated: true });
    } catch (error) {
      next(error);
    }
  });

  router.get('/notifications/unread-count', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matricule = req.user!.matricule;
      const count = await notificationService.countUnreadNotifications(matricule);
      res.json({ count });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
