import type { PaymentStatus } from '@/generated/prisma/enums';
import type { PaymentState, PaymentStatusFilter, UpdatePaymentStatusRequest } from '../schema';
import type { PencatatanRow } from './pencatatan';

export const PAYMENT_STATUS_LABELS = {
  UNPAID: 'Belum Terbayar',
  PARTIAL: 'Terbayar Sebagian',
  PAID: 'Terbayar',
  OVERDUE: 'Jatuh Tempo',
} as const satisfies Record<PaymentStatus, string>;

export const PAYMENT_STATUS_FILTER_OPTIONS: ReadonlyArray<{
  value: PaymentStatusFilter;
  label: string;
}> = [
  { value: 'ALL', label: 'Semua' },
  { value: 'UNPAID', label: PAYMENT_STATUS_LABELS.UNPAID },
  { value: 'PARTIAL', label: PAYMENT_STATUS_LABELS.PARTIAL },
  { value: 'PAID', label: PAYMENT_STATUS_LABELS.PAID },
  { value: 'OVERDUE', label: PAYMENT_STATUS_LABELS.OVERDUE },
];

/** The payment columns of an invoice nobody has changed yet (the database defaults). */
export const INITIAL_PAYMENT_STATE: PaymentState = {
  paymentStatus: 'UNPAID',
  partialPaidAt: null,
  paidAt: null,
  paymentVersion: 0,
};

/** Columns to write; a missing `partialPaidAt` means the stored value is kept. */
export type PaymentColumnsUpdate = {
  paymentStatus: PaymentStatus;
  paidAt: Date | null;
  partialPaidAt?: Date | null;
};

/**
 * The paidAt instant of a paid-off date the admin picked. paidAt is a timestamp column (rows
 * paid before the date could be picked hold the moment they were marked), so a picked date is
 * stored at 12:00 UTC: that instant falls on the same calendar day in every time zone from
 * UTC-11 to UTC+11, WIB, WITA and WIT included, so the date reads back unchanged.
 */
export function paidDateToInstant(date: string): Date {
  return new Date(`${date}T12:00:00.000Z`);
}

/** The calendar date (YYYY-MM-DD) of a paidAt instant in the viewer's time zone. */
export function paidAtToLocalDate(paidAt: string): string {
  const instant = new Date(paidAt);
  const month = String(instant.getMonth() + 1).padStart(2, '0');
  const day = String(instant.getDate()).padStart(2, '0');
  return `${instant.getFullYear()}-${month}-${day}`;
}

/**
 * Column values of a status change. PAID and OVERDUE keep the date of an earlier partial
 * payment; UNPAID means nothing was paid, so it clears both dates.
 */
export function resolvePaymentColumns(request: UpdatePaymentStatusRequest): PaymentColumnsUpdate {
  switch (request.paymentStatus) {
    case 'UNPAID':
      return { paymentStatus: 'UNPAID', paidAt: null, partialPaidAt: null };
    case 'PARTIAL':
      return {
        paymentStatus: 'PARTIAL',
        paidAt: null,
        partialPaidAt: new Date(`${request.partialPaidAt}T00:00:00.000Z`),
      };
    case 'PAID':
      return { paymentStatus: 'PAID', paidAt: paidDateToInstant(request.paidAt) };
    case 'OVERDUE':
      return { paymentStatus: 'OVERDUE', paidAt: null };
    default: {
      const exhaustive: never = request;
      return exhaustive;
    }
  }
}

/**
 * Applies a fetched page without undoing a status change saved meanwhile: a fetch that started
 * before the change committed can arrive after it. paymentVersion only ever grows, so the higher
 * one is the newer state.
 */
export function keepNewerPayment(
  current: readonly PencatatanRow[],
  fetched: PencatatanRow[],
): PencatatanRow[] {
  const currentPayments = new Map(current.map((row) => [row.id, row.payment]));
  return fetched.map((row) => {
    const local = currentPayments.get(row.id);
    return local && local.paymentVersion > row.payment.paymentVersion
      ? { ...row, payment: local }
      : row;
  });
}

export type LedgerBodyState = 'loading' | 'error' | 'empty' | 'rows';

/**
 * What the ledger table body shows. Rows already on screen stay during a reload: swapping them
 * for a short spinner would shrink the scroll container and throw the admin back to the top.
 * Without rows, a request in flight shows the spinner, never the empty state, and a failed one
 * shows the error with a retry.
 */
export function ledgerBodyState({
  loading,
  failed,
  rowCount,
}: {
  loading: boolean;
  failed: boolean;
  rowCount: number;
}): LedgerBodyState {
  if (rowCount > 0) return 'rows';
  if (loading) return 'loading';
  return failed ? 'error' : 'empty';
}

/** The statuses saved together with a date the admin picks. */
export type DatedPaymentStatus = Extract<PaymentStatus, 'PARTIAL' | 'PAID'>;

/**
 * The open payment date form ("tanggal bayar masuk" for PARTIAL, "tanggal lunas" for PAID),
 * pinned to the paymentVersion it was opened at.
 */
export type PaymentDateForm = { status: DatedPaymentStatus; date: string; baseVersion: number };

export type StatusSelection =
  | { kind: 'none' }
  | { kind: 'openDateForm'; form: PaymentDateForm }
  | { kind: 'submit'; request: UpdatePaymentStatusRequest };

/**
 * Opens the date form for `status`, prefilled with the date already stored for it. A new PAID
 * date starts at `today`, the usual case, so marking an invoice paid stays one click on Simpan.
 */
export function startPaymentDateEdit(
  payment: PaymentState,
  status: DatedPaymentStatus,
  today: string,
): PaymentDateForm {
  const date =
    status === 'PARTIAL'
      ? (payment.partialPaidAt ?? '')
      : payment.paymentStatus === 'PAID'
        ? paidAtToLocalDate(payment.paidAt)
        : today;
  return { status, date, baseVersion: payment.paymentVersion };
}

/** What picking `selected` in a row's status dropdown does. */
export function decideStatusSelection(
  payment: PaymentState,
  selected: PaymentStatus,
  today: string,
): StatusSelection {
  if (selected === payment.paymentStatus) {
    return { kind: 'none' };
  }
  if (selected === 'PARTIAL' || selected === 'PAID') {
    return { kind: 'openDateForm', form: startPaymentDateEdit(payment, selected, today) };
  }
  return {
    kind: 'submit',
    request: { paymentStatus: selected, paymentVersion: payment.paymentVersion },
  };
}

/**
 * The earliest date the form accepts: an invoice cannot be paid off before its partial payment
 * came in.
 */
export function earliestPaymentDate(form: PaymentDateForm, payment: PaymentState): string | null {
  return form.status === 'PAID' ? payment.partialPaidAt : null;
}

/** Whether the form's date may be saved: filled, not after today and not before `min`. */
export function isPaymentDateSavable(date: string, today: string, min: string | null): boolean {
  return date !== '' && date <= today && (min === null || date >= min);
}

/**
 * Saves the form with the version it was opened at: if another admin changed the status while
 * the form was open, the server answers 409 instead of silently overwriting that change.
 */
export function paymentDateRequest(form: PaymentDateForm): UpdatePaymentStatusRequest {
  return form.status === 'PARTIAL'
    ? { paymentStatus: 'PARTIAL', partialPaidAt: form.date, paymentVersion: form.baseVersion }
    : { paymentStatus: 'PAID', paidAt: form.date, paymentVersion: form.baseVersion };
}
