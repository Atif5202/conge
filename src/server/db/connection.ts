import fs from 'node:fs';
import path from 'node:path';

/** Forme simplifiée d'un statement node:sqlite (méthodes synchrones). */
type SqliteStmt = {
  get(params?: unknown[]): Record<string, unknown> | undefined;
  run(params?: unknown[]): { changes: number; lastInsertRowid: number };
  all(params?: unknown[]): Array<Record<string, unknown>>;
};

declare module 'node:sqlite' {
  export class Database {
    constructor(filename: string, options?: { readonly?: boolean });
    prepare(sql: string): SqliteStmt;
    exec(sql: string): void;
    close(): void;
  }
}

import { Database as SqliteDatabaseCtor } from 'node:sqlite';

/** Forme simplifiée d'une base node:sqlite (instance). */
type SqliteDbInstance = InstanceType<typeof SqliteDatabaseCtor>;

export interface Database {
  prepare(sql: string): Statement;
  exec(sql: string): Promise<void>;
  end(): Promise<void>;
  close(): Promise<void>;
}

export interface Statement {
  get(params?: unknown[]): Promise<Record<string, unknown> | undefined>;
  run(params?: unknown[]): Promise<{ changes: number; lastInsertRowid: number }>;
  all(params?: unknown[]): Promise<Array<Record<string, unknown>>>;
}

class SqliteStatement implements Statement {
  // node:sqlite accepts spread positional parameters; typed as any to avoid
  // friction with the wrapper's single-argument signature.
  private readonly stmt: any;

  constructor(stmt: any) {
    this.stmt = stmt;
  }

  async get(params?: unknown[]): Promise<Record<string, unknown> | undefined> {
    return Promise.resolve(this.stmt.get(...(params ?? [])));
  }

  async run(params?: unknown[]): Promise<{ changes: number; lastInsertRowid: number }> {
    return Promise.resolve(this.stmt.run(...(params ?? [])));
  }

  async all(params?: unknown[]): Promise<Array<Record<string, unknown>>> {
    return Promise.resolve(this.stmt.all(...(params ?? [])));
  }
}

export class SqliteDb implements Database {
  private readonly db: SqliteDbInstance;

  constructor(db: SqliteDbInstance) {
    this.db = db;
  }

  prepare(sql: string): Statement {
    return new SqliteStatement(this.db.prepare(sql));
  }

  async exec(sql: string): Promise<void> {
    return Promise.resolve(this.db.exec(sql));
  }

  async end(): Promise<void> {
    return Promise.resolve(this.db.close());
  }

  async close(): Promise<void> {
    return Promise.resolve(this.db.close());
  }
}

export function openDatabase(dbPath: string): SqliteDb {
  // Crée le répertoire parent si nécessaire (sauf pour :memory:)
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new SqliteDatabaseCtor(dbPath);
  // WAL pour la concurrence lecture/écriture, clés étrangères pour l'intégrité référentielle
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  return new SqliteDb(db);
}

export async function runInTransaction<T>(db: Database, fn: () => Promise<T>): Promise<T> {
  await db.exec('BEGIN');
  try {
    const result = await fn();
    await db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    throw error;
  }
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Fait un point de contrôle (checkpoint) du WAL et ferme la base proprement.
 * Utilisé par les tests et les opérations de sauvegarde.
 */
export async function checkpointAndCloseDatabase(db: Database, _dbPath?: string): Promise<void> {
  try {
    await db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch {
    // Ignore si le WAL n'est pas actif ou déjà checkpointé
  }
  await db.close();
}
