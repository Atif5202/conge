import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { runDailyBackup } from '../src/server/db/backup';
import { createApiApp } from '../src/server/app';
import { loadEnvConfig } from '../src/server/config/env';
import { runMigrations } from '../src/server/db/migrations';
import { seedDatabase } from '../src/server/db/seed';
import { getFrenchLegalHolidays } from '../src/shared/french-holidays';
import { openTestDatabase, prepareDemoAccountsForTest } from './test-database';
import { fetchWithCsrf as fetch } from './csrf-fetch';

async function startDemoServer() {
  const db = await openTestDatabase();
  await runMigrations(db);
  await seedDatabase(db, 2, true);
  await prepareDemoAccountsForTest(db, 'Conge2026!');
  const config = loadEnvConfig({
    NODE_ENV: 'test',
    SESSION_SECRET: 'test-session-secret-with-at-least-32-chars',
    DEFAULT_MONTHLY_ACCRUAL: '2',
    DEMO_MODE: 'true',
  });
  const sentEmails: string[] = [];
  const { app, notificationService } = createApiApp(db, config, {
    dbAvailable: true,
    emailTransport: async (payload) => {
      sentEmails.push(payload.bodyText);
    },
  });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  return {
    db,
    baseUrl,
    sentEmails,
    notificationService,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await db.close();
    },
  };
}

async function login(baseUrl: string, matricule: string, password = 'Conge2026!'): Promise<string> {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matricule, password }),
  });
  assert.equal(res.status, 200, `Connexion ${matricule} devrait réussir`);
  const body = (await res.json()) as { token: string };
  return body.token;
}

test('démo vendeur : demande agent → validation manager → solde → calendrier → export admin', async () => {
  const ctx = await startDemoServer();
  try {
    // 1. Agent : solde initial puis création d'une demande
    const agentToken = await login(ctx.baseUrl, 'MAT-0102');
    const meRes = await fetch(`${ctx.baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${agentToken}` },
    });
    const me = (await meRes.json()) as { balanceDays: number };
    const initialBalance = me.balanceDays;
    assert.ok(initialBalance >= 4);

    const form = new FormData();
    form.append('leaveTypeId', '1'); // CP
    form.append('startDate', '2027-02-08');
    form.append('endDate', '2027-02-09');
    form.append('halfDay', 'none');
    form.append('reason', 'Démonstration commerciale : congés planifiés');
    const createRes = await fetch(`${ctx.baseUrl}/leave-requests`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: form,
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { id: number; status: string; workingDays: number };
    assert.equal(created.status, 'pending');
    assert.equal(created.workingDays, 2);

    // 2. Manager : validation de la demande de son équipe
    const managerToken = await login(ctx.baseUrl, 'MAT-0101');
    const decisionRes = await fetch(`${ctx.baseUrl}/approvals/requests/${created.id}/decision`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${managerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ decision: 'approve', comment: 'Accordé pour la démonstration.' }),
    });
    assert.equal(decisionRes.status, 200);

    // 3. Mise à jour du solde
    const afterRes = await fetch(`${ctx.baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${agentToken}` },
    });
    const after = (await afterRes.json()) as { balanceDays: number };
    assert.equal(after.balanceDays, initialBalance - created.workingDays);

    // 4. Calendrier d'équipe : l'absence approuvée apparaît
    const calendarRes = await fetch(`${ctx.baseUrl}/calendar?month=2027-02`, {
      headers: { Authorization: `Bearer ${agentToken}` },
    });
    assert.equal(calendarRes.status, 200);
    const calendar = (await calendarRes.json()) as {
      absences: Array<{ requestId: number; status: string }>;
    };
    assert.ok(calendar.absences.some((a) => a.requestId === created.id && a.status === 'approved'));

    // 5. Administration : consultation, export CSV et journal d'audit
    const adminToken = await login(ctx.baseUrl, 'MAT-0001');
    const exportRes = await fetch(`${ctx.baseUrl}/admin/requests/export?month=2027-02`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(exportRes.status, 200);
    const csv = await exportRes.text();
    assert.ok(csv.includes('MAT-0102'));
    assert.ok(csv.includes('Démonstration commerciale'));

    const auditRes = await fetch(`${ctx.baseUrl}/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditRes.status, 200);
    const audit = (await auditRes.json()) as { items: Array<{ action: string }> };
    assert.ok(audit.items.some((entry) => entry.action === 'leave_request_approved'));

    const auditCsvRes = await fetch(`${ctx.baseUrl}/admin/audit-logs/export`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditCsvRes.status, 200);
    assert.ok((await auditCsvRes.text()).includes('leave_request_approved'));

    // RH : consultation en lecture seule
    const hrToken = await login(ctx.baseUrl, 'MAT-0301');
    const hrRes = await fetch(`${ctx.baseUrl}/hr/balances`, {
      headers: { Authorization: `Bearer ${hrToken}` },
    });
    assert.equal(hrRes.status, 200);

    // Notification e-mail mise en file et livrée
    await ctx.notificationService.processQueue();
    assert.ok(ctx.sentEmails.some((body) => body.includes('MAT-0102')));
  } finally {
    await ctx.close();
  }
});

test('paramètres de société, jours fériés légaux et configuration publique', async () => {
  const ctx = await startDemoServer();
  try {
    const adminToken = await login(ctx.baseUrl, 'MAT-0001');
    const settings = {
      companyName: 'Atelier Horizon SAS',
      legalForm: 'SAS',
      siret: '842 615 904 00017',
      address: '18 rue des Artisans, 69003 Lyon',
      phone: '+33 4 72 10 40 20',
      contactEmail: 'contact@atelier-horizon.fr',
      timeZone: 'Europe/Paris',
      workingDays: [1, 2, 3, 4, 5],
      startTime: '09:00',
      endTime: '17:30',
      dailyHours: 7.5,
      accrualRule: '2 jours par mois',
      privacyContactEmail: 'dpo@atelier-horizon.fr',
      dpoName: 'Sarah Benali',
      customDomain: 'conges.atelier-horizon.fr',
      brandColor: '#DC2626',
      logoUrl: '',
    };
    const saveRes = await fetch(`${ctx.baseUrl}/admin/company-settings`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    assert.equal(saveRes.status, 200);
    const saved = (await saveRes.json()) as { companyName: string; workingDays: number[] };
    assert.equal(saved.companyName, 'Atelier Horizon SAS');
    assert.deepEqual(saved.workingDays, [1, 2, 3, 4, 5]);

    const publicRes = await fetch(`${ctx.baseUrl}/public/company-settings`);
    assert.equal(publicRes.status, 200);
    const publicInfo = (await publicRes.json()) as { companyName: string; dpoName: string };
    assert.equal(publicInfo.companyName, 'Atelier Horizon SAS');
    assert.equal(publicInfo.dpoName, 'Sarah Benali');

    const configRes = await fetch(`${ctx.baseUrl}/public/config`);
    assert.equal(configRes.status, 200);
    const publicConfig = (await configRes.json()) as { demoMode: boolean; trialDays: number };
    assert.equal(publicConfig.demoMode, true);
    assert.equal(publicConfig.trialDays, 14);

    const legal = getFrenchLegalHolidays(2027);
    assert.equal(legal.length, 11);
    assert.ok(legal.some((h) => h.holidayDate === '2027-03-29' && h.label === 'Lundi de Pâques'));
    const importRes = await fetch(`${ctx.baseUrl}/admin/holidays/import-legal`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ year: 2028, includeAlsaceMoselle: true }),
    });
    assert.equal(importRes.status, 200);
    const imported = (await importRes.json()) as { imported: number };
    assert.equal(imported.imported, 13);
  } finally {
    await ctx.close();
  }
});

test('sauvegarde quotidienne automatique : un seul dump par jour et respect de l’heure', async () => {
  const db = await openTestDatabase();
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'conge-daily-backup-'));
  try {
    const early = new Date('2027-04-12T02:59:00.000Z');
    assert.equal(
      await runDailyBackup(db, backupDir, { hourUtc: 3, now: early }),
      null,
    );
    const first = await runDailyBackup(db, backupDir, { hourUtc: 3, now: new Date('2027-04-12T03:10:00.000Z') });
    assert.ok(first && fs.existsSync(first.backupFilePath));
    const second = await runDailyBackup(db, backupDir, { hourUtc: 3, now: new Date('2027-04-12T15:00:00.000Z') });
    assert.equal(second, null);
    assert.equal(fs.readdirSync(backupDir).length, 1);
  } finally {
    await db.close();
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
});
