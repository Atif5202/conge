import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { CalendarAbsenceItem, CalendarMonthData } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
import { Button } from '../../shared/ui/Button';
import { ActionIcon } from '../../shared/ui/ActionIcon';
import { Select } from '../../shared/ui/Select';
import {
  buildMonthFilterOptions,
  getCurrentYearMonthUtc,
  getMonthBoundsUtc,
  listDatesInRangeUtc,
} from '../../shared/working-days';
import { useAuth } from '../auth/AuthContext';
import { CalendarDayDetails } from './components/CalendarDayDetails';
import { CalendarMonthGrid } from './components/CalendarMonthGrid';

export function LeaveCalendarPage() {
  const messages = getMessages('fr');
  const { user } = useAuth();
  const [month, setMonth] = useState<string>(getCurrentYearMonthUtc());
  const [data, setData] = useState<CalendarMonthData | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const monthOptions = useMemo(() => buildMonthFilterOptions(), []);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CalendarMonthData>(`/calendar?month=${month}`);
      setData(res);
      const bounds = getMonthBoundsUtc(month);
      if (bounds) {
        setSelectedDay(bounds.startDate);
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : messages.app.unexpectedError);
    } finally {
      setLoading(false);
    }
  }, [month, messages.app.unexpectedError]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);


  const monthDates = useMemo(() => {
    const bounds = getMonthBoundsUtc(month);
    if (!bounds) {
      return [];
    }
    return listDatesInRangeUtc(bounds.startDate, bounds.endDate);
  }, [month]);

  const leadingEmptyCells = useMemo(() => {
    if (monthDates.length === 0) {
      return 0;
    }
    const firstUtcDay = new Date(`${monthDates[0]}T00:00:00.000Z`).getUTCDay();
    return firstUtcDay === 0 ? 6 : firstUtcDay - 1;
  }, [monthDates]);

  const getAbsencesForDay = useCallback(
    (isoDate: string): CalendarAbsenceItem[] => {
      if (!data) {
        return [];
      }
      return data.absences.filter((a) => a.startDate <= isoDate && a.endDate >= isoDate);
    },
    [data],
  );

  const selectedDayAbsences = selectedDay ? getAbsencesForDay(selectedDay) : [];
  const isManagerView = user?.role === 'manager';
  const isTeamCalendarView = isManagerView || user?.role === 'admin' || user?.role === 'hr';
  const calendarSubtitle = isManagerView
    ? messages.calendar.managerSubtitle
    : isTeamCalendarView
      ? messages.calendar.teamSubtitle
      : messages.calendar.availableSubtitle;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {messages.calendar.title}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">{calendarSubtitle}</p>
        </div>
        <div className="calendar-month-controls flex w-full items-center gap-2 sm:w-auto">
          <Button
            icon={<ActionIcon name="previous" />}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              const [y, m] = month.split('-').map(Number);
              const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
              setMonth(prev);
            }}
          >
            Mois précédent
          </Button>
          <Select
            label={messages.app.monthFilterLabel}
            value={month}
            options={monthOptions}
            onChange={(e) => setMonth(e.target.value)}
            className="w-48"
          />
          <Button
            icon={<ActionIcon name="next" />}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              const [y, m] = month.split('-').map(Number);
              const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
              setMonth(next);
            }}
          >
            Mois suivant
          </Button>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {isManagerView ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-secondary)]">
          <span>{messages.calendar.legendWorking}</span>
          <span className="text-[var(--text-muted)]">{messages.calendar.legendWeekendOrHoliday}</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-amber-500" />{messages.calendar.legendPending}</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-600" />{messages.calendar.legendApproved}</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-rose-600" />{messages.calendar.legendRejected}</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-slate-500" />{messages.calendar.legendCancelled}</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
          <span>{messages.calendar.legendWorking}</span>
          <span className="text-[var(--text-muted)]">{messages.calendar.legendWeekendOrHoliday}</span>
          <span className="text-[var(--accent-primary)] font-medium">{messages.calendar.legendApproved}</span>
        </div>
      )}

      <CalendarMonthGrid
        loading={loading}
        monthDates={monthDates}
        leadingEmptyCells={leadingEmptyCells}
        selectedDay={selectedDay}
        getAbsencesForDay={getAbsencesForDay}
        onSelectDay={setSelectedDay}
        userRole={user?.role}
      />

      {selectedDay ? (
        <CalendarDayDetails
          selectedDay={selectedDay}
          absences={selectedDayAbsences}
        />
      ) : null}
    </div>
  );
}
