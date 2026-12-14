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

    const holidays = await this.adminRepo.listHolidays(month);

    let absences = [] as CalendarMonthData['absences'];
    if (actor.role === 'manager') {
      if (actor.teamId !== null) {
        absences = await this.leaveRepo.listApprovedAbsencesForMonth(month, { teamId: actor.teamId });
      }
    } else if (actor.role === 'agent') {
      absences = await this.leaveRepo.listApprovedAbsencesForMonth(month, { userId: actor.id });
    } else {
      absences = await this.leaveRepo.listApprovedAbsencesForMonth(month, {});
    }

    return {
      month,
      holidays,
      absences,
    };
  }
}
