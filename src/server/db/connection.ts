import { AsyncLocalStorage } from 'node:async_hooks';
import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';

export interface MysqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionLimit: number;
}

type SqlParameter = string | number | boolean | Date | Buffer | null;

export interface Database {
  prepare(sql: string): Statement;
  exec(sql: string): Promise<void>;
  end(): Promise<void>;
  close(): Promise<void>;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

export interface Statement {
  get(params?: SqlParameter[]): Promise<Record<string, unknown> | undefined>;
  run(params?: SqlParameter[]): Promise<{ changes: number; lastInsertRowid: number }>;
  all(params?: SqlParameter[]): Promise<Array<Record<string, unknown>>>;
}

class MysqlStatement implements Statement {
  constructor(
    private readonly db: MysqlDb,
    private readonly sql: string,
  ) {}

  async get(params?: SqlParameter[]): Promise<Record<string, unknown> | undefined> {
    const rows = await this.db.queryRows(this.sql, params);
    return rows[0];
  }

  async run(params?: SqlParameter[]): Promise<{ changes: number; lastInsertRowid: number }> {
    const result = await this.db.execute(this.sql, params);
    const header = result as ResultSetHeader;
    return { changes: header.affectedRows, lastInsertRowid: header.insertId };
  }

  async all(params?: SqlParameter[]): Promise<Array<Record<string, unknown>>> {
    return this.db.queryRows(this.sql, params);
  }
}

export class MysqlDb implements Database {
  private readonly transactionConnection = new AsyncLocalStorage<PoolConnection>();
  private closed = false;

  constructor(private readonly pool: Pool) {}

  prepare(sql: string): Statement {
    return new MysqlStatement(this, sql);
  }

  async execute(sql: string, params?: SqlParameter[]): Promise<unknown> {
    const connection = this.transactionConnection.getStore();
    const [result] = connection
      ? await connection.execute(sql, params)
      : await this.pool.execute(sql, params);
    return result;
  }

  async queryRows(sql: string, params?: SqlParameter[]): Promise<Array<Record<string, unknown>>> {
    const connection = this.transactionConnection.getStore();
    const [rows] = connection
      ? await connection.query(sql, params)
      : await this.pool.query(sql, params);
    return rows as RowDataPacket[] as Array<Record<string, unknown>>;
  }

  async exec(sql: string): Promise<void> {
    const connection = this.transactionConnection.getStore();
    if (connection) {
      await connection.query(sql);
      return;
    }
    await this.pool.query(sql);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await this.transactionConnection.run(connection, fn);
      await connection.commit();
      return result;
    } catch (error) {
      try {
        await connection.rollback();
      } catch {
        // Preserve the original transaction error.
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  async end(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    await this.pool.end();
  }

  async close(): Promise<void> {
    await this.end();
  }
}

export function openDatabase(config: MysqlConnectionConfig): MysqlDb {
  const pool = mysql.createPool({
    ...config,
    decimalNumbers: true,
    dateStrings: true,
    enableKeepAlive: true,
    waitForConnections: true,
    allowPublicKeyRetrieval: true,
  });
  return new MysqlDb(pool);
}

export async function runInTransaction<T>(db: Database, fn: () => Promise<T>): Promise<T> {
  return db.transaction(fn);
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
