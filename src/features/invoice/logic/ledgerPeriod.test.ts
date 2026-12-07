import { describe, expect, it } from 'vitest';
import {
  currentYearMonth,
  defaultPeriodForMode,
  editRangeEnd,
  formatPeriodLabel,
  formatPeriodShortLabel,
  getWeekRangeForDate,
  isSamePeriod,
  shiftDateRangeDays,
  shiftMonthRange,
} from './ledgerPeriod';

describe('getWeekRangeForDate', () => {
  it('returns the Monday–Sunday week of a Monday', () => {
    expect(getWeekRangeForDate(new Date(2026, 11, 7, 8, 0))).toEqual({
      dateFrom: '2026-12-07',
      dateTo: '2026-12-13',
    });
  });

  it('treats Sunday as the last day of the week, also late in the evening', () => {
    expect(getWeekRangeForDate(new Date(2026, 11, 13, 23, 59))).toEqual({
      dateFrom: '2026-12-07',
      dateTo: '2026-12-13',
    });
    expect(getWeekRangeForDate(new Date(2026, 11, 6, 0, 0))).toEqual({
      dateFrom: '2026-11-30',
      dateTo: '2026-12-06',
    });
  });

  it('spans a year boundary', () => {
    expect(getWeekRangeForDate(new Date(2026, 11, 31, 12, 0))).toEqual({
      dateFrom: '2026-12-28',
      dateTo: '2027-01-03',
    });
  });
});

describe('shiftDateRangeDays', () => {
  it('moves both ends by whole weeks across month and year boundaries', () => {
    expect(shiftDateRangeDays('2026-12-28', '2027-01-03', 7)).toEqual({
      dateFrom: '2027-01-04',
      dateTo: '2027-01-10',
    });
    expect(shiftDateRangeDays('2026-12-28', '2027-01-03', -7)).toEqual({
      dateFrom: '2026-12-21',
      dateTo: '2026-12-27',
    });
  });

  it('counts the leap day', () => {
    expect(shiftDateRangeDays('2028-03-04', '2028-03-10', -7)).toEqual({
      dateFrom: '2028-02-26',
      dateTo: '2028-03-03',
    });
  });
});

describe('shiftMonthRange', () => {
  it('moves a single month by one month across a year boundary', () => {
    expect(shiftMonthRange('2026-01', '2026-01', -1)).toEqual({
      monthFrom: '2025-12',
      monthTo: '2025-12',
    });
  });

  it('moves both ends of a multi-month range', () => {
    expect(shiftMonthRange('2026-11', '2027-01', 1)).toEqual({
      monthFrom: '2026-12',
      monthTo: '2027-02',
    });
  });
});

describe('currentYearMonth', () => {
  it('formats the local month with a leading zero', () => {
    expect(currentYearMonth(new Date(2026, 2, 31, 23, 59))).toBe('2026-03');
  });
});

describe('editRangeEnd', () => {
  const range = { from: '2026-03', to: '2026-05' };

  it('sets one end and keeps the other when the order stays valid', () => {
    expect(editRangeEnd(range, 'from', '2026-04')).toEqual({ from: '2026-04', to: '2026-05' });
    expect(editRangeEnd(range, 'to', '2026-08')).toEqual({ from: '2026-03', to: '2026-08' });
  });

  it('pulls the other end along instead of producing a reversed range', () => {
    expect(editRangeEnd(range, 'from', '2026-09')).toEqual({ from: '2026-09', to: '2026-09' });
    expect(editRangeEnd(range, 'to', '2026-01')).toEqual({ from: '2026-01', to: '2026-01' });
    expect(editRangeEnd({ from: '2026-12-01', to: '2026-12-07' }, 'from', '2026-12-10')).toEqual({
      from: '2026-12-10',
      to: '2026-12-10',
    });
  });

  it('keeps the range when the input was cleared', () => {
    expect(editRangeEnd(range, 'from', '')).toBe(range);
  });
});

describe('formatPeriodLabel', () => {
  it('names every period kind', () => {
    expect(formatPeriodLabel({ mode: 'all' })).toBe('Semua Periode');
    expect(formatPeriodLabel({ mode: 'months', monthFrom: '2026-01', monthTo: '2026-01' })).toBe(
      'Januari 2026',
    );
    expect(formatPeriodLabel({ mode: 'months', monthFrom: '2026-01', monthTo: '2026-05' })).toBe(
      'Januari 2026 – Mei 2026',
    );
    expect(formatPeriodLabel({ mode: 'week', dateFrom: '2026-12-01', dateTo: '2026-12-07' })).toBe(
      '01/12/2026 – 07/12/2026',
    );
  });
});

describe('formatPeriodShortLabel', () => {
  it('names a month or month range with short month names', () => {
    expect(formatPeriodShortLabel({ mode: 'all' })).toBe('Semua Periode');
    expect(
      formatPeriodShortLabel({ mode: 'months', monthFrom: '2026-12', monthTo: '2026-12' }),
    ).toBe('Des 2026');
    expect(
      formatPeriodShortLabel({ mode: 'months', monthFrom: '2026-01', monthTo: '2026-05' }),
    ).toBe('Jan 2026 – Mei 2026');
  });

  it('writes a week without repeating the shared month or year', () => {
    expect(
      formatPeriodShortLabel({ mode: 'week', dateFrom: '2026-12-01', dateTo: '2026-12-07' }),
    ).toBe('1 – 7 Des 2026');
    expect(
      formatPeriodShortLabel({ mode: 'week', dateFrom: '2026-11-30', dateTo: '2026-12-06' }),
    ).toBe('30 Nov – 6 Des 2026');
    expect(
      formatPeriodShortLabel({ mode: 'week', dateFrom: '2026-12-28', dateTo: '2027-01-03' }),
    ).toBe('28 Des 2026 – 3 Jan 2027');
  });
});

describe('isSamePeriod', () => {
  it('compares the mode and both ends', () => {
    const december = { mode: 'months', monthFrom: '2026-12', monthTo: '2026-12' } as const;
    expect(isSamePeriod(december, { ...december })).toBe(true);
    expect(isSamePeriod(december, { ...december, monthTo: '2027-01' })).toBe(false);
    expect(isSamePeriod({ mode: 'all' }, { mode: 'all' })).toBe(true);
    expect(isSamePeriod({ mode: 'all' }, december)).toBe(false);
    expect(
      isSamePeriod(
        { mode: 'week', dateFrom: '2026-12-07', dateTo: '2026-12-13' },
        { mode: 'week', dateFrom: '2026-12-07', dateTo: '2026-12-13' },
      ),
    ).toBe(true);
  });
});

describe('defaultPeriodForMode', () => {
  const today = new Date(2026, 11, 9, 10, 0);

  it('starts each mode at the period containing today', () => {
    expect(defaultPeriodForMode('all', today)).toEqual({ mode: 'all' });
    expect(defaultPeriodForMode('months', today)).toEqual({
      mode: 'months',
      monthFrom: '2026-12',
      monthTo: '2026-12',
    });
    expect(defaultPeriodForMode('week', today)).toEqual({
      mode: 'week',
      dateFrom: '2026-12-07',
      dateTo: '2026-12-13',
    });
  });
});
