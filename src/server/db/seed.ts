import crypto from 'node:crypto';
import type { Database } from './connection';
import { getCurrentYearMonthUtc } from '../../shared/working-days';
import { runInTransaction } from './connection';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

const SEEDED_ROLES = [
  ['agent', 'Agent'],
  ['manager', 'Manager'],
  ['hr', 'Ressources Humaines'],
  ['admin', 'Administrateur'],
  ['superadmin', 'Super Administrateur'],
] as const;

const SEEDED_LEAVE_TYPES = [
  ['CP', 'Congé payé'],
  ['RTT', 'RTT'],
  ['FAMILLE', 'Événement familial'],
  ['PERM_EXC', 'Permission exceptionnelle'],
  ['PERM_MAL', 'Permission Maladie'],
] as const;

const SEEDED_HOLIDAYS: Array<[string, string]> = [
  ['2026-01-01', "Jour de l'an"],
  ['2026-04-06', 'Lundi de Pâques'],
  ['2026-05-01', 'Fête du Travail'],
  ['2026-05-08', 'Victoire 1945'],
  ['2026-05-14', 'Ascension'],
  ['2026-05-25', 'Lundi de Pentecôte'],
  ['2026-07-14', 'Fête nationale'],
  ['2026-08-15', 'Assomption'],
  ['2026-11-01', 'Toussaint'],
  ['2026-11-11', 'Armistice 1918'],
  ['2026-12-25', 'Noël'],
  ['2027-01-01', "Jour de l'an"],
  ['2027-03-29', 'Lundi de Pâques'],
  ['2027-05-01', 'Fête du Travail'],
  ['2027-05-06', 'Ascension'],
  ['2027-05-08', 'Victoire 1945'],
  ['2027-05-17', 'Lundi de Pentecôte'],
  ['2027-07-14', 'Fête nationale'],
  ['2027-08-15', 'Assomption'],
  ['2027-11-01', 'Toussaint'],
  ['2027-11-11', 'Armistice 1918'],
  ['2027-12-25', 'Noël'],
];

const LEGACY_DEMO_USERS = [
  ['MAT-0001', 'marc.lefevre@organisation.local'],
  ['MAT-0101', 'sophie.martin@organisation.local'],
  ['MAT-0102', 'camille.laurent@organisation.local'],
  ['MAT-0103', 'thomas.bernard@organisation.local'],
  ['MAT-0201', 'lucas.petit@organisation.local'],
  ['MAT-0202', 'nadia.moreau@organisation.local'],
  ['MAT-0301', 'claire.dubois@organisation.local'],
] as const;

async function removeUnclaimedLegacyDemoData(db: Database): Promise<void> {
  const users = await db
    .prepare('SELECT id, matricule, email, password_hash AS passwordHash FROM users')
    .all();
  const expectedIdentities = new Set(LEGACY_DEMO_USERS.map(([matricule, email]) => `${matricule}:${email}`));
  const isExactUnclaimedDemoSet =
    users.length === expectedIdentities.size &&
    users.every(
      (user) =>
        user.passwordHash === null &&
        expectedIdentities.has(`${String(user.matricule)}:${String(user.email)}`),
    );
  if (!isExactUnclaimedDemoSet) {
    return;
  }

  const safetyChecks = await db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM sessions) AS sessions,
        (SELECT COUNT(*) FROM password_resets) AS passwordResets,
        (SELECT COUNT(*) FROM notifications) AS notifications,
        (SELECT COUNT(*) FROM leave_requests) AS leaveRequests,
        (SELECT COUNT(*) FROM balance_transactions) AS balanceTransactions,
        (SELECT COUNT(*) FROM balance_transactions WHERE transaction_type = 'initial_seed') AS initialTransactions,
        (SELECT COUNT(*) FROM balance_transactions WHERE transaction_type = 'request_consumption') AS requestTransactions,
        (SELECT COUNT(*) FROM balance_transactions WHERE transaction_type = 'monthly_credit') AS monthlyTransactions,
        (SELECT COUNT(*) FROM balance_transactions WHERE transaction_type NOT IN ('initial_seed', 'request_consumption', 'monthly_credit')) AS otherTransactions,
        (SELECT COUNT(*) FROM leave_balances) AS leaveBalances,
        (SELECT COUNT(*) FROM teams) AS teams
    `)
    .get();
  if (
    Number(safetyChecks?.sessions) !== 0 ||
    Number(safetyChecks?.passwordResets) !== 0 ||
    Number(safetyChecks?.notifications) !== 0 ||
    Number(safetyChecks?.leaveRequests) !== 3 ||
    Number(safetyChecks?.initialTransactions) !== 7 ||
    Number(safetyChecks?.requestTransactions) !== 1 ||
    Number(safetyChecks?.monthlyTransactions) > 7 ||
    Number(safetyChecks?.otherTransactions) !== 0 ||
    Number(safetyChecks?.balanceTransactions) !==
      8 + Number(safetyChecks?.monthlyTransactions) ||
    Number(safetyChecks?.leaveBalances) !== 7 ||
    Number(safetyChecks?.teams) !== 2
  ) {
    return;
  }

  const demoTeamCount = await db
    .prepare('SELECT COUNT(*) AS count FROM teams WHERE name IN (?, ?)')
    .get(['Support Client', 'Produit & Ingénierie']);
  if (Number(demoTeamCount?.count) !== 2) {
    return;
  }

  await runInTransaction(db, async () => {
    await db.prepare('DELETE FROM notifications').run();
    await db.prepare('DELETE FROM balance_transactions').run();
    await db.prepare('DELETE FROM leave_requests').run();
    await db.prepare('DELETE FROM leave_balances').run();
    await db.prepare('UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id IS NOT NULL').run();
    await db.prepare('DELETE FROM users').run();
    await db.prepare('DELETE FROM teams').run();
    await db
      .prepare("UPDATE app_config SET value = 'pending', updated_at_utc = ? WHERE `key` = 'bootstrap_status'")
      .run([new Date().toISOString()]);
  });
}

export async function seedDatabase(
  db: Database,
  defaultMonthlyAccrual = 2,
  includeDemoData = false,
): Promise<void> {
  await removeUnclaimedLegacyDemoData(db);
  const existingUserCountRow = await db
    .prepare('SELECT COUNT(*) as count FROM users')
    .get();
  const existingUserCount = Number((existingUserCountRow as { count: number })?.count ?? 0);
  const now = new Date().toISOString();
  const currentPeriod = getCurrentYearMonthUtc();
  let defaultOrgId: number;

  await runInTransaction(db, async () => {
    for (const [code, label] of SEEDED_ROLES) {
      const role = await db.prepare('SELECT id FROM roles WHERE code = ?').get([code]);
      if (!role) {
        await db.prepare('INSERT INTO roles (code, label) VALUES (?, ?)').run([code, label]);
      }
    }

    // Crée l'organisation par défaut si elle n'existe pas encore.
    const defaultOrg = await db
      .prepare("SELECT id FROM organizations WHERE code = 'DEFAULT'")
      .get();
    if (!defaultOrg) {
      const orgResult = await db.prepare(
        'INSERT INTO organizations (name, code, slug, is_active, created_at_utc) VALUES (?, ?, ?, 1, ?)',
      ).run(['Organisation par défaut', 'DEFAULT', 'default-org', now]);
      defaultOrgId = Number(orgResult.lastInsertRowid);
    } else {
      defaultOrgId = Number(defaultOrg.id);
    }

    // Lie toutes les lignes existantes à l'organisation par défaut.
    await db.prepare("UPDATE users SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE teams SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE leave_requests SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE leave_balances SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE balance_transactions SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE notifications SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE audit_logs SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE sessions SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE password_resets SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE leave_types SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE holidays SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE leave_request_attachments SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE leave_type_balances SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE manual_balance_adjustments SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);
    await db.prepare("UPDATE approval_workflow_config SET organization_id = ? WHERE organization_id IS NULL").run([defaultOrgId]);

    // Les 3 types de congé par défaut sont toujours créés s'ils n'existent pas,
    // même si d'autres types sont déjà présents en base.
    const insertLeaveType = db.prepare(
      'INSERT INTO leave_types (code, label, is_active, is_system, organization_id) VALUES (?, ?, 1, 1, ?) ON DUPLICATE KEY UPDATE is_system = 1',
    );
    for (const [code, label] of SEEDED_LEAVE_TYPES) {
      await insertLeaveType.run([code, label, defaultOrgId]);
    }

    const holidayCount = await db.prepare('SELECT COUNT(*) AS count FROM holidays').get();
    if (Number(holidayCount?.count ?? 0) === 0) {
      const insertHoliday = db.prepare(
        'INSERT INTO holidays (holiday_date, label, organization_id) VALUES (?, ?, ?)',
      );
      for (const [holidayDate, label] of SEEDED_HOLIDAYS) {
        await insertHoliday.run([holidayDate, label, defaultOrgId]);
      }
    }

    for (const [key, value] of [
      ['monthly_accrual_days', String(defaultMonthlyAccrual)],
      ['last_accrual_period', currentPeriod],
    ]) {
      const existing = await db
        .prepare('SELECT `key` FROM app_config WHERE `key` = ?')
        .get([key]);
      if (!existing) {
        await db
          .prepare('INSERT INTO app_config (`key`, value, updated_at_utc) VALUES (?, ?, ?)')
          .run([key, value, now]);
      }
    }

    const bootstrapStatus = await db
      .prepare("SELECT value FROM app_config WHERE `key` = 'bootstrap_status'")
      .get();
    if (!bootstrapStatus) {
      await db
        .prepare('INSERT INTO app_config (`key`, value, updated_at_utc) VALUES (?, ?, ?)')
        .run(['bootstrap_status', existingUserCount > 0 ? 'complete' : 'pending', now]);
    }
  });

  if (!includeDemoData || existingUserCount > 0) {
    return;
  }

  await runInTransaction(db, async () => {
    const getRoleId = async (code: string): Promise<number> => {
      const row = await db.prepare('SELECT id FROM roles WHERE code = ?').get([code]);
      return Number((row as { id: number })?.id);
    };

    const insertTeam = db.prepare('INSERT INTO teams (name, manager_user_id, organization_id) VALUES (?, NULL, ?)');
    const supportTeamResult = await insertTeam.run(['Support Client', defaultOrgId]);
    const supportTeamId = supportTeamResult.lastInsertRowid;
    const productTeamResult = await insertTeam.run(['Produit & Ingénierie', defaultOrgId]);
    const productTeamId = productTeamResult.lastInsertRowid;

    const DEMO_PASSWORD = hashPassword('Conge2026!');

    const insertUser = db.prepare(`
      INSERT INTO users (matricule, first_name, last_name, email, role_id, team_id, organization_id, time_zone, password_hash, is_active, created_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Europe/Paris', ?, 1, ?)
    `);

    const adminResult = await insertUser.run([
      'MAT-0001', 'Marc', 'Lefèvre', 'marc.lefevre@organisation.local',
      await getRoleId('admin'), null, defaultOrgId, DEMO_PASSWORD, now,
    ]);
    const adminId = adminResult.lastInsertRowid;

    const managerSupportResult = await insertUser.run([
      'MAT-0101', 'Sophie', 'Martin', 'sophie.martin@organisation.local',
      await getRoleId('manager'), supportTeamId, defaultOrgId, DEMO_PASSWORD, now,
    ]);
    const managerSupportId = managerSupportResult.lastInsertRowid;

    const agentCamilleResult = await insertUser.run([
      'MAT-0102', 'Camille', 'Laurent', 'camille.laurent@organisation.local',
      await getRoleId('agent'), supportTeamId, defaultOrgId, DEMO_PASSWORD, now,
    ]);
    const agentCamilleId = agentCamilleResult.lastInsertRowid;

    const agentThomasResult = await insertUser.run([
      'MAT-0103', 'Thomas', 'Bernard', 'thomas.bernard@organisation.local',
      await getRoleId('agent'), supportTeamId, defaultOrgId, DEMO_PASSWORD, now,
    ]);
    const agentThomasId = agentThomasResult.lastInsertRowid;

    const managerProductResult = await insertUser.run([
      'MAT-0201', 'Lucas', 'Petit', 'lucas.petit@organisation.local',
      await getRoleId('manager'), productTeamId, defaultOrgId, DEMO_PASSWORD, now,
    ]);
    const managerProductId = managerProductResult.lastInsertRowid;

    const agentNadiaResult = await insertUser.run([
      'MAT-0202', 'Nadia', 'Moreau', 'nadia.moreau@organisation.local',
      await getRoleId('agent'), productTeamId, defaultOrgId, DEMO_PASSWORD, now,
    ]);
    const agentNadiaId = agentNadiaResult.lastInsertRowid;

    const hrClaireResult = await insertUser.run([
      'MAT-0301', 'Claire', 'Dubois', 'claire.dubois@organisation.local',
      await getRoleId('hr'), null, defaultOrgId, DEMO_PASSWORD, now,
    ]);
    const hrClaireId = hrClaireResult.lastInsertRowid;

    const updateTeamManager = db.prepare('UPDATE teams SET manager_user_id = ? WHERE id = ?');
    await updateTeamManager.run([managerSupportId, supportTeamId]);
    await updateTeamManager.run([managerProductId, productTeamId]);

    const cpRow = await db.prepare('SELECT id FROM leave_types WHERE code = ?').get(['CP']);
    const rttRow = await db.prepare('SELECT id FROM leave_types WHERE code = ?').get(['RTT']);
    if (!cpRow || !rttRow) {
      throw new Error('Required leave types are missing from the seeded catalog.');
    }
    const cpTypeId = Number(cpRow.id);
    const rttTypeId = Number(rttRow.id);

    const initialBalances: Array<[number, number]> = [
      [adminId, 24],
      [managerSupportId, 22],
      [agentCamilleId, 24],
      [agentThomasId, 16],
      [managerProductId, 20],
      [agentNadiaId, 18],
      [hrClaireId, 24],
    ];

    const insertBalance = db.prepare(
      'INSERT INTO leave_balances (user_id, organization_id, available_days, updated_at_utc) VALUES (?, ?, ?, ?)',
    );
    const insertTx = db.prepare(`
      INSERT INTO balance_transactions
      (user_id, organization_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
      VALUES (?, ?, NULL, 'initial_seed', ?, ?, NULL, 'Solde initial reporté', ?, ?)
    `);

    for (const [userId, days] of initialBalances) {
      await insertBalance.run([userId, defaultOrgId, days, now]);
      await insertTx.run([userId, defaultOrgId, days, days, adminId, now]);
    }

    const insertRequest = db.prepare(`
      INSERT INTO leave_requests
      (user_id, organization_id, leave_type_id, start_date, end_date, half_day, working_days, reason, status, decision_comment, decided_by_user_id, decided_at_utc, created_at_utc, updated_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    await insertRequest.run([
      agentCamilleId, defaultOrgId, cpTypeId, '2026-12-21', '2026-12-24',
      'none', 4, "Congés de fin d'année en famille",
      'pending', null, null, null, now, now,
    ]);

    const approvedReqResult = await insertRequest.run([
      agentThomasId, defaultOrgId, rttTypeId, '2026-12-17', '2026-12-18',
      'none', 2, 'Rendez-vous personnels',
      'approved', 'Validé pour l\'équipe Support.', managerSupportId, now, now, now,
    ]);
    const approvedReqId = approvedReqResult.lastInsertRowid;

    await db.prepare('UPDATE leave_balances SET available_days = available_days - 2, organization_id = ? WHERE user_id = ?').run([defaultOrgId, agentThomasId]);
    await db.prepare(`
      INSERT INTO balance_transactions
      (user_id, organization_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
      VALUES (?, ?, ?, 'request_consumption', -2, 14, NULL, 'Décompte congé validé', ?, ?)
    `).run([agentThomasId, defaultOrgId, approvedReqId, managerSupportId, now]);

    await insertRequest.run([
      agentNadiaId, defaultOrgId, cpTypeId, '2026-12-28', '2026-12-30',
      'none', 3, 'Déplacement familial',
      'pending', null, null, null, now, now,
    ]);
  });
}
