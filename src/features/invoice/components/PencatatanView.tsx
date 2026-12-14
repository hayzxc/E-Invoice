'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  FilePlus2,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { SessionExpiredNotice } from '@/features/auth/components/SessionExpiredNotice';
import { AppHeader } from './AppHeader';
import { ConfirmDialog } from './ConfirmDialog';
import { CustomerRecapTable } from './CustomerRecapTable';
import { InvoiceRowActions } from './InvoiceRowActions';
import { PaymentStatusControl } from './PaymentStatusControl';
import { CurrentPeriodButton, FILTER_CONTROL, PeriodFilter } from './PeriodFilter';
import { TableErrorRow, TableLoadingRow } from './TableStatusRow';
import {
  EMPTY_CUSTOMER_DETAILS,
  createCustomerDetailsLoader,
  customerDetailsReducer,
  type CustomerDetailsLoader,
} from '../client/customerDetails';
import { updateInvoicePaymentStatus } from '../client/invoiceApi';
import {
  SessionExpiredError,
  fetchAllLedgerRows,
  fetchCustomerInvoices,
  fetchCustomerRecap,
  fetchLedgerPage,
  fetchLedgerTotals,
} from '../client/ledgerApi';
import {
  INITIAL_LEDGER_LOAD,
  createLedgerLoader,
  ledgerLoadReducer,
  ledgerLoadingFlags,
  type LedgerLoader,
} from '../client/ledgerLoader';
import type { CustomerRecap } from '../logic/customerRecap';
import { formatDateCell, formatMoneyCell, formatRupiahFull } from '../logic/ledgerFormat';
import { currentYearMonth, formatPeriodLabel } from '../logic/ledgerPeriod';
import {
  parseLedgerUrlState,
  serializeLedgerUrlState,
  type LedgerFilters,
  type LedgerUrlState,
  type TaxFilter,
} from '../logic/ledgerUrlState';
import {
  collectDynamicFeeColumns,
  hasPpnColumn,
  hasPphColumn,
  resolveLedgerFooter,
  type LedgerTotals,
  type PencatatanPage,
  type PencatatanRow,
} from '../logic/pencatatan';
import {
  PAYMENT_STATUS_FILTER_OPTIONS,
  PAYMENT_STATUS_LABELS,
  keepNewerPayment,
  ledgerBodyState,
} from '../logic/paymentStatus';
import { reportBankAccounts } from '../logic/reportBankAccounts';
import { MAX_INVOICE_PAGE_SIZE, type UpdatePaymentStatusRequest } from '../schema';

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;
const MAX_SEARCH_LENGTH = 80;
const MAX_EXPORT_ROWS = 500;

// The invoice number column stays in view while the ledger scrolls sideways. Its cells need an
// opaque background, or the columns sliding underneath show through. These are the row colours
// (striped slate-50 at 50% and the hover tint at 60%) already mixed with the surface colour.
const STICKY_CELL_BG = 'bg-[var(--surface)]';
const STICKY_CELL_BG_STRIPED = 'bg-[color-mix(in_oklab,var(--color-slate-50)_50%,var(--surface))]';
const STICKY_CELL_BG_HOVER = 'group-hover:bg-[color-mix(in_oklab,#eef6f9_60%,var(--surface))]';
const STICKY_COLUMN_SHADOW = 'shadow-[4px_0_6px_-4px_rgba(15,23,42,0.18)]';

const TAX_FILTER_OPTIONS: ReadonlyArray<{ value: TaxFilter; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'ppn', label: 'PPN' },
  { value: 'non-ppn', label: 'Non-PPN' },
];

const EMPTY_LEDGER: PencatatanPage = {
  rows: [],
  pagination: { page: 1, pageSize: PAGE_SIZE, totalCount: 0, totalPages: 1 },
  summary: { grandTotal: 0 },
};

const EMPTY_RECAP: CustomerRecap = {
  groups: [],
  summary: {
    customerCount: 0,
    invoiceCount: 0,
    count20: 0,
    count40: 0,
    countLcl: 0,
    grandTotal: 0,
  },
};

/** Identifies one ledger request: the filters with the page, and the reload count. */
function ledgerLoadKey(filters: LedgerUrlState, reloadKey: number): string {
  return `${serializeLedgerUrlState(filters)}#${reloadKey}`;
}

/**
 * Every row of the filter for the PDF report, fetched only when the admin downloads it; the caller
 * checks the count against the limit.
 */
async function loadExportRows(filters: LedgerFilters): Promise<PencatatanRow[]> {
  const all = await fetchAllLedgerRows(
    (page, pageSize) => fetchLedgerPage(filters, page, pageSize),
    { pageSize: MAX_INVOICE_PAGE_SIZE, maxRows: MAX_EXPORT_ROWS },
  );
  return all.rows;
}

function EditableCell({
  value,
  label,
  placeholder,
  readOnly = false,
  onSave,
}: {
  value: string;
  label: string;
  placeholder?: string;
  /** Plain text for a VIEWER account. */
  readOnly?: boolean;
  onSave: (nextValue: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (readOnly) {
    return <span className="block px-1.5 py-1 text-[12px]">{value || '—'}</span>;
  }

  const commit = async () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed === value) return;
    setSaving(true);
    try {
      await onSave(trimmed);
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <input
        type="text"
        aria-label={label}
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
          }
        }}
        className="w-full min-w-[96px] rounded-[4px] border border-[var(--accent)] bg-[var(--surface)] px-2 py-1 text-[12px] text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      aria-label={`${label}: ${value || 'kosong'}. Klik untuk edit`}
      className="group flex w-full cursor-text items-center justify-between gap-1.5 rounded-[4px] px-1.5 py-1 text-left text-[12px] transition-colors hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      {saving ? (
        <span className="text-[11px] text-[var(--muted)]">Menyimpan...</span>
      ) : value ? (
        <span className="truncate">{value}</span>
      ) : (
        <span className="text-[11px] text-[var(--muted)]/65 italic">{placeholder ?? 'Isi...'}</span>
      )}
      <Pencil
        className="h-3 w-3 shrink-0 text-[var(--muted)] opacity-0 transition-opacity group-hover:opacity-70 group-focus-visible:opacity-70"
        aria-hidden="true"
      />
    </button>
  );
}

function LedgerEmptyState({
  hasActiveFilter,
  onReset,
  readOnly,
}: {
  hasActiveFilter: boolean;
  onReset: () => void;
  /** A viewer cannot create invoices, so it gets neither the hint nor the button. */
  readOnly: boolean;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2">
      <ClipboardList className="h-8 w-8 text-[var(--muted)]/60" aria-hidden="true" />
      <p className="text-[14px] font-medium text-[var(--text)]">Belum ada data pencatatan</p>
      <p className="text-[12px] text-[var(--muted)]">
        {hasActiveFilter
          ? 'Tidak ada invoice yang cocok dengan filter atau pencarian saat ini.'
          : readOnly
            ? 'Belum ada invoice yang tercatat.'
            : 'Buat invoice lalu klik tombol Simpan agar otomatis tercatat di sini.'}
      </p>
      <div className="mt-2 flex items-center gap-2">
        {hasActiveFilter ? (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-8 items-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--bg)]"
          >
            Reset Filter
          </button>
        ) : null}
        {readOnly ? null : (
          <Link
            href="/"
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 text-[12px] font-medium text-white hover:bg-[#095973]"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Buat Invoice</span>
          </Link>
        )}
      </div>
    </div>
  );
}

export function PencatatanView({
  userDisplayName,
  readOnly = false,
}: {
  userDisplayName: string;
  /** A VIEWER account: the ledger is shown without any way to change it. */
  readOnly?: boolean;
}) {
  // The URL query string is the source of truth for the filters, so a refresh or a shared link
  // shows the same page. The default month is fixed for the lifetime of the view.
  const searchParams = useSearchParams();
  const [defaultMonth] = useState(currentYearMonth);
  const filters = useMemo(
    () => parseLedgerUrlState(searchParams, defaultMonth),
    [searchParams, defaultMonth],
  );
  const { period, ppn: taxFilter, status: statusFilter, q: query, page } = filters;
  // A payment-status filter switches the table to the per-customer recap.
  const recapMode = statusFilter !== 'ALL';

  const [searchInput, setSearchInput] = useState(query);
  const [ledger, setLedger] = useState<PencatatanPage>(EMPTY_LEDGER);
  const [recap, setRecap] = useState<CustomerRecap>(EMPTY_RECAP);
  // Sums of every page of the filter for the table footer; `totals: null` when they failed.
  const [ledgerTotals, setLedgerTotals] = useState<{
    key: string;
    totals: LedgerTotals | null;
  } | null>(null);
  const [expandedCustomers, setExpandedCustomers] = useState<ReadonlySet<string>>(() => new Set());
  const [customerDetails, dispatchCustomerDetails] = useReducer(
    customerDetailsReducer,
    EMPTY_CUSTOMER_DETAILS,
  );
  const [loadState, dispatchLoad] = useReducer(ledgerLoadReducer, INITIAL_LEDGER_LOAD);
  const { isLoading, isInitialLoading, isRefreshing, isNavigatingNext } =
    ledgerLoadingFlags(loadState);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PencatatanRow | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(() => new Set());
  // Synchronous twin of savingIds: blocks a second request for a row before React re-renders.
  const savingRef = useRef(new Set<string>());
  // Bumping it re-runs the fetch effect, which always uses the filters of the current render: a
  // reload requested after an await can never fetch with the filters of an older render.
  const [reloadKey, setReloadKey] = useState(0);
  // Synchronous twin of reloadKey, so a button can name the request it is about to cause.
  const reloadKeyRef = useRef(0);
  // Re-reads only the recap sums (one light query) and keeps the opened customers' cached details.
  const [recapRefreshKey, setRecapRefreshKey] = useState(0);
  const refreshRecap = useCallback(() => setRecapRefreshKey((key) => key + 1), []);
  // Re-reads the sums of every page after a delete; paging alone never changes them.
  const [totalsRefreshKey, setTotalsRefreshKey] = useState(0);

  /** The filters in the URL right now, also when called from a closure of an older render. */
  const readUrlFilters = useCallback(
    () => parseLedgerUrlState(new URLSearchParams(window.location.search), defaultMonth),
    [defaultMonth],
  );

  /**
   * Writes filters to the URL without a server round trip; Next.js syncs useSearchParams with
   * history.replaceState. Any change other than the page itself returns to page 1.
   */
  const updateFilters = useCallback(
    (patch: Partial<LedgerUrlState>) => {
      const next: LedgerUrlState = { ...readUrlFilters(), page: 1, ...patch };
      window.history.replaceState(null, '', `?${serializeLedgerUrlState(next)}`);
    },
    [readUrlFilters],
  );
  const goToPage = (next: number) => updateFilters({ page: next });

  // One request at a time for the table; see createLedgerLoader. Created once for the view.
  const loaderRef = useRef<LedgerLoader | null>(null);
  const getLoader = useCallback((): LedgerLoader => {
    loaderRef.current ??= createLedgerLoader({
      dispatch: dispatchLoad,
      onSessionExpired: () => setSessionExpired(true),
    });
    return loaderRef.current;
  }, []);
  useEffect(() => () => loaderRef.current?.dispose(), []);

  /** Loads the current filters again; its request shows as a refresh. */
  const reload = useCallback(() => {
    const next = reloadKeyRef.current + 1;
    reloadKeyRef.current = next;
    getLoader().intend('refresh', ledgerLoadKey(readUrlFilters(), next));
    setReloadKey(next);
  }, [getLoader, readUrlFilters]);

  const rows = ledger.rows;
  const { totalPages } = ledger.pagination;
  const totalCount = recapMode ? recap.summary.invoiceCount : ledger.pagination.totalCount;

  useEffect(() => {
    setErrorMsg(null);
    // A payment-status filter shows the per-customer recap: one grouped query on the server,
    // never the matching rows themselves. Otherwise one page of the invoice table.
    const showRecap = filters.status !== 'ALL';
    return getLoader().load(
      ledgerLoadKey(filters, reloadKey),
      async (signal) =>
        showRecap
          ? { kind: 'recap' as const, recap: await fetchCustomerRecap(filters, signal) }
          : {
              kind: 'ledger' as const,
              page: await fetchLedgerPage(filters, filters.page, PAGE_SIZE, signal),
            },
      {
        onLoaded: (result) => {
          if (result.kind === 'recap') {
            setRecap(result.recap);
            setLedger(EMPTY_LEDGER);
          } else {
            setLedger((prev) => ({
              ...result.page,
              rows: keepNewerPayment(prev.rows, result.page.rows),
            }));
            setRecap(EMPTY_RECAP);
          }
          setSessionExpired(false);
        },
        onFailed: (_message, reason) => {
          // A failed refresh keeps the rows it was refreshing, with a banner. Any other request
          // was for other filters or another page: its old rows would be misleading.
          if (reason === 'refresh') return;
          setLedger(EMPTY_LEDGER);
          setRecap(EMPTY_RECAP);
        },
      },
    );
  }, [filters, reloadKey, recapRefreshKey, getLoader]);

  // Details of opened recap customers load on demand and stay cached while the filters stay the
  // same. The loader reads the filters through a ref, so it is created once for the view.
  const latestFiltersRef = useRef<LedgerFilters>(filters);
  const expandedCustomersRef = useRef(expandedCustomers);
  useEffect(() => {
    latestFiltersRef.current = filters;
    expandedCustomersRef.current = expandedCustomers;
  });
  const detailsLoaderRef = useRef<CustomerDetailsLoader | null>(null);
  const getDetailsLoader = useCallback((): CustomerDetailsLoader => {
    detailsLoaderRef.current ??= createCustomerDetailsLoader({
      fetchDetail: (customerKey, signal) =>
        fetchCustomerInvoices(latestFiltersRef.current, customerKey, signal),
      dispatch: dispatchCustomerDetails,
      onSessionExpired: () => setSessionExpired(true),
    });
    return detailsLoaderRef.current;
  }, []);
  useEffect(() => () => detailsLoaderRef.current?.dispose(), []);

  // Other filters: drop the cached details and close every customer. A reload (the button, or a
  // conflict with another admin) keeps the open customers and loads their invoices again.
  const filtersKey = serializeLedgerUrlState({ ...filters, page: 1 });
  const detailsFiltersKeyRef = useRef(filtersKey);
  useEffect(() => {
    const loader = getDetailsLoader();
    loader.reset();
    if (detailsFiltersKeyRef.current !== filtersKey) {
      detailsFiltersKeyRef.current = filtersKey;
      setExpandedCustomers(new Set());
      return;
    }
    for (const customerKey of expandedCustomersRef.current) loader.load(customerKey);
  }, [filtersKey, reloadKey, getDetailsLoader]);

  // The table footer sums every page of the filter, read once per filter: paging keeps them,
  // other filters, a reload or a delete read them again. The recap carries its own sums.
  const totalsKey = `${filtersKey}#${reloadKey}#${totalsRefreshKey}`;
  useEffect(() => {
    if (recapMode) return;
    const controller = new AbortController();
    fetchLedgerTotals(latestFiltersRef.current, controller.signal).then(
      (totals) => {
        if (!controller.signal.aborted) setLedgerTotals({ key: totalsKey, totals });
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof SessionExpiredError) {
          setSessionExpired(true);
          return;
        }
        setLedgerTotals({ key: totalsKey, totals: null });
      },
    );
    return () => controller.abort();
  }, [totalsKey, recapMode]);

  // Typing settles for SEARCH_DEBOUNCE_MS before the search reaches the URL (and page 1).
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === query) return;
    const timer = window.setTimeout(() => updateFilters({ q: trimmed }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, query, updateFilters]);

  // A link to a page past the end (or a page emptied by other admins) jumps to the last page.
  useEffect(() => {
    if (!isLoading && totalCount > 0 && page > totalPages) {
      updateFilters({ page: totalPages });
    }
  }, [isLoading, totalCount, totalPages, page, updateFilters]);

  const currentTotals = ledgerTotals?.key === totalsKey ? ledgerTotals : null;
  const allPageTotals = recapMode ? null : (currentTotals?.totals ?? null);
  const totalsFailed = !recapMode && currentTotals !== null && currentTotals.totals === null;
  const footer = useMemo(
    () => resolveLedgerFooter(rows, totalPages, allPageTotals),
    [rows, totalPages, allPageTotals],
  );
  const { feeColumns, showPpnCol, showPphCol, totals } = footer;
  const toggleCustomer = (customerKey: string) => {
    const opening = !expandedCustomers.has(customerKey);
    setExpandedCustomers((prev) => {
      const next = new Set(prev);
      if (!next.delete(customerKey)) next.add(customerKey);
      return next;
    });
    if (opening) getDetailsLoader().load(customerKey);
  };

  const handlePatchRow = async (
    id: string,
    patch: { customerName?: string; ket?: string; tbk?: string },
  ) => {
    const res = await fetch(`/api/invoices/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.status === 401) {
      setSessionExpired(true);
    } else if (res.ok) {
      const data = (await res.json()) as { row: PencatatanRow };
      setLedger((prev) => ({
        ...prev,
        rows: prev.rows.map((r) => (r.id === id ? data.row : r)),
      }));
      dispatchCustomerDetails({ type: 'rowChanged', row: data.row });
    } else {
      setErrorMsg('Gagal menyimpan perubahan kolom. Silakan coba lagi.');
    }
  };

  const setRowSaving = (id: string, saving: boolean) => {
    if (saving) savingRef.current.add(id);
    else savingRef.current.delete(id);
    setSavingIds(new Set(savingRef.current));
  };

  const handleChangePaymentStatus = async (
    row: PencatatanRow,
    request: UpdatePaymentStatusRequest,
  ) => {
    if (savingRef.current.has(row.id)) return;
    setRowSaving(row.id, true);
    setNotice(null);
    try {
      const outcome = await updateInvoicePaymentStatus(row.id, request);
      switch (outcome.status) {
        case 'updated': {
          setLedger((prev) => ({
            ...prev,
            rows: prev.rows.map((r) => (r.id === row.id ? { ...r, payment: outcome.payment } : r)),
          }));
          // The filter is read from the URL now: it may have changed during the request. The
          // opened customer's cached invoices change in place (a row that no longer matches the
          // status filter leaves the list), and the recap sums are read again.
          const currentStatusFilter = readUrlFilters().status;
          dispatchCustomerDetails({
            type: 'paymentChanged',
            id: row.id,
            payment: outcome.payment,
            statusFilter: currentStatusFilter,
          });
          if (currentStatusFilter !== 'ALL') {
            refreshRecap();
          }
          break;
        }
        case 'conflict':
          setNotice(
            `Status invoice ${row.invoiceNo} baru saja diperbarui admin lain. Data terbaru sudah dimuat ulang.`,
          );
          reload();
          break;
        case 'not_found':
          setNotice(
            `Invoice ${row.invoiceNo} sudah dihapus admin lain. Daftar sudah dimuat ulang.`,
          );
          reload();
          break;
        case 'invalid':
          setErrorMsg(outcome.message);
          break;
        case 'failed':
          setErrorMsg('Gagal menyimpan status pembayaran. Silakan coba lagi.');
          break;
        case 'unauthenticated':
          setSessionExpired(true);
          break;
        default: {
          const exhaustive: never = outcome;
          return exhaustive;
        }
      }
    } finally {
      setRowSaving(row.id, false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    const res = await fetch(`/api/invoices/${id}`, { method: 'DELETE' });
    if (res.status === 401) {
      setSessionExpired(true);
      return;
    }
    if (!res.ok) {
      setErrorMsg('Gagal menghapus pencatatan.');
      return;
    }
    if (recapMode) {
      dispatchCustomerDetails({ type: 'rowRemoved', id });
      refreshRecap();
      return;
    }
    // Totals and page boundaries change, so reload; step back if this page became empty.
    setTotalsRefreshKey((key) => key + 1);
    if (rows.length === 1 && page > 1) {
      goToPage(page - 1);
    } else {
      reload();
    }
  };

  const handleDownloadPdf = async () => {
    if (totalCount === 0) return;
    if (totalCount > MAX_EXPORT_ROWS) {
      setErrorMsg(
        `PDF laporan maksimal ${MAX_EXPORT_ROWS} transaksi, filter saat ini berisi ${totalCount}. Persempit periode atau filter pajak.`,
      );
      return;
    }
    setExportingPdf(true);
    try {
      // Both reads happen only now, on the admin's request. The recap section of the PDF uses the
      // server's grouped sums, the same numbers the recap table shows.
      const [exportRows, exportRecap] = await Promise.all([
        loadExportRows(filters),
        recapMode ? fetchCustomerRecap(filters) : Promise.resolve(undefined),
      ]);

      const { downloadPencatatanPdf } = await import('../pdf/downloadPencatatanPdf');
      const taxMode = taxFilter === 'ppn' ? 'PPN' : taxFilter === 'non-ppn' ? 'Non-PPN' : 'Semua';
      const taxLabel =
        statusFilter === 'ALL' ? taxMode : `${taxMode} • ${PAYMENT_STATUS_LABELS[statusFilter]}`;
      await downloadPencatatanPdf({
        rows: exportRows,
        feeColumns: collectDynamicFeeColumns(exportRows),
        showPpnCol: hasPpnColumn(exportRows),
        showPphCol: hasPphColumn(exportRows),
        periodLabel: formatPeriodLabel(period),
        taxLabel,
        customerRecap: exportRecap?.groups,
        bankAccounts: reportBankAccounts(exportRows, filters),
      });
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        setSessionExpired(true);
        return;
      }
      setErrorMsg('Gagal menyiapkan PDF laporan. Silakan coba lagi.');
    } finally {
      setExportingPdf(false);
    }
  };

  // A click while a request is in flight or announced is ignored: React may not have rendered
  // the disabled button yet, and a second click would read the page of the old render.
  const handleRefresh = () => {
    if (getLoader().isBusy()) return;
    reload();
  };

  const handleNextPage = () => {
    const loader = getLoader();
    if (loader.isBusy() || page >= totalPages) return;
    const target = page + 1;
    loader.intend(
      'next',
      ledgerLoadKey({ ...readUrlFilters(), page: target }, reloadKeyRef.current),
    );
    goToPage(target);
  };

  const resetFilters = () => {
    setSearchInput('');
    updateFilters({ period: { mode: 'all' }, ppn: 'all', status: 'ALL', q: '' });
  };

  const bodyState = ledgerBodyState({
    loading: isLoading,
    failed: loadState.error !== null,
    rowCount: rows.length,
  });
  // A failed refresh leaves the previous rows on screen; a banner says they may be out of date.
  const staleDataError =
    loadState.error !== null && (recapMode ? recap.groups.length : rows.length) > 0
      ? loadState.error
      : null;
  const pageScopeLabel = !recapMode && footer.scope === 'page' ? ' (halaman ini)' : '';
  const containerTotals = recapMode ? recap.summary : totals;
  const grandTotal = recapMode ? recap.summary.grandTotal : ledger.summary.grandTotal;
  const feeColSpan = feeColumns.length + (showPpnCol ? 1 : 0) + (showPphCol ? 1 : 0);
  // The AKSI column is left out for a read-only account.
  const totalColCount = (readOnly ? 15 : 16) + feeColSpan;
  const hasActiveFilter =
    period.mode !== 'all' || taxFilter !== 'all' || statusFilter !== 'ALL' || Boolean(query);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <AppHeader
        activePage="pencatatan"
        statusText={isInitialLoading ? 'Memuat...' : `${totalCount} transaksi`}
        userDisplayName={userDisplayName}
        viewerOnly={readOnly}
      />

      {sessionExpired ? <SessionExpiredNotice /> : null}

      <main className="mx-auto max-w-[1600px] px-4 py-5">
        {/* Page Heading & Primary Export Action */}
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text)]">
              Rekap Pencatatan Invoice
            </h1>
            <p className="mt-0.5 text-[13px] text-[var(--muted)]">
              Periode {formatPeriodLabel(period)} •{' '}
              {taxFilter === 'ppn'
                ? 'Hanya PPN'
                : taxFilter === 'non-ppn'
                  ? 'Hanya Non-PPN'
                  : 'PPN & Non-PPN'}{' '}
              •{' '}
              {recapMode
                ? 'Klik baris customer untuk melihat detail invoice'
                : 'Klik sel Customer, Ket, atau TBK untuk edit cepat'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading}
              aria-busy={isRefreshing}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[var(--muted)] ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={exportingPdf || totalCount === 0}
              title="Cetak di kertas Legal, landscape, skala 100% (Actual size)"
              className="inline-flex h-9 items-center gap-2 rounded-[6px] bg-[var(--accent)] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Unduh PDF Laporan</span>
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <section
          aria-label="Ringkasan pencatatan"
          className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Total Invoice
            </div>
            <div className="mt-1 text-[18px] font-semibold text-[var(--text)] tabular-nums">
              {totalCount}
            </div>
          </div>

          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Volume Kontainer{pageScopeLabel}
            </div>
            <div className="mt-1 flex items-baseline gap-3 text-[14px] font-semibold text-[var(--text)] tabular-nums">
              <span>{containerTotals.count20} × 20&apos;</span>
              <span className="text-[var(--border)]">|</span>
              <span>{containerTotals.count40} × 40&apos;</span>
              <span className="text-[var(--border)]">|</span>
              <span>{containerTotals.countLcl} LCL</span>
            </div>
          </div>

          {/* The recap sums per customer on the server and carries no PPN; it counts customers. */}
          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              {recapMode ? 'Jumlah Customer' : `Total PPN${pageScopeLabel}`}
            </div>
            <div className="mt-1 text-[18px] font-semibold text-[var(--text)] tabular-nums">
              {recapMode ? recap.summary.customerCount : formatRupiahFull(totals.ppnAmount)}
            </div>
          </div>

          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Total Tagihan
            </div>
            <div className="mt-1 text-[18px] font-semibold text-[var(--accent)] tabular-nums">
              {formatRupiahFull(grandTotal)}
            </div>
          </div>
        </section>

        {/* Filter Bar: search and the main filters on top, payment status and reset below. */}
        <section
          aria-label="Filter pencatatan"
          className="mb-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[16rem] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari nomor invoice, WO, atau nama customer"
                value={searchInput}
                maxLength={MAX_SEARCH_LENGTH}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari No. Invoice, WO, atau Customer..."
                className="h-10 w-full rounded-[8px] border border-[var(--border)] bg-[var(--surface)] pr-9 pl-9 text-[14px] text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
              />
              {searchInput ? (
                <button
                  type="button"
                  aria-label="Bersihkan pencarian"
                  onClick={() => {
                    setSearchInput('');
                    updateFilters({ q: '' });
                  }}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <PeriodFilter period={period} onChange={(next) => updateFilters({ period: next })} />
              <CurrentPeriodButton
                period={period}
                onChange={(next) => updateFilters({ period: next })}
              />

              {/* Tax Filter */}
              <label
                className={`${FILTER_CONTROL} relative cursor-pointer gap-1 pr-0 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/30`}
              >
                <span className="text-[var(--muted)]">Pajak:</span>
                <select
                  value={taxFilter}
                  onChange={(e) => {
                    const next = TAX_FILTER_OPTIONS.find((o) => o.value === e.target.value);
                    if (next) updateFilters({ ppn: next.value });
                  }}
                  className="h-full cursor-pointer appearance-none bg-transparent pr-9 pl-0.5 font-semibold text-[var(--text)] focus:outline-none"
                >
                  {TAX_FILTER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                  aria-hidden="true"
                />
              </label>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
            {/* Payment Status Filter */}
            <span
              aria-hidden="true"
              className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"
            >
              Status
            </span>
            <div
              role="group"
              aria-label="Filter status pembayaran"
              className="inline-flex flex-wrap rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-0.5"
            >
              {PAYMENT_STATUS_FILTER_OPTIONS.map((option) => {
                const active = statusFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFilters({ status: option.value })}
                    className={`h-7 rounded-[6px] px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      active
                        ? 'bg-[var(--accent)] font-semibold text-white shadow-xs'
                        : 'text-[var(--text)] hover:bg-[#e8f4f8] hover:text-[var(--accent)]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={resetFilters}
              disabled={!hasActiveFilter}
              className="rounded px-1 text-[12px] font-medium text-[var(--muted)] underline underline-offset-2 transition-colors enabled:hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-default disabled:no-underline disabled:opacity-50"
            >
              Reset Filter
            </button>
          </div>
        </section>

        {errorMsg ? (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-[8px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-[13px] text-[var(--danger)]"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Tutup pesan error"
              className="rounded p-1 hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {staleDataError ? (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-[8px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-[13px] text-[var(--danger)]"
          >
            <span>
              Data yang tampil mungkin belum terbaru, memuat ulang gagal: {staleDataError}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isLoading}
                className="rounded px-2 py-1 text-[12px] font-medium underline underline-offset-2 hover:bg-black/5 disabled:opacity-50"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={() => dispatchLoad({ type: 'errorDismissed' })}
                aria-label="Tutup pesan gagal memuat"
                className="rounded p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {notice ? (
          <div
            role="status"
            className="mb-3 flex items-center justify-between gap-3 rounded-[8px] border border-amber-300 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Tutup pemberitahuan"
              className="rounded p-1 hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {recapMode ? (
          <CustomerRecapTable
            recap={recap}
            statusLabel={PAYMENT_STATUS_LABELS[statusFilter]}
            loading={isLoading}
            loadError={loadState.error}
            onReload={handleRefresh}
            expandedKeys={expandedCustomers}
            details={customerDetails}
            onToggle={toggleCustomer}
            onRetry={(customerKey) => getDetailsLoader().load(customerKey)}
            savingIds={savingIds}
            readOnly={readOnly}
            onChangePaymentStatus={(row, request) => void handleChangePaymentStatus(row, request)}
            onDelete={setDeleteTarget}
            emptyState={
              <LedgerEmptyState
                hasActiveFilter={hasActiveFilter}
                onReset={resetFilters}
                readOnly={readOnly}
              />
            }
          />
        ) : (
          <>
            {/* Ledger Table */}
            <div className="overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
              <div className="max-h-[calc(100vh-310px)] overflow-auto">
                <table className="w-full border-separate border-spacing-0 text-[12px]">
                  <thead className="sticky top-0 z-20">
                    <tr className="bg-slate-100 text-[11px] leading-tight font-semibold uppercase text-slate-700">
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-center"
                      >
                        WO
                      </th>
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-center"
                      >
                        NO SERTIFIKAT
                      </th>
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-center"
                      >
                        TGL PELAKSANAAN
                      </th>
                      <th
                        colSpan={2}
                        scope="colgroup"
                        className="border-r border-b border-[var(--border)] px-2 py-1 text-center"
                      >
                        INVOICE
                      </th>
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-left"
                      >
                        CUSTOMER
                      </th>
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-left"
                      >
                        SHIPPER
                      </th>
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-left"
                      >
                        DESTINATION
                      </th>
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-center"
                      >
                        KET
                      </th>
                      <th
                        colSpan={4}
                        scope="colgroup"
                        className="border-r border-b border-[var(--border)] px-2 py-1 text-center"
                      >
                        CONTAINER
                      </th>
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-left"
                      >
                        TBK
                      </th>
                      {feeColSpan > 0 ? (
                        <th
                          colSpan={feeColSpan}
                          scope="colgroup"
                          className="border-r border-b border-[var(--border)] px-2 py-1 text-center"
                        >
                          JENIS BIAYA
                        </th>
                      ) : null}
                      <th
                        rowSpan={2}
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1.5 text-right"
                      >
                        TOTAL
                      </th>
                      {readOnly ? null : (
                        <th
                          rowSpan={2}
                          scope="col"
                          className="border-b border-[var(--border)] px-1.5 py-1.5 text-center"
                        >
                          AKSI
                        </th>
                      )}
                    </tr>
                    <tr className="bg-slate-50 text-[11px] leading-tight font-semibold uppercase text-slate-600">
                      <th
                        scope="col"
                        className={`sticky left-0 z-30 border-r border-b border-[var(--border)] bg-slate-50 px-2 py-1 text-center ${STICKY_COLUMN_SHADOW}`}
                      >
                        NO
                      </th>
                      <th
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1 text-center"
                      >
                        TANGGAL
                      </th>
                      <th
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-1.5 py-1 text-center"
                      >
                        20&apos;
                      </th>
                      <th
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-1.5 py-1 text-center"
                      >
                        40&apos;
                      </th>
                      <th
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-1.5 py-1 text-center"
                      >
                        LCL
                      </th>
                      <th
                        scope="col"
                        className="border-r border-b border-[var(--border)] px-2 py-1 text-left"
                      >
                        NO. CONTAINER
                      </th>
                      {feeColumns.map((col) => (
                        <th
                          key={col}
                          scope="col"
                          className="border-r border-b border-[var(--border)] px-2 py-1 text-right whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                      {showPpnCol ? (
                        <th
                          scope="col"
                          className="border-r border-b border-[var(--border)] px-2 py-1 text-right"
                        >
                          PPN
                        </th>
                      ) : null}
                      {showPphCol ? (
                        <th
                          scope="col"
                          className="border-r border-b border-[var(--border)] px-2 py-1 text-right"
                        >
                          PPH
                        </th>
                      ) : null}
                    </tr>
                  </thead>

                  <tbody
                    aria-busy={isLoading}
                    className={
                      bodyState === 'rows' && isLoading
                        ? 'opacity-60 transition-opacity'
                        : undefined
                    }
                  >
                    {bodyState === 'loading' ? (
                      <TableLoadingRow colCount={totalColCount} label="Memuat data pencatatan..." />
                    ) : bodyState === 'error' ? (
                      <TableErrorRow
                        colCount={totalColCount}
                        message={loadState.error ?? ''}
                        onRetry={handleRefresh}
                      />
                    ) : bodyState === 'empty' ? (
                      <tr>
                        <td colSpan={totalColCount} className="px-4 py-14 text-center">
                          <LedgerEmptyState
                            hasActiveFilter={hasActiveFilter}
                            onReset={resetFilters}
                            readOnly={readOnly}
                          />
                        </td>
                      </tr>
                    ) : (
                      rows.map((row, idx) => {
                        const striped = idx % 2 === 1;
                        const rowBg = striped ? 'bg-slate-50/50' : 'bg-[var(--surface)]';
                        return (
                          <tr key={row.id} className={`group ${rowBg} hover:bg-[#eef6f9]/60`}>
                            <td className="border-r border-b border-[var(--border)] px-2 py-1 text-center font-medium tabular-nums whitespace-nowrap">
                              {row.wo || '—'}
                            </td>
                            <td className="border-r border-b border-[var(--border)] px-2 py-1 text-center tabular-nums">
                              {row.noSertifikat || '—'}
                            </td>
                            <td className="border-r border-b border-[var(--border)] px-2 py-1 text-center tabular-nums whitespace-nowrap">
                              {formatDateCell(row.tanggalPelaksanaan)}
                            </td>
                            <td
                              className={`sticky left-0 z-10 min-w-[136px] border-r border-b border-[var(--border)] px-2 py-1 text-center font-semibold text-[var(--text)] tabular-nums whitespace-nowrap ${
                                striped ? STICKY_CELL_BG_STRIPED : STICKY_CELL_BG
                              } ${STICKY_CELL_BG_HOVER} ${STICKY_COLUMN_SHADOW}`}
                            >
                              <PaymentStatusControl
                                invoiceNo={row.invoiceNo}
                                isRevised={row.isRevised}
                                payment={row.payment}
                                busy={savingIds.has(row.id)}
                                readOnly={readOnly}
                                onChange={(request) => void handleChangePaymentStatus(row, request)}
                              />
                            </td>
                            <td className="border-r border-b border-[var(--border)] px-2 py-1 text-center tabular-nums whitespace-nowrap">
                              {formatDateCell(row.invoiceDate)}
                            </td>
                            <td className="min-w-[120px] border-r border-b border-[var(--border)] px-1 py-0.5">
                              <EditableCell
                                label={`Customer untuk invoice ${row.invoiceNo}`}
                                value={row.customer}
                                placeholder="Customer..."
                                readOnly={readOnly}
                                onSave={(val) => handlePatchRow(row.id, { customerName: val })}
                              />
                            </td>
                            <td className="border-r border-b border-[var(--border)] min-w-[150px] px-2 py-1">
                              {row.shipper || '—'}
                            </td>
                            <td className="border-r border-b border-[var(--border)] min-w-[110px] px-2 py-1">
                              {row.destination || '—'}
                            </td>
                            <td className="min-w-[80px] border-r border-b border-[var(--border)] px-1 py-0.5">
                              <EditableCell
                                label={`Keterangan untuk invoice ${row.invoiceNo}`}
                                value={row.ket}
                                placeholder="F,B.DEPO..."
                                readOnly={readOnly}
                                onSave={(val) => handlePatchRow(row.id, { ket: val })}
                              />
                            </td>
                            <td className="border-r border-b border-[var(--border)] px-1.5 py-1 text-center tabular-nums">
                              {row.count20 > 0 ? row.count20 : ''}
                            </td>
                            <td className="border-r border-b border-[var(--border)] px-1.5 py-1 text-center tabular-nums">
                              {row.count40 > 0 ? row.count40 : ''}
                            </td>
                            <td className="border-r border-b border-[var(--border)] px-1.5 py-1 text-center tabular-nums">
                              {row.countLcl > 0 ? row.countLcl : ''}
                            </td>
                            <td className="border-r border-b border-[var(--border)] min-w-[110px] px-2 py-1 font-mono text-[12px] break-words">
                              {row.noContainer || '—'}
                            </td>
                            <td className="min-w-[100px] border-r border-b border-[var(--border)] px-1 py-0.5">
                              <EditableCell
                                label={`Catatan TBK untuk invoice ${row.invoiceNo}`}
                                value={row.tbk}
                                placeholder="Catatan..."
                                readOnly={readOnly}
                                onSave={(val) => handlePatchRow(row.id, { tbk: val })}
                              />
                            </td>
                            {feeColumns.map((col) => (
                              <td
                                key={col}
                                className="border-r border-b border-[var(--border)] px-2 py-1 text-right tabular-nums whitespace-nowrap"
                              >
                                {formatMoneyCell(row.fees[col] ?? 0)}
                              </td>
                            ))}
                            {showPpnCol ? (
                              <td className="border-r border-b border-[var(--border)] px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                {formatMoneyCell(row.ppnAmount)}
                              </td>
                            ) : null}
                            {showPphCol ? (
                              <td className="border-r border-b border-[var(--border)] px-2 py-1 text-right text-[var(--danger)] tabular-nums whitespace-nowrap">
                                {row.pphAmount !== 0 ? formatMoneyCell(-row.pphAmount) : '—'}
                              </td>
                            ) : null}
                            <td className="border-r border-b border-[var(--border)] px-2 py-1 text-right font-semibold tabular-nums whitespace-nowrap">
                              {formatMoneyCell(row.grandTotal)}
                            </td>
                            {readOnly ? null : (
                              <td className="border-b border-[var(--border)] px-2 py-1.5 text-center whitespace-nowrap">
                                <InvoiceRowActions row={row} onDelete={setDeleteTarget} />
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>

                  {rows.length > 0 ? (
                    <tfoot className="sticky bottom-0 z-20">
                      <tr className="bg-slate-100 font-semibold text-slate-900">
                        <td
                          colSpan={9}
                          className="border-t border-r border-[var(--border)] px-2 py-1.5 text-center"
                        >
                          {footer.scope === 'page'
                            ? totalsFailed
                              ? 'TOTAL HALAMAN INI (total semua halaman gagal dimuat)'
                              : 'TOTAL HALAMAN INI'
                            : totalPages > 1
                              ? 'TOTAL SEMUA HALAMAN'
                              : 'TOTAL'}
                        </td>
                        <td className="border-t border-r border-[var(--border)] px-1.5 py-1.5 text-center tabular-nums">
                          {totals.count20 || ''}
                        </td>
                        <td className="border-t border-r border-[var(--border)] px-1.5 py-1.5 text-center tabular-nums">
                          {totals.count40 || ''}
                        </td>
                        <td className="border-t border-r border-[var(--border)] px-1.5 py-1.5 text-center tabular-nums">
                          {totals.countLcl || ''}
                        </td>
                        <td
                          colSpan={2}
                          className="border-t border-r border-[var(--border)] px-2 py-1.5"
                        />
                        {feeColumns.map((col) => (
                          <td
                            key={col}
                            className="border-t border-r border-[var(--border)] px-2 py-1.5 text-right tabular-nums whitespace-nowrap"
                          >
                            {formatMoneyCell(totals.fees[col] ?? 0)}
                          </td>
                        ))}
                        {showPpnCol ? (
                          <td className="border-t border-r border-[var(--border)] px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {formatMoneyCell(totals.ppnAmount)}
                          </td>
                        ) : null}
                        {showPphCol ? (
                          <td className="border-t border-r border-[var(--border)] px-2 py-1.5 text-right text-[var(--danger)] tabular-nums whitespace-nowrap">
                            {totals.pphAmount !== 0 ? formatMoneyCell(-totals.pphAmount) : '—'}
                          </td>
                        ) : null}
                        <td className="border-t border-r border-[var(--border)] px-2 py-1.5 text-right text-[var(--accent)] tabular-nums whitespace-nowrap">
                          {formatMoneyCell(totals.grandTotal)}
                        </td>
                        {readOnly ? null : (
                          <td className="border-t border-[var(--border)] px-2 py-2" />
                        )}
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </div>

            <nav
              aria-label="Navigasi halaman pencatatan"
              className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[var(--muted)]"
            >
              <span className="tabular-nums">
                Halaman {page} dari {totalPages} (Total {totalCount} transaksi)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => goToPage(page - 1)}
                  disabled={isLoading || page <= 1}
                  className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-[var(--accent)] bg-[var(--accent)] px-3 font-medium text-white transition-colors hover:border-[#095973] hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:hover:border-[var(--accent)] disabled:hover:bg-[var(--accent)] disabled:opacity-50"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Sebelumnya</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextPage}
                  disabled={isLoading || page >= totalPages}
                  aria-busy={isNavigatingNext}
                  className={`inline-flex h-9 items-center gap-1 rounded-[6px] border border-[var(--accent)] bg-[var(--accent)] px-3 font-medium text-white transition-colors hover:border-[#095973] hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:hover:border-[var(--accent)] disabled:hover:bg-[var(--accent)] ${
                    isNavigatingNext ? 'disabled:cursor-wait' : 'disabled:opacity-50'
                  }`}
                >
                  <span>Berikutnya</span>
                  {/* Same size as the chevron, so the button keeps its width. */}
                  {isNavigatingNext ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </nav>
          </>
        )}
      </main>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus pencatatan invoice"
        message={`Hapus invoice ${deleteTarget?.invoiceNo ?? ''} dari daftar pencatatan?`}
        confirmLabel="Hapus"
        danger
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
