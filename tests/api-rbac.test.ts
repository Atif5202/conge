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
  BalanceSummary,
  BalanceTransactionItem,
  CalendarMonthData,
  LeaveRequestItem,
  ManagerDashboardSummary,
  NotificationLogItem,
  PaginatedResult,
  TeamItem,
} from '../src/shared/types';
import { fetchWithCsrf as fetch } from './csrf-fetch';

async function startTestServer() {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2, true, {
    matricule: 'SUPERADMIN',
    firstName: 'Super',
    lastName: 'Administrateur',
    email: 'superadmin@example.test',
    password: 'TestPassword123!',
  });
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
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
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
    const bootstrapStatus = await fetch(`${ctx.baseUrl}/auth/bootstrap-status`);
    assert.equal(bootstrapStatus.status, 404);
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
    assert.equal(bootstrapRes.status, 404);

    const superAdmin = await loginAs(ctx.baseUrl, 'SUPERADMIN', 'TestPassword123!');
    const organizationsRes = await fetch(`${ctx.baseUrl}/super-admin/organizations`, {
      headers: { Authorization: `Bearer ${superAdmin.token}` },
    });
    assert.equal(organizationsRes.status, 200);
    assert.deepEqual((await organizationsRes.json()).items, []);

    const createOrganizationRes = await fetch(`${ctx.baseUrl}/super-admin/organizations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdmin.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Établissement Alpha',
        code: 'ALPHA',
        admin: {
          matricule: 'ALPHA-ADMIN',
          firstName: 'Alex',
          lastName: 'Admin',
          email: 'alpha.admin@example.test',
          initialPassword: 'AlphaPassword123!',
        },
      }),
    });
    assert.equal(createOrganizationRes.status, 201);
    const createdOrganization = await createOrganizationRes.json();
    assert.equal(createdOrganization.organization.code, 'ALPHA');
    assert.equal(createdOrganization.admin.role, 'admin');

    const establishmentAdmin = await loginAs(ctx.baseUrl, 'ALPHA-ADMIN', 'AlphaPassword123!');
    const tenantUsersRes = await fetch(`${ctx.baseUrl}/admin/users`, {
      headers: { Authorization: `Bearer ${establishmentAdmin.token}` },
    });
    assert.equal(tenantUsersRes.status, 200);
    const tenantUsers = await tenantUsersRes.json();
    assert.equal(tenantUsers.total, 1);
    assert.equal(tenantUsers.items[0].matricule, 'ALPHA-ADMIN');

    const createManagerRes = await fetch(`${ctx.baseUrl}/admin/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${establishmentAdmin.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matricule: 'ALPHA-MANAGER',
        firstName: 'Sam',
        lastName: 'Manager',
        email: 'alpha.manager@example.test',
        role: 'manager',
        teamId: null,
        initialPassword: 'ManagerPassword123!',
      }),
    });
    assert.equal(createManagerRes.status, 201);

    const forbiddenAdminCreation = await fetch(`${ctx.baseUrl}/admin/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${establishmentAdmin.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matricule: 'ALPHA-ADMIN2',
        firstName: 'Pat',
        lastName: 'Admin',
        email: 'alpha.admin2@example.test',
        role: 'admin',
        teamId: null,
        initialPassword: 'AnotherPassword123!',
      }),
    });
    assert.equal(forbiddenAdminCreation.status, 400);

    const crossTenantOrganizations = await fetch(`${ctx.baseUrl}/super-admin/organizations`, {
      headers: { Authorization: `Bearer ${establishmentAdmin.token}` },
    });
    assert.equal(crossTenantOrganizations.status, 403);

    const agentCamille = await loginAs(ctx.baseUrl, 'MAT-0102', 'TestPassword123!');
    const managerSupport = await loginAs(ctx.baseUrl, 'MAT-0101', 'TestPassword123!');
    const managerProduct = await loginAs(ctx.baseUrl, 'MAT-0201', 'TestPassword123!');
    const hrClaire = await loginAs(ctx.baseUrl, 'MAT-0301', 'TestPassword123!');
    const adminMarc = await loginAs(ctx.baseUrl, 'MAT-0001', 'TestPassword123!');

    const defaultTenantUsers = await fetch(`${ctx.baseUrl}/admin/users`, {
      headers: { Authorization: `Bearer ${adminMarc.token}` },
    });
    assert.equal(defaultTenantUsers.status, 200);
    const defaultTenantUserList = await defaultTenantUsers.json();
    assert.equal(defaultTenantUserList.total, 7);
    assert.equal(defaultTenantUserList.items.some((user: { matricule: string }) => user.matricule === 'ALPHA-ADMIN'), false);
    const defaultAdminOrganizations = await fetch(`${ctx.baseUrl}/super-admin/organizations`, {
      headers: { Authorization: `Bearer ${adminMarc.token}` },
    });
    assert.equal(defaultAdminOrganizations.status, 403);

    const adminSummaryRes = await fetch(`${ctx.baseUrl}/admin/dashboard-summary`, {
      headers: { Authorization: `Bearer ${adminMarc.token}` },
    });
    assert.equal(adminSummaryRes.status, 200);
    const adminSummary = (await adminSummaryRes.json()) as {
      totalAgents: number;
      totalManagers: number;
      totalRequests: number;
      requestsByStatus: Record<string, number>;
      leaveTypeCounts: Array<{ label: string; count: number }>;
    };
    assert.equal(adminSummary.totalAgents, 3);
    assert.equal(adminSummary.totalManagers, 2);
    assert.equal(
      Object.values(adminSummary.requestsByStatus).reduce((total, count) => total + count, 0),
      adminSummary.totalRequests,
    );
    assert.equal(
      adminSummary.leaveTypeCounts.reduce((total, item) => total + item.count, 0),
      adminSummary.totalRequests,
    );

    const managerSummaryRes = await fetch(`${ctx.baseUrl}/approvals/summary`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    assert.equal(managerSummaryRes.status, 200);
    const managerSummary = (await managerSummaryRes.json()) as ManagerDashboardSummary;
    assert.equal(managerSummary.teams.length, 1);
    assert.equal(managerSummary.totalAgents, 2);
    assert.equal(managerSummary.requestsByStatus.pending, 1);

    const managerHistoryRes = await fetch(`${ctx.baseUrl}/approvals/history?pageSize=100`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    assert.equal(managerHistoryRes.status, 200);
    const managerHistory = (await managerHistoryRes.json()) as PaginatedResult<BalanceTransactionItem>;
    assert.ok(managerHistory.items.some((transaction) => transaction.matricule === 'MAT-0101'));
    assert.ok(managerHistory.items.every((transaction) =>
      ['MAT-0101', 'MAT-0102', 'MAT-0103'].includes(transaction.matricule),
    ));

    const teamBalancesRes = await fetch(`${ctx.baseUrl}/approvals/balances`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    assert.equal(teamBalancesRes.status, 200);
    const teamBalances = (await teamBalancesRes.json()) as PaginatedResult<{ matricule: string; hireDate?: string }>;
    assert.ok(teamBalances.items.some((member) => member.matricule === 'MAT-0102'));
    assert.ok(
      teamBalances.items.every((member) => !('hireDate' in member) || member.hireDate === ''),
      'manager must not receive hireDate (HR-only field)',
    );

    // 2. Server-side RBAC enforcement
    const agentOnAdmin = await fetch(`${ctx.baseUrl}/admin/balances`, {
      headers: { Authorization: `Bearer ${agentCamille.token}` },
    });
    assert.equal(agentOnAdmin.status, 403);

    const managerOnAdmin = await fetch(`${ctx.baseUrl}/admin/balances`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    assert.equal(managerOnAdmin.status, 403);

    const managerOnHr = await fetch(`${ctx.baseUrl}/hr/balances`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    assert.equal(managerOnHr.status, 403);

    const managerOnHrCreateUser = await fetch(`${ctx.baseUrl}/hr/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${managerSupport.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matricule: 'SHOULD-NOT-WORK',
        firstName: 'No',
        lastName: 'Access',
        email: 'no.access@example.test',
        teamId: 1,
        timeZone: 'Europe/Paris',
        initialPassword: 'NoAccess123!',
      }),
    });
    assert.equal(managerOnHrCreateUser.status, 403);

    const hrOnAdmin = await fetch(`${ctx.baseUrl}/admin/config`, {
      headers: { Authorization: `Bearer ${hrClaire.token}` },
    });
    assert.equal(hrOnAdmin.status, 403);

    const hrOnAdminUsers = await fetch(`${ctx.baseUrl}/admin/users`, {
      headers: { Authorization: `Bearer ${hrClaire.token}` },
    });
    assert.equal(hrOnAdminUsers.status, 403);

    const hrOnApprovals = await fetch(`${ctx.baseUrl}/approvals/requests`, {
      headers: { Authorization: `Bearer ${hrClaire.token}` },
    });
    assert.equal(hrOnApprovals.status, 403);

    const hrOnBalances = await fetch(`${ctx.baseUrl}/hr/balances`, {
      headers: { Authorization: `Bearer ${hrClaire.token}` },
    });
    assert.equal(hrOnBalances.status, 200);
    const hrBalances = (await hrOnBalances.json()) as PaginatedResult<BalanceSummary>;
    assert.ok(hrBalances.items.length > 0);
    assert.ok(hrBalances.items.every((balance) => balance.role === 'agent'));
    assert.ok(hrBalances.items.some((balance) => Boolean(balance.hireDate)), 'HR must receive hireDate');

    const hrRequestsRes = await fetch(`${ctx.baseUrl}/hr/requests?pageSize=100`, {
      headers: { Authorization: `Bearer ${hrClaire.token}` },
    });
    assert.equal(hrRequestsRes.status, 200);
    const hrRequests = (await hrRequestsRes.json()) as PaginatedResult<LeaveRequestItem>;
    assert.ok(hrRequests.items.every((request) =>
      ['MAT-0102', 'MAT-0103', 'MAT-0202'].includes(request.matricule),
    ));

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

    const hrOnDecision = await fetch(`${ctx.baseUrl}/approvals/requests/${createdReq.id}/decision`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hrClaire.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approve', comment: 'Tentative RH' }),
    });
    assert.equal(hrOnDecision.status, 403);

    const pendingCalendarRes = await fetch(`${ctx.baseUrl}/calendar?month=2027-02`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    assert.equal(pendingCalendarRes.status, 200);
    const pendingCalendar = (await pendingCalendarRes.json()) as CalendarMonthData;
    assert.ok(pendingCalendar.absences.some(
      (absence) =>
        absence.requestId === createdReq.id &&
        absence.matricule === 'MAT-0102' &&
        absence.status === 'pending',
    ));

    const otherTeamCalendarRes = await fetch(`${ctx.baseUrl}/calendar?month=2027-02`, {
      headers: { Authorization: `Bearer ${managerProduct.token}` },
    });
    const otherTeamCalendar = (await otherTeamCalendarRes.json()) as CalendarMonthData;
    assert.ok(!otherTeamCalendar.absences.some((absence) => absence.requestId === createdReq.id));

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
    const approvedCalendarRes = await fetch(`${ctx.baseUrl}/calendar?month=2027-02`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    const approvedCalendar = (await approvedCalendarRes.json()) as CalendarMonthData;
    assert.ok(approvedCalendar.absences.some(
      (absence) => absence.requestId === createdReq.id && absence.status === 'approved',
    ));

    assert.equal(ctx.sentEmails.length, 1);
    assert.match(ctx.sentEmails[0].bodyText, /Type de congé : Congé payé/);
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
    const cancelledCalendarRes = await fetch(`${ctx.baseUrl}/calendar?month=2027-02`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    const cancelledCalendar = (await cancelledCalendarRes.json()) as CalendarMonthData;
    assert.ok(cancelledCalendar.absences.some(
      (absence) => absence.requestId === createdReq.id && absence.status === 'cancelled',
    ));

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
        leaveTypeId: 1,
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
    const rejectedCalendarRes = await fetch(`${ctx.baseUrl}/calendar?month=2027-04`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    const rejectedCalendar = (await rejectedCalendarRes.json()) as CalendarMonthData;
    assert.ok(rejectedCalendar.absences.some(
      (absence) => absence.requestId === req2.id && absence.status === 'rejected',
    ));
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

    // Managers can oversee multiple teams and process each team's requests.
    const secondTeamRes = await fetch(`${ctx.baseUrl}/admin/teams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminMarc.token}`,
      },
      body: JSON.stringify({ name: 'Support secondaire', managerUserId: managerSupport.user.id }),
    });
    assert.equal(secondTeamRes.status, 201);
    const secondTeamResult = (await secondTeamRes.json()) as { items: TeamItem[] };
    const secondTeam = secondTeamResult.items.find((team) => team.name === 'Support secondaire');
    assert.ok(secondTeam);

    const nadia = await loginAs(ctx.baseUrl, 'MAT-0202', 'TestPassword123!');
    const moveNadiaRes = await fetch(`${ctx.baseUrl}/admin/teams/${secondTeam.id}/members`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminMarc.token}`,
      },
      body: JSON.stringify({ agentUserIds: [nadia.user.id] }),
    });
    assert.equal(moveNadiaRes.status, 204);
    const invalidMembersRes = await fetch(`${ctx.baseUrl}/admin/teams/${secondTeam.id}/members`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminMarc.token}`,
      },
      body: JSON.stringify({ agentUserIds: [managerSupport.user.id] }),
    });
    assert.equal(invalidMembersRes.status, 400);
    const deleteNonEmptyTeamRes = await fetch(`${ctx.baseUrl}/admin/teams/${secondTeam.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminMarc.token}` },
    });
    assert.equal(deleteNonEmptyTeamRes.status, 409);

    const managerTeamsRes = await fetch(`${ctx.baseUrl}/approvals/teams`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    assert.equal(managerTeamsRes.status, 200);
    const managerTeams = (await managerTeamsRes.json()) as { items: TeamItem[] };
    assert.ok(managerTeams.items.some((team) => team.id === secondTeam.id));

    const movedNadia = await loginAs(ctx.baseUrl, 'MAT-0202', 'TestPassword123!');
    const nadiaRequestRes = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${movedNadia.token}`,
      },
      body: JSON.stringify({
        leaveTypeId: 1,
        startDate: '2027-05-03',
        endDate: '2027-05-03',
        halfDay: 'none',
        reason: 'Demande équipe secondaire',
      }),
    });
    assert.equal(nadiaRequestRes.status, 201);
    const nadiaRequest = (await nadiaRequestRes.json()) as LeaveRequestItem;

    const allTeamRequestsRes = await fetch(
      `${ctx.baseUrl}/approvals/requests?month=2027-05&matricule=MAT-0202`,
      { headers: { Authorization: `Bearer ${managerSupport.token}` } },
    );
    const allTeamRequests = (await allTeamRequestsRes.json()) as PaginatedResult<LeaveRequestItem>;
    assert.ok(allTeamRequests.items.some((request) => request.id === nadiaRequest.id));

    const otherManagerRequestsRes = await fetch(
      `${ctx.baseUrl}/approvals/requests?month=2027-05&matricule=MAT-0202`,
      { headers: { Authorization: `Bearer ${managerProduct.token}` } },
    );
    const otherManagerRequests = (await otherManagerRequestsRes.json()) as PaginatedResult<LeaveRequestItem>;
    assert.equal(otherManagerRequests.total, 0);

    const otherManagerRequestRes = await fetch(
      `${ctx.baseUrl}/approvals/requests/${nadiaRequest.id}/decision`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerProduct.token}`,
        },
        body: JSON.stringify({ decision: 'approve', comment: 'Validation non autorisée' }),
      },
    );
    assert.equal(otherManagerRequestRes.status, 403);

    const allTeamBalancesRes = await fetch(
      `${ctx.baseUrl}/approvals/balances?pageSize=100&matricule=MAT-0202`,
      { headers: { Authorization: `Bearer ${managerSupport.token}` } },
    );
    const allTeamBalances = (await allTeamBalancesRes.json()) as PaginatedResult<{ matricule: string }>;
    assert.ok(allTeamBalances.items.some((agent) => agent.matricule === 'MAT-0202'));
    const otherManagerBalancesRes = await fetch(
      `${ctx.baseUrl}/approvals/balances?matricule=MAT-0202`,
      { headers: { Authorization: `Bearer ${managerProduct.token}` } },
    );
    const otherManagerBalances = (await otherManagerBalancesRes.json()) as PaginatedResult<{ matricule: string }>;
    assert.equal(otherManagerBalances.total, 0);

    const nadiaDecisionRes = await fetch(
      `${ctx.baseUrl}/approvals/requests/${nadiaRequest.id}/decision`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerSupport.token}`,
        },
        body: JSON.stringify({ decision: 'approve', comment: 'Validation du responsable' }),
      },
    );
    assert.equal(nadiaDecisionRes.status, 200);

    const allTeamCalendarRes = await fetch(`${ctx.baseUrl}/calendar?month=2027-05`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    const allTeamCalendar = (await allTeamCalendarRes.json()) as CalendarMonthData;
    assert.ok(allTeamCalendar.absences.some(
      (absence) =>
        absence.requestId === nadiaRequest.id &&
        absence.teamName === 'Support secondaire' &&
        absence.status === 'approved',
    ));

    const allTeamHistoryRes = await fetch(
      `${ctx.baseUrl}/approvals/history?matricule=MAT-0202`,
      { headers: { Authorization: `Bearer ${managerSupport.token}` } },
    );
    const allTeamHistory = (await allTeamHistoryRes.json()) as PaginatedResult<BalanceTransactionItem>;
    assert.ok(allTeamHistory.items.some(
      (transaction) =>
        transaction.matricule === 'MAT-0202' &&
        transaction.teamName === 'Support secondaire',
    ));

    const allManagerHistoryRes = await fetch(`${ctx.baseUrl}/approvals/history?pageSize=100`, {
      headers: { Authorization: `Bearer ${managerSupport.token}` },
    });
    const allManagerHistory = (await allManagerHistoryRes.json()) as PaginatedResult<BalanceTransactionItem>;
    assert.ok(allManagerHistory.items.some((transaction) => transaction.matricule === 'MAT-0101'));
    assert.ok(allManagerHistory.items.some((transaction) => transaction.matricule === 'MAT-0202'));
    assert.ok(allManagerHistory.items.every((transaction) =>
      ['MAT-0101', 'MAT-0102', 'MAT-0103', 'MAT-0202'].includes(transaction.matricule),
    ));

    const temporaryTeamRes = await fetch(`${ctx.baseUrl}/admin/teams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminMarc.token}`,
      },
      body: JSON.stringify({ name: 'Équipe temporaire', managerUserId: null }),
    });
    assert.equal(temporaryTeamRes.status, 201);
    const temporaryTeam = ((await temporaryTeamRes.json()) as { items: TeamItem[] }).items.find(
      (team) => team.name === 'Équipe temporaire',
    );
    assert.ok(temporaryTeam);
    const deleteTeamRes = await fetch(`${ctx.baseUrl}/admin/teams/${temporaryTeam.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminMarc.token}` },
    });
    assert.equal(deleteTeamRes.status, 204);
  } finally {
    await ctx.close();
  }
});
