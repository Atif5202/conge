import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDatabase } from './connection';
import { loadEnvConfig } from '../config/env';
import { logError, logInfo } from '../shared/logger';

export interface BackupResult {
  backupFilePath: string;
  sizeBytes: number;
}

export async function createSqliteBackup(
  dbPath: string,
  backupDir: string,
  keepLatest = 10,
): Promise<BackupResult> {
  const resolvedBackupDir = path.resolve(backupDir);
  fs.mkdirSync(resolvedBackupDir, { recursive: true });

  const now = new Date();
  const stamp = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0'),
    '-',
    String(now.getUTCHours()).padStart(2, '0'),
    String(now.getUTCMinutes()).padStart(2, '0'),
    String(now.getUTCSeconds()).padStart(2, '0'),
    '-',
    String(now.getUTCMilliseconds()).padStart(3, '0'),
  ].join('');

  const backupFilePath = path.join(resolvedBackupDir, `leave-management-${stamp}.sql`);

  // VACUUM INTO produit une copie cohérente et compacte de la base (atomic snapshot).
  const db = openDatabase(dbPath);
  try {
    await db.exec(`VACUUM INTO '${backupFilePath.replace(/'/g, "''")}'`);
  } finally {
    await db.close();
  }

  if (!fs.existsSync(backupFilePath) || fs.statSync(backupFilePath).size === 0) {
    throw new Error('SQLite backup produced an empty file.');
  }

  // Prune old backups beyond retention window
  if (keepLatest > 0) {
    const entries = fs
      .readdirSync(resolvedBackupDir)
      .filter((name) => /^leave-management-\d{8}-\d{6}-\d{3}\.sql$/.test(name))
      .sort()
      .reverse();

    for (const obsolete of entries.slice(keepLatest)) {
      fs.rmSync(path.join(resolvedBackupDir, obsolete), { force: true });
    }
  }

  const stats = fs.statSync(backupFilePath);
  return { backupFilePath, sizeBytes: stats.size };
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const config = loadEnvConfig();
  createSqliteBackup(config.dbPath, config.dbBackupDir)
    .then((result) => {
      logInfo('sqlite_backup_created', {
        backupFilePath: result.backupFilePath,
        sizeBytes: result.sizeBytes,
      });
    })
    .catch((error) => {
      logError('sqlite_backup_failed', {
        message: error instanceof Error ? error.message : String(error),
      });
      process.exit(1);
    });
}

export { createSqliteBackup as createMysqlBackup };
