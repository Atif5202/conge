import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { createLeaveRequestSchema, updateLeaveRequestSchema } from '../../shared/schemas';
import type { LeaveStatus } from '../../shared/types';
import type { AuthenticatedRequest } from '../middleware/auth-middleware';
import type { LeaveRequestService } from '../services/leave-request-service';
import { ValidationError } from '../shared/errors';
import { parsePaginationParams } from './balance-routes';

const ACCEPTED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const uploadDir = path.resolve(process.cwd(), 'uploads', 'leave-attachments');
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!ACCEPTED_MIME_TYPES.includes(file.mimetype)) {
      cb(new ValidationError('Type de fichier non autorisé. Seuls JPEG, PNG, WebP et PDF sont acceptés.'));
      return;
    }
    cb(null, true);
  },
});

export function createLeaveRequestRouter(
  leaveRequestService: LeaveRequestService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.get('/types', requireAuth, async (_req, res) => {
    res.json({ items: await leaveRequestService.listLeaveTypes() });
  });

  router.get('/mine', requireAuth, async (req, res, next) => {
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
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const startDate =
        typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
          ? req.query.startDate
          : undefined;
      const endDate =
        typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
          ? req.query.endDate
          : undefined;

      const result = await leaveRequestService.listUserRequests({
        userId: (req as AuthenticatedRequest).user!.id,
        month,
        status,
        search,
        startDate,
        endDate,
        page,
        pageSize,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAuth,
    upload.array('attachments', 10),
    async (req, res, next) => {
      try {
        const authenticatedReq = req as AuthenticatedRequest;
        const files = authenticatedReq.files as Express.Multer.File[] | undefined;
        if (files && files.length > 0) {
          const oversized = files.filter((f) => f.size > MAX_FILE_SIZE);
          if (oversized.length > 0) {
            throw new ValidationError(
              'Un ou plusieurs fichiers dépassent 10 Mo.',
            );
          }
        }

        const parsed = createLeaveRequestSchema.parse({
          leaveTypeId: Number(authenticatedReq.body.leaveTypeId),
          startDate: authenticatedReq.body.startDate,
          endDate: authenticatedReq.body.endDate,
          halfDay: authenticatedReq.body.halfDay,
          reason: authenticatedReq.body.reason,
        });

        const created = await leaveRequestService.createRequest(
          authenticatedReq.user!,
          parsed,
          files,
        );
        res.status(201).json(created);
      } catch (error) {
        // Nettoie les fichiers uploadés en cas d'erreur de validation/schema
        const files = (req as AuthenticatedRequest).files as Express.Multer.File[] | undefined;
        if (files) {
          for (const f of files) {
            try {
              fs.unlinkSync(f.path);
            } catch {
              // Ignore cleanup errors
            }
          }
        }
        next(error);
      }
    },
  );

  router.patch('/:id', requireAuth, async (req, res, next) => {
    try {
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        throw new ValidationError('Identifiant de demande invalide.');
      }
      const parsed = updateLeaveRequestSchema.parse(req.body);
      const updated = await leaveRequestService.updateRequest(
        (req as AuthenticatedRequest).user!,
        requestId,
        parsed,
      );
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/cancel', requireAuth, async (req, res, next) => {
    try {
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        throw new ValidationError('Identifiant de demande invalide.');
      }
      const result = await leaveRequestService.cancelRequest((req as AuthenticatedRequest).user!, requestId);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/export', requireAuth, async (req, res, next) => {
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
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const startDate =
        typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
          ? req.query.startDate
          : undefined;
      const endDate =
        typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
          ? req.query.endDate
          : undefined;

      const csv = await leaveRequestService.exportUserRequestsCsv({
        userId: (req as AuthenticatedRequest).user!.id,
        month,
        status,
        search,
        startDate,
        endDate,
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="mes-demandes-conges.csv"');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
