import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { Database } from './db/connection';
import type { AppEnvConfig } from './config/env';
import { createAuthMiddleware } from './middleware/auth-middleware';
import { createCsrfMiddleware } from './middleware/csrf-middleware';
import type { AuthenticatedRequest } from './middleware/auth-middleware';
import { createAdminRouter, createHrRouter, createSuperAdminRouter } from './routes/admin-routes';
import { createApprovalRouter } from './routes/approval-routes';
import { createAuthRouter } from './routes/auth-routes';
import { createBalanceRouter } from './routes/balance-routes';
import { createCalendarRouter } from './routes/calendar-routes';
import { createLeaveRequestRouter } from './routes/leave-request-routes';
import { AdminService } from './services/admin-service';
import { AuthService } from './services/auth-service';
import { BalanceService } from './services/balance-service';
import { CalendarService } from './services/calendar-service';
import { LeaveRequestService } from './services/leave-request-service';
import { NotificationService, type EmailTransport } from './services/notification-service';
import { errorHandlerMiddleware } from './shared/errors';
import { requestLoggerMiddleware } from './shared/logger';
import { buildOpenApiSpec } from './shared/openapi';
import { createRateLimiter } from './shared/rate-limit';
import { runMigrations, rollbackMigration } from './db/migrations';
import { seedDatabase } from './db/seed';

export interface AppContext {
  app: express.Express;
  authService: AuthService;
  balanceService: BalanceService;
  leaveRequestService: LeaveRequestService;
  notificationService: NotificationService;
  adminService: AdminService;
  calendarService: CalendarService;
  dbAvailable: boolean;
}

function isOriginAllowed(origin: string, req: Request, config: AppEnvConfig): boolean {
  if (config.corsOrigins.includes(origin)) {
    return true;
  }

  const host = req.get('host');
  if (host && (origin === `http://${host}` || origin === `https://${host}`)) {
    return true;
  }

  if (config.nodeEnv !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return true;
  }

  return false;
}

export function createApiApp(
  db: Database | undefined,
  config: AppEnvConfig,
  options?: { emailTransport?: EmailTransport; dbAvailable?: boolean },
): AppContext {
  const dbAvailable = options?.dbAvailable ?? false;
  const app = express();
  app.disable('x-powered-by');
  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '256kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (config.nodeEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use('/api', requestLoggerMiddleware);
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");

    const originHeader = req.headers.origin;
    if (originHeader) {
      if (!isOriginAllowed(originHeader, req, config)) {
        res.status(403).json({
          error: 'Origine cross-site non autorisée.',
          code: 'CORS_FORBIDDEN',
        });
        return;
      }
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, X-Request-Id, X-CSRF-Token',
      );
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Max-Age', '600');
      if (req.method === 'OPTIONS') {
        res.status(204).send();
        return;
      }
    }

    next();
  });

  // Middleware : si la base de données est indisponible, les routes API
  // retournent 503 (Service Unavailable) au lieu de planter. Le SPA reste
  // accessible via les fichiers statiques / Vite.
  app.use('/api', (_req, res, next) => {
    if (!dbAvailable) {
      res.status(503).json({
        error: 'Base de données indisponible. Veuillez réessayer plus tard.',
        code: 'DATABASE_UNAVAILABLE',
      });
      return;
    }
    next();
  });

  // db est garanti non-undefined ici car le middleware ci-dessus bloque
  // toutes les routes API quand dbAvailable est false.
  const dbForServices = db as Database;

  const notificationService = new NotificationService(dbForServices, config, options?.emailTransport);
  const authService = new AuthService(dbForServices, config, {
    emailSender: (payload) => notificationService.sendDirectEmail(payload),
  });
  const balanceService = new BalanceService(dbForServices, config);
  const leaveRequestService = new LeaveRequestService(dbForServices, notificationService);
  const adminService = new AdminService(dbForServices, config);
  const calendarService = new CalendarService(dbForServices);

  const requireAuth = createAuthMiddleware(authService);
  const apiRateLimiter = createRateLimiter(config.rateLimitWindowMs, config.rateLimitMax);
  const authRateLimiter = createRateLimiter(60_000, 30);

  app.use('/api', apiRateLimiter);

  app.get('/api/health', async (_req, res) => {
    try {
      const row = (await dbForServices.prepare('SELECT 1 AS ok').get()) as { ok: number } | undefined;
      if (!row || row.ok !== 1) {
        res.status(503).json({ status: 'degraded', db: 'error' });
        return;
      }
      res.json({
        status: 'ok',
        db: 'ok',
        uptimeSeconds: Math.floor(process.uptime()),
        timestampUtc: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({ status: 'degraded', db: 'error' });
    }
  });

  app.get('/api/openapi.json', (_req, res) => {
    res.json(buildOpenApiSpec());
  });

  // Informations publiques de l'entreprise (mentions légales, confidentialité, personnalisation).
  app.get('/api/public/company-settings', async (_req, res, next) => {
    try {
      const rows = await dbForServices.prepare(`
        SELECT s.company_name, s.legal_form, s.siret, s.address, s.phone, s.contact_email,
               s.privacy_contact_email, s.dpo_name, s.custom_domain, s.brand_color, s.logo_url,
               o.name AS organization_name
        FROM organization_settings s
        JOIN organizations o ON o.id = s.organization_id
        WHERE o.is_active = 1
        ORDER BY s.organization_id ASC
        LIMIT 1
      `).get();
      res.json({
        companyName: rows ? String(rows.company_name) : 'Gestion des Congés',
        legalForm: rows ? String(rows.legal_form ?? '') : '',
        siret: rows ? String(rows.siret ?? '') : '',
        address: rows ? String(rows.address ?? '') : '',
        phone: rows ? String(rows.phone ?? '') : '',
        contactEmail: rows ? String(rows.contact_email ?? '') : '',
        privacyContactEmail: rows ? String(rows.privacy_contact_email ?? '') : '',
        dpoName: rows ? String(rows.dpo_name ?? '') : '',
        customDomain: rows ? String(rows.custom_domain ?? '') : '',
        brandColor: rows ? String(rows.brand_color ?? '#141517') : '#141517',
        logoUrl: rows ? String(rows.logo_url ?? '') : '',
        organizationName: rows ? String(rows.organization_name ?? '') : '',
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/public/config', (_req, res) => {
    res.json({
      demoMode: config.demoMode,
      trialEnabled: config.trialEnabled,
      trialDays: config.trialDays,
    });
  });

  // Protection CSRF sur toutes les routes API mutatives.
  app.use('/api', createCsrfMiddleware());

  // Page de maintenance réservée au superadministrateur.
  app.get('/setup-db', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.user || req.user.role !== 'superadmin') {
        res.status(403).json({ error: 'Accès réservé aux superadministrateurs.', code: 'FORBIDDEN' });
        return;
      }
      const migrationResult = await runMigrations(dbForServices);
      await seedDatabase(dbForServices, config.defaultMonthlyAccrual, false, config.initialSuperAdmin);

      const html = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Initialisation de la base de données</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 600px; margin: 40px auto; padding: 20px; }
    h1 { color: #141517; }
    .success { color: #22c55e; font-weight: bold; }
    .error { color: #ef4444; font-weight: bold; }
    .box { border: 1px solid #eef0f4; border-radius: 12px; padding: 24px; background: #fafbfc; }
    code { background: #eef0f4; padding: 2px 6px; border-radius: 4px; font-family: monospace; }
    a { color: #dc2626; text-decoration: none; font-weight: 600; }
    a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Base de données initialisée</h1>
    <p class="success">✓ Toutes les tables ont été créées avec succès.</p>
    <p>Migration exécutée : <code>${migrationResult.initialized ? 'première initialisation' : 'déjà initialisée'}</code></p>
    <p>Seed exécuté : rôles, données de référence et compte superadministrateur initial.</p>
    <p><a href="/">Retour à l'application</a></p>
  </div>
</body>
</html>
      `;
      res.send(html);
    } catch (error) {
      const html = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Erreur d'initialisation</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 600px; margin: 40px auto; padding: 20px; }
    h1 { color: #ef4444; }
    .box { border: 1px solid #fee2e2; border-radius: 12px; padding: 24px; background: #fef2f2; }
    code { background: #fee2e2; padding: 2px 6px; border-radius: 4px; font-family: monospace; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Erreur lors de l'initialisation</h1>
    <p class="error">${error instanceof Error ? error.message : String(error)}</p>
    <p>Vérifiez que MySQL est démarré et accessible sur le port 3306.</p>
  </div>
</body>
</html>
      `;
      res.status(500).send(html);
    }
  });

  app.use('/api/auth', createAuthRouter(authService, requireAuth, authRateLimiter, notificationService));
  app.use('/api/balances', createBalanceRouter(balanceService, requireAuth));
  app.use('/api/leave-requests', createLeaveRequestRouter(leaveRequestService, requireAuth));
  app.use('/api/approvals', createApprovalRouter(leaveRequestService, balanceService, requireAuth));
  app.use('/api/calendar', createCalendarRouter(calendarService, requireAuth));
  app.use('/api/hr', createHrRouter(balanceService, leaveRequestService, adminService, requireAuth));
  app.use(
    '/api/admin',
    createAdminRouter(
      adminService,
      balanceService,
      leaveRequestService,
      notificationService,
      requireAuth,
    ),
  );
  app.use('/api/super-admin', createSuperAdminRouter(adminService, requireAuth));

  // Rollback de migration (réservé aux super administrateurs).
  app.post('/api/migrations/rollback', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.user || req.user.role !== 'superadmin') {
        res.status(403).json({ error: 'Accès réservé aux super administrateurs.', code: 'FORBIDDEN' });
        return;
      }
      if (!db) {
        res.status(503).json({ error: 'Base de données indisponible.', code: 'DATABASE_UNAVAILABLE' });
        return;
      }
      const { targetVersion } = req.body as { targetVersion?: number };
      if (typeof targetVersion !== 'number' || targetVersion < 0) {
        res.status(400).json({ error: 'Version cible invalide.', code: 'VALIDATION_ERROR' });
        return;
      }
      const result = await rollbackMigration(db, targetVersion);
      res.json({ rolledBack: result.rolledBack });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'Cette fonctionnalité n’est pas disponible pour le moment.',
      code: 'ENDPOINT_NOT_FOUND',
    });
  });

  app.use(errorHandlerMiddleware);

  return {
    app,
    authService,
    balanceService,
    leaveRequestService,
    notificationService,
    adminService,
    calendarService,
    dbAvailable,
  };
}
