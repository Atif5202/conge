import { after } from 'node:test';
import { loadEnvConfig } from '../src/server/config/env';
import { openDatabase, type Database } from '../src/server/db/connection';
import { hashPassword } from '../src/server/services/auth-service';

const activeDatabases = new Set<Database>();

after(async () => {
  await Promise.all(Array.from(activeDatabases, (db) => db.close()));
  activeDatabases.clear();
});

export async function openTestDatabase(): Promise<Database> {
  const testDatabase = process.env.MYSQL_TEST_DATABASE?.trim();
  if (!testDatabase) {
    throw new Error('Set MYSQL_TEST_DATABASE to a dedicated MySQL database before running tests.');
  }
  const configuredDatabase = process.env.MYSQL_DATABASE?.trim() || 'conge';
  if (testDatabase === configuredDatabase) {
    throw new Error('MYSQL_TEST_DATABASE must be different from MYSQL_DATABASE.');
  }

  const config = loadEnvConfig({ ...process.env, MYSQL_DATABASE: testDatabase });
  const db = openDatabase(config.database);
  activeDatabases.add(db);

  try {
    await db.transaction(async () => {
      await db.exec('SET FOREIGN_KEY_CHECKS=0');
      try {
        const tables = await db.prepare('SHOW FULL TABLES WHERE Table_type = ?').all(['BASE TABLE']);
        const tableNames = tables.map((row) => String(Object.values(row)[0]));
        for (const name of tableNames) {
          if (!/^[A-Za-z0-9_]+$/.test(name)) {
            throw new Error(`Unexpected table name in the test database: ${name}`);
          }
          if (name !== 'schema_migrations') {
            await db.exec(`DELETE FROM \`${name}\``);
          }
        }
        for (const name of tableNames) {
          if (!['app_config', 'schema_migrations'].includes(name)) {
            await db.exec(`ALTER TABLE \`${name}\` AUTO_INCREMENT = 1`);
          }
        }
      } finally {
        await db.exec('SET FOREIGN_KEY_CHECKS=1');
      }
    });
  } catch (error) {
    await db.close();
    activeDatabases.delete(db);
    throw error;
  }
  return db;
}

export async function prepareDemoAccountsForTest(
  db: Database,
  password: string,
): Promise<void> {
  const passwordHash = hashPassword(password);
  await db.prepare('UPDATE users SET password_hash = ?')
    .run([passwordHash]);
  await db.prepare("UPDATE app_config SET value = 'complete' WHERE `key` = 'bootstrap_status'")
    .run();
}
