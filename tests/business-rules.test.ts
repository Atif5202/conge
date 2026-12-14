import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnvConfig } from '../src/server/config/env';
import { openDatabase } from '../src/server/db/connection';
import { runMigrations } from '../src/server/db/migrations';
import { seedDatabase } from '../src/server/db/seed';
import { AuthRepository } from '../src/server/repositories/auth-repository';
import { BalanceRepository } from '../src/server/repositories/balance-repository';
import { AuthService } from '../src/server/services/auth-service';
import { BalanceService } from '../src/server/services/balance-service';
import { NotificationService } from '../src/server/services/notification-service';
import { AuthError } from '../src/server/shared/errors';

async function setupTestServices() {
  const db = openDatabase(':memory:');
  await runMigrations(db);
  await seedDatabase(db, 2);
  const config = loadEnvConfig({
    PORT: '3000',
    DB_PATH: ':memory:',
    SESSION_SECRET: 'test-session-secret',
    DEFAULT_MONTHLY_ACCRUAL: '2',
    LOCKOUT_MAX_ATTEMPTS: '3',
    LOCKOUT_MINUTES: '15',
  });
  const authService = new AuthService(db, config);
  await authService.bootstrapAccounts('ValidPass123!');
  const balanceService = new BalanceService(db, config);
  return { db, config, authService, balanceService };
}

test('monthly accrual adds configurable rate and is idempotent per period', async () => {
  const { db, authService, balanceService } = await setupTestServices();
  const authRepo = new AuthRepository(db);
  const camille = authRepo.findUserByMatricule('MAT-0102')!;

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
  const camille = authRepo.findUserByMatricule('MAT-0102')!;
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
  const { authService } = await setupTestServices();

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
  assert.ok(resetReq.resetToken);
  await authService.confirmPasswordReset('MAT-0102', resetReq.resetToken!, 'NewStrongPass9!');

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
