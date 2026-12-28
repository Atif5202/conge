import test from 'node:test';
import assert from 'node:assert/strict';
import { createUserSchema } from '../src/shared/schemas';

const userInput = {
  matricule: 'MAT-0401',
  firstName: 'Jean',
  lastName: 'Test',
  email: 'jean.test@organisation.local',
  timeZone: 'Europe/Paris',
  initialPassword: 'ValidPassword1!',
};

test('agent creation requires an assigned team', () => {
  const result = createUserSchema.safeParse({
    ...userInput,
    role: 'agent',
    teamId: null,
  });

  assert.equal(result.success, false);
  if (!result.success) {
    assert.ok(result.error.issues.some((issue) => issue.path.includes('teamId')));
  }
});

test('non-agent users can still be created without a team', () => {
  const result = createUserSchema.safeParse({
    ...userInput,
    role: 'manager',
    teamId: null,
  });

  assert.equal(result.success, true);
});

test('HR users can be created without being assigned to a team', () => {
  const result = createUserSchema.safeParse({
    ...userInput,
    role: 'hr',
    teamId: null,
  });

  assert.equal(result.success, true);
});

test('ordinary administrators cannot create another admin account', () => {
  const result = createUserSchema.safeParse({
    ...userInput,
    role: 'admin',
    teamId: null,
  });

  assert.equal(result.success, false);
});
