import test from 'node:test';
import assert from 'node:assert/strict';
import { updateTeamMembersSchema } from '../src/shared/schemas';

test('team member updates accept unique agent ids and allow clearing a team', () => {
  assert.deepEqual(updateTeamMembersSchema.parse({ agentUserIds: [4, 9] }), {
    agentUserIds: [4, 9],
  });
  assert.deepEqual(updateTeamMembersSchema.parse({ agentUserIds: [] }), {
    agentUserIds: [],
  });
});

test('team member updates reject duplicate or invalid ids', () => {
  assert.throws(() => updateTeamMembersSchema.parse({ agentUserIds: [4, 4] }));
  assert.throws(() => updateTeamMembersSchema.parse({ agentUserIds: [0] }));
});
