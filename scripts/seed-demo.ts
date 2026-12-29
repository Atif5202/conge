/**
 * Jeu de données fictives professionnel pour la démonstration vendeur.
 * Idempotent : supprime et recrée uniquement l'établissement de code DEMO.
 *
 * Usage : MYSQL_* configurés -> npx tsx scripts/seed-demo.ts
 */
import { loadEnvConfig } from '../src/server/config/env';
import { openDatabase, type Database } from '../src/server/db/connection';
import { runMigrations } from '../src/server/db/migrations';
import { seedDatabase } from '../src/server/db/seed';
import { hashPassword } from '../src/server/services/auth-service';
import { getFrenchLegalHolidays } from '../src/shared/french-holidays';
import { calculateWorkingDays, getNextWorkingDay } from '../src/shared/working-days';

const DEMO_ORG_CODE = 'DEMO';
const DEMO_PASSWORD = 'DemoConge2026!';

function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function nextWorkdayAfter(isoDate: string, holidays: Set<string>, count = 1): string {
  let current = isoDate;
  let remaining = count;
  while (remaining > 0) {
    current = addDaysIso(current, 1);
    const dow = new Date(`${current}T00:00:00.000Z`).getUTCDay();
    if (dow !== 0 && dow !== 6 && !holidays.has(current)) {
      remaining -= 1;
    }
  }
  return current;
}

async function deleteDemoOrganization(db: Database): Promise<void> {
  const org = await db
    .prepare('SELECT id FROM organizations WHERE code = ?')
    .get([DEMO_ORG_CODE]);
  if (!org) return;
  const orgId = Number(org.id);
  const dependentTables = [
    'notifications',
    'balance_transactions',
    'leave_request_attachments',
    'leave_requests',
    'leave_type_balances',
    'manual_balance_adjustments',
    'approval_workflow_config',
    'organization_settings',
    'sessions',
    'password_resets',
    'leave_balances',
  ];
  await db.exec('SET FOREIGN_KEY_CHECKS=0');
  try {
    for (const table of dependentTables) {
      await db.prepare(`DELETE FROM \`${table}\` WHERE organization_id = ?`).run([orgId]);
    }
    await db.prepare('UPDATE teams SET manager_user_id = NULL WHERE organization_id = ?').run([orgId]);
    await db.prepare('DELETE FROM users WHERE organization_id = ?').run([orgId]);
    await db.prepare('DELETE FROM audit_logs WHERE organization_id = ?').run([orgId]);
    await db.prepare('DELETE FROM teams WHERE organization_id = ?').run([orgId]);
    await db.prepare('DELETE FROM leave_types WHERE organization_id = ?').run([orgId]);
    await db.prepare('DELETE FROM holidays WHERE organization_id = ?').run([orgId]);
    await db.prepare('DELETE FROM organizations WHERE id = ?').run([orgId]);
  } finally {
    await db.exec('SET FOREIGN_KEY_CHECKS=1');
  }
}

async function seedDemo(): Promise<void> {
  const config = loadEnvConfig();
  const db = openDatabase(config.database);
  try {
    await runMigrations(db);
    await seedDatabase(db, config.defaultMonthlyAccrual, false);
    await deleteDemoOrganization(db);

    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const currentYear = Number(today.slice(0, 4));
    const holidayRows = [
      ...getFrenchLegalHolidays(currentYear),
      ...getFrenchLegalHolidays(currentYear + 1),
    ];
    const holidaySet = new Set(holidayRows.map((h) => h.holidayDate));

    const orgResult = await db.prepare(
      'INSERT INTO organizations (name, code, slug, is_active, created_at_utc) VALUES (?, ?, ?, 1, ?)',
    ).run(['Atelier Horizon SAS', DEMO_ORG_CODE, 'atelier-horizon', now]);
    const orgId = Number(orgResult.lastInsertRowid);

    const getRoleId = async (code: string): Promise<number> => {
      const row = await db.prepare('SELECT id FROM roles WHERE code = ?').get([code]);
      return Number(row?.id);
    };

    const insertHoliday = db.prepare(
      'INSERT INTO holidays (holiday_date, label, organization_id) VALUES (?, ?, ?)',
    );
    for (const holiday of holidayRows) {
      await insertHoliday.run([holiday.holidayDate, holiday.label, orgId]);
    }

    const insertLeaveType = db.prepare(
      'INSERT INTO leave_types (code, label, is_active, is_system, organization_id) VALUES (?, ?, 1, 1, ?)',
    );
    const leaveTypeIds: Record<string, number> = {};
    for (const [code, label] of [
      ['CP', 'Congé payé'],
      ['RTT', 'RTT'],
      ['FAMILLE', 'Événement familial'],
      ['PERM_EXC', 'Permission exceptionnelle'],
      ['PERM_MAL', 'Permission maladie'],
    ]) {
      const res = await insertLeaveType.run([code, label, orgId]);
      leaveTypeIds[code] = Number(res.lastInsertRowid);
    }

    const insertTeam = db.prepare(
      'INSERT INTO teams (name, manager_user_id, organization_id) VALUES (?, NULL, ?)',
    );
    const supportTeamId = Number((await insertTeam.run(['Support Client', orgId])).lastInsertRowid);
    const productTeamId = Number((await insertTeam.run(['Studio Produit', orgId])).lastInsertRowid);

    const passwordHash = hashPassword(DEMO_PASSWORD);
    const insertUser = db.prepare(`
      INSERT INTO users
      (matricule, first_name, last_name, email, role_id, team_id, organization_id, time_zone, password_hash, is_active, created_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Europe/Paris', ?, 1, ?)
    `);
    const users: Record<string, number> = {};
    const userSpecs: Array<[string, string, string, string, string, number | null, number]> = [
      ['DEMO-ADMIN', 'Alice', 'Moreau', 'alice.moreau@atelier-horizon.fr', 'admin', null, 24],
      ['DEMO-MANAGER', 'Julien', 'Roche', 'julien.roche@atelier-horizon.fr', 'manager', supportTeamId, 22],
      ['DEMO-AGENT', 'Camille', 'Laurent', 'camille.laurent@atelier-horizon.fr', 'agent', supportTeamId, 18.5],
      ['DEMO-AGENT-2', 'Thomas', 'Bernard', 'thomas.bernard@atelier-horizon.fr', 'agent', supportTeamId, 14],
      ['DEMO-RH', 'Sarah', 'Benali', 'sarah.benali@atelier-horizon.fr', 'hr', null, 24],
      ['DEMO-MANAGER-2', 'Nora', 'Petit', 'nora.petit@atelier-horizon.fr', 'manager', productTeamId, 20],
      ['DEMO-AGENT-3', 'Inès', 'Dubois', 'ines.dubois@atelier-horizon.fr', 'agent', productTeamId, 16],
    ];
    for (const [matricule, firstName, lastName, email, role, teamId, balance] of userSpecs) {
      const res = await insertUser.run([
        matricule, firstName, lastName, email,
        await getRoleId(role), teamId, orgId, passwordHash, now,
      ]);
      const userId = Number(res.lastInsertRowid);
      users[matricule] = userId;
      await db.prepare(
        'INSERT INTO leave_balances (user_id, organization_id, available_days, updated_at_utc) VALUES (?, ?, ?, ?)',
      ).run([userId, orgId, balance, now]);
      await db.prepare(`
        INSERT INTO balance_transactions
        (user_id, organization_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
        VALUES (?, ?, NULL, 'initial_seed', ?, ?, NULL, 'Solde initial reporté (démonstration)', ?, ?)
      `).run([userId, orgId, balance, balance, users['DEMO-ADMIN'], now]);
    }

    await db.prepare('UPDATE teams SET manager_user_id = ? WHERE id = ?').run([users['DEMO-MANAGER'], supportTeamId]);
    await db.prepare('UPDATE teams SET manager_user_id = ? WHERE id = ?').run([users['DEMO-MANAGER-2'], productTeamId]);

    const insertSettings = db.prepare(`
      INSERT INTO organization_settings (
        organization_id, company_name, legal_form, siret, address, phone, contact_email,
        time_zone, working_days, start_time, end_time, daily_hours, accrual_rule,
        privacy_contact_email, dpo_name, custom_domain, brand_color, logo_url,
        updated_at_utc, updated_by_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    await insertSettings.run([
      orgId, 'Atelier Horizon SAS', 'SAS au capital de 50 000 €', '842 615 904 00017',
      '18 rue des Artisans, 69003 Lyon', '+33 4 72 10 40 20', 'contact@atelier-horizon.fr',
      'Europe/Paris', JSON.stringify([1, 2, 3, 4, 5]), '09:00', '17:30', 7.5,
      '2 jours ouvrés acquis par mois, cumulables sans plafond ni remise à zéro annuelle.',
      'dpo@atelier-horizon.fr', 'Sarah Benali', 'conges.atelier-horizon.fr', '#DC2626', '',
      now, users['DEMO-ADMIN'],
    ]);

    const insertRequest = db.prepare(`
      INSERT INTO leave_requests
      (user_id, organization_id, leave_type_id, start_date, end_date, half_day, working_days,
       reason, status, decision_comment, decided_by_user_id, decided_at_utc, created_at_utc, updated_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // 1) Demande en attente de Camille (DEMO-AGENT) : étape 1 de la démo vendeur.
    const pendingStart = nextWorkdayAfter(today, holidaySet, 8);
    const pendingEnd = nextWorkdayAfter(pendingStart, holidaySet, 1);
    const pendingDays = calculateWorkingDays({
      startDate: pendingStart, endDate: pendingEnd, halfDay: 'none', holidayDates: holidaySet,
    });
    await insertRequest.run([
      users['DEMO-AGENT'], orgId, leaveTypeIds.CP, pendingStart, pendingEnd, 'none', pendingDays,
      'Congés familiaux — week-end prolongé à Annecy', 'pending', null, null, null, now, now,
    ]);

    // 2) Demande approuvée de Thomas (calendrier d'équipe).
    const approvedStart = nextWorkdayAfter(addDaysIso(today, -30), holidaySet, 2);
    const approvedEnd = nextWorkdayAfter(approvedStart, holidaySet, 2);
    const approvedDays = calculateWorkingDays({
      startDate: approvedStart, endDate: approvedEnd, halfDay: 'none', holidayDates: holidaySet,
    });
    const approvedRes = await insertRequest.run([
      users['DEMO-AGENT-2'], orgId, leaveTypeIds.RTT, approvedStart, approvedEnd, 'none', approvedDays,
      'Récupération RTT — déplacement personnel', 'approved', 'Validé, bonne continuation.',
      users['DEMO-MANAGER'], now, now, now,
    ]);
    await db.prepare('UPDATE leave_balances SET available_days = available_days - ? WHERE user_id = ?')
      .run([approvedDays, users['DEMO-AGENT-2']]);
    await db.prepare(`
      INSERT INTO balance_transactions
      (user_id, organization_id, leave_request_id, transaction_type, days_delta, balance_after, period_key, description, created_by_user_id, created_at_utc)
      VALUES (?, ?, ?, 'request_consumption', ?, ?, NULL, 'Décompte congé validé', ?, ?)
    `).run([users['DEMO-AGENT-2'], orgId, approvedRes.lastInsertRowid, -approvedDays, 14 - approvedDays, users['DEMO-MANAGER'], now]);

    // 3) Demande refusée d'Inès (historique et notification).
    const rejectedStart = nextWorkdayAfter(addDaysIso(today, -20), holidaySet, 1);
    await insertRequest.run([
      users['DEMO-AGENT-3'], orgId, leaveTypeIds.CP, rejectedStart, rejectedStart, 'morning', 0.5,
      'Démarches administratives', 'rejected', 'Chevauchement avec la livraison client de la semaine.',
      users['DEMO-MANAGER-2'], now, now, now,
    ]);

    // 4) Demande annulée de Camille (historique complet).
    const cancelledStart = nextWorkdayAfter(addDaysIso(today, -45), holidaySet, 1);
    await insertRequest.run([
      users['DEMO-AGENT'], orgId, leaveTypeIds.PERM_EXC, cancelledStart, cancelledStart, 'none', 1,
      'Rendez-vous médical', 'cancelled', null, null, null, now, now,
    ]);

    await db.prepare(`
      INSERT INTO audit_logs
      (actor_user_id, actor_matricule, organization_id, action, target_type, target_id, details, created_at_utc)
      VALUES (?, 'DEMO-ADMIN', ?, 'demo_dataset_loaded', 'organization', ?, 'Jeu de données de démonstration « Atelier Horizon SAS » chargé.', ?)
    `).run([users['DEMO-ADMIN'], orgId, String(orgId), now]);

    console.log('Jeu de démonstration chargé : Atelier Horizon SAS (code DEMO).');
    console.log('Comptes (mot de passe commun : ' + DEMO_PASSWORD + ') :');
    console.log('  DEMO-AGENT    Camille Laurent    (agent)');
    console.log('  DEMO-MANAGER  Julien Roche       (manager)');
    console.log('  DEMO-ADMIN    Alice Moreau       (administrateur)');
    console.log('  DEMO-RH       Sarah Benali       (RH)');
    console.log(`Demande en attente pour la démo : ${pendingStart} → ${pendingEnd} (${pendingDays} jour(s)).`);
  } finally {
    await db.close();
  }
}

seedDemo().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
