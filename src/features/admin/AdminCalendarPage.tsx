import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, ApiRequestError, isAbortError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { LeaveRequestItem } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';
import {
  buildMonthFilterOptions,
  getCurrentYearMonthUtc,
  getMonthBoundsUtc,
  isWeekendUtc,
  listDatesInRangeUtc,
} from '../../shared/working-days';

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const statusColor: Record<string, string> = {
  pending: 'bg-[#fef3c7] border-[#fcd34d] text-[#92400e]',
  approved: 'bg-[#dcfce7] border-[#86efac] text-[#166534]',
  rejected: 'bg-[#fecaca] border-[#fecaca] text-[#991b1b]',
  cancelled: 'bg-[#e5e7eb] border-[#d1d5db] text-[#4b5563]',
};

interface AdminCalendarPageProps {}

export function AdminCalendarPage({}: AdminCalendarPageProps) {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [month, setMonth] = useState<string>(getCurrentYearMonthUtc());
  const [requests, setRequests] = useState<LeaveRequestItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const monthOptions = useMemo(() => buildMonthFilterOptions(), []);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: LeaveRequestItem[] }>(
        `/admin/requests?page=1&pageSize=1000`
      );
      setRequests(res.items ?? []);
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
      }
    } finally {
      setLoading(false);
    }
  }, [messages.app.unexpectedError]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const monthDates = useMemo(() => {
    const bounds = getMonthBoundsUtc(month);
    if (!bounds) return [];
    return listDatesInRangeUtc(bounds.startDate, bounds.endDate);
  }, [month]);

  const leadingEmptyCells = useMemo(() => {
    if (monthDates.length === 0) return 0;
    const firstUtcDay = new Date(`${monthDates[0]}T00:00:00.000Z`).getUTCDay();
    return firstUtcDay === 0 ? 6 : firstUtcDay - 1;
  }, [monthDates]);

  const absencesByDay = useMemo(() => {
    const map = new Map<string, LeaveRequestItem[]>();
    for (const req of requests) {
      const start = new Date(req.startDate);
      const end = new Date(req.endDate);
      let d = new Date(start);
      while (d <= end) {
        const iso = d.toISOString().slice(0, 10);
        if (!map.has(iso)) map.set(iso, []);
        map.get(iso)!.push(req);
        d = new Date(d.getTime() + 24 * 60 * 60 * 1000);
      }
    }
    return map;
  }, [requests]);

  const getAbsencesForDay = useCallback(
    (isoDate: string) => absencesByDay.get(isoDate) ?? [],
    [absencesByDay],
  );

  useEffect(() => {
    const bounds = getMonthBoundsUtc(month);
    if (bounds) setSelectedDay(bounds.startDate);
  }, [month]);

  const selectedDayAbsences = selectedDay ? getAbsencesForDay(selectedDay) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Calendrier des congés - Administration
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Vue globale des absences par jour, avec matricule et statut.
          </p>
        </div>
        <div className="w-full sm:w-56">
          <Select
            label={messages.app.monthFilterLabel}
            value={month}
            options={monthOptions}
            onChange={(e) => setMonth(e.target.value)}
          />
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
        <span>{messages.calendar.legendWorking}</span>
        <span aria-hidden="true">·</span>
        <span>{messages.calendar.legendWeekendOrHoliday}</span>
        <span aria-hidden="true">·</span>
        {(['pending', 'approved', 'rejected', 'cancelled'] as const).map((status) => (
          <span key={status} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded border ${statusColor[status]}`} />
            {messages.statuses[status]}
          </span>
        ))}
      </div>

      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        {loading ? (
          <p className="py-12 text-center text-sm text-[var(--text-secondary)]">
            Chargement…
          </p>
        ) : (
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_HEADERS.map((dayName) => (
              <div
                key={dayName}
                className="py-2 text-center text-xs font-semibold text-[var(--text-secondary)]"
              >
                {dayName}
              </div>
            ))}
            {Array.from({ length: leadingEmptyCells }).map((_, idx) => (
              <div key={`empty-${idx}`} className="min-h-[90px]" />
            ))}
            {monthDates.map((isoDate) => {
              const weekend = isWeekendUtc(isoDate);
              const dayAbsences = getAbsencesForDay(isoDate);
              const isSelected = selectedDay === isoDate;
              const hasAbsence = dayAbsences.length > 0;

              return (
                <button
                  key={isoDate}
                  type="button"
                  onClick={() => setSelectedDay(isoDate)}
                  className={`min-h-[90px] rounded-xl border p-2 text-left flex flex-col justify-between transition-colors cursor-pointer ${isSelected ? 'border-[var(--border-input-focus)] bg-[var(--pastel-lavender)]' : weekend ? 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]' : hasAbsence ? 'border-[var(--border-hairline)] bg-[var(--pastel-ice)]/60 hover:bg-[var(--pastel-ice)]' : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'}`}
                >
                  <span className="text-xs font-mono-tabular font-semibold">
                    {isoDate.slice(8, 10)}
                  </span>
                  <div className="space-y-0.5 mt-1">
                    {dayAbsences.slice(0, 3).map((req) => (
                      <span
                        key={req.id}
                        className={`text-[10px] leading-none px-1.5 py-0.5 rounded text-center font-medium truncate ${statusColor[req.status]}`}
                        title={`${req.matricule} \u00b7 ${req.leaveTypeLabel}`}
                      >
                        {req.matricule}
                      </span>
                    ))}
                    {dayAbsences.length > 3 && (
                      <span className="text-[10px] text-[var(--text-muted)] italic">
                        +{dayAbsences.length - 3}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selectedDay ? (
        <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Absences du{' '}
              {new Date(selectedDay).toLocaleDateString('fr-FR', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </h3>
            <Button icon={<ActionIcon name="cancel" />} variant="secondary" size="sm" onClick={() => setSelectedDay(null)}>
              Fermer
            </Button>
          </div>
          {selectedDayAbsences.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">Aucune absence ce jour.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)]">
              {selectedDayAbsences.map((abs) => (
                <li key={abs.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                      {abs.matricule}
                    </span>
                    <span className="text-[var(--text-secondary)]"> · {abs.agentName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded border ${statusColor[abs.status]}`}>
                      {messages.statuses[abs.status]}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">{abs.leaveTypeLabel}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
