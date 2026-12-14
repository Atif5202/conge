import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { openDatabase, runInTransaction } from './connection';
import { runMigrations } from './migrations';
import { loadEnvConfig } from '../config/env';

interface SqliteStatement {
  all(): Array<Record<string, string | number | null | Buffer>>;
}

interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  close(): void;
}

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (filename: string, options: { readOnly: boolean }) => SqliteDatabase;
};

const TABLES = [
  'roles',
  'teams',
  'users',
  'leave_types',
  'holidays',
  'leave_balances',
  'leave_requests',
  'balance_transactions',
  'notifications',
  'audit_logs',
  'password_resets',
  'sessions',
  'app_config',
] as const;

function assertEmptyTarget(db: ReturnType<typeof openDatabase>): Promise<void> {
  return (async () => {
    for (const table of TABLES) {
      if (table === 'app_config') {
        continue;
      }
      const row = await db.prepare(`SELECT COUNT(*) AS count FROM \`${table}\``).get();
      if (Number(row?.count ?? 0) > 0) {
        throw new Error(`MySQL table "${table}" is not empty. Import was aborted.`);
      }
    }
  })();
}

export async function importSqliteDatabase(
  sqlitePath: string,
  mysqlConfig: ReturnType<typeof loadEnvConfig>['database'],
): Promise<number> {
  const resolvedSqlitePath = path.resolve(sqlitePath);
  if (!fs.existsSync(resolvedSqlitePath)) {
    throw new Error(`SQLite source database was not found: ${resolvedSqlitePath}`);
  }

  const source = new DatabaseSync(resolvedSqlitePath, { readOnly: true });
  const target = openDatabase(mysqlConfig);
  try {
    await runMigrations(target);
    await assertEmptyTarget(target);

    let importedRows = 0;
    await runInTransaction(target, async () => {
      for (const table of TABLES) {
        const rows = source.prepare(`SELECT * FROM \`${table}\``).all();
        for (const row of rows) {
          if (table === 'app_config' && row.key === 'database_initialized') {
            continue;
          }
          const columns = Object.keys(row);
          const placeholders = columns.map(() => '?').join(', ');
          const quotedColumns = columns.map((column) => `\`${column}\``).join(', ');
          const values = columns.map((column) => row[column]);
          await target
            .prepare(`INSERT INTO \`${table}\` (${quotedColumns}) VALUES (${placeholders})`)
            .run(values);
          importedRows += 1;
        }
      }
    });

    return importedRows;
  } finally {
    source.close();
    await target.close();
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const config = loadEnvConfig();
  const sqlitePath = process.env.SQLITE_SOURCE_PATH?.trim() || './data/leave-management.db';
  importSqliteDatabase(sqlitePath, config.database)
    .then((count) => {
      console.log(`Imported ${count} rows from SQLite into MySQL.`);
    })
    .catch((error) => {
      console.error('SQLite import failed:', error);
      process.exitCode = 1;
    });
}
