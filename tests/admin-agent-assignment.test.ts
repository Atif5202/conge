import test from 'node:test';
import assert from 'node:assert/strict';
import type { Database, Statement } from '../src/server/db/connection';
import { loadEnvConfig } from '../src/server/config/env';
import { ValidationError } from '../src/server/shared/errors';
import { AdminService } from '../src/server/services/admin-service';
import type { UserProfile } from '../src/shared/types';

const emptyStatement: Statement = {
  get: async () => undefined,
  all: async () => [],
  run: async () => ({ changes: 0, lastInsertRowid: 0 }),
};

const emptyDatabase: Database = {
  prepare: () => emptyStatement,
  exec: async () => {},
  end: async () => {},
  close: async () => {},
  transaction: async (run) => run(),
};

const administrator: UserProfile = {
  id: 1,
  matricule: 'MAT-0001',
  firstName: 'Admin',
  lastName: 'Test',
  email: 'admin@example.local',
  role: 'admin',
  teamId: null,
  teamName: null,
  organizationId: 1,
  organizationName: 'Établissement A',
  timeZone: 'Europe/Paris',
  isActive: true,
  createdAtUtc: '2026-01-01T00:00:00.000Z',
};

test('server rejects an agent assignment without an active manager or administrator in the establishment', async () => {
  const service = new AdminService(emptyDatabase, loadEnvConfig());

  await assert.rejects(
    service.createUser(administrator, {
      matricule: 'MAT-0401',
      firstName: 'Jean',
      lastName: 'Test',
      email: 'jean.test@example.local',
      role: 'agent',
      teamId: 12,
      timeZone: 'Europe/Paris',
      initialPassword: 'ValidPassword1!',
    }),
    (error: unknown) =>
      error instanceof ValidationError &&
      error.message.includes('manager ou un administrateur actif de votre établissement'),
  );
});
