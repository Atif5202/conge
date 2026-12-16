import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, ApiRequestError } from '../../shared/api/http-client';
import { getMessages } from '../../shared/i18n';
import type { CalendarAbsenceItem, CalendarMonthData } from '../../shared/types';
import { Alert } from '../../shared/ui/Alert';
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

  const holidayMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of data?.holidays ?? []) {
      map.set(h.holidayDate, h.label);
    }
    return map;
  }, [data]);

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
  const isManagerView = user?.role === 'manager' || user?.role === 'admin' || user?.role === 'hr';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {messages.calendar.title}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {isManagerView
              ? messages.calendar.teamSubtitle
              : messages.calendar.availableSubtitle}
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
        <span className="text-[var(--text-muted)]">{messages.calendar.legendWeekendOrHoliday}</span>
        <span aria-hidden="true">·</span>
        <span className="text-[var(--accent-primary)] font-medium">
          {messages.calendar.legendAbsence}
        </span>
      </div>

      <CalendarMonthGrid
        loading={loading}
        monthDates={monthDates}
        leadingEmptyCells={leadingEmptyCells}
        selectedDay={selectedDay}
        holidayMap={holidayMap}
        getAbsencesForDay={getAbsencesForDay}
        onSelectDay={setSelectedDay}
        userRole={user?.role}
      />

      {selectedDay ? (
        <CalendarDayDetails
          selectedDay={selectedDay}
          holidayLabel={holidayMap.get(selectedDay)}
          absences={selectedDayAbsences}
        />
      ) : null}
    </div>
  );
}
