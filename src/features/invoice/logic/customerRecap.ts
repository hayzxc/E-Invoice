import type { PaymentStatus } from '@/generated/prisma/enums';

/** Key of the customers without a name; the recap SQL writes the same literal. */
export const UNNAMED_CUSTOMER_KEY = '__tanpa_nama__';
export const UNNAMED_CUSTOMER_LABEL = 'Tanpa Nama Customer';

/**
 * One customer of the server-side "Rekap per Customer": the sums only, its invoices load when its
 * row is opened. Names that differ only in case and surrounding spaces are one customer.
 */
export type CustomerRecapEntry = {
  customerKey: string;
  customerName: string;
  invoiceCount: number;
  count20: number;
  count40: number;
  countLcl: number;
  grandTotal: number;
  /** Statuses of the customer's invoices, each once, in PAYMENT_STATUS_ORDER. */
  paymentStatuses: PaymentStatus[];
};

export type CustomerRecapSummary = Pick<
  CustomerRecapEntry,
  'invoiceCount' | 'count20' | 'count40' | 'countLcl' | 'grandTotal'
> & { customerCount: number };

/** Response of GET /api/invoices/recap. */
export type CustomerRecap = { groups: CustomerRecapEntry[]; summary: CustomerRecapSummary };

const PAYMENT_STATUS_ORDER: readonly PaymentStatus[] = ['UNPAID', 'PARTIAL', 'PAID', 'OVERDUE'];

/** The statuses present, each once, in PAYMENT_STATUS_ORDER. */
export function orderPaymentStatuses(present: Iterable<PaymentStatus>): PaymentStatus[] {
  const seen = new Set(present);
  return PAYMENT_STATUS_ORDER.filter((status) => seen.has(status));
}

/** Largest total billed first, then by name, so the customers that matter most come first. */
export function compareRecapCustomers(
  a: Pick<CustomerRecapEntry, 'grandTotal' | 'customerName'>,
  b: Pick<CustomerRecapEntry, 'grandTotal' | 'customerName'>,
): number {
  return (
    b.grandTotal - a.grandTotal ||
    a.customerName.localeCompare(b.customerName, 'id', { sensitivity: 'base' })
  );
}

/** Sums over every customer, for the footer row of the recap. */
export function summarizeCustomerRecap(
  groups: readonly Omit<CustomerRecapSummary, 'customerCount'>[],
): CustomerRecapSummary {
  return groups.reduce<CustomerRecapSummary>(
    (sum, group) => ({
      customerCount: sum.customerCount + 1,
      invoiceCount: sum.invoiceCount + group.invoiceCount,
      count20: sum.count20 + group.count20,
      count40: sum.count40 + group.count40,
      countLcl: sum.countLcl + group.countLcl,
      grandTotal: sum.grandTotal + group.grandTotal,
    }),
    { customerCount: 0, invoiceCount: 0, count20: 0, count40: 0, countLcl: 0, grandTotal: 0 },
  );
}
