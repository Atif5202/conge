import type { Database } from '../db/connection';
import { AdminRepository } from '../repositories/admin-repository';
import { LeaveRequestRepository } from '../repositories/leave-request-repository';
import { ValidationError } from '../shared/errors';
import type { CalendarMonthData, UserProfile } from '../../shared/types';
import { getMonthBoundsUtc } from '../../shared/working-days';

export class CalendarService {
  private readonly adminRepo: AdminRepository;
  private readonly leaveRepo: LeaveRequestRepository;

  constructor(db: Database) {
    this.adminRepo = new AdminRepository(db);
    this.leaveRepo = new LeaveRequestRepository(db);
  }

  async getMonthCalendar(actor: UserProfile, month: string): Promise<CalendarMonthData> {
    if (!getMonthBoundsUtc(month)) {
      throw new ValidationError('Mois invalide (format attendu : YYYY-MM).');
    }

    const orgId = actor.organizationId ?? undefined;
    const holidays = await this.adminRepo.listHolidays(month, orgId);

    let absences = [] as CalendarMonthData['absences'];
    if (actor.role === 'manager') {
      const managedTeams = await this.adminRepo.listManagedTeams(actor.id, actor.teamId);
      if (managedTeams.length > 0) {
        // Managers see pending + approved absences for their teams.
        absences = await this.leaveRepo.listCalendarRequestsForMonth(month, {
          teamIds: managedTeams.map((team) => team.id),
          organizationId: orgId,
        });
      }
    } else if (actor.role === 'agent') {
      // Agents see their own approved + pending absences.
      absences = await this.leaveRepo.listCalendarRequestsForMonth(month, { userId: actor.id, organizationId: orgId });
    } else {
      // HR/Admin see all approved absences.
      absences = await this.leaveRepo.listCalendarRequestsForMonth(month, { organizationId: orgId }, 'approved');
    }

    return {
      month,
      holidays,
      absences,
    };
  }
}
