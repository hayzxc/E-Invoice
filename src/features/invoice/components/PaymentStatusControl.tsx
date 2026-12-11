'use client';

import { useId, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PaymentStatus } from '@/generated/prisma/enums';
import { paymentStatusSchema, type PaymentState, type UpdatePaymentStatusRequest } from '../schema';
import {
  PAYMENT_STATUS_LABELS,
  decideStatusSelection,
  earliestPaymentDate,
  isPaymentDateSavable,
  paidAtToLocalDate,
  paymentDateRequest,
  startPaymentDateEdit,
  type DatedPaymentStatus,
  type PaymentDateForm,
} from '../logic/paymentStatus';

type EditState = { mode: 'idle' } | { mode: 'pickingDate'; form: PaymentDateForm };

const STATUS_OPTIONS = Object.values(PaymentStatus);

/** Today's calendar date in the browser's time zone, as YYYY-MM-DD. */
function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** A calendar date (YYYY-MM-DD) as dd/mm/yyyy, read off the string so no time zone shifts it. */
function formatCalendarDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

const SELECT_TONE: Record<PaymentState['paymentStatus'], string> = {
  UNPAID: 'border-[var(--border)] text-[var(--text)]',
  PARTIAL: 'border-amber-300 text-amber-900',
  PAID: 'border-emerald-300 text-emerald-800',
  OVERDUE: 'border-rose-300 text-rose-800',
};

/** Wording and colours of the date form for each status it saves. */
const DATE_FORM: Record<
  DatedPaymentStatus,
  { label: string; editLabel: string; box: string; heading: string; input: string; link: string }
> = {
  PARTIAL: {
    label: 'Tanggal bayar masuk',
    editLabel: 'Ubah tanggal bayar masuk',
    box: 'border-amber-300 bg-amber-50',
    heading: 'text-amber-900',
    input: 'border-amber-300 focus-visible:ring-amber-400',
    link: 'hover:bg-amber-100 focus-visible:ring-amber-400',
  },
  PAID: {
    label: 'Tanggal lunas',
    editLabel: 'Ubah tanggal lunas',
    box: 'border-emerald-300 bg-emerald-50',
    heading: 'text-emerald-900',
    input: 'border-emerald-300 focus-visible:ring-emerald-400',
    link: 'hover:bg-emerald-100 focus-visible:ring-emerald-400',
  },
};

export function PaymentStatusControl({
  invoiceNo,
  isRevised,
  payment,
  busy,
  readOnly = false,
  onChange,
}: {
  invoiceNo: string;
  isRevised: boolean;
  payment: PaymentState;
  busy: boolean;
  /** Shows the status without a way to change it (VIEWER accounts). */
  readOnly?: boolean;
  onChange: (request: UpdatePaymentStatusRequest) => void;
}) {
  const [edit, setEdit] = useState<EditState>({ mode: 'idle' });
  const selectRef = useRef<HTMLSelectElement>(null);
  const dateInputId = useId();
  const dateHintId = useId();

  const isPaid = payment.paymentStatus === 'PAID';
  const selectValue = edit.mode === 'pickingDate' ? edit.form.status : payment.paymentStatus;
  const maxDate = localToday();

  const closeDateEditor = () => {
    setEdit({ mode: 'idle' });
    selectRef.current?.focus();
  };

  const openDateEditor = (status: DatedPaymentStatus) => {
    setEdit({ mode: 'pickingDate', form: startPaymentDateEdit(payment, status, localToday()) });
  };

  const handleSelect = (value: string) => {
    const parsed = paymentStatusSchema.safeParse(value);
    if (!parsed.success) return;
    const selection = decideStatusSelection(payment, parsed.data, localToday());
    switch (selection.kind) {
      case 'openDateForm':
        setEdit({ mode: 'pickingDate', form: selection.form });
        return;
      case 'submit':
        setEdit({ mode: 'idle' });
        onChange(selection.request);
        return;
      case 'none':
        setEdit({ mode: 'idle' });
        return;
      default: {
        const exhaustive: never = selection;
        return exhaustive;
      }
    }
  };

  const saveDate = (form: PaymentDateForm) => {
    onChange(paymentDateRequest(form));
    closeDateEditor();
  };

  const renderDateForm = (form: PaymentDateForm) => {
    const copy = DATE_FORM[form.status];
    const minDate = earliestPaymentDate(form, payment);
    const savable = isPaymentDateSavable(form.date, maxDate, minDate);
    return (
      <form
        className={`flex flex-col items-stretch gap-1 rounded-[6px] border p-1.5 text-left font-normal ${copy.box}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (savable) saveDate(form);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            closeDateEditor();
          }
        }}
      >
        <label htmlFor={dateInputId} className={`text-[10px] font-semibold ${copy.heading}`}>
          {copy.label}
        </label>
        <input
          id={dateInputId}
          type="date"
          required
          autoFocus
          min={minDate ?? undefined}
          max={maxDate}
          value={form.date}
          disabled={busy}
          aria-describedby={dateHintId}
          onChange={(e) =>
            setEdit({ mode: 'pickingDate', form: { ...form, date: e.target.value } })
          }
          className={`h-7 rounded-[4px] border bg-white px-1.5 text-[11px] text-[var(--text)] focus:outline-none focus-visible:ring-2 ${copy.input}`}
        />
        {minDate ? (
          <span className="text-[10px] text-[var(--muted)]">
            Tidak sebelum bayar sebagian {formatCalendarDate(minDate)}
          </span>
        ) : null}
        <span id={dateHintId} className="sr-only">
          Untuk invoice {invoiceNo}. Tidak boleh setelah hari ini
          {minDate ? ` atau sebelum ${formatCalendarDate(minDate)}` : ''}.
        </span>
        <div className="flex justify-end gap-1">
          <button
            type="button"
            onClick={closeDateEditor}
            className="h-6 rounded-[4px] border border-[var(--border)] bg-white px-2 text-[11px] font-medium text-[var(--text)] hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={busy || !savable}
            className="h-6 rounded-[4px] bg-[var(--accent)] px-2 text-[11px] font-medium text-white hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Simpan
          </button>
        </div>
      </form>
    );
  };

  // Re-picking the selected option fires no change event, so correcting the stored date of a
  // PARTIAL or PAID invoice needs its own entry point.
  const renderEditDateButton = (status: DatedPaymentStatus) =>
    edit.mode === 'idle' && !readOnly ? (
      <button
        type="button"
        disabled={busy}
        onClick={() => openDateEditor(status)}
        aria-label={`${DATE_FORM[status].editLabel} invoice ${invoiceNo}`}
        className={`rounded-[3px] px-1 underline underline-offset-2 focus:outline-none focus-visible:ring-2 disabled:cursor-wait disabled:opacity-60 ${DATE_FORM[status].link}`}
      >
        Ubah tanggal
      </button>
    ) : null;

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="inline-flex items-center gap-1.5">
        <span
          className={
            isPaid
              ? 'rounded-[4px] border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-emerald-800'
              : undefined
          }
        >
          {invoiceNo}
        </span>
        {isRevised ? (
          <span className="inline-flex items-center rounded-[3px] border border-red-600 bg-red-600 px-1.5 py-0.5 text-[10px] leading-none font-bold tracking-wide text-white">
            REVISI
          </span>
        ) : null}
      </div>

      {readOnly ? (
        <span
          aria-label={`Status pembayaran invoice ${invoiceNo}: ${PAYMENT_STATUS_LABELS[payment.paymentStatus]}`}
          className={`inline-flex h-7 items-center rounded-[4px] border bg-[var(--surface)] px-1.5 text-[11px] font-medium ${SELECT_TONE[payment.paymentStatus]}`}
        >
          {PAYMENT_STATUS_LABELS[payment.paymentStatus]}
        </span>
      ) : (
        <div className="inline-flex items-center gap-1">
          <select
            ref={selectRef}
            aria-label={`Status pembayaran invoice ${invoiceNo}`}
            value={selectValue}
            disabled={busy}
            onChange={(e) => handleSelect(e.target.value)}
            className={`h-7 rounded-[4px] border bg-[var(--surface)] px-1.5 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-wait disabled:opacity-60 ${SELECT_TONE[selectValue]}`}
          >
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {PAYMENT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
          {busy ? (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-[var(--muted)]"
              role="img"
              aria-label="Menyimpan status"
            />
          ) : null}
        </div>
      )}

      {edit.mode === 'pickingDate' ? renderDateForm(edit.form) : null}

      {isPaid ? (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
          Lunas {formatCalendarDate(paidAtToLocalDate(payment.paidAt))}
          {renderEditDateButton('PAID')}
        </span>
      ) : null}
      {payment.paymentStatus === 'PARTIAL' ? (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700">
          Bayar masuk {formatCalendarDate(payment.partialPaidAt)}
          {renderEditDateButton('PARTIAL')}
        </span>
      ) : null}
      {(payment.paymentStatus === 'PAID' || payment.paymentStatus === 'OVERDUE') &&
      payment.partialPaidAt ? (
        <span className="text-[10px] text-[var(--muted)]">
          Bayar sebagian {formatCalendarDate(payment.partialPaidAt)}
        </span>
      ) : null}
    </div>
  );
}
