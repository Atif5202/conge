import { after, before, describe, it } from 'node:test';
import assert from 'node:assert';
import { createServer } from 'node:http';
import { loadEnvConfig } from '../src/server/config/env';
import { openDatabase } from '../src/server/db/connection';
import { runMigrations } from '../src/server/db/migrations';
import { seedDatabase } from '../src/server/db/seed';
import { createApiApp } from '../src/server/app';
import type { Database } from '../src/server/db/connection';
import { fetchWithCsrf as fetch } from './csrf-fetch';
import { prepareDemoAccountsForTest } from './test-database';

async function createTestApp(): Promise<{ url: string; db: Database; server: ReturnType<typeof createServer> }> {
  const testDatabase = process.env.MYSQL_TEST_DATABASE?.trim();
  if (!testDatabase) {
    throw new Error('Set MYSQL_TEST_DATABASE to a dedicated MySQL database before running tests.');
  }

  const config = loadEnvConfig({ ...process.env, MYSQL_DATABASE: testDatabase });
  const db = openDatabase(config.database);

  await runMigrations(db);
  await seedDatabase(db, config.defaultMonthlyAccrual, true);

  await prepareDemoAccountsForTest(db, 'Conge2026!');

  const { app } = createApiApp(db, config, { dbAvailable: true });
  const server = createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const url = `http://localhost:${port}`;

  return { url, db, server };
}

describe('API Integration', () => {
  let db: Database | undefined;
  let server: ReturnType<typeof createServer> | undefined;
  let url: string | undefined;
  let authToken: string | undefined;
  let agentMatricule: string | undefined;
  let requestId: number | undefined;

  before(async () => {
    const testApp = await createTestApp();
    db = testApp.db;
    server = testApp.server;
    url = testApp.url;

    // Connecte un agent pour obtenir un token.
    const loginRes = await fetch(`${url}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricule: 'MAT-0102', password: 'Conge2026!' }),
    });
    assert.ok(loginRes.ok, 'Login should succeed');
    const loginBody = await loginRes.json() as { token: string };
    authToken = loginBody.token;
    agentMatricule = 'MAT-0102';
  });

  after(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (db) {
      await db.close();
    }
  });

  it('GET /api/auth/me returns the authenticated user profile', async () => {
    assert.ok(url && authToken);
    const res = await fetch(`${url}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json() as { user: { matricule: string }; balanceDays: number };
    assert.strictEqual(body.user.matricule, agentMatricule);
    assert.ok(typeof body.balanceDays === 'number');
  });

  it('POST /api/leave-requests creates a new request', async () => {
    assert.ok(url && authToken);
    const formData = new FormData();
    formData.append('leaveTypeId', '1'); // CP
    formData.append('startDate', '2027-01-15');
    formData.append('endDate', '2027-01-16');
    formData.append('halfDay', 'none');
    formData.append('reason', 'Test integration leave request');

    const res = await fetch(`${url}/api/leave-requests`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
      body: formData,
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json() as { id: number; status: string };
    assert.strictEqual(body.status, 'pending');
    requestId = body.id;
  });

  it('GET /api/leave-requests/mine lists the user requests', async () => {
    assert.ok(url && authToken);
    const res = await fetch(`${url}/api/leave-requests/mine`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json() as { items: Array<{ id: number }> };
    assert.ok(Array.isArray(body.items));
    assert.ok(body.items.length > 0);
  });

  it('POST /api/leave-requests/:id/cancel cancels a pending request', async () => {
    assert.ok(url && authToken && requestId !== undefined);
    const res = await fetch(`${url}/api/leave-requests/${requestId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json() as { request: { status: string }; refunded: boolean };
    assert.strictEqual(body.request.status, 'cancelled');
  });

  it('GET /api/health returns ok when database is available', async () => {
    assert.ok(url);
    const res = await fetch(`${url}/api/health`);
    assert.strictEqual(res.status, 200);
    const body = await res.json() as { status: string; db: string };
    assert.strictEqual(body.status, 'ok');
    assert.strictEqual(body.db, 'ok');
  });
});
