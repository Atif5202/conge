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
  LeaveRequestItem,
  NotificationLogItem,
  PaginatedResult,
} from '../src/shared/types';

async function startTestServer() {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2, true);
  await prepareDemoAccountsForTest(db, 'TestPassword123!');
  const config = loadEnvConfig({
    PORT: '0',
    SESSION_SECRET: 'integration-secret',
    DEFAULT_MONTHLY_ACCRUAL: '2',
  });
  const sentEmails: EmailPayload[] = [];
  const { app } = createApiApp(db, config, {
    emailTransport: async (payload) => {
      sentEmails.push(payload);
    },
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  return {
    baseUrl,
    sentEmails,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

async function loginAs(baseUrl: string, matricule: string, password: string) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matricule, password }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as AuthSessionResponse;
}

test('E2E flows: RBAC isolation, request -> approve -> email -> balance, reject, cancel', async () => {
  const ctx = await startTestServer();
  try {
    // Accounts in this test are isolated test fixtures, not production bootstrap accounts.
    const bootstrapRes = await fetch(`${ctx.baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matricule: 'MAT-9999',
        firstName: 'Test',
        lastName: 'Admin',
        email: 'test.admin@organisation.local',
        password: 'TestPassword123!',
      }),
    });
    assert.equal(bootstrapRes.status, 409);

    // The bootstrap endpoint remains closed when any account already exists.
    const dupBootstrap = await fetch(`${ctx.baseUrl}/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matricule: 'MAT-9999',
        firstName: 'Test',
        lastName: 'Admin',
        email: 'test.admin@organisation.local',
        password: 'TestPassword123!',
      }),
    });
    assert.equal(dupBootstrap.status, 409);

    const agentCamille = await loginAs(ctx.baseUrl, 'MAT-0102', 'TestPassword123!');
    const managerSupport = await loginAs(ctx.baseUrl, 'MAT-0101', 'TestPassword123!');
    const managerProduct = await loginAs(ctx.baseUrl, 'MAT-0201', 'TestPassword123!');
    const hrClaire = await loginAs(ctx.baseUrl, 'MAT-0301', 'TestPassword123!');
    const adminMarc = await loginAs(ctx.baseUrl, 'MAT-0001', 'TestPassword123!');

    // 2. Server-side RBAC enforcement
    const agentOnAdmin = await fetch(`${ctx.baseUrl}/admin/balances`, {
      headers: { Authorization: `Bearer ${agentCamille.token}` },
    });
    assert.equal(agentOnAdmin.status, 403);

    const hrOnAdmin = await fetch(`${ctx.baseUrl}/admin/config`, {
      headers: { Authorization: `Bearer ${hrClaire.token}` },
    });
    assert.equal(hrOnAdmin.status, 403);

    const hrOnBalances = await fetch(`${ctx.baseUrl}/hr/balances`, {
      headers: { Authorization: `Bearer ${hrClaire.token}` },
    });
    assert.equal(hrOnBalances.status, 200);

    // 3. Agent creates leave request (valid) -> overlap blocked -> negative balance blocked
    const createRes = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agentCamille.token}`,
      },
      body: JSON.stringify({
        leaveTypeId: 1,
        startDate: '2027-02-08',
        endDate: '2027-02-10',
        halfDay: 'none',
        reason: 'Séjour hiver',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdReq = (await createRes.json()) as LeaveRequestItem;
    assert.equal(createdReq.workingDays, 3);
    assert.equal(createdReq.status, 'pending');

    // Overlap rejected
    const overlapRes = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agentCamille.token}`,
      },
      body: JSON.stringify({
        leaveTypeId: 1,
        startDate: '2027-02-09',
        endDate: '2027-02-12',
        halfDay: 'none',
        reason: 'Chevauchement',
      }),
    });
    assert.equal(overlapRes.status, 409);

    // Insufficient balance rejected (no negative balance allowed)
    const tooLongRes = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agentCamille.token}`,
      },
      body: JSON.stringify({
        leaveTypeId: 1,
        startDate: '2027-06-01',
        endDate: '2027-08-31',
        halfDay: 'none',
        reason: 'Trop long',
      }),
    });
    assert.equal(tooLongRes.status, 400);

    // 4. Manager team-only isolation: Product manager cannot approve Support agent
    const crossTeamRes = await fetch(
      `${ctx.baseUrl}/approvals/requests/${createdReq.id}/decision`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerProduct.token}`,
        },
        body: JSON.stringify({ decision: 'approve', comment: 'Test' }),
      },
    );
    assert.equal(crossTeamRes.status, 403);

    // Manager cannot approve own request
    const mgrOwnCreate = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerSupport.token}`,
      },
      body: JSON.stringify({
        leaveTypeId: 1,
        startDate: '2027-03-01',
        endDate: '2027-03-02',
        halfDay: 'none',
        reason: 'Demande manager',
      }),
    });
    assert.equal(mgrOwnCreate.status, 201);
    const mgrOwnReq = (await mgrOwnCreate.json()) as LeaveRequestItem;

    const selfApproveRes = await fetch(
      `${ctx.baseUrl}/approvals/requests/${mgrOwnReq.id}/decision`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerSupport.token}`,
        },
        body: JSON.stringify({ decision: 'approve', comment: 'Auto' }),
      },
    );
    assert.equal(selfApproveRes.status, 403);

    // 5. Support Manager approves Camille's request -> balance deducted & email sent
    const approveRes = await fetch(
      `${ctx.baseUrl}/approvals/requests/${createdReq.id}/decision`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerSupport.token}`,
        },
        body: JSON.stringify({ decision: 'approve', comment: 'Bon séjour' }),
      },
    );
    assert.equal(approveRes.status, 200);
    const approvedReq = (await approveRes.json()) as LeaveRequestItem;
    assert.equal(approvedReq.status, 'approved');

    assert.equal(ctx.sentEmails.length, 1);
    assert.match(ctx.sentEmails[0].bodyText, /Congés payés/);
    assert.match(ctx.sentEmails[0].bodyText, /Solde restant : 21/);

    const camilleMeAfterApprove = await fetch(`${ctx.baseUrl}/balances/me`, {
      headers: { Authorization: `Bearer ${agentCamille.token}` },
    });
    const balOverview = (await camilleMeAfterApprove.json()) as {
      availableDays: number;
      transactions: PaginatedResult<BalanceTransactionItem>;
    };
    assert.equal(balOverview.availableDays, 21);

    // 6. Agent cancels approved request -> balance re-credited to 24
    const cancelRes = await fetch(`${ctx.baseUrl}/leave-requests/${createdReq.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentCamille.token}` },
    });
    assert.equal(cancelRes.status, 200);
    const cancelJson = (await cancelRes.json()) as { request: LeaveRequestItem; refunded: boolean };
    assert.equal(cancelJson.refunded, true);
    assert.equal(cancelJson.request.status, 'cancelled');

    const camilleMeAfterCancel = await fetch(`${ctx.baseUrl}/balances/me`, {
      headers: { Authorization: `Bearer ${agentCamille.token}` },
    });
    const balAfterCancel = (await camilleMeAfterCancel.json()) as { availableDays: number };
    assert.equal(balAfterCancel.availableDays, 24);

    // 7. Refusal requires comment & sends email
    const req2Res = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agentCamille.token}`,
      },
      body: JSON.stringify({
        leaveTypeId: 2,
        startDate: '2027-04-05',
        endDate: '2027-04-06',
        halfDay: 'none',
        reason: 'Congé avril',
      }),
    });
    assert.equal(req2Res.status, 201);
    const req2 = (await req2Res.json()) as LeaveRequestItem;

    const rejectMissingComment = await fetch(
      `${ctx.baseUrl}/approvals/requests/${req2.id}/decision`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerSupport.token}`,
        },
        body: JSON.stringify({ decision: 'reject', comment: '' }),
      },
    );
    assert.equal(rejectMissingComment.status, 400);

    const rejectOk = await fetch(`${ctx.baseUrl}/approvals/requests/${req2.id}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerSupport.token}`,
      },
      body: JSON.stringify({ decision: 'reject', comment: 'Charge équipe élevée' }),
    });
    assert.equal(rejectOk.status, 200);
    assert.equal(ctx.sentEmails.length, 2);
    assert.match(ctx.sentEmails[1].subject, /refusé/);

    // 8. Admin search by matricule, notification logs, and OpenAPI endpoint
    const adminSearchRes = await fetch(
      `${ctx.baseUrl}/admin/requests?matricule=MAT-0102&month=2027-04`,
      { headers: { Authorization: `Bearer ${adminMarc.token}` } },
    );
    assert.equal(adminSearchRes.status, 200);
    const adminSearchData = (await adminSearchRes.json()) as PaginatedResult<LeaveRequestItem>;
    assert.equal(adminSearchData.items.length, 1);
    assert.equal(adminSearchData.items[0].matricule, 'MAT-0102');

    const notifLogsRes = await fetch(`${ctx.baseUrl}/admin/notifications`, {
      headers: { Authorization: `Bearer ${adminMarc.token}` },
    });
    assert.equal(notifLogsRes.status, 200);
    const notifLogs = (await notifLogsRes.json()) as PaginatedResult<NotificationLogItem>;
    assert.equal(notifLogs.total, 2);

    const openApiRes = await fetch(`${ctx.baseUrl}/openapi.json`);
    assert.equal(openApiRes.status, 200);
  } finally {
    await ctx.close();
  }
});
