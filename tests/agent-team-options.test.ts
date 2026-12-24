import test from 'node:test';
import assert from 'node:assert/strict';
import type { TeamItem } from '../src/shared/types';
import { getAgentTeamOptions } from '../src/features/admin/agent-team-options';

const teams: TeamItem[] = [
  {
    id: 1,
    name: 'Support',
    managerUserId: 10,
    managerMatricule: 'MAT-0010',
    managerName: 'Marie Manager',
    managerRole: 'manager',
    managerIsActive: true,
    memberCount: 0,
    organizationId: 1,
    organizationName: 'Établissement A',
  },
  {
    id: 2,
    name: 'Ventes',
    managerUserId: 20,
    managerMatricule: 'MAT-0020',
    managerName: 'Marc Manager',
    managerRole: 'manager',
    managerIsActive: true,
    memberCount: 0,
    organizationId: 2,
    organizationName: 'Établissement B',
  },
  {
    id: 3,
    name: 'Comptabilité',
    managerUserId: 30,
    managerMatricule: 'MAT-0030',
    managerName: 'Alex Inactif',
    managerRole: 'manager',
    managerIsActive: false,
    memberCount: 0,
    organizationId: 1,
    organizationName: 'Établissement A',
  },
  {
    id: 4,
    name: 'Direction',
    managerUserId: 40,
    managerMatricule: 'MAT-0040',
    managerName: 'Sam Administrateur',
    managerRole: 'admin',
    managerIsActive: true,
    memberCount: 0,
    organizationId: 1,
    organizationName: 'Établissement A',
  },
];

test('agent team choices include active managers and administrators in the administrator establishment', () => {
  assert.deepEqual(getAgentTeamOptions(teams, 1), [
    { value: '1', label: 'Marie Manager — Support' },
    { value: '4', label: 'Sam Administrateur — Direction' },
  ]);
});
