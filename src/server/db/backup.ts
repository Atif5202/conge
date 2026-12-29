import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDatabase, runInTransaction, type Database } from './connection';
import { loadEnvConfig } from '../config/env';
import { logError, logInfo } from '../shared/logger';

export interface BackupResult {
  backupFilePath: string;
  sizeBytes: number;
}

function quoteIdentifier(identifier: string): string {
  return `\`${identifier.replace(/`/g, '``')}\``;
}

function toSqlValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'NULL';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Cannot create a MySQL backup containing a non-finite number.');
    }
    return String(value);
  }
  if (typeof value === 'bigint') {
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? '1' : '0';
  }
  if (Buffer.isBuffer(value)) {
    return `X'${value.toString('hex')}'`;
  }
  const text = value instanceof Date ? value.toISOString() : String(value);
  return `CONVERT(X'${Buffer.from(text, 'utf8').toString('hex')}' USING utf8mb4)`;
}

async function createSqlDump(db: Database): Promise<string> {
  return runInTransaction(db, async () => {
    const tableRows = await db.prepare('SHOW FULL TABLES WHERE Table_type = ?').all(['BASE TABLE']);
    const tables = tableRows
      .map((row) => String(Object.values(row)[0]))
      .sort();
    const definitions: Array<{ name: string; sql: string }> = [];
    const data: Array<{ name: string; columns: string[]; rows: Array<Record<string, unknown>> }> = [];

    for (const table of tables) {
      const quotedTable = quoteIdentifier(table);
      const createRow = await db.prepare(`SHOW CREATE TABLE ${quotedTable}`).get();
      const createSql = createRow ? Object.values(createRow)[1] : undefined;
      if (typeof createSql !== 'string') {
        throw new Error(`Could not read the MySQL definition for table "${table}".`);
      }

      const rows = await db.prepare(`SELECT * FROM ${quotedTable}`).all();
      definitions.push({ name: table, sql: createSql });
      data.push({ name: table, columns: rows.length > 0 ? Object.keys(rows[0]) : [], rows });
    }

    const statements = ['SET FOREIGN_KEY_CHECKS=0;'];
    for (const table of tables) {
      statements.push(`DROP TABLE IF EXISTS ${quoteIdentifier(table)};`);
    }
    for (const definition of definitions) {
      statements.push(`${definition.sql};`);
    }
    for (const table of data) {
      if (table.columns.length === 0) {
        continue;
      }
      const columns = table.columns.map(quoteIdentifier).join(', ');
      for (const row of table.rows) {
        const values = table.columns.map((column) => toSqlValue(row[column])).join(', ');
        statements.push(`INSERT INTO ${quoteIdentifier(table.name)} (${columns}) VALUES (${values});`);
      }
    }
    statements.push('SET FOREIGN_KEY_CHECKS=1;');
    return `${statements.join('\n')}\n`;
  });
}

export async function createMysqlBackup(
  db: Database,
  backupDir: string,
  keepLatest = 10,
  now: Date = new Date(),
): Promise<BackupResult> {
  const resolvedBackupDir = path.resolve(backupDir);
  fs.mkdirSync(resolvedBackupDir, { recursive: true });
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

  const dump = await createSqlDump(db);
  fs.writeFileSync(backupFilePath, dump, { encoding: 'utf8', flag: 'wx' });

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

/**
 * Sauvegarde quotidienne automatique : au plus un dump par jour calendaire UTC,
 * à partir de l'heure configurée (rattrapage si le serveur démarre plus tard).
 */
export async function runDailyBackup(
  db: Database,
  backupDir: string,
  options: { retention?: number; hourUtc?: number; now?: Date } = {},
): Promise<BackupResult | null> {
  const now = options.now ?? new Date();
  const hourUtc = options.hourUtc ?? 3;
  const retention = options.retention ?? 30;
  if (now.getUTCHours() < hourUtc) {
    return null;
  }

  const dayStamp = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0'),
  ].join('');
  const resolvedDir = path.resolve(backupDir);
  if (fs.existsSync(resolvedDir)) {
    const todayExists = fs
      .readdirSync(resolvedDir)
      .some((name) => name.startsWith(`leave-management-${dayStamp}-`));
    if (todayExists) {
      return null;
    }
  }
  return createMysqlBackup(db, resolvedDir, retention, now);
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const config = loadEnvConfig();
  const db = openDatabase(config.database);
  createMysqlBackup(db, config.dbBackupDir, config.dbBackupRetention)
    .then((result) => {
      logInfo('mysql_backup_created', {
        backupFilePath: result.backupFilePath,
        sizeBytes: result.sizeBytes,
      });
    })
    .catch((error) => {
      logError('mysql_backup_failed', {
        message: error instanceof Error ? error.message : String(error),
      });
      process.exitCode = 1;
    })
    .finally(() => db.close());
}
