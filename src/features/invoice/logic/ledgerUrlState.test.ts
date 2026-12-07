import { describe, expect, it } from 'vitest';
import {
  buildLedgerApiParams,
  buildLedgerFilterParams,
  parseLedgerUrlState,
  serializeLedgerUrlState,
  type LedgerUrlState,
} from './ledgerUrlState';
import { customerRecapQuerySchema, listInvoicesQuerySchema } from '../schema';

const DEFAULT = '2026-12';
const parse = (qs: string) => parseLedgerUrlState(new URLSearchParams(qs), DEFAULT);
const defaultPeriod = { mode: 'months', monthFrom: '2026-12', monthTo: '2026-12' } as const;

describe('parseLedgerUrlState', () => {
  it('uses the default month for an empty query string', () => {
    expect(parse('')).toEqual({ period: defaultPeriod, ppn: 'all', status: 'ALL', q: '', page: 1 });
  });

  it('falls back to defaults for hand-edited garbage', () => {
    expect(parse('month=2026-13&ppn=x&status=paid&page=abc')).toEqual(parse(''));
    expect(parse('page=0').page).toBe(1);
    expect(parse('page=2.5').page).toBe(1);
    expect(parse('page=-3').page).toBe(1);
  });

  it('reads month=all as every period', () => {
    expect(parse('month=all').period).toEqual({ mode: 'all' });
  });

  it('reads a legacy single month as a one-month range', () => {
    expect(parse('month=2026-11').period).toEqual({
      mode: 'months',
      monthFrom: '2026-11',
      monthTo: '2026-11',
    });
  });

  it('reads a multi-month range', () => {
    expect(parse('monthFrom=2026-01&monthTo=2026-05').period).toEqual({
      mode: 'months',
      monthFrom: '2026-01',
      monthTo: '2026-05',
    });
  });

  it('completes a month range with one valid end and swaps reversed ends', () => {
    expect(parse('monthFrom=2026-03').period).toEqual({
      mode: 'months',
      monthFrom: '2026-03',
      monthTo: '2026-03',
    });
    expect(parse('monthFrom=2026-13&monthTo=2026-04').period).toEqual({
      mode: 'months',
      monthFrom: '2026-04',
      monthTo: '2026-04',
    });
    expect(parse('monthFrom=2026-05&monthTo=2026-01').period).toEqual({
      mode: 'months',
      monthFrom: '2026-01',
      monthTo: '2026-05',
    });
  });

  it('reads a date range as the weekly period and swaps reversed ends', () => {
    expect(parse('dateFrom=2026-11-30&dateTo=2026-12-06').period).toEqual({
      mode: 'week',
      dateFrom: '2026-11-30',
      dateTo: '2026-12-06',
    });
    expect(parse('dateFrom=2026-12-06&dateTo=2026-11-30').period).toEqual({
      mode: 'week',
      dateFrom: '2026-11-30',
      dateTo: '2026-12-06',
    });
  });

  it('prefers a valid date range over month parameters in the same link', () => {
    expect(
      parse('month=2026-01&monthFrom=2026-02&dateFrom=2026-12-01&dateTo=2026-12-07').period,
    ).toEqual({ mode: 'week', dateFrom: '2026-12-01', dateTo: '2026-12-07' });
  });

  it('ignores an incomplete or impossible date range', () => {
    expect(parse('dateFrom=2026-12-01').period).toEqual(defaultPeriod);
    expect(parse('dateFrom=2026-02-30&dateTo=2026-03-02').period).toEqual(defaultPeriod);
    expect(parse('dateFrom=2026-12-01&month=2026-10').period).toEqual({
      mode: 'months',
      monthFrom: '2026-10',
      monthTo: '2026-10',
    });
  });

  it('trims the search and caps it at 80 characters', () => {
    expect(parse('q=%20SJP%20').q).toBe('SJP');
    expect(parse(`q=${'x'.repeat(100)}`).q).toHaveLength(80);
  });

  it('reads valid filters', () => {
    expect(parse('month=2026-11&ppn=non-ppn&status=OVERDUE&q=ALPHA&page=4')).toEqual({
      period: { mode: 'months', monthFrom: '2026-11', monthTo: '2026-11' },
      ppn: 'non-ppn',
      status: 'OVERDUE',
      q: 'ALPHA',
      page: 4,
    });
  });
});

describe('serializeLedgerUrlState', () => {
  const base = { ppn: 'ppn', status: 'PARTIAL', q: 'SJP 01', page: 3 } as const;
  const states: LedgerUrlState[] = [
    { ...base, period: { mode: 'all' } },
    { ...base, period: { mode: 'months', monthFrom: '2026-07', monthTo: '2026-07' } },
    { ...base, period: { mode: 'months', monthFrom: '2026-01', monthTo: '2026-05' } },
    { ...base, period: { mode: 'week', dateFrom: '2026-11-30', dateTo: '2026-12-06' } },
  ];

  it.each(states)('round-trips the $period.mode period', (state) => {
    expect(parse(serializeLedgerUrlState(state))).toEqual(state);
  });

  it('writes every period as month=all, a short month, a month range, or a date range', () => {
    const periods = states.map((state) =>
      serializeLedgerUrlState({ ...state, ppn: 'all', status: 'ALL', q: '', page: 1 }),
    );
    expect(periods).toEqual([
      'month=all',
      'month=2026-07',
      'monthFrom=2026-01&monthTo=2026-05',
      'dateFrom=2026-11-30&dateTo=2026-12-06',
    ]);
  });

  it('omits default values except the period', () => {
    expect(serializeLedgerUrlState(parse(''))).toBe('month=2026-12');
  });
});

describe('buildLedgerApiParams', () => {
  const filters = { ppn: 'all', status: 'ALL', q: '' } as const;
  const toObject = (params: URLSearchParams) => Object.fromEntries(params);

  it('sends no period for every period', () => {
    expect(toObject(buildLedgerApiParams({ ...filters, period: { mode: 'all' } }, 1, 50))).toEqual({
      page: '1',
      pageSize: '50',
    });
  });

  it('sends a month range as monthFrom and monthTo', () => {
    const params = buildLedgerApiParams(
      { ...filters, period: { mode: 'months', monthFrom: '2026-01', monthTo: '2026-05' } },
      2,
      100,
    );
    expect(toObject(params)).toEqual({
      page: '2',
      pageSize: '100',
      monthFrom: '2026-01',
      monthTo: '2026-05',
    });
  });

  it('sends a weekly period with tax, status, and search filters', () => {
    const params = buildLedgerApiParams(
      {
        period: { mode: 'week', dateFrom: '2026-11-30', dateTo: '2026-12-06' },
        ppn: 'non-ppn',
        status: 'OVERDUE',
        q: 'ALPHA',
      },
      1,
      50,
    );
    expect(toObject(params)).toEqual({
      page: '1',
      pageSize: '50',
      dateFrom: '2026-11-30',
      dateTo: '2026-12-06',
      ppn: 'non-ppn',
      status: 'OVERDUE',
      q: 'ALPHA',
    });
  });

  it('builds the filters without pagination for the recap endpoints', () => {
    const params = buildLedgerFilterParams({
      period: { mode: 'months', monthFrom: '2026-01', monthTo: '2026-05' },
      ppn: 'ppn',
      status: 'UNPAID',
      q: 'SJP',
    });
    expect(toObject(params)).toEqual({
      monthFrom: '2026-01',
      monthTo: '2026-05',
      ppn: 'ppn',
      status: 'UNPAID',
      q: 'SJP',
    });
    expect(customerRecapQuerySchema.safeParse(toObject(params)).success).toBe(true);
  });

  it('always builds a query the API accepts', () => {
    const periods: LedgerUrlState['period'][] = [
      { mode: 'all' },
      { mode: 'months', monthFrom: '2026-12', monthTo: '2026-12' },
      { mode: 'week', dateFrom: '2026-12-07', dateTo: '2026-12-13' },
    ];
    for (const period of periods) {
      const params = buildLedgerApiParams({ ...filters, period }, 1, 100);
      expect(listInvoicesQuerySchema.safeParse(toObject(params)).success).toBe(true);
    }
  });
});
