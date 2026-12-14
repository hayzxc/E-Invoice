'use client';

import { Fragment, useId, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import type { PaymentStatus } from '@/generated/prisma/enums';
import { InvoiceRowActions } from './InvoiceRowActions';
import { PaymentStatusControl } from './PaymentStatusControl';
import { TableErrorRow, TableLoadingRow } from './TableStatusRow';
import type { CustomerDetail, CustomerDetailsState } from '../client/customerDetails';
import type { CustomerRecap, CustomerRecapEntry } from '../logic/customerRecap';
import { formatDateCell, formatMoneyCell, formatRupiahFull } from '../logic/ledgerFormat';
import { PAYMENT_STATUS_LABELS, ledgerBodyState } from '../logic/paymentStatus';
import type { PencatatanRow } from '../logic/pencatatan';
import type { UpdatePaymentStatusRequest } from '../schema';

const COLUMN_COUNT = 6;

const STATUS_BADGE_TONE: Record<PaymentStatus, string> = {
  UNPAID: 'border-slate-300 bg-slate-50 text-slate-700',
  PARTIAL: 'border-amber-300 bg-amber-50 text-amber-900',
  PAID: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  OVERDUE: 'border-rose-300 bg-rose-50 text-rose-800',
};

const TH = 'border-b border-[var(--border)] px-2 py-1.5';
const TD = 'border-b border-[var(--border)] px-2 py-1.5';

function formatContainers({
  count20,
  count40,
  countLcl,
}: Pick<PencatatanRow, 'count20' | 'count40' | 'countLcl'>): string {
  return `${count20} / ${count40} / ${countLcl}`;
}

type RowHandlers = {
  /** A VIEWER account: payment status is shown, never changed, and the actions are left out. */
  readOnly: boolean;
  savingIds: ReadonlySet<string>;
  onChangePaymentStatus: (row: PencatatanRow, request: UpdatePaymentStatusRequest) => void;
  onDelete: (row: PencatatanRow) => void;
};

/** The invoices of one expanded customer, with the same status control and actions as the ledger. */
function CustomerInvoiceList({
  customerName,
  rows,
  readOnly,
  savingIds,
  onChangePaymentStatus,
  onDelete,
}: RowHandlers & { customerName: string; rows: PencatatanRow[] }) {
  return (
    <table className="w-full border-separate border-spacing-0 text-[12px]">
      <caption className="sr-only">Daftar invoice {customerName}</caption>
      <thead>
        <tr className="bg-slate-50 text-[11px] leading-tight font-semibold uppercase text-slate-600">
          <th scope="col" className={`${TH} text-center`}>
            No. Invoice / Status
          </th>
          <th scope="col" className={`${TH} text-center`}>
            Tgl Invoice
          </th>
          <th scope="col" className={`${TH} text-center`}>
            WO
          </th>
          <th scope="col" className={`${TH} text-left`}>
            Ket
          </th>
          <th scope="col" className={`${TH} text-center whitespace-nowrap`}>
            20&apos; / 40&apos; / LCL
          </th>
          <th scope="col" className={`${TH} text-right`}>
            Total
          </th>
          {readOnly ? null : (
            <th scope="col" className={`${TH} text-center`}>
              Aksi
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="bg-[var(--surface)]">
            <td className={`${TD} min-w-[136px] text-center font-semibold`}>
              <PaymentStatusControl
                invoiceNo={row.invoiceNo}
                isRevised={row.isRevised}
                payment={row.payment}
                busy={savingIds.has(row.id)}
                readOnly={readOnly}
                onChange={(request) => onChangePaymentStatus(row, request)}
              />
            </td>
            <td className={`${TD} text-center tabular-nums whitespace-nowrap`}>
              {formatDateCell(row.invoiceDate)}
            </td>
            <td className={`${TD} text-center tabular-nums whitespace-nowrap`}>{row.wo || '—'}</td>
            <td className={TD}>{row.ket || '—'}</td>
            <td className={`${TD} text-center tabular-nums whitespace-nowrap`}>
              {formatContainers(row)}
            </td>
            <td className={`${TD} text-right font-semibold tabular-nums whitespace-nowrap`}>
              {formatMoneyCell(row.grandTotal)}
            </td>
            {readOnly ? null : (
              <td className={`${TD} text-center whitespace-nowrap`}>
                <InvoiceRowActions row={row} onDelete={onDelete} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The opened part of a customer row: loading, a failure with a retry, or its invoices. */
function CustomerDetailPanel({
  group,
  detail,
  onRetry,
  ...rowHandlers
}: RowHandlers & {
  group: CustomerRecapEntry;
  detail: CustomerDetail | undefined;
  onRetry: (customerKey: string) => void;
}) {
  if (!detail || detail.status === 'loading') {
    return (
      <p
        role="status"
        className="flex items-center gap-2 px-3 py-3 text-[12px] text-[var(--muted)]"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Memuat {group.invoiceCount} invoice {group.customerName}...
      </p>
    );
  }
  if (detail.status === 'failed') {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 px-3 py-3 text-[12px] text-[var(--danger)]"
      >
        <span>{detail.message}</span>
        <button
          type="button"
          onClick={() => onRetry(group.customerKey)}
          className="h-7 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2.5 font-medium text-[var(--text)] hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          Coba lagi
        </button>
      </div>
    );
  }
  if (detail.rows.length === 0) {
    return (
      <p className="px-3 py-3 text-[12px] text-[var(--muted)]">
        Tidak ada lagi invoice customer ini untuk filter saat ini.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-[6px] border border-[var(--border)]">
      <CustomerInvoiceList customerName={group.customerName} rows={detail.rows} {...rowHandlers} />
    </div>
  );
}

/**
 * "Rekap per Customer": one row per customer with its invoice count, containers and total billed
 * for the active payment-status filter, summed by the server over every matching invoice. A row
 * expands into the customer's invoices, loaded the first time it opens.
 */
export function CustomerRecapTable({
  recap,
  statusLabel,
  loading,
  expandedKeys,
  details,
  onToggle,
  onRetry,
  loadError,
  onReload,
  emptyState,
  ...rowHandlers
}: RowHandlers & {
  recap: CustomerRecap;
  statusLabel: string;
  loading: boolean;
  expandedKeys: ReadonlySet<string>;
  details: CustomerDetailsState;
  onToggle: (customerKey: string) => void;
  onRetry: (customerKey: string) => void;
  /** Why the recap failed to load; shown with a retry when there is nothing else to show. */
  loadError: string | null;
  onReload: () => void;
  emptyState: ReactNode;
}) {
  const baseId = useId();
  const { groups, summary: totals } = recap;
  const bodyState = ledgerBodyState({
    loading,
    failed: loadError !== null,
    rowCount: groups.length,
  });

  return (
    <section aria-labelledby={`${baseId}-title`}>
      <p
        id={`${baseId}-title`}
        className="mb-2 rounded-[8px] border border-[#b9dbe7] bg-[#eef6f9] px-4 py-2 text-[13px] text-[var(--text)]"
      >
        Menampilkan <strong>Rekap per Customer</strong> untuk status: <strong>{statusLabel}</strong>{' '}
        — klik baris untuk melihat detail invoice.
      </p>

      <div
        role="region"
        aria-label="Tabel rekap per customer"
        tabIndex={0}
        className="max-h-[calc(100vh-360px)] overflow-auto rounded-[8px] border border-[var(--border)] bg-[var(--surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-slate-100 text-[11px] leading-tight font-semibold uppercase text-slate-700">
              <th scope="col" className={`${TH} w-10`}>
                <span className="sr-only">Detail</span>
              </th>
              <th scope="col" className={`${TH} w-full min-w-[160px] text-left`}>
                Nama Customer
              </th>
              <th scope="col" className={`${TH} text-center`}>
                Jumlah Invoice
              </th>
              <th scope="col" className={`${TH} text-center`}>
                Kontainer (20&apos; / 40&apos; / LCL)
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Total Tagihan
              </th>
              <th scope="col" className={`${TH} text-center`}>
                Status
              </th>
            </tr>
          </thead>

          <tbody
            aria-busy={loading}
            className={
              bodyState === 'rows' && loading ? 'opacity-60 transition-opacity' : undefined
            }
          >
            {bodyState === 'loading' ? (
              <TableLoadingRow colCount={COLUMN_COUNT} label="Memuat rekap per customer..." />
            ) : bodyState === 'error' ? (
              <TableErrorRow colCount={COLUMN_COUNT} message={loadError ?? ''} onRetry={onReload} />
            ) : bodyState === 'empty' ? (
              <tr>
                <td colSpan={COLUMN_COUNT} className="px-4 py-14 text-center">
                  {emptyState}
                </td>
              </tr>
            ) : (
              groups.map((group, index) => {
                const expanded = expandedKeys.has(group.customerKey);
                const detailId = `${baseId}-detail-${index}`;
                return (
                  <Fragment key={group.customerKey}>
                    <tr
                      onClick={() => onToggle(group.customerKey)}
                      className={`cursor-pointer hover:bg-[#eef6f9]/60 ${expanded ? 'bg-[#eef6f9]/40' : ''}`}
                    >
                      <td className={`${TD} text-center`}>
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={expanded ? detailId : undefined}
                          aria-label={`${expanded ? 'Sembunyikan' : 'Tampilkan'} detail invoice ${group.customerName}`}
                          onClick={(event) => {
                            // The row toggles too; stop here so one click is one toggle.
                            event.stopPropagation();
                            onToggle(group.customerKey);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--muted)] hover:bg-[#e8f4f8] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                        >
                          {expanded ? (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </td>
                      <th scope="row" className={`${TD} text-left font-semibold`}>
                        {group.customerName}
                      </th>
                      <td className={`${TD} text-center tabular-nums whitespace-nowrap`}>
                        {group.invoiceCount}
                      </td>
                      <td className={`${TD} text-center tabular-nums whitespace-nowrap`}>
                        {formatContainers(group)}
                      </td>
                      <td
                        className={`${TD} text-right font-semibold tabular-nums whitespace-nowrap`}
                      >
                        {formatRupiahFull(group.grandTotal)}
                      </td>
                      <td className={`${TD} text-center`}>
                        <div className="inline-flex flex-wrap justify-center gap-1">
                          {group.paymentStatuses.map((status) => (
                            <span
                              key={status}
                              className={`rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${STATUS_BADGE_TONE[status]}`}
                            >
                              {PAYMENT_STATUS_LABELS[status]}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                    {expanded ? (
                      <tr id={detailId}>
                        <td
                          colSpan={COLUMN_COUNT}
                          className="border-b border-[var(--border)] bg-slate-50/70 p-2 pl-10"
                        >
                          <CustomerDetailPanel
                            group={group}
                            detail={details.get(group.customerKey)}
                            onRetry={onRetry}
                            {...rowHandlers}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })
            )}
          </tbody>

          {groups.length > 0 ? (
            <tfoot className="sticky bottom-0 z-20">
              <tr className="bg-slate-100 font-semibold text-slate-900">
                <td className="border-t border-[var(--border)] px-2 py-1.5" />
                <td className="border-t border-[var(--border)] px-2 py-1.5">
                  TOTAL ({totals.customerCount} customer)
                </td>
                <td className="border-t border-[var(--border)] px-2 py-1.5 text-center tabular-nums">
                  {totals.invoiceCount}
                </td>
                <td className="border-t border-[var(--border)] px-2 py-1.5 text-center tabular-nums whitespace-nowrap">
                  {formatContainers(totals)}
                </td>
                <td className="border-t border-[var(--border)] px-2 py-1.5 text-right text-[var(--accent)] tabular-nums whitespace-nowrap">
                  {formatRupiahFull(totals.grandTotal)}
                </td>
                <td className="border-t border-[var(--border)] px-2 py-1.5" />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}
