import test from 'node:test';
import assert from 'node:assert/strict';
import type { Database, Statement } from '../src/server/db/connection';
import { BalanceRepository } from '../src/server/repositories/balance-repository';
import { LeaveRequestRepository } from '../src/server/repositories/leave-request-repository';

class RecordingDatabase implements Database {
  readonly calls: Array<{ sql: string; params: unknown[] }> = [];

  prepare(sql: string): Statement {
    const record = (params?: unknown[]) => {
      this.calls.push({ sql, params: params ?? [] });
    };
    return {
      get: async (params) => {
        record(params);
        return sql.includes('COUNT(*)') ? { count: 0 } : undefined;
      },
      run: async (params) => {
        record(params);
        return { changes: 0, lastInsertRowid: 0 };
      },
      all: async (params) => {
        record(params);
        return [];
      },
    };
  }

  async exec(): Promise<void> {}

  async end(): Promise<void> {}

  async close(): Promise<void> {}

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    return fn();
  }
}

test('balance-by-type queries only return the requested organization, including null orgs', async () => {
  const db = new RecordingDatabase();
  const repository = new BalanceRepository(db);

  await repository.getBalanceByLeaveTypeForUser(7, 42);
  await repository.getBalanceByLeaveTypeForUser(8, null);

  assert.deepEqual(
    db.calls.map(({ sql, params }) => ({
      scoped: sql.includes('lt.organization_id <=> ?'),
      params,
    })),
    [
      { scoped: true, params: [7, 42] },
      { scoped: true, params: [8, null] },
    ],
  );
});

test('leave-type initialization lists only the requested organization', async () => {
  const db = new RecordingDatabase();
  const repository = new LeaveRequestRepository(db);

  await repository.listLeaveTypes(42);

  assert.match(db.calls[0].sql, /organization_id <=> \?/);
  assert.deepEqual(db.calls[0].params, [42]);
});

test('manager balance and transaction queries use MySQL string concatenation for agent names', async () => {
  const db = new RecordingDatabase();
  const repository = new BalanceRepository(db);

  await repository.listBalances({
    teamIds: [3],
    page: 1,
    pageSize: 8,
  });
  await repository.listTransactions({
    teamIds: [3],
    page: 1,
    pageSize: 8,
  });

  const nameQueries = db.calls.filter(({ sql }) => sql.includes('AS agentName'));
  assert.equal(nameQueries.length, 2);
  for (const { sql } of nameQueries) {
    assert.match(sql, /CONCAT\(u\.first_name, ' ', u\.last_name\) AS agentName/);
    assert.doesNotMatch(sql, /u\.first_name\s*\|\|/);
  }
});
