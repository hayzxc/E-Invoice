'use client';

import { useId, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PaymentStatus } from '@/generated/prisma/enums';
import { paymentStatusSchema, type PaymentState, type UpdatePaymentStatusRequest } from '../schema';
import {
  PAYMENT_STATUS_LABELS,
  decideStatusSelection,
  partialPaymentRequest,
  startPartialDateEdit,
  type PartialDateForm,
} from '../logic/paymentStatus';

type EditState = { mode: 'idle' } | { mode: 'pickingPartialDate'; form: PartialDateForm };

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

/** An instant (ISO timestamp) as dd/mm/yyyy in the viewer's time zone. */
function formatInstantDate(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

const SELECT_TONE: Record<PaymentState['paymentStatus'], string> = {
  UNPAID: 'border-[var(--border)] text-[var(--text)]',
  PARTIAL: 'border-amber-300 text-amber-900',
  PAID: 'border-emerald-300 text-emerald-800',
  OVERDUE: 'border-rose-300 text-rose-800',
};

export function PaymentStatusControl({
  invoiceNo,
  isRevised,
  payment,
  busy,
  onChange,
}: {
  invoiceNo: string;
  isRevised: boolean;
  payment: PaymentState;
  busy: boolean;
  onChange: (request: UpdatePaymentStatusRequest) => void;
}) {
  const [edit, setEdit] = useState<EditState>({ mode: 'idle' });
  const selectRef = useRef<HTMLSelectElement>(null);
  const dateInputId = useId();
  const dateHintId = useId();

  const isPaid = payment.paymentStatus === 'PAID';
  const selectValue = edit.mode === 'pickingPartialDate' ? 'PARTIAL' : payment.paymentStatus;
  const maxDate = localToday();

  const closeDateEditor = () => {
    setEdit({ mode: 'idle' });
    selectRef.current?.focus();
  };

  const handleSelect = (value: string) => {
    const parsed = paymentStatusSchema.safeParse(value);
    if (!parsed.success) return;
    const selection = decideStatusSelection(payment, parsed.data);
    switch (selection.kind) {
      case 'openDateForm':
        setEdit({ mode: 'pickingPartialDate', form: selection.form });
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

  const savePartial = (form: PartialDateForm) => {
    onChange(partialPaymentRequest(form));
    closeDateEditor();
  };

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

      {edit.mode === 'pickingPartialDate' ? (
        <form
          className="flex flex-col items-stretch gap-1 rounded-[6px] border border-amber-300 bg-amber-50 p-1.5 text-left font-normal"
          onSubmit={(e) => {
            e.preventDefault();
            if (edit.form.date !== '' && edit.form.date <= maxDate) savePartial(edit.form);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              closeDateEditor();
            }
          }}
        >
          <label htmlFor={dateInputId} className="text-[10px] font-semibold text-amber-900">
            Tanggal bayar masuk
          </label>
          <input
            id={dateInputId}
            type="date"
            required
            autoFocus
            max={maxDate}
            value={edit.form.date}
            disabled={busy}
            aria-describedby={dateHintId}
            onChange={(e) =>
              setEdit({ mode: 'pickingPartialDate', form: { ...edit.form, date: e.target.value } })
            }
            className="h-7 rounded-[4px] border border-amber-300 bg-white px-1.5 text-[11px] text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          />
          <span id={dateHintId} className="sr-only">
            Untuk invoice {invoiceNo}. Tidak boleh setelah hari ini.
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
              disabled={busy || edit.form.date === '' || edit.form.date > maxDate}
              className="h-6 rounded-[4px] bg-[var(--accent)] px-2 text-[11px] font-medium text-white hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Simpan
            </button>
          </div>
        </form>
      ) : null}

      {isPaid ? (
        <span className="text-[10px] font-medium text-emerald-700">
          Lunas {formatInstantDate(payment.paidAt)}
        </span>
      ) : null}
      {payment.paymentStatus === 'PARTIAL' ? (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700">
          Bayar masuk {formatCalendarDate(payment.partialPaidAt)}
          {edit.mode === 'idle' ? (
            // Re-picking the selected option fires no change event, so correcting the date of a
            // partial payment needs its own entry point.
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                setEdit({ mode: 'pickingPartialDate', form: startPartialDateEdit(payment) })
              }
              aria-label={`Ubah tanggal bayar masuk invoice ${invoiceNo}`}
              className="rounded-[3px] px-1 underline underline-offset-2 hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:cursor-wait disabled:opacity-60"
            >
              Ubah tanggal
            </button>
          ) : null}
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
