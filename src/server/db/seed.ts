import type { Database } from './connection';
import { getCurrentYearMonthUtc } from '../../shared/working-days';
import { runInTransaction } from './connection';

export async function seedDatabase(db: Database, defaultMonthlyAccrual = 2): Promise<void> {
  const existingUserCountRow = await db
    .prepare('SELECT COUNT(*) as count FROM users')
    .get();
  const existingUserCount = Number((existingUserCountRow as { count: number })?.count ?? 0);

  if (existingUserCount > 0) {
    return;
  }

  const now = new Date().toISOString();
  const currentPeriod = getCurrentYearMonthUtc();

  await runInTransaction(db, async () => {
    const insertRole = db.prepare('INSERT INTO roles (code, label) VALUES (?, ?)');
    await insertRole.run(['agent', 'Agent']);
    await insertRole.run(['manager', 'Manager']);
    await insertRole.run(['hr', 'Ressources Humaines']);
    await insertRole.run(['admin', 'Administrateur']);

    const getRoleId = async (code: string): Promise<number> => {
      const row = await db.prepare('SELECT id FROM roles WHERE code = ?').get([code]);
      return Number((row as { id: number })?.id);
    };

    const insertTeam = db.prepare('INSERT INTO teams (name, manager_user_id) VALUES (?, NULL)');
    const supportTeamResult = await insertTeam.run(['Support Client']);
    const supportTeamId = supportTeamResult.lastInsertRowid;
    const productTeamResult = await insertTeam.run(['Produit & Ingénierie']);
    const productTeamId = productTeamResult.lastInsertRowid;

    const insertUser = db.prepare(`
      INSERT INTO users (matricule, first_name, last_name, email, role_id, team_id, time_zone, password_hash, is_active, created_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, 'Europe/Paris', NULL, 1, ?)
    `);

    const adminResult = await insertUser.run([
      'MAT-0001', 'Marc', 'Lefèvre', 'marc.lefevre@organisation.local',
      await getRoleId('admin'), null, now,
    ]);
    const adminId = adminResult.lastInsertRowid;

    const managerSupportResult = await insertUser.run([
      'MAT-0101', 'Sophie', 'Martin', 'sophie.martin@organisation.local',
      await getRoleId('manager'), supportTeamId, now,
    ]);
    const managerSupportId = managerSupportResult.lastInsertRowid;

    const agentCamilleResult = await insertUser.run([
      'MAT-0102', 'Camille', 'Laurent', 'camille.laurent@organisation.local',
      await getRoleId('agent'), supportTeamId, now,
    ]);
    const agentCamilleId = agentCamilleResult.lastInsertRowid;

    const agentThomasResult = await insertUser.run([
      'MAT-0103', 'Thomas', 'Bernard', 'thomas.bernard@organisation.local',
      await getRoleId('agent'), supportTeamId, now,
    ]);
    const agentThomasId = agentThomasResult.lastInsertRowid;

    const managerProductResult = await insertUser.run([
      'MAT-0201', 'Lucas', 'Petit', 'lucas.petit@organisation.local',
      await getRoleId('manager'), productTeamId, now,
    ]);
    const managerProductId = managerProductResult.lastInsertRowid;

    const agentNadiaResult = await insertUser.run([
      'MAT-0202', 'Nadia', 'Moreau', 'nadia.moreau@organisation.local',
      await getRoleId('agent'), productTeamId, now,
    ]);
    const agentNadiaId = agentNadiaResult.lastInsertRowid;

    const hrClaireResult = await insertUser.run([
      'MAT-0301', 'Claire', 'Dubois', 'claire.dubois@organisation.local',
      await getRoleId('hr'), null, now,
    ]);
    const hrClaireId = hrClaireResult.lastInsertRowid;

    const updateTeamManager = db.prepare('UPDATE teams SET manager_user_id = ? WHERE id = ?');
    await updateTeamManager.run([managerSupportId, supportTeamId]);
    await updateTeamManager.run([managerProductId, productTeamId]);

    const insertLeaveType = db.prepare('INSERT INTO leave_types (code, label, is_active) VALUES (?, ?, 1)');
    const cpResult = await insertLeaveType.run(['CP', 'Congés payés']);
    const cpTypeId = cpResult.lastInsertRowid;
    const rttResult = await insertLeaveType.run(['RTT', 'RTT']);
    const rttTypeId = rttResult.lastInsertRowid;
    await insertLeaveType.run(['FAMILLE', 'Événement familial']);
    await insertLeaveType.run(['SANS_SOLDE', 'Congé exceptionnel']);

    const holidays: Array<[string, string]> = [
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

    const insertHoliday = db.prepare('INSERT INTO holidays (holiday_date, label) VALUES (?, ?)');
    for (const [holidayDate, label] of holidays) {
      await insertHoliday.run([holidayDate, label]);
    }

    const insertConfig = db.prepare('INSERT INTO app_config (`key`, value, updated_at_utc) VALUES (?, ?, ?)');
    await insertConfig.run(['monthly_accrual_days', String(defaultMonthlyAccrual), now]);
    await insertConfig.run(['last_accrual_period', currentPeriod, now]);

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
      'INSERT INTO leave_balances (user_id, available_days, updated_at_utc) VALUES (?, ?, ?)',
    );
    const insertTx = db.prepare(`
      INSERT INTO balance_transactions
      (user_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
      VALUES (?, NULL, 'initial_seed', ?, ?, NULL, 'Solde initial reporté', ?, ?)
    `);

    for (const [userId, days] of initialBalances) {
      await insertBalance.run([userId, days, now]);
      await insertTx.run([userId, days, days, adminId, now]);
    }

    const insertRequest = db.prepare(`
      INSERT INTO leave_requests
      (user_id, leave_type_id, start_date, end_date, half_day, working_days, reason, status, decision_comment, decided_by_user_id, decided_at_utc, created_at_utc, updated_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    await insertRequest.run([
      agentCamilleId, cpTypeId, '2026-12-21', '2026-12-24',
      'none', 4, "Congés de fin d'année en famille",
      'pending', null, null, null, now, now,
    ]);

    const approvedReqResult = await insertRequest.run([
      agentThomasId, rttTypeId, '2026-12-17', '2026-12-18',
      'none', 2, 'Rendez-vous personnels',
      'approved', 'Validé pour l\'équipe Support.', managerSupportId, now, now, now,
    ]);
    const approvedReqId = approvedReqResult.lastInsertRowid;

    await db.prepare('UPDATE leave_balances SET available_days = available_days - 2 WHERE user_id = ?').run([agentThomasId]);
    await db.prepare(`
      INSERT INTO balance_transactions
      (user_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
      VALUES (?, ?, 'request_consumption', -2, 14, NULL, 'Décompte congé validé', ?, ?)
    `).run([agentThomasId, approvedReqId, managerSupportId, now]);

    await insertRequest.run([
      agentNadiaId, cpTypeId, '2026-12-28', '2026-12-30',
      'none', 3, 'Déplacement familial',
      'pending', null, null, null, now, now,
    ]);
  });
}
