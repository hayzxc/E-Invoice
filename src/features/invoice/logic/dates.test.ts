import { describe, expect, it } from 'vitest';
import { formatLongDate, formatShortDate, isValidIsoDate } from './dates';

describe('dates', () => {
  it('validates ISO dates strictly including leap years', () => {
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2025-02-29')).toBe(false);
    expect(isValidIsoDate('2025-13-01')).toBe(false);
    expect(isValidIsoDate('2025-01-16')).toBe(true);
  });

  it('formats English and Indonesian long dates without timezone shift', () => {
    expect(formatLongDate('2025-01-16', 'en')).toBe('January 16, 2025');
    expect(formatLongDate('2025-01-10', 'en')).toBe('January 10, 2025');
    expect(formatLongDate('2024-10-18', 'id')).toBe('Oktober 18, 2024');
  });

  it('formats short dates as d-MMM-yy', () => {
    expect(formatShortDate('2026-12-03')).toBe('3-Dec-26');
    expect(formatShortDate('2025-01-09')).toBe('9-Jan-25');
  });
});
