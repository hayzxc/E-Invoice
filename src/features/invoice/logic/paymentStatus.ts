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
 * Column values of a status change. PAID and OVERDUE keep the date of an earlier partial
 * payment; UNPAID means nothing was paid, so it clears both dates.
 */
export function resolvePaymentColumns(
  request: UpdatePaymentStatusRequest,
  now: Date,
): PaymentColumnsUpdate {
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
      return { paymentStatus: 'PAID', paidAt: now };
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

export type LedgerBodyState = 'skeleton' | 'empty' | 'rows';

/**
 * What the ledger table body shows. Rows already on screen stay during a reload: swapping them
 * for a short skeleton would shrink the scroll container and throw the admin back to the top.
 */
export function ledgerBodyState(loading: boolean, rowCount: number): LedgerBodyState {
  if (rowCount > 0) return 'rows';
  return loading ? 'skeleton' : 'empty';
}

/** The open "tanggal bayar masuk" form, pinned to the paymentVersion it was opened at. */
export type PartialDateForm = { date: string; baseVersion: number };

export type StatusSelection =
  | { kind: 'none' }
  | { kind: 'openDateForm'; form: PartialDateForm }
  | { kind: 'submit'; request: UpdatePaymentStatusRequest };

export function startPartialDateEdit(payment: PaymentState): PartialDateForm {
  return { date: payment.partialPaidAt ?? '', baseVersion: payment.paymentVersion };
}

/** What picking `selected` in a row's status dropdown does. */
export function decideStatusSelection(
  payment: PaymentState,
  selected: PaymentStatus,
): StatusSelection {
  if (selected === 'PARTIAL') {
    return { kind: 'openDateForm', form: startPartialDateEdit(payment) };
  }
  if (selected === payment.paymentStatus) {
    return { kind: 'none' };
  }
  return {
    kind: 'submit',
    request: { paymentStatus: selected, paymentVersion: payment.paymentVersion },
  };
}

/**
 * Saves the form with the version it was opened at: if another admin changed the status while
 * the form was open, the server answers 409 instead of silently overwriting that change.
 */
export function partialPaymentRequest(form: PartialDateForm): UpdatePaymentStatusRequest {
  return { paymentStatus: 'PARTIAL', partialPaidAt: form.date, paymentVersion: form.baseVersion };
}
