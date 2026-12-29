import { getMessages } from '../../../shared/i18n';
import type { CalendarAbsenceItem, LeaveStatus } from '../../../shared/types';
import { isWeekendUtc } from '../../../shared/working-days';

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const STATUS_MARKERS: Record<LeaveStatus, string> = {
  pending: 'bg-amber-500',
  approved: 'bg-emerald-600',
  rejected: 'bg-rose-600',
  cancelled: 'bg-slate-500',
};

interface CalendarMonthGridProps {
  loading: boolean;
  monthDates: string[];
  leadingEmptyCells: number;
  selectedDay: string | null;
  getAbsencesForDay: (isoDate: string) => CalendarAbsenceItem[];
  onSelectDay: (isoDate: string) => void;
  userRole?: string;
}

export function CalendarMonthGrid({
  loading,
  monthDates,
  leadingEmptyCells,
  selectedDay,
  getAbsencesForDay,
  onSelectDay,
  userRole,
}: CalendarMonthGridProps) {
  const messages = getMessages('fr');

  const isAgentView = userRole === 'agent';

  return (
    <div className="calendar-month-grid rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 sm:p-5">
      {loading ? (
        <p className="py-12 text-center text-sm text-[var(--text-secondary)]">
          {messages.app.loading}
        </p>
      ) : (
        <div className="grid grid-cols-7 gap-2">
          {WEEKDAY_HEADERS.map((dayName) => (
            <div
              key={dayName}
              className="py-2 text-center text-xs font-semibold text-[var(--text-secondary)]"
            >
              {dayName}
            </div>
          ))}

          {Array.from({ length: leadingEmptyCells }).map((_, idx) => (
            <div key={`empty-${idx}`} className="min-h-[78px]" />
          ))}

          {monthDates.map((isoDate) => {
            const weekend = isWeekendUtc(isoDate);
            const dayAbsences = getAbsencesForDay(isoDate);
            const isSelected = selectedDay === isoDate;
            const nonWorking = weekend;
            const isFree = !nonWorking && dayAbsences.length === 0;

            return (
              <button
                key={isoDate}
                type="button"
                onClick={() => onSelectDay(isoDate)}
                className={`min-h-[78px] rounded-2xl border p-2.5 text-left flex flex-col justify-between transition-colors cursor-pointer ${isSelected ? 'border-[var(--border-input-focus)] bg-[var(--pastel-lavender)]' : nonWorking ? 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]' : dayAbsences.length > 0 ? 'border-[var(--border-hairline)] bg-[var(--pastel-ice)]/60 hover:bg-[var(--pastel-ice)]' : isAgentView ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] hover:brightness-95 dark:hover:brightness-110' : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'}`}
              >
                <span className="text-xs font-mono-tabular font-semibold">
                  {isoDate.slice(8, 10)}
                </span>
                <div className="space-y-0.5">
                  {dayAbsences.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {dayAbsences.map((absence) => {
                        const isHalfDay = absence.halfDay !== 'none';
                        const halfDayLabel = isHalfDay ? '½' : '';
                        return (
                          <span
                            key={absence.requestId}
                            title={`${messages.statuses[absence.status]}${isHalfDay ? ' (demi-journée)' : ''}`}
                            aria-label={`${messages.statuses[absence.status]}${isHalfDay ? ' demi-journée' : ''}`}
                            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[9px] font-semibold text-white ${STATUS_MARKERS[absence.status]} ${isHalfDay ? 'ring-2 ring-[var(--bg-surface)]' : ''}`}
                          >
                            {halfDayLabel || ''}
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                  {isAgentView && isFree && (
                    <p className="text-[10px] leading-tight text-[var(--status-success)] truncate font-medium">
                      {messages.calendar.legendFree}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
