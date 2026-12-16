import { getMessages } from '../../../shared/i18n';
import type { CalendarAbsenceItem } from '../../../shared/types';
import { isWeekendUtc } from '../../../shared/working-days';

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

interface CalendarMonthGridProps {
  loading: boolean;
  monthDates: string[];
  leadingEmptyCells: number;
  selectedDay: string | null;
  holidayMap: Map<string, string>;
  getAbsencesForDay: (isoDate: string) => CalendarAbsenceItem[];
  onSelectDay: (isoDate: string) => void;
  userRole?: string;
}

export function CalendarMonthGrid({
  loading,
  monthDates,
  leadingEmptyCells,
  selectedDay,
  holidayMap,
  getAbsencesForDay,
  onSelectDay,
  userRole,
}: CalendarMonthGridProps) {
  const messages = getMessages('fr');

  const isAgentView = userRole === 'agent';

  return (
    <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-5">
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
            const holidayLabel = holidayMap.get(isoDate);
            const dayAbsences = getAbsencesForDay(isoDate);
            const isSelected = selectedDay === isoDate;
            const nonWorking = weekend || Boolean(holidayLabel);
            const isFree = !nonWorking && dayAbsences.length === 0;

            return (
              <button
                key={isoDate}
                type="button"
                onClick={() => onSelectDay(isoDate)}
                className={`min-h-[78px] rounded-2xl border p-2.5 text-left flex flex-col justify-between transition-colors cursor-pointer ${isSelected ? 'border-[#141517] bg-[var(--pastel-lavender)]' : nonWorking ? 'border-[#eef0f4] bg-[#f8f9fb] text-[var(--text-muted)]' : dayAbsences.length > 0 ? 'border-[#dcecf7] bg-[var(--pastel-ice)]/60 hover:bg-[var(--pastel-ice)]' : isAgentView ? 'border-[#22c55e]/30 bg-[#f0fdf4] hover:bg-[#f0fdf4]' : 'border-[var(--border-hairline)] bg-white hover:bg-[#fafbfc]'}`}
              >
                <span className="text-xs font-mono-tabular font-semibold">
                  {isoDate.slice(8, 10)}
                </span>
                <div className="space-y-0.5">
                  {holidayLabel ? (
                    <p className="text-[11px] leading-tight text-[var(--status-warning)] truncate">
                      {holidayLabel}
                    </p>
                  ) : null}
                  {dayAbsences.length > 0 ? (
                    <p className="text-[11px] leading-tight font-semibold text-[#141517]">
                      {dayAbsences.length} absent(s)
                    </p>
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
