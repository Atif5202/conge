import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { getCurrentYearMonthUtc } from './src/shared/working-days';
import { createApiApp } from './src/server/app';
import { loadEnvConfig } from './src/server/config/env';
import { openDatabase } from './src/server/db/connection';
import { runMigrations } from './src/server/db/migrations';
import { seedDatabase } from './src/server/db/seed';
import { logError, logInfo } from './src/server/shared/logger';

async function startServer() {
  const config = loadEnvConfig();

  const dbPath = config.dbPath ?? './data/leave-management.db';

  const db = openDatabase(dbPath);

  const migrationResult = await runMigrations(db);
  if (migrationResult.initialized) {
    logInfo('database_initialized', {
      message: 'Base de données initialisée pour la première fois.',
      dbPath: config.dbPath,
    });
  } else {
    logInfo('database_already_initialized', {
      message: 'Base de données déjà initialisée, aucune action nécessaire.',
      dbPath: config.dbPath,
    });
  }

  await seedDatabase(db, config.defaultMonthlyAccrual);

  const { app, authService, balanceService, notificationService } = createApiApp(db, config);

  const runMaintenanceTick = async () => {
    try {
      await authService.purgeExpiredTokens();
      await balanceService.runMonthlyAccrual(getCurrentYearMonthUtc());
      await notificationService.processQueue({ includeRetryableFailed: true });
    } catch (error) {
      logError('scheduler_tick_failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  await runMaintenanceTick();

  // Scheduled monthly accrual check (idempotent per period YYYY-MM), token pruning, and notification queue worker
  const schedulerInterval = setInterval(() => {
    void runMaintenanceTick();
  }, 60 * 60 * 1000);
  schedulerInterval.unref();

  // Serve static files from the public directory (favicon, images, etc.)
  app.use(express.static(path.resolve(process.cwd(), 'public')));

  // Favicon route to avoid 404 noise
  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  if (config.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          index: false,
          maxAge: '1y',
          immutable: true,
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = app.listen(config.port, '0.0.0.0', () => {
    logInfo('server_started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      dbPath: config.dbPath,
    });
  });

  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logInfo('server_shutdown_initiated', { signal });
    clearInterval(schedulerInterval);

    const forceExitTimer = setTimeout(() => {
      logError('server_shutdown_forced', { signal });
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    httpServer.close(async () => {
      try {
        await db.end();
        logInfo('server_shutdown_completed', { signal });
        process.exit(0);
      } catch (error) {
        logError('database_close_failed', {
          message: error instanceof Error ? error.message : String(error),
        });
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
}

startServer().catch((error) => {
  logError('server_startup_failed', {
    message: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
