import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnvConfig } from '../src/server/config/env';
import { runMigrations } from '../src/server/db/migrations';
import { seedDatabase } from '../src/server/db/seed';
import { openTestDatabase, prepareDemoAccountsForTest } from './test-database';
import { AuthRepository } from '../src/server/repositories/auth-repository';
import { BalanceRepository } from '../src/server/repositories/balance-repository';
import { AuthService } from '../src/server/services/auth-service';
import { BalanceService } from '../src/server/services/balance-service';
import { NotificationService } from '../src/server/services/notification-service';
import { AuthError, ConflictError, ForbiddenError } from '../src/server/shared/errors';

async function setupTestServices() {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2, true);
  await prepareDemoAccountsForTest(db, 'ValidPass123!');
  const config = loadEnvConfig({
    PORT: '3000',
    SESSION_SECRET: 'test-session-secret',
    DEFAULT_MONTHLY_ACCRUAL: '2',
    LOCKOUT_MAX_ATTEMPTS: '3',
    LOCKOUT_MINUTES: '15',
    SMTP_HOST: 'smtp.example.test',
  });
  let resetEmail = '';
  const authService = new AuthService(db, config, {
    emailSender: async ({ bodyText }) => {
      resetEmail = bodyText;
    },
  });
  const balanceService = new BalanceService(db, config);
  return { db, config, authService, balanceService, getResetEmail: () => resetEmail };
}

test('first-run setup creates exactly one administrator and rejects invalid setup tokens', async () => {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2);

  const config = loadEnvConfig({
    NODE_ENV: 'production',
    ADMIN_SETUP_TOKEN: 'a-secure-first-run-setup-token-123456',
    SESSION_SECRET: 'test-session-secret-with-at-least-32-chars',
  });
  const authService = new AuthService(db, config);
  const status = await authService.getBootstrapStatus();
  assert.equal(status.needsBootstrap, true);
  assert.equal(status.setupAvailable, true);
  assert.equal(status.setupTokenRequired, true);

  const adminInput = {
    matricule: 'MAT-ADMIN',
    firstName: 'Alex',
    lastName: 'Administrateur',
    email: 'alex.admin@example.test',
    password: 'StrongAdminPass123!',
    setupToken: 'invalid-setup-token',
  };
  await assert.rejects(() => authService.bootstrapAdministrator(adminInput), ForbiddenError);

  const validInput = { ...adminInput, setupToken: config.adminSetupToken };
  const results = await Promise.allSettled([
    authService.bootstrapAdministrator(validInput),
    authService.bootstrapAdministrator(validInput),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(
    results.filter(
      (result) =>
        result.status === 'rejected' && result.reason instanceof ConflictError,
    ).length,
    1,
  );

  const userCount = await db.prepare('SELECT COUNT(*) AS count FROM users').get();
  assert.equal(Number(userCount?.count), 1);
  const admin = await authService.login(adminInput.matricule, adminInput.password);
  assert.equal(admin.user.role, 'superadmin');
  assert.equal((await authService.getBootstrapStatus()).needsBootstrap, false);
});

test('startup replaces only the exact unclaimed legacy demo dataset with an empty setup state', async () => {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2, true);
  await db.prepare('UPDATE users SET password_hash = NULL').run();
  const demoAdmin = await db
    .prepare("SELECT id FROM users WHERE matricule = 'MAT-0001'")
    .get();
  await db.prepare(`
    INSERT INTO audit_logs
    (actor_user_id, actor_matricule, action, target_type, target_id, details, created_at_utc)
    VALUES (?, 'MAT-0001', 'legacy_demo_audit', 'user', '1', 'Preserved audit entry', ?)
  `).run([Number(demoAdmin?.id), new Date().toISOString()]);

  await seedDatabase(db, 2);

  const userCount = await db.prepare('SELECT COUNT(*) AS count FROM users').get();
  const requestCount = await db.prepare('SELECT COUNT(*) AS count FROM leave_requests').get();
  const transactionCount = await db
    .prepare('SELECT COUNT(*) AS count FROM balance_transactions')
    .get();
  const auditCount = await db.prepare('SELECT COUNT(*) AS count FROM audit_logs').get();
  const adminRoleCount = await db
    .prepare("SELECT COUNT(*) AS count FROM roles WHERE code = 'admin'")
    .get();
  const bootstrapStatus = await db
    .prepare("SELECT value FROM app_config WHERE `key` = 'bootstrap_status'")
    .get();

  assert.equal(Number(userCount?.count), 0);
  assert.equal(Number(requestCount?.count), 0);
  assert.equal(Number(transactionCount?.count), 0);
  assert.equal(Number(auditCount?.count), 1);
  const auditActor = await db
    .prepare("SELECT actor_user_id AS actorUserId FROM audit_logs WHERE action = 'legacy_demo_audit'")
    .get();
  assert.equal(auditActor?.actorUserId, null);
  assert.equal(Number(adminRoleCount?.count), 1);
  assert.equal(bootstrapStatus?.value, 'pending');
});

test('monthly accrual adds configurable rate and is idempotent per period', async () => {
  const { db, authService, balanceService } = await setupTestServices();
  const authRepo = new AuthRepository(db);
  const camille = (await authRepo.findUserByMatricule('MAT-0102'))!;

  const before = await balanceService.getUserBalanceOverview({
    userId: camille.id,
    page: 1,
    pageSize: 10,
  });
  const firstRun = await balanceService.runMonthlyAccrual('2027-01');
  assert.equal(firstRun.rate, 2);
  assert.equal(firstRun.creditedCount, 7);

  // Re-running same period must not double credit
  const secondRun = await balanceService.runMonthlyAccrual('2027-01');
  assert.equal(secondRun.creditedCount, 0);

  const after = await balanceService.getUserBalanceOverview({
    userId: camille.id,
    page: 1,
    pageSize: 10,
  });
  assert.equal(after.availableDays, before.availableDays + 2);
  void authService;
  void db;
});

test('year-end balances carry over intact without reset or cap', async () => {
  const { db, balanceService } = await setupTestServices();
  const authRepo = new AuthRepository(db);
  const camille = (await authRepo.findUserByMatricule('MAT-0102'))!;
  const balanceRepo = new BalanceRepository(db);

  const startBalance = await balanceRepo.getBalanceForUser(camille.id);
  // Accrue December 2026 and January 2027 across year boundary
  await balanceService.runMonthlyAccrual('2026-12');
  await balanceService.runMonthlyAccrual('2027-01');
  await balanceService.runMonthlyAccrual('2027-02');

  const endBalance = await balanceRepo.getBalanceForUser(camille.id);
  assert.equal(endBalance, startBalance + 6);
  void db;
});

test('account locks after configured failed login attempts and unlocks via password reset', async () => {
  const { authService, getResetEmail } = await setupTestServices();

  await assert.rejects(() => authService.login('MAT-0102', 'Wrong1'), AuthError);
  await assert.rejects(() => authService.login('MAT-0102', 'Wrong2'), AuthError);
  await assert.rejects(
    () => authService.login('MAT-0102', 'Wrong3'),
    (err: unknown) => err instanceof AuthError && err.code === 'ACCOUNT_LOCKED',
  );

  // Even correct password is rejected while locked
  await assert.rejects(
    () => authService.login('MAT-0102', 'ValidPass123!'),
    (err: unknown) => err instanceof AuthError && err.code === 'ACCOUNT_LOCKED',
  );

  const resetReq = await authService.requestPasswordReset('MAT-0102');
  assert.equal(resetReq.emailConfigured, true);
  const resetToken = getResetEmail().match(/jeton temporaire \(valide 30 minutes\) : ([A-F0-9]+)/i)?.[1];
  assert.ok(resetToken);
  await authService.confirmPasswordReset('MAT-0102', resetToken!, 'NewStrongPass9!');

  const session = await authService.login('MAT-0102', 'NewStrongPass9!');
  assert.equal(session.user.matricule, 'MAT-0102');
});

test('notification queue logs delivery failures cleanly', async () => {
  const { db, config } = await setupTestServices();
  const failingTransport = async () => {
    throw new Error('SMTP connection refused');
  };
  const notifService = new NotificationService(db, config, failingTransport);

  await notifService.enqueueDecisionEmail({
    recipientEmail: 'camille.laurent@organisation.local',
    recipientMatricule: 'MAT-0102',
    agentName: 'Camille Laurent',
    leaveRequestId: 1,
    decision: 'approve',
    leaveTypeLabel: 'Congés payés',
    startDate: '2026-12-21',
    endDate: '2026-12-24',
    workingDays: 4,
    remainingBalance: 20,
    comment: 'OK',
  });

  const result = await notifService.processQueue();
  assert.equal(result.sent, 0);
  assert.equal(result.failed, 1);

  const logs = await notifService.listLogs(1, 10);
  assert.equal(logs.items[0].status, 'failed');
  assert.equal(logs.items[0].errorMessage, 'SMTP connection refused');
  void db;
});
