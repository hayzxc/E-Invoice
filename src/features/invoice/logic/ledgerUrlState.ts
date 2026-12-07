import {
  listInvoicesQueryFieldsSchema,
  paymentStatusFilterSchema,
  type ListInvoicesQuery,
  type PaymentStatusFilter,
} from '../schema';
import type { LedgerPeriod } from './ledgerPeriod';

export type TaxFilter = ListInvoicesQuery['ppn'];

/** Filters that decide which invoices the ledger lists. */
export type LedgerFilters = {
  period: LedgerPeriod;
  ppn: TaxFilter;
  status: PaymentStatusFilter;
  q: string;
};

/** Filters of the Pencatatan ledger as kept in the URL query string. */
export type LedgerUrlState = LedgerFilters & { page: number };

const ALL_PERIODS = 'all';
const MAX_QUERY_LENGTH = 80;

// The API's own field rules, without their defaults: a missing or invalid value falls back here.
const fields = listInvoicesQueryFieldsSchema.shape;
const monthSchema = fields.month.unwrap();
const dateSchema = fields.dateFrom.unwrap();
const ppnSchema = fields.ppn.removeDefault();
const pageSchema = fields.page.removeDefault();

function validMonth(value: string | null): string | undefined {
  const parsed = monthSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function validDate(value: string | null): string | undefined {
  const parsed = dateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Orders two ends of the same kind (months or dates) so the first is never after the second. */
function ordered(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

/**
 * Reads the period, first match wins: a complete date range, then a month range (one valid end is
 * enough), then `month=all`, then the legacy `month=YYYY-MM`, then the default month.
 */
function parsePeriod(params: URLSearchParams, defaultMonth: string): LedgerPeriod {
  const dateFrom = validDate(params.get('dateFrom'));
  const dateTo = validDate(params.get('dateTo'));
  if (dateFrom && dateTo) {
    const [from, to] = ordered(dateFrom, dateTo);
    return { mode: 'week', dateFrom: from, dateTo: to };
  }

  const monthFrom = validMonth(params.get('monthFrom'));
  const monthTo = validMonth(params.get('monthTo'));
  const firstMonth = monthFrom ?? monthTo;
  if (firstMonth) {
    const [from, to] = ordered(firstMonth, monthTo ?? firstMonth);
    return { mode: 'months', monthFrom: from, monthTo: to };
  }

  const month = params.get('month');
  if (month === ALL_PERIODS) {
    return { mode: 'all' };
  }
  const single = validMonth(month) ?? defaultMonth;
  return { mode: 'months', monthFrom: single, monthTo: single };
}

/**
 * Reads the ledger filters from the URL. Never throws: a hand-edited or outdated link falls back
 * to the default of each invalid value instead of producing a request the API rejects.
 */
export function parseLedgerUrlState(params: URLSearchParams, defaultMonth: string): LedgerUrlState {
  const ppn = ppnSchema.safeParse(params.get('ppn'));
  const status = paymentStatusFilterSchema.safeParse(params.get('status'));
  const page = pageSchema.safeParse(params.get('page') ?? undefined);
  return {
    period: parsePeriod(params, defaultMonth),
    ppn: ppn.success ? ppn.data : 'all',
    status: status.success ? status.data : 'ALL',
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
    page: page.success ? page.data : 1,
  };
}

/** Period parameters of the URL; a single month keeps the short legacy `month=YYYY-MM` form. */
function periodUrlParams(period: LedgerPeriod): Record<string, string> {
  switch (period.mode) {
    case 'all':
      return { month: ALL_PERIODS };
    case 'months':
      return period.monthFrom === period.monthTo
        ? { month: period.monthFrom }
        : { monthFrom: period.monthFrom, monthTo: period.monthTo };
    case 'week':
      return { dateFrom: period.dateFrom, dateTo: period.dateTo };
    default: {
      const exhaustive: never = period;
      return exhaustive;
    }
  }
}

/** Query string without `?`. The period is always written so a shared link shows the same period. */
export function serializeLedgerUrlState(state: LedgerUrlState): string {
  const params = new URLSearchParams(periodUrlParams(state.period));
  if (state.ppn !== 'all') params.set('ppn', state.ppn);
  if (state.status !== 'ALL') params.set('status', state.status);
  if (state.q) params.set('q', state.q);
  if (state.page > 1) params.set('page', String(state.page));
  return params.toString();
}

/** Period parameters of `GET /api/invoices`; every period is left out of the request. */
function periodApiParams(period: LedgerPeriod): Record<string, string> {
  switch (period.mode) {
    case 'all':
      return {};
    case 'months':
      return { monthFrom: period.monthFrom, monthTo: period.monthTo };
    case 'week':
      return { dateFrom: period.dateFrom, dateTo: period.dateTo };
    default: {
      const exhaustive: never = period;
      return exhaustive;
    }
  }
}

/** Query of `GET /api/invoices` for one page of the filtered ledger. */
export function buildLedgerApiParams(
  filters: LedgerFilters,
  page: number,
  pageSize: number,
): URLSearchParams {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  for (const [key, value] of buildLedgerFilterParams(filters)) {
    params.set(key, value);
  }
  return params;
}

/** The filters alone, for the recap endpoints, which are never paginated. */
export function buildLedgerFilterParams(filters: LedgerFilters): URLSearchParams {
  const params = new URLSearchParams(periodApiParams(filters.period));
  if (filters.ppn !== 'all') params.set('ppn', filters.ppn);
  if (filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.q) params.set('q', filters.q);
  return params;
}
