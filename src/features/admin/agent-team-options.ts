import type { TeamItem } from '../../shared/types';

export function getAgentTeamOptions(
  teams: TeamItem[],
  organizationId: number | null,
): Array<{ value: string; label: string }> {
  return teams
    .filter((team) =>
      team.organizationId === organizationId &&
      team.managerUserId !== null &&
      (team.managerRole === 'manager' || team.managerRole === 'admin') &&
      team.managerIsActive &&
      team.managerName !== null)
    .map((team) => ({
      value: String(team.id),
      label: `${team.managerName} — ${team.name}`,
    }));
}
