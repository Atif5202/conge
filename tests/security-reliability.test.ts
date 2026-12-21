import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../src/server/app';
import { loadEnvConfig } from '../src/server/config/env';
import { createMysqlBackup } from '../src/server/db/backup';
import { runMigrations } from '../src/server/db/migrations';
import { seedDatabase } from '../src/server/db/seed';
import { AuthRepository } from '../src/server/repositories/auth-repository';
import { AuthService } from '../src/server/services/auth-service';
import type { AuthSessionResponse } from '../src/shared/types';
import { openTestDatabase, prepareDemoAccountsForTest } from './test-database';
import { fetchWithCsrf as fetch } from './csrf-fetch';

async function startConfiguredServer(overrides: Record<string, string> = {}) {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2, true);
  await prepareDemoAccountsForTest(db, 'ValidPass123!');
  const config = loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '0',
    SESSION_SECRET: 'test-session-secret-with-at-least-32-chars',
    DEFAULT_MONTHLY_ACCRUAL: '2',
    CORS_ORIGINS: 'https://conges.entreprise.fr',
    RATE_LIMIT_MAX: '25',
    RATE_LIMIT_WINDOW_MS: '60000',
    ...overrides,
  });

  const { app, authService, balanceService } = createApiApp(db, config, {
    emailTransport: async () => {},
    dbAvailable: true,
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  return {
    db,
    config,
    authService,
    balanceService,
    baseUrl,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve, reject) => {
        server.close((err) => {
          try {
            db.close();
          } catch {
            // ignore
          }
          if (err) reject(err);
          else resolve();
        });
      });
    },
  };
}

test('security: password reset never returns tokens and revokes active sessions on confirmation', async () => {
  const ctx = await startConfiguredServer({
    NODE_ENV: 'production',
    SMTP_HOST: 'smtp.example.test',
  });
  try {
    // Login creates an active session
    const session = await ctx.authService.login('MAT-0102', 'ValidPass123!');
    assert.ok(await ctx.authService.authenticateToken(session.token));

    // In production, requestPasswordReset must NEVER expose resetToken in API payload
    const resetRes = await fetch(`${ctx.baseUrl}/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricule: 'MAT-0102' }),
    });
    assert.equal(resetRes.status, 200);
    const resetPayload = (await resetRes.json()) as {
      accepted: boolean;
      emailConfigured: boolean;
      resetToken?: string;
    };
    assert.equal(resetPayload.accepted, true);
    assert.equal(resetPayload.emailConfigured, true);
    assert.equal(resetPayload.resetToken, undefined);

    // Simulate out-of-band token verification in a dev instance to verify session revocation
    const devDb = await openTestDatabase();
    await runMigrations(devDb);
    await seedDatabase(devDb, 2, true);
    await prepareDemoAccountsForTest(devDb, 'ValidPass123!');
    const devConfig = loadEnvConfig({
      NODE_ENV: 'development',
      SESSION_SECRET: 'dev-secret-at-least-32-characters-long',
      SMTP_HOST: 'smtp.example.test',
    });
    let resetEmail = '';
    const devAuth = new AuthService(devDb, devConfig, {
      emailSender: async ({ bodyText }) => {
        resetEmail = bodyText;
      },
    });
    const activeSession = await devAuth.login('MAT-0102', 'ValidPass123!');
    assert.ok(await devAuth.authenticateToken(activeSession.token));

    const devReset = await devAuth.requestPasswordReset('MAT-0102');
    assert.equal(devReset.emailConfigured, true);
    const token = resetEmail.match(/jeton temporaire \(valide 30 minutes\) : ([A-F0-9]+)/i)?.[1];
    assert.ok(token);
    await devAuth.confirmPasswordReset('MAT-0102', token!, 'NewSecurePass99!');

    // Old session token must be immediately invalidated after password reset
    assert.equal(await devAuth.authenticateToken(activeSession.token), null);
    devDb.close();
  } finally {
    await ctx.close();
  }
});

test('security: restrictive CORS blocks unknown origins and enforces security/cache headers', async () => {
  const ctx = await startConfiguredServer({ NODE_ENV: 'production' });
  try {
    // Disallowed foreign origin is blocked with 403
    const evilRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    assert.equal(evilRes.status, 403);

    // Configured CORS origin is allowed and reflected with Vary: Origin
    const okCorsRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: 'https://conges.entreprise.fr' },
    });
    assert.equal(okCorsRes.status, 200);
    assert.equal(okCorsRes.headers.get('access-control-allow-origin'), 'https://conges.entreprise.fr');
    assert.equal(okCorsRes.headers.get('x-powered-by'), null);
    assert.equal(okCorsRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(okCorsRes.headers.get('cache-control') ?? '', /no-store/);
    assert.ok(okCorsRes.headers.get('x-request-id'));
  } finally {
    await ctx.close();
  }
});

test('security & validation: accrual Zod schema, LIKE escaping, and rate limit headers', async () => {
  const ctx = await startConfiguredServer({ RATE_LIMIT_MAX: '12' });
  try {
    const loginRes = await fetch(`${ctx.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricule: 'MAT-0001', password: 'ValidPass123!' }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.headers.get('x-ratelimit-limit'));
    assert.ok(loginRes.headers.get('x-ratelimit-remaining'));
    const adminSession = (await loginRes.json()) as AuthSessionResponse;

    // Invalid periodKey rejected by Zod
    const badAccrualRes = await fetch(`${ctx.baseUrl}/admin/accrual/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
      },
      body: JSON.stringify({ periodKey: '2027-999' }),
    });
    assert.equal(badAccrualRes.status, 400);

    // Invalid teamId on user creation rejected cleanly with 400 (not 409)
    const badTeamUserRes = await fetch(`${ctx.baseUrl}/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
      },
      body: JSON.stringify({
        matricule: 'MAT-9999',
        firstName: 'Jean',
        lastName: 'Test',
        email: 'jean.test@organisation.local',
        role: 'agent',
        teamId: 99999,
        initialPassword: 'ValidPassword1!',
      }),
    });
    assert.equal(badTeamUserRes.status, 400);

    // Wildcard '%' search does not match arbitrary users
    const wildcardSearch = await fetch(`${ctx.baseUrl}/admin/balances?matricule=%25`, {
      headers: { Authorization: `Bearer ${adminSession.token}` },
    });
    assert.equal(wildcardSearch.status, 200);
    const wildcardData = (await wildcardSearch.json()) as { total: number };
    assert.equal(wildcardData.total, 0);

    // Exceeding rate limit returns 429 with Retry-After header
    let limitedRes: Response | null = null;
    for (let i = 0; i < 15; i += 1) {
      const r = await fetch(`${ctx.baseUrl}/health`);
      if (r.status === 429) {
        limitedRes = r;
        break;
      }
    }
    assert.ok(limitedRes);
    assert.equal(limitedRes.status, 429);
    assert.ok(Number(limitedRes.headers.get('retry-after')) >= 1);
  } finally {
    await ctx.close();
  }
});

test('reliability: deep /api/health check, expired token pruning, and MySQL backup', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'conges-audit-'));
  const backupDir = path.join(tmpDir, 'backups');

  try {
    const db = await openTestDatabase();
    await runMigrations(db);
    await seedDatabase(db, 2, true);
    await prepareDemoAccountsForTest(db, 'ValidPass123!');
    const config = loadEnvConfig({
      NODE_ENV: 'test',
      DB_BACKUP_DIR: backupDir,
      SESSION_SECRET: 'backup-test-secret-with-32-characters',
    });
    const { app, authService } = createApiApp(db, config, { dbAvailable: true });

    // Insert an expired session and verify purgeExpiredTokens cleans it
    const authRepo = new AuthRepository(db);
    const camille = (await authRepo.findUserByMatricule('MAT-0102'))!;
    await authRepo.createSession(
      'expired-hash',
      camille.id,
      '2020-01-01T00:00:00.000Z',
      '2020-01-01T00:00:00.000Z',
    );
    const purgeResult = await authService.purgeExpiredTokens();
    assert.equal(purgeResult.deletedSessions, 1);

    // Verify /api/health checks DB live
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = (server.address() as AddressInfo).port;
    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as { status: string; db: string };
    assert.equal(healthBody.status, 'ok');
    assert.equal(healthBody.db, 'ok');

    await new Promise<void>((resolve, reject) => {
      server.closeAllConnections();
      server.close((err) => (err ? reject(err) : resolve()));
    });

    // Verify atomic backup creation while DB exists
    const backup = await createMysqlBackup(db, backupDir, 3);
    assert.ok(fs.existsSync(backup.backupFilePath));
    assert.ok(backup.sizeBytes > 0);

    // Close source DB and verify degraded 503 if DB is unreachable
    await db.close();
    const closedCheck = await new Promise<number>((resolve) => {
      const s = app.listen(0, '127.0.0.1', async () => {
        const p = (s.address() as AddressInfo).port;
        const res = await fetch(`http://127.0.0.1:${p}/api/health`);
        s.closeAllConnections();
        s.close(() => resolve(res.status));
      });
    });
    assert.equal(closedCheck, 503);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors on Windows where temporary directory handles may linger briefly.
    }
  }
});
