import { buildLedgerApiParams, type LedgerFilters } from '../logic/ledgerUrlState';
import type { PencatatanPage, PencatatanRow } from '../logic/pencatatan';

/** The login session ended; the caller should ask for a new login. */
export class SessionExpiredError extends Error {}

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
