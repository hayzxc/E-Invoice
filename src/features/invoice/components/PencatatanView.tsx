'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  FilePlus2,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { SessionExpiredNotice } from '@/features/auth/components/SessionExpiredNotice';
import { AppHeader } from './AppHeader';
import { ConfirmDialog } from './ConfirmDialog';
import { PaymentStatusControl } from './PaymentStatusControl';
import { updateInvoicePaymentStatus } from '../client/invoiceApi';
import {
  parseLedgerUrlState,
  serializeLedgerUrlState,
  type LedgerUrlState,
} from '../logic/ledgerUrlState';
import {
  collectDynamicFeeColumns,
  computePencatatanTotals,
  type PencatatanPage,
  type PencatatanRow,
} from '../logic/pencatatan';
import {
  PAYMENT_STATUS_FILTER_OPTIONS,
  PAYMENT_STATUS_LABELS,
  keepNewerPayment,
  ledgerBodyState,
} from '../logic/paymentStatus';
import { MAX_INVOICE_PAGE_SIZE, type UpdatePaymentStatusRequest } from '../schema';

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;
const MAX_SEARCH_LENGTH = 80;
const MAX_EXPORT_ROWS = 500;

const EMPTY_LEDGER: PencatatanPage = {
  rows: [],
  pagination: { page: 1, pageSize: PAGE_SIZE, totalCount: 0, totalPages: 1 },
  summary: { grandTotal: 0 },
};

function hasPpnColumn(rows: PencatatanRow[]): boolean {
  return rows.some((r) => r.ppnEnabled || r.ppnAmount !== 0);
}

function hasPphColumn(rows: PencatatanRow[]): boolean {
  return rows.some((r) => r.pphAmount !== 0);
}

class SessionExpiredError extends Error {}

async function fetchLedgerPage(
  filters: LedgerUrlState,
  page: number,
  pageSize: number,
  signal?: AbortSignal,
): Promise<PencatatanPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (filters.month) params.set('month', filters.month);
  if (filters.ppn !== 'all') params.set('ppn', filters.ppn);
  if (filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.q) params.set('q', filters.q);

  const res = await fetch(`/api/invoices?${params.toString()}`, { cache: 'no-store', signal });
  if (res.status === 401) {
    throw new SessionExpiredError();
  }
  const data = (await res.json()) as Partial<PencatatanPage> & { error?: string };
  if (!res.ok || !data.rows || !data.pagination || !data.summary) {
    throw new Error(data.error ?? 'Gagal memuat data pencatatan.');
  }
  return { rows: data.rows, pagination: data.pagination, summary: data.summary };
}

function formatMoneyCell(amount: number): string {
  if (amount === 0) return '—';
  const abs = Math.abs(Math.round(amount));
  const text = abs.toLocaleString('id-ID');
  return amount < 0 ? `-${text}` : text;
}

function formatRupiahFull(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const prefix = amount < 0 ? '-Rp ' : 'Rp ';
  return `${prefix}${abs.toLocaleString('id-ID')}`;
}

function formatDateCell(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function currentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function shiftYearMonth(ym: string, delta: number): string {
  const base = /^\d{4}-\d{2}$/.test(ym) ? ym : currentYearMonth();
  const [yStr = '2026', mStr = '1'] = base.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatPeriodLabel(month: string): string {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return 'Semua Periode';
  const [y, m] = month.split('-');
  const months = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const idx = Number(m) - 1;
  return `${months[idx] ?? m} ${y}`;
}

function EditableCell({
  value,
  label,
  placeholder,
  onSave,
}: {
  value: string;
  label: string;
  placeholder?: string;
  onSave: (nextValue: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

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

function TableSkeleton({ colCount }: { colCount: number }) {
  return (
    <>
      {Array.from({ length: 5 }).map((_, idx) => (
        <tr key={idx} className="animate-pulse">
          {Array.from({ length: colCount }).map((__, cellIdx) => (
            <td key={cellIdx} className="border-b border-[var(--border)] px-3 py-2.5">
              <div className="h-3.5 rounded bg-slate-200/70" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function PencatatanView({ userDisplayName }: { userDisplayName: string }) {
  // The URL query string is the source of truth for the filters, so a refresh or a shared link
  // shows the same page. The month default is fixed for the lifetime of the view.
  const searchParams = useSearchParams();
  const [defaultMonth] = useState(currentYearMonth);
  const filters = useMemo(
    () => parseLedgerUrlState(searchParams, defaultMonth),
    [searchParams, defaultMonth],
  );
  const { month, ppn: taxFilter, status: statusFilter, q: query, page } = filters;

  const [searchInput, setSearchInput] = useState(query);
  const [ledger, setLedger] = useState<PencatatanPage>(EMPTY_LEDGER);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PencatatanRow | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(() => new Set());
  // Synchronous twin of savingIds: blocks a second request for a row before React re-renders.
  const savingRef = useRef(new Set<string>());
  const latestRequestRef = useRef(0);
  // Bumping it re-runs the fetch effect, which always uses the filters of the current render: a
  // reload requested after an await can never fetch with the filters of an older render.
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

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

  const rows = ledger.rows;
  const { totalCount, totalPages } = ledger.pagination;

  const fetchRows = useCallback(
    async (signal?: AbortSignal) => {
      // Only the latest request may touch state: an older one (other filters, or a reload that
      // was overtaken) must not overwrite a newer result.
      const requestId = ++latestRequestRef.current;
      const isCurrent = () => requestId === latestRequestRef.current && !signal?.aborted;
      setLoading(true);
      setErrorMsg(null);
      try {
        const result = await fetchLedgerPage(filters, filters.page, PAGE_SIZE, signal);
        if (!isCurrent()) return;
        setLedger((prev) => ({ ...result, rows: keepNewerPayment(prev.rows, result.rows) }));
        setSessionExpired(false);
      } catch (err) {
        if (!isCurrent()) return;
        if (err instanceof SessionExpiredError) {
          setSessionExpired(true);
          return;
        }
        setErrorMsg(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
        setLedger(EMPTY_LEDGER);
      } finally {
        if (isCurrent()) {
          setLoading(false);
        }
      }
    },
    [filters],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchRows(controller.signal);
    return () => controller.abort();
  }, [fetchRows, reloadKey]);

  // Typing settles for SEARCH_DEBOUNCE_MS before the search reaches the URL (and page 1).
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === query) return;
    const timer = window.setTimeout(() => updateFilters({ q: trimmed }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, query, updateFilters]);

  // A link to a page past the end (or a page emptied by other admins) jumps to the last page.
  useEffect(() => {
    if (!loading && totalCount > 0 && page > totalPages) {
      updateFilters({ page: totalPages });
    }
  }, [loading, totalCount, totalPages, page, updateFilters]);

  const feeColumns = useMemo(() => collectDynamicFeeColumns(rows), [rows]);
  const showPpnCol = useMemo(() => hasPpnColumn(rows), [rows]);
  const showPphCol = useMemo(() => hasPphColumn(rows), [rows]);
  const totals = useMemo(() => computePencatatanTotals(rows, feeColumns), [rows, feeColumns]);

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
          // A row that no longer matches the status filter is reloaded away so the counts stay
          // right. The filter is read from the URL now: it may have changed during the request.
          const currentStatusFilter = readUrlFilters().status;
          if (
            currentStatusFilter !== 'ALL' &&
            outcome.payment.paymentStatus !== currentStatusFilter
          ) {
            reload();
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
    // Totals and page boundaries change, so reload; step back if this page became empty.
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
      const exportRows: PencatatanRow[] = [];
      const exportPages = Math.ceil(totalCount / MAX_INVOICE_PAGE_SIZE);
      for (let exportPage = 1; exportPage <= exportPages; exportPage++) {
        const result = await fetchLedgerPage(filters, exportPage, MAX_INVOICE_PAGE_SIZE);
        exportRows.push(...result.rows);
      }

      const { downloadPencatatanPdf } = await import('../pdf/downloadPencatatanPdf');
      const taxMode = taxFilter === 'ppn' ? 'PPN' : taxFilter === 'non-ppn' ? 'Non-PPN' : 'Semua';
      const taxLabel =
        statusFilter === 'ALL' ? taxMode : `${taxMode} • ${PAYMENT_STATUS_LABELS[statusFilter]}`;
      await downloadPencatatanPdf({
        rows: exportRows,
        feeColumns: collectDynamicFeeColumns(exportRows),
        showPpnCol: hasPpnColumn(exportRows),
        showPphCol: hasPphColumn(exportRows),
        periodLabel: formatPeriodLabel(month),
        taxLabel,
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

  const resetFilters = () => {
    setSearchInput('');
    updateFilters({ month: '', ppn: 'all', status: 'ALL', q: '' });
  };

  const bodyState = ledgerBodyState(loading, rows.length);
  const pageScopeLabel = totalPages > 1 ? ' (halaman ini)' : '';
  const feeColSpan = feeColumns.length + (showPpnCol ? 1 : 0) + (showPphCol ? 1 : 0);
  const totalColCount = 16 + feeColSpan;
  const hasActiveFilter = Boolean(month || taxFilter !== 'all' || statusFilter !== 'ALL' || query);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <AppHeader
        activePage="pencatatan"
        statusText={`${totalCount} transaksi`}
        userDisplayName={userDisplayName}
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
              Periode {formatPeriodLabel(month)} •{' '}
              {taxFilter === 'ppn'
                ? 'Hanya PPN'
                : taxFilter === 'non-ppn'
                  ? 'Hanya Non-PPN'
                  : 'PPN & Non-PPN'}{' '}
              • Klik sel Customer, Ket, atau TBK untuk edit cepat
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={reload}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[var(--muted)] ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={exportingPdf || totalCount === 0}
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
              <span>{totals.count20} × 20&apos;</span>
              <span className="text-[var(--border)]">|</span>
              <span>{totals.count40} × 40&apos;</span>
              <span className="text-[var(--border)]">|</span>
              <span>{totals.countLcl} LCL</span>
            </div>
          </div>

          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Total PPN{pageScopeLabel}
            </div>
            <div className="mt-1 text-[18px] font-semibold text-[var(--text)] tabular-nums">
              {formatRupiahFull(totals.ppnAmount)}
            </div>
          </div>

          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Total Tagihan
            </div>
            <div className="mt-1 text-[18px] font-semibold text-[var(--accent)] tabular-nums">
              {formatRupiahFull(ledger.summary.grandTotal)}
            </div>
          </div>
        </section>

        {/* Filter Bar */}
        <section
          aria-label="Filter pencatatan"
          className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-4">
            {/* Period Stepper & Quick Mode */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                Periode
              </span>
              <div className="inline-flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-0.5">
                <button
                  type="button"
                  aria-label="Bulan sebelumnya"
                  onClick={() => updateFilters({ month: shiftYearMonth(month, -1) })}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] text-[var(--text)] transition-colors hover:bg-[#e8f4f8] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <input
                  id="filter-month"
                  aria-label="Pilih bulan dan tahun"
                  type="month"
                  value={month}
                  onChange={(e) => updateFilters({ month: e.target.value })}
                  className="h-9 bg-transparent px-2 text-[13px] font-semibold text-[var(--text)] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Bulan berikutnya"
                  onClick={() => updateFilters({ month: shiftYearMonth(month, 1) })}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] text-[var(--text)] transition-colors hover:bg-[#e8f4f8] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="inline-flex rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-1">
                <button
                  type="button"
                  aria-pressed={month === currentYearMonth()}
                  onClick={() => updateFilters({ month: currentYearMonth() })}
                  className={`h-8 rounded-[6px] px-3 text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    month === currentYearMonth()
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'text-[var(--text)] hover:bg-[#e8f4f8] hover:text-[var(--accent)]'
                  }`}
                >
                  Bulan Ini
                </button>
                <button
                  type="button"
                  aria-pressed={month === ''}
                  onClick={() => updateFilters({ month: '' })}
                  className={`h-8 rounded-[6px] px-3 text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    month === ''
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'text-[var(--text)] hover:bg-[#e8f4f8] hover:text-[var(--accent)]'
                  }`}
                >
                  Semua Periode
                </button>
              </div>
            </div>

            {/* Tax Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                Pajak
              </span>
              <div
                role="group"
                aria-label="Filter status pajak"
                className="inline-flex rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-1"
              >
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'ppn', label: 'PPN' },
                    { id: 'non-ppn', label: 'Non-PPN' },
                  ] as const
                ).map((tab) => {
                  const active = taxFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateFilters({ ppn: tab.id })}
                      className={`h-8 rounded-[6px] px-3.5 text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        active
                          ? 'bg-[var(--accent)] text-white shadow-xs'
                          : 'text-[var(--text)] hover:bg-[#e8f4f8] hover:text-[var(--accent)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Payment Status Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                Status
              </span>
              <div
                role="group"
                aria-label="Filter status pembayaran"
                className="inline-flex flex-wrap rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-1"
              >
                {PAYMENT_STATUS_FILTER_OPTIONS.map((option) => {
                  const active = statusFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateFilters({ status: option.value })}
                      className={`h-8 rounded-[6px] px-3 text-[13px] font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        active
                          ? 'bg-[var(--accent)] text-white shadow-xs'
                          : 'text-[var(--text)] hover:bg-[#e8f4f8] hover:text-[var(--accent)]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="relative w-full sm:w-80">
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
              className="h-10 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pr-9 pl-9 text-[13px] text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:outline-none"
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

        {/* Ledger Table */}
        <div className="overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
          <div className="max-h-[calc(100vh-310px)] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-[12px]">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                  <th
                    rowSpan={2}
                    scope="col"
                    className="sticky left-0 z-30 border-r border-b border-[var(--border)] bg-slate-100 px-3 py-2 text-center"
                  >
                    WO
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-center whitespace-nowrap"
                  >
                    NO SERTIFIKAT
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-center whitespace-nowrap"
                  >
                    TGL PELAKSANAAN
                  </th>
                  <th
                    colSpan={2}
                    scope="colgroup"
                    className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center"
                  >
                    INVOICE
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-left"
                  >
                    CUSTOMER
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-left"
                  >
                    SHIPPER
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-left"
                  >
                    DESTINATION
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-center"
                  >
                    KET
                  </th>
                  <th
                    colSpan={4}
                    scope="colgroup"
                    className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center"
                  >
                    CONTAINER
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-left"
                  >
                    TBK
                  </th>
                  {feeColSpan > 0 ? (
                    <th
                      colSpan={feeColSpan}
                      scope="colgroup"
                      className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center"
                    >
                      JENIS BIAYA
                    </th>
                  ) : null}
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-2 text-right"
                  >
                    TOTAL
                  </th>
                  <th
                    rowSpan={2}
                    scope="col"
                    className="border-b border-[var(--border)] px-2.5 py-2 text-center"
                  >
                    AKSI
                  </th>
                </tr>
                <tr className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                  <th
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center"
                  >
                    NO
                  </th>
                  <th
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center"
                  >
                    TANGGAL
                  </th>
                  <th
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-2.5 py-1.5 text-center"
                  >
                    20&apos;
                  </th>
                  <th
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-2.5 py-1.5 text-center"
                  >
                    40&apos;
                  </th>
                  <th
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-2.5 py-1.5 text-center"
                  >
                    LCL
                  </th>
                  <th
                    scope="col"
                    className="border-r border-b border-[var(--border)] px-3 py-1.5 text-left whitespace-nowrap"
                  >
                    NO. CONTAINER
                  </th>
                  {feeColumns.map((col) => (
                    <th
                      key={col}
                      scope="col"
                      className="border-r border-b border-[var(--border)] px-3 py-1.5 text-right whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                  {showPpnCol ? (
                    <th
                      scope="col"
                      className="border-r border-b border-[var(--border)] px-3 py-1.5 text-right"
                    >
                      PPN
                    </th>
                  ) : null}
                  {showPphCol ? (
                    <th
                      scope="col"
                      className="border-r border-b border-[var(--border)] px-3 py-1.5 text-right"
                    >
                      PPH
                    </th>
                  ) : null}
                </tr>
              </thead>

              <tbody
                aria-busy={loading}
                className={
                  bodyState === 'rows' && loading ? 'opacity-60 transition-opacity' : undefined
                }
              >
                {bodyState === 'skeleton' ? (
                  <TableSkeleton colCount={totalColCount} />
                ) : bodyState === 'empty' ? (
                  <tr>
                    <td colSpan={totalColCount} className="px-4 py-14 text-center">
                      <div className="mx-auto flex max-w-md flex-col items-center gap-2">
                        <ClipboardList
                          className="h-8 w-8 text-[var(--muted)]/60"
                          aria-hidden="true"
                        />
                        <p className="text-[14px] font-medium text-[var(--text)]">
                          Belum ada data pencatatan
                        </p>
                        <p className="text-[12px] text-[var(--muted)]">
                          {hasActiveFilter
                            ? 'Tidak ada invoice yang cocok dengan filter atau pencarian saat ini.'
                            : 'Buat invoice lalu klik tombol Simpan agar otomatis tercatat di sini.'}
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          {hasActiveFilter ? (
                            <button
                              type="button"
                              onClick={resetFilters}
                              className="inline-flex h-8 items-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--bg)]"
                            >
                              Reset Filter
                            </button>
                          ) : null}
                          <Link
                            href="/"
                            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 text-[12px] font-medium text-white hover:bg-[#095973]"
                          >
                            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Buat Invoice</span>
                          </Link>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => {
                    const rowBg = idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-[var(--surface)]';
                    return (
                      <tr key={row.id} className={`${rowBg} hover:bg-[#eef6f9]/60`}>
                        <td
                          className={`sticky left-0 z-10 border-r border-b border-[var(--border)] ${rowBg} px-3 py-1.5 text-center font-medium tabular-nums whitespace-nowrap`}
                        >
                          {row.wo || '—'}
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center tabular-nums whitespace-nowrap">
                          {row.noSertifikat || '—'}
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center tabular-nums whitespace-nowrap">
                          {formatDateCell(row.tanggalPelaksanaan)}
                        </td>
                        <td className="min-w-[180px] border-r border-b border-[var(--border)] px-3 py-1.5 text-center font-semibold text-[var(--text)] tabular-nums whitespace-nowrap">
                          <PaymentStatusControl
                            invoiceNo={row.invoiceNo}
                            isRevised={row.isRevised}
                            payment={row.payment}
                            busy={savingIds.has(row.id)}
                            onChange={(request) => void handleChangePaymentStatus(row, request)}
                          />
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-3 py-1.5 text-center tabular-nums whitespace-nowrap">
                          {formatDateCell(row.invoiceDate)}
                        </td>
                        <td className="min-w-[140px] border-r border-b border-[var(--border)] px-1.5 py-1">
                          <EditableCell
                            label={`Customer untuk invoice ${row.invoiceNo}`}
                            value={row.customer}
                            placeholder="Customer..."
                            onSave={(val) => handlePatchRow(row.id, { customerName: val })}
                          />
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-3 py-1.5 whitespace-nowrap">
                          {row.shipper || '—'}
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-3 py-1.5 whitespace-nowrap">
                          {row.destination || '—'}
                        </td>
                        <td className="min-w-[100px] border-r border-b border-[var(--border)] px-1.5 py-1">
                          <EditableCell
                            label={`Keterangan untuk invoice ${row.invoiceNo}`}
                            value={row.ket}
                            placeholder="F,B.DEPO..."
                            onSave={(val) => handlePatchRow(row.id, { ket: val })}
                          />
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-2.5 py-1.5 text-center tabular-nums">
                          {row.count20 > 0 ? row.count20 : ''}
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-2.5 py-1.5 text-center tabular-nums">
                          {row.count40 > 0 ? row.count40 : ''}
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-2.5 py-1.5 text-center tabular-nums">
                          {row.countLcl > 0 ? row.countLcl : ''}
                        </td>
                        <td className="border-r border-b border-[var(--border)] px-3 py-1.5 font-mono text-[11px] whitespace-nowrap">
                          {row.noContainer || '—'}
                        </td>
                        <td className="min-w-[130px] border-r border-b border-[var(--border)] px-1.5 py-1">
                          <EditableCell
                            label={`Catatan TBK untuk invoice ${row.invoiceNo}`}
                            value={row.tbk}
                            placeholder="Catatan..."
                            onSave={(val) => handlePatchRow(row.id, { tbk: val })}
                          />
                        </td>
                        {feeColumns.map((col) => (
                          <td
                            key={col}
                            className="border-r border-b border-[var(--border)] px-3 py-1.5 text-right tabular-nums whitespace-nowrap"
                          >
                            {formatMoneyCell(row.fees[col] ?? 0)}
                          </td>
                        ))}
                        {showPpnCol ? (
                          <td className="border-r border-b border-[var(--border)] px-3 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {formatMoneyCell(row.ppnAmount)}
                          </td>
                        ) : null}
                        {showPphCol ? (
                          <td className="border-r border-b border-[var(--border)] px-3 py-1.5 text-right text-[var(--danger)] tabular-nums whitespace-nowrap">
                            {row.pphAmount !== 0 ? formatMoneyCell(-row.pphAmount) : '—'}
                          </td>
                        ) : null}
                        <td className="border-r border-b border-[var(--border)] px-3 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                          {formatMoneyCell(row.grandTotal)}
                        </td>
                        <td className="border-b border-[var(--border)] px-2 py-1.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              href={
                                row.templateType === 'pallets'
                                  ? `/pallets?editId=${encodeURIComponent(row.id)}`
                                  : `/?editId=${encodeURIComponent(row.id)}`
                              }
                              aria-label={`Revisi invoice ${row.invoiceNo}`}
                              title="Revisi invoice ini"
                              className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:bg-[#e8f4f8] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Revisi</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              aria-label={`Hapus pencatatan invoice ${row.invoiceNo}`}
                              title="Hapus dari pencatatan"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--muted)] transition-colors hover:bg-rose-50 hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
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
                      className="border-t border-r border-[var(--border)] px-3 py-2 text-center"
                    >
                      {totalPages > 1 ? 'TOTAL HALAMAN INI' : 'TOTAL'}
                    </td>
                    <td className="border-t border-r border-[var(--border)] px-2.5 py-2 text-center tabular-nums">
                      {totals.count20 || ''}
                    </td>
                    <td className="border-t border-r border-[var(--border)] px-2.5 py-2 text-center tabular-nums">
                      {totals.count40 || ''}
                    </td>
                    <td className="border-t border-r border-[var(--border)] px-2.5 py-2 text-center tabular-nums">
                      {totals.countLcl || ''}
                    </td>
                    <td
                      colSpan={2}
                      className="border-t border-r border-[var(--border)] px-3 py-2"
                    />
                    {feeColumns.map((col) => (
                      <td
                        key={col}
                        className="border-t border-r border-[var(--border)] px-3 py-2 text-right tabular-nums whitespace-nowrap"
                      >
                        {formatMoneyCell(totals.fees[col] ?? 0)}
                      </td>
                    ))}
                    {showPpnCol ? (
                      <td className="border-t border-r border-[var(--border)] px-3 py-2 text-right tabular-nums whitespace-nowrap">
                        {formatMoneyCell(totals.ppnAmount)}
                      </td>
                    ) : null}
                    {showPphCol ? (
                      <td className="border-t border-r border-[var(--border)] px-3 py-2 text-right text-[var(--danger)] tabular-nums whitespace-nowrap">
                        {totals.pphAmount !== 0 ? formatMoneyCell(-totals.pphAmount) : '—'}
                      </td>
                    ) : null}
                    <td className="border-t border-r border-[var(--border)] px-3 py-2 text-right text-[var(--accent)] tabular-nums whitespace-nowrap">
                      {formatMoneyCell(totals.grandTotal)}
                    </td>
                    <td className="border-t border-[var(--border)] px-2 py-2" />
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
              disabled={loading || page <= 1}
              className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Sebelumnya</span>
            </button>
            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={loading || page >= totalPages}
              className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
            >
              <span>Berikutnya</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </nav>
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
