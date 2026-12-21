import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultPathForRole, getVisibleNavItems } from '../src/app/navigation';

test('manager lands on their dashboard and sees leave-management navigation', () => {
  assert.equal(getDefaultPathForRole('manager'), '/manager');
  assert.deepEqual(
    getVisibleNavItems('manager').map((item) => item.id),
    ['manager-dashboard', 'my-space', 'my-requests', 'calendar', 'approvals'],
  );
});

test('manager dashboard navigation stays private to managers', () => {
  assert.equal(getVisibleNavItems('agent').some((item) => item.id === 'manager-dashboard'), false);
  assert.equal(getVisibleNavItems('hr').some((item) => item.id === 'approvals'), false);
});
