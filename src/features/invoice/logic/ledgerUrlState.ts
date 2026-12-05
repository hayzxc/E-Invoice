import {
  listInvoicesQuerySchema,
  paymentStatusFilterSchema,
  type ListInvoicesQuery,
  type PaymentStatusFilter,
} from '../schema';

export type TaxFilter = ListInvoicesQuery['ppn'];

/** Filters of the Pencatatan ledger as kept in the URL query string. */
export type LedgerUrlState = {
  /** YYYY-MM, or '' for every period (written as `month=all`). */
  month: string;
  ppn: TaxFilter;
  status: PaymentStatusFilter;
  q: string;
  page: number;
};

const ALL_PERIODS = 'all';
const MAX_QUERY_LENGTH = 80;

// The API's own field rules, without their defaults: a missing or invalid value falls back here.
const monthSchema = listInvoicesQuerySchema.shape.month.unwrap();
const ppnSchema = listInvoicesQuerySchema.shape.ppn.removeDefault();
const pageSchema = listInvoicesQuerySchema.shape.page.removeDefault();

function parseMonth(value: string | null, defaultMonth: string): string {
  if (value === ALL_PERIODS) {
    return '';
  }
  const parsed = monthSchema.safeParse(value);
  return parsed.success ? parsed.data : defaultMonth;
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
    month: parseMonth(params.get('month'), defaultMonth),
    ppn: ppn.success ? ppn.data : 'all',
    status: status.success ? status.data : 'ALL',
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
    page: page.success ? page.data : 1,
  };
}

/** Query string without `?`. The month is always written so a shared link shows the same period. */
export function serializeLedgerUrlState(state: LedgerUrlState): string {
  const params = new URLSearchParams({ month: state.month || ALL_PERIODS });
  if (state.ppn !== 'all') params.set('ppn', state.ppn);
  if (state.status !== 'ALL') params.set('status', state.status);
  if (state.q) params.set('q', state.q);
  if (state.page > 1) params.set('page', String(state.page));
  return params.toString();
}
