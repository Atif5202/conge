import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../src/server/app';
import { loadEnvConfig } from '../src/server/config/env';
import { runMigrations } from '../src/server/db/migrations';
import { seedDatabase } from '../src/server/db/seed';
import { openTestDatabase, prepareDemoAccountsForTest } from './test-database';
import type { EmailPayload } from '../src/server/services/notification-service';
import type {
  AuthSessionResponse,
  BalanceTransactionItem,
  NotificationLogItem,
  PaginatedResult,
  TeamItem,
  UserProfile,
} from '../src/shared/types';
import { fetchWithCsrf as fetch } from './csrf-fetch';

async function startBackendTestServer(overrides: Record<string, string> = {}) {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2, true);
  await prepareDemoAccountsForTest(db, 'InitialPass123!');
  const config = loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '0',
    SESSION_SECRET: 'backend-complete-secret-at-least-32-chars',
    DEFAULT_MONTHLY_ACCRUAL: '2',
    ...overrides,
  });

  const sentEmails: EmailPayload[] = [];
  let failOutbound = false;

  const { app, authService } = createApiApp(db, config, {
    emailTransport: async (payload) => {
      if (failOutbound) {
        throw new Error('Transient SMTP outage');
      }
      sentEmails.push(payload);
    },
    dbAvailable: true,
  });


  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  return {
    baseUrl,
    sentEmails,
    setFailOutbound: (next: boolean) => {
      failOutbound = next;
    },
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

async function login(baseUrl: string, matricule: string, password: string) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matricule, password }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as AuthSessionResponse;
}

test('backend auth: change-password updates hash and revokes other active sessions', async () => {
  const ctx = await startBackendTestServer();
  try {
    const sessionA = await login(ctx.baseUrl, 'MAT-0102', 'InitialPass123!');
    const sessionB = await login(ctx.baseUrl, 'MAT-0102', 'InitialPass123!');

    // Wrong current password rejected
    const badChange = await fetch(`${ctx.baseUrl}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionA.token}`,
      },
      body: JSON.stringify({ currentPassword: 'WrongPassword!', newPassword: 'NewPassword99!' }),
    });
    assert.equal(badChange.status, 401);

    // Valid password change keeps current session and revokes other session
    const okChange = await fetch(`${ctx.baseUrl}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionA.token}`,
      },
      body: JSON.stringify({ currentPassword: 'InitialPass123!', newPassword: 'NewPassword99!' }),
    });
    assert.equal(okChange.status, 200);

    const meA = await fetch(`${ctx.baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(meA.status, 200);

    const meB = await fetch(`${ctx.baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal(meB.status, 401);

    const relogin = await login(ctx.baseUrl, 'MAT-0102', 'NewPassword99!');
    assert.equal(relogin.user.matricule, 'MAT-0102');
  } finally {
    await ctx.close();
  }
});

test('backend password reset sends token via email transport in production without leaking it in HTTP response', async () => {
  const ctx = await startBackendTestServer({
    NODE_ENV: 'production',
    SMTP_HOST: 'smtp.organisation.local',
  });
  try {
    const res = await fetch(`${ctx.baseUrl}/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricule: 'MAT-0102' }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { accepted: boolean; emailConfigured: boolean; resetToken?: string };
    assert.equal(body.accepted, true);
    assert.equal(body.emailConfigured, true);
    assert.equal(body.resetToken, undefined);

    assert.equal(ctx.sentEmails.length, 1);
    assert.equal(ctx.sentEmails[0].to, 'camille.laurent@organisation.local');
    const match = ctx.sentEmails[0].bodyText.match(/([A-F0-9]{32})/);
    assert.ok(match);

    const confirmRes = await fetch(`${ctx.baseUrl}/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matricule: 'MAT-0102',
        token: match[1],
        newPassword: 'ResetViaEmail99!',
      }),
    });
    assert.equal(confirmRes.status, 200);
  } finally {
    await ctx.close();
  }
});

test('backend admin & HR: user unlock/deactivate, team update, notification retry, HR history, and CSV export', async () => {
  const ctx = await startBackendTestServer();
  try {
    const admin = await login(ctx.baseUrl, 'MAT-0001', 'InitialPass123!');
    const hr = await login(ctx.baseUrl, 'MAT-0301', 'InitialPass123!');
    const manager = await login(ctx.baseUrl, 'MAT-0101', 'InitialPass123!');
    const thomas = await login(ctx.baseUrl, 'MAT-0103', 'InitialPass123!');

    // 1. Deactivate Thomas -> existing session is immediately revoked
    const deactivateRes = await fetch(`${ctx.baseUrl}/admin/users/${thomas.user.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({ isActive: false, unlockAccount: true }),
    });
    assert.equal(deactivateRes.status, 200);
    const deactivatedUser = (await deactivateRes.json()) as UserProfile;
    assert.equal(deactivatedUser.isActive, false);

    const thomasMe = await fetch(`${ctx.baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${thomas.token}` },
    });
    assert.equal(thomasMe.status, 401);

    // Admin cannot deactivate self
    const selfDeactivate = await fetch(`${ctx.baseUrl}/admin/users/${admin.user.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(selfDeactivate.status, 400);

    // 2. Update team name
    const updateTeamRes = await fetch(`${ctx.baseUrl}/admin/teams/1`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({ name: 'Support Client N1' }),
    });
    assert.equal(updateTeamRes.status, 200);
    const teamsPayload = (await updateTeamRes.json()) as { items: TeamItem[] };
    assert.ok(teamsPayload.items.some((t) => t.id === 1 && t.name === 'Support Client N1'));

    // 3. Create leave request with CSV formula prefix -> verify CSV export neutralizes formula
    const camille = await login(ctx.baseUrl, 'MAT-0102', 'InitialPass123!');
    const createReqRes = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${camille.token}`,
      },
      body: JSON.stringify({
        leaveTypeId: 1,
        startDate: '2027-05-10',
        endDate: '2027-05-11',
        halfDay: 'none',
        reason: '=HYPERLINK("http://evil.example","Click")',
      }),
    });
    assert.equal(createReqRes.status, 201);
    const createdReq = (await createReqRes.json()) as { id: number };

    // 4. Simulate transient SMTP outage on approval, then recover via /admin/notifications/retry
    ctx.setFailOutbound(true);
    const approveRes = await fetch(`${ctx.baseUrl}/approvals/requests/${createdReq.id}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${manager.token}`,
      },
      body: JSON.stringify({ decision: 'approve', comment: 'Validé' }),
    });
    assert.equal(approveRes.status, 200);

    const failedLogsRes = await fetch(`${ctx.baseUrl}/admin/notifications?status=failed`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(failedLogsRes.status, 200);
    const failedLogs = (await failedLogsRes.json()) as PaginatedResult<NotificationLogItem>;
    assert.equal(failedLogs.total, 1);

    ctx.setFailOutbound(false);
    const retryRes = await fetch(`${ctx.baseUrl}/admin/notifications/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(retryRes.status, 200);
    const retryBody = (await retryRes.json()) as { requeued: number; sent: number; failed: number };
    assert.equal(retryBody.requeued, 1);
    assert.equal(retryBody.sent, 1);
    assert.equal(retryBody.failed, 0);

    // 5. HR read-only history & CSV export
    const hrHistoryRes = await fetch(`${ctx.baseUrl}/hr/history?matricule=MAT-0102`, {
      headers: { Authorization: `Bearer ${hr.token}` },
    });
    assert.equal(hrHistoryRes.status, 200);
    const hrHistory = (await hrHistoryRes.json()) as PaginatedResult<BalanceTransactionItem>;
    assert.ok(hrHistory.total >= 2);

    const csvRes = await fetch(`${ctx.baseUrl}/hr/requests/export?matricule=MAT-0102`, {
      headers: { Authorization: `Bearer ${hr.token}` },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') ?? '', /text\/csv/);
    const csvText = await csvRes.text();
    assert.match(csvText, /'=HYPERLINK/);
  } finally {
    await ctx.close();
  }
});
