import type { HalfDayOption } from './types';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return parsed.toISOString().slice(0, 10) === value;
}

export function isWeekendUtc(isoDate: string): boolean {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export function getNextWorkingDay(
  afterDate: string,
  holidayDates: Iterable<string>,
): string | null {
  if (!isValidIsoDate(afterDate)) {
    return null;
  }

  const holidays = holidayDates instanceof Set ? holidayDates : new Set(holidayDates);
  const cursor = new Date(`${afterDate}T00:00:00.000Z`);
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  while (true) {
    const candidate = cursor.toISOString().slice(0, 10);
    if (!isWeekendUtc(candidate) && !holidays.has(candidate)) {
      return candidate;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
}

export function getCurrentIsoDateInTimeZone(
  timeZone: string,
  referenceDate = new Date(),
): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(referenceDate);
    const year = parts.find(({ type }) => type === 'year')?.value;
    const month = parts.find(({ type }) => type === 'month')?.value;
    const day = parts.find(({ type }) => type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
    return referenceDate.toISOString().slice(0, 10);
  } catch {
    return referenceDate.toISOString().slice(0, 10);
  }
}

export function listDatesInRangeUtc(startDate: string, endDate: string): string[] {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    return [];
  }

  const dates: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00.000Z`);
  const limit = new Date(`${endDate}T00:00:00.000Z`);

  while (cursor.getTime() <= limit.getTime()) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

export interface WorkingDaysInput {
  startDate: string;
  endDate: string;
  halfDay: HalfDayOption;
  holidayDates: Iterable<string>;
}

export function calculateWorkingDays(input: WorkingDaysInput): number {
  const { startDate, endDate, halfDay, holidayDates } = input;
  const holidaySet = holidayDates instanceof Set ? holidayDates : new Set(holidayDates);
  const allDates = listDatesInRangeUtc(startDate, endDate);

  if (allDates.length === 0) {
    return 0;
  }

  let workingCount = 0;
  for (const date of allDates) {
    if (!isWeekendUtc(date) && !holidaySet.has(date)) {
      workingCount += 1;
    }
  }

  if (workingCount === 0) {
    return 0;
  }

  if (halfDay !== 'none') {
    return Math.max(0.5, workingCount - 0.5);
  }

  return workingCount;
}

export function datesOverlap(
  firstStart: string,
  firstEnd: string,
  secondStart: string,
  secondEnd: string,
): boolean {
  return firstStart <= secondEnd && secondStart <= firstEnd;
}

export function getMonthBoundsUtc(month: string): { startDate: string; endDate: string } | null {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return null;
  }
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  if (monthIndex < 0 || monthIndex > 11) {
    return null;
  }

  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));

  return {
    startDate: firstDay.toISOString().slice(0, 10),
    endDate: lastDay.toISOString().slice(0, 10),
  };
}

export function formatUtcTimestampInTimeZone(
  utcIsoString: string,
  timeZone: string,
  locale = 'fr-FR',
): string {
  const date = new Date(utcIsoString);
  if (Number.isNaN(date.getTime())) {
    return utcIsoString;
  }

  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
}

export function formatIsoDateLabel(isoDate: string, locale = 'fr-FR'): string {
  const datePart = isValidIsoDate(isoDate)
    ? isoDate
    : /^\d{4}-\d{2}-\d{2}T/.test(isoDate) && isValidIsoDate(isoDate.slice(0, 10))
      ? isoDate.slice(0, 10)
      : null;
  if (!datePart) {
    return isoDate;
  }
  const date = new Date(`${datePart}T12:00:00.000Z`);
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function buildMonthFilterOptions(referenceDate = new Date()): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = [];
  const baseYear = referenceDate.getUTCFullYear();
  const baseMonth = referenceDate.getUTCMonth();

  for (let offset = -6; offset <= 6; offset += 1) {
    const d = new Date(Date.UTC(baseYear, baseMonth + offset, 1));
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const rawLabel = new Intl.DateTimeFormat('fr-FR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(d);
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    options.push({ value, label });
  }

  return options;
}

export function getCurrentYearMonthUtc(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}
