import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import XLSX from 'xlsx';
import { createLeaveRequestSchema, updateLeaveRequestSchema } from '../../shared/schemas';
import type { LeaveStatus } from '../../shared/types';
import type { AuthenticatedRequest } from '../middleware/auth-middleware';
import type { LeaveRequestService } from '../services/leave-request-service';
import { ValidationError } from '../shared/errors';
import { parsePaginationParams } from './balance-routes';
import {
  validateUploadedFile,
  sanitizeStoredName,
  isSafeFileExtension,
} from '../utils/file-validation';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo

const uploadDir = path.resolve(process.cwd(), 'uploads', 'leave-attachments');

const storage = multer.diskStorage({
  destination: async (_req, _file, cb) => {
    await fs.mkdir(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    cb(null, sanitizeStoredName(file.originalname));
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!isSafeFileExtension(file.originalname)) {
      cb(new ValidationError(`Extension de fichier non autorisée : ${path.extname(file.originalname).toLowerCase()}. Seuls les fichiers .pdf sont acceptés.`));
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

  router.get('/types', requireAuth, async (req: AuthenticatedRequest, res) => {
    res.json({ items: await leaveRequestService.listLeaveTypes(req.user?.organizationId ?? undefined) });
  });

  const listMyRequests: RequestHandler = async (req, res, next) => {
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
        organizationId: (req as AuthenticatedRequest).user!.organizationId ?? null,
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
  };

  router.get('/mine', requireAuth, listMyRequests);

  // Alias historique : certains clients (anciens bundles) appellent encore
  // GET /leave-requests au lieu de /leave-requests/mine.
  router.get('/', requireAuth, listMyRequests);

  router.post(
    '/',
    requireAuth,
    upload.array('attachments', 10),
    async (req, res, next) => {
      try {
        const authenticatedReq = req as AuthenticatedRequest;
        const files = authenticatedReq.files as Express.Multer.File[] | undefined;

        // Valide le contenu réel de chaque fichier (magic bytes) après écriture disque.
        if (files && files.length > 0) {
          for (const f of files) {
            const buffer = await fs.readFile(f.path);
            validateUploadedFile({
              originalname: f.originalname,
              mimetype: f.mimetype,
              buffer,
              size: f.size,
              maxSize: MAX_FILE_SIZE,
            });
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
              await fs.unlink(f.path);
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

  router.get('/export/xlsx', requireAuth, async (req, res, next) => {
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

      // Convertit le CSV en XLSX.
      const lines = csv.split('\n');
      const header = lines[0].split(';').map((h) => h.replace(/^"|"$/g, ''));
      const data = lines.slice(1).filter((line) => line.trim().length > 0).map((line) => {
        const values = line.split(';').map((v) => v.replace(/^"|"$/g, ''));
        const row: Record<string, unknown> = {};
        header.forEach((h, i) => {
          row[h] = values[i] ?? '';
        });
        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Demandes');
      const xlsxBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="mes-demandes-conges.xlsx"');
      res.send(xlsxBuffer);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
