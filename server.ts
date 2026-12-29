import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { getCurrentYearMonthUtc } from './src/shared/working-days';
import { createApiApp } from './src/server/app';
import { loadEnvConfig } from './src/server/config/env';
import { openDatabase, type Database } from './src/server/db/connection';
import { runMigrations } from './src/server/db/migrations';
import { runDailyBackup } from './src/server/db/backup';
import { seedDatabase } from './src/server/db/seed';
import { logError, logInfo, logWarn } from './src/server/shared/logger';

async function startServer() {
  const config = loadEnvConfig();
  if (config.initialSuperAdmin.password.length < 8) {
    throw new Error('SUPERADMIN_PASSWORD doit être défini (8 caractères minimum) pour démarrer le serveur.');
  }

  let db: Database | undefined;
  let dbAvailable = false;
  let databaseConnected = false;
  let schedulerInterval: NodeJS.Timeout | null = null;

  try {
    db = openDatabase(config.database);
    await db.prepare('SELECT 1 AS ok').get();
    databaseConnected = true;

    const migrationResult = await runMigrations(db);
    if (migrationResult.initialized) {
      logInfo('database_initialized', {
        message: 'Base de données initialisée pour la première fois.',
        database: config.database.database,
      });
    } else {
      logInfo('database_already_initialized', {
        message: 'Base de données déjà initialisée, aucune action nécessaire.',
        database: config.database.database,
      });
    }

    await seedDatabase(db, config.defaultMonthlyAccrual, false, config.initialSuperAdmin);
    dbAvailable = true;
    logInfo('database_ready', {
      message: 'Base de données connectée et prête.',
      database: config.database.database,
    });
  } catch (error) {
    if (databaseConnected) {
      try {
        await db?.end();
      } catch (closeError) {
        logWarn('database_close_failed', {
          message: closeError instanceof Error ? closeError.message : String(closeError),
        });
      }
      throw error;
    }
    dbAvailable = false;
    logWarn('database_unavailable', {
      message:
        'Base de données indisponible. Le serveur démarre en mode dégradé (interface uniquement).',
      error: error instanceof Error ? error.message : String(error),
      database: config.database.database,
    });
  }

  const { app, authService, balanceService, notificationService } = createApiApp(
    db,
    config,
    { dbAvailable },
  );

  if (dbAvailable && db) {
    // Rattrape les crédits mensuels manqués (redémarrage en cours de mois).
    try {
      const accrualResult = await balanceService.runMissedAccruals({
        userId: null,
        matricule: 'SCHEDULER',
      });
      if (accrualResult.results.length > 0) {
        logInfo('missed_accruals_recovered', {
          message: `${accrualResult.results.length} période(s) de crédit mensuel rattrapée(s).`,
          results: accrualResult.results,
        });
      }
    } catch (error) {
      logError('missed_accruals_failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    }

    const runMaintenanceTick = async () => {
      try {
        await authService.purgeExpiredTokens();
        await balanceService.runMonthlyAccrual(getCurrentYearMonthUtc());
        await notificationService.processQueue({ includeRetryableFailed: true });
        if (config.dbBackupEnabled && db) {
          const backup = await runDailyBackup(db, config.dbBackupDir, {
            retention: config.dbBackupRetention,
            hourUtc: config.dbBackupHourUtc,
          });
          if (backup) {
            logInfo('daily_backup_created', {
              backupFilePath: backup.backupFilePath,
              sizeBytes: backup.sizeBytes,
            });
          }
        }
      } catch (error) {
        logError('scheduler_tick_failed', {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    };

    await runMaintenanceTick();

    schedulerInterval = setInterval(() => {
      void runMaintenanceTick();
    }, 60 * 60 * 1000);
    schedulerInterval.unref();
  }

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
      database: config.database.database,
      dbAvailable,
    });
  });

  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logInfo('server_shutdown_initiated', { signal });
    if (schedulerInterval) {
      clearInterval(schedulerInterval);
    }

    const forceExitTimer = setTimeout(() => {
      logError('server_shutdown_forced', { signal });
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    httpServer.close(async () => {
      if (db && dbAvailable) {
        try {
          await db.end();
          logInfo('database_closed', { signal });
        } catch (error) {
          logError('database_close_failed', {
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
      logInfo('server_shutdown_completed', { signal });
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
}

startServer().catch((error) => {
  logError('server_startup_failed', {
    message: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
