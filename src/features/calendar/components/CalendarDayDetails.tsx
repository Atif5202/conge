import { formatMessage, getMessages } from '../../../shared/i18n';
import type { CalendarAbsenceItem } from '../../../shared/types';
import { formatIsoDateLabel } from '../../../shared/working-days';
import { StatusBadge } from '../../../shared/ui/StatusBadge';

interface CalendarDayDetailsProps {
  selectedDay: string;
  absences: CalendarAbsenceItem[];
}

export function CalendarDayDetails({
  selectedDay,
  absences,
}: CalendarDayDetailsProps) {
  const messages = getMessages('fr');

  return (
    <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-3">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {formatMessage(messages.calendar.selectedDayTitle, {
          date: formatIsoDateLabel(selectedDay),
        })}
      </h3>

      {absences.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">{messages.calendar.noAbsenceOnDay}</p>
      ) : (
        <ul className="divide-y divide-[var(--border-hairline)]">
          {absences.map((abs) => (
            <li
              key={abs.requestId}
              className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <div>
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  {abs.matricule}
                </span>{' '}
                · <span>{abs.agentName}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[var(--text-secondary)]">
                  {abs.leaveTypeLabel} ({formatIsoDateLabel(abs.startDate)} -{' '}
                  {formatIsoDateLabel(abs.endDate)})
                </span>
                {abs.teamName ? (
                  <span className="text-xs text-[var(--text-secondary)]">{abs.teamName}</span>
                ) : null}
                <StatusBadge status={abs.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
