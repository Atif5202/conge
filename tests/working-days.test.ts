import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateWorkingDays,
  datesOverlap,
  formatUtcTimestampInTimeZone,
  getNextWorkingDay,
  getCurrentIsoDateInTimeZone,
  getMonthBoundsUtc,
  isWeekendUtc,
} from '../src/shared/working-days';

test('isWeekendUtc identifies Saturdays and Sundays in UTC', () => {
  assert.equal(isWeekendUtc('2026-12-12'), true); // Saturday
  assert.equal(isWeekendUtc('2026-12-13'), true); // Sunday
  assert.equal(isWeekendUtc('2026-12-14'), false); // Monday
});

test('calculateWorkingDays excludes weekends and public holidays', () => {
  const holidays = new Set(['2026-12-25']);
  // Mon 21 Dec -> Fri 25 Dec (25th is holiday) => 4 working days
  const days = calculateWorkingDays({
    startDate: '2026-12-21',
    endDate: '2026-12-25',
    halfDay: 'none',
    holidayDates: holidays,
  });
  assert.equal(days, 4);
});

test('calculateWorkingDays supports single and multi-day half-day requests', () => {
  const holidays = new Set<string>();
  const singleHalfDay = calculateWorkingDays({
    startDate: '2026-12-16',
    endDate: '2026-12-16',
    halfDay: 'morning',
    holidayDates: holidays,
  });
  assert.equal(singleHalfDay, 0.5);

  const rangeWithHalfDay = calculateWorkingDays({
    startDate: '2026-12-14',
    endDate: '2026-12-16',
    halfDay: 'afternoon',
    holidayDates: holidays,
  });
  assert.equal(rangeWithHalfDay, 2.5);
});

test('calculateWorkingDays returns 0 when range has only weekends or holidays', () => {
  const holidays = new Set(['2026-12-25']);
  const days = calculateWorkingDays({
    startDate: '2026-12-25',
    endDate: '2026-12-27',
    halfDay: 'none',
    holidayDates: holidays,
  });
  assert.equal(days, 0);
});

test('getNextWorkingDay skips weekends and configured holidays', () => {
  assert.equal(getNextWorkingDay('2026-12-24', ['2026-12-25']), '2026-12-28');
  assert.equal(getNextWorkingDay('2026-12-26', []), '2026-12-28');
  assert.equal(getNextWorkingDay('invalid', []), null);
});

test('getCurrentIsoDateInTimeZone uses the requested local calendar date', () => {
  assert.equal(
    getCurrentIsoDateInTimeZone('Asia/Tokyo', new Date('2026-12-21T23:30:00.000Z')),
    '2026-12-22',
  );
});

test('datesOverlap detects intersecting and boundary-touching ranges', () => {
  assert.equal(datesOverlap('2026-12-10', '2026-12-12', '2026-12-12', '2026-12-15'), true);
  assert.equal(datesOverlap('2026-12-10', '2026-12-12', '2026-12-13', '2026-12-15'), false);
});

test('getMonthBoundsUtc computes leap-year and standard month bounds', () => {
  assert.deepEqual(getMonthBoundsUtc('2024-02'), {
    startDate: '2024-02-01',
    endDate: '2024-02-29',
  });
  assert.equal(getMonthBoundsUtc('invalid'), null);
});

test('formatUtcTimestampInTimeZone formats UTC timestamps in target timezone', () => {
  const formatted = formatUtcTimestampInTimeZone('2026-07-14T12:00:00.000Z', 'Europe/Paris');
  assert.match(formatted, /14\/07\/2026/);
  assert.match(formatted, /14:00/);
});
