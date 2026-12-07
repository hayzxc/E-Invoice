import type { CustomerRecap } from '../logic/customerRecap';
import {
  buildLedgerApiParams,
  buildLedgerFilterParams,
  type LedgerFilters,
} from '../logic/ledgerUrlState';
import type { LedgerTotals, PencatatanPage, PencatatanRow } from '../logic/pencatatan';
import { customerRecapResponseSchema, ledgerTotalsResponseSchema } from '../schema';

/** The login session ended; the caller should ask for a new login. */
export class SessionExpiredError extends Error {}

function errorMessageOf(data: unknown): string | undefined {
  if (typeof data === 'object' && data !== null && 'error' in data) {
    return typeof data.error === 'string' ? data.error : undefined;
  }
  return undefined;
}

/**
 * The per-customer recap of the filters from `GET /api/invoices/recap`: one request, one grouped
 * query, every matching invoice counted.
 */
export async function fetchCustomerRecap(
  filters: LedgerFilters,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<CustomerRecap> {
  const params = buildLedgerFilterParams(filters);
  const res = await fetchFn(`/api/invoices/recap?${params.toString()}`, {
    cache: 'no-store',
    signal,
  });
  if (res.status === 401) {
    throw new SessionExpiredError();
  }
  const data: unknown = await res.json().catch(() => undefined);
  const parsed = customerRecapResponseSchema.safeParse(data);
  if (!res.ok || !parsed.success) {
    throw new Error(errorMessageOf(data) ?? 'Gagal memuat rekap customer.');
  }
  return parsed.data;
}

/** The invoices of one recap customer within the filters, loaded when its row is opened. */
export async function fetchCustomerInvoices(
  filters: LedgerFilters,
  customerKey: string,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<PencatatanRow[]> {
  const params = buildLedgerFilterParams(filters);
  params.set('customerKey', customerKey);
  const res = await fetchFn(`/api/invoices/recap/customer?${params.toString()}`, {
    cache: 'no-store',
    signal,
  });
  if (res.status === 401) {
    throw new SessionExpiredError();
  }
  // Rows come from the same server code as GET /api/invoices, read the same way as fetchLedgerPage.
  const data = (await res.json().catch(() => ({}))) as { rows?: PencatatanRow[]; error?: string };
  if (!res.ok || !Array.isArray(data.rows)) {
    throw new Error(data.error ?? 'Gagal memuat detail invoice customer.');
  }
  return data.rows;
}

/**
 * Sums of every page of the filtered ledger from `GET /api/invoices/totals`, for the table footer.
 * They depend on the filters alone, so the view asks again only when those change.
 */
export async function fetchLedgerTotals(
  filters: LedgerFilters,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<LedgerTotals> {
  const params = buildLedgerFilterParams(filters);
  const res = await fetchFn(`/api/invoices/totals?${params.toString()}`, {
    cache: 'no-store',
    signal,
  });
  if (res.status === 401) {
    throw new SessionExpiredError();
  }
  const data: unknown = await res.json().catch(() => undefined);
  const parsed = ledgerTotalsResponseSchema.safeParse(data);
  if (!res.ok || !parsed.success) {
    throw new Error(errorMessageOf(data) ?? 'Gagal memuat total pencatatan.');
  }
  return parsed.data;
}

/** One page of the filtered ledger from `GET /api/invoices`. */
export async function fetchLedgerPage(
  filters: LedgerFilters,
  page: number,
  pageSize: number,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<PencatatanPage> {
  const params = buildLedgerApiParams(filters, page, pageSize);
  const res = await fetchFn(`/api/invoices?${params.toString()}`, { cache: 'no-store', signal });
  if (res.status === 401) {
    throw new SessionExpiredError();
  }
  const data = (await res.json()) as Partial<PencatatanPage> & { error?: string };
  if (!res.ok || !data.rows || !data.pagination || !data.summary) {
    throw new Error(data.error ?? 'Gagal memuat data pencatatan.');
  }
  return { rows: data.rows, pagination: data.pagination, summary: data.summary };
}

export type LedgerPageFetcher = (page: number, pageSize: number) => Promise<PencatatanPage>;

export type AllLedgerRows = {
  rows: PencatatanRow[];
  /** Every invoice matching the filter, also those past `maxRows`. */
  totalCount: number;
  summary: PencatatanPage['summary'];
  /** True when more invoices match than `maxRows`, so `rows` is incomplete. */
  truncated: boolean;
};

/**
 * Every row matching the filter, up to `maxRows`, for views that aggregate over all of them (the
 * customer recap, the PDF report). Pages after the first are fetched in parallel. A row that shows
 * up on two pages, because an invoice was added between the requests, is kept once.
 */
export async function fetchAllLedgerRows(
  fetchPage: LedgerPageFetcher,
  { pageSize, maxRows }: { pageSize: number; maxRows: number },
): Promise<AllLedgerRows> {
  const first = await fetchPage(1, pageSize);
  const { totalCount } = first.pagination;
  const pageCount = Math.ceil(Math.min(totalCount, maxRows) / pageSize);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pageCount - 1) }, (_, i) => fetchPage(i + 2, pageSize)),
  );

  const seen = new Set<string>();
  const rows: PencatatanRow[] = [];
  for (const page of [first, ...rest]) {
    for (const row of page.rows) {
      if (rows.length < maxRows && !seen.has(row.id)) {
        seen.add(row.id);
        rows.push(row);
      }
    }
  }

  return { rows, totalCount, summary: first.summary, truncated: totalCount > maxRows };
}
