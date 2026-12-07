import type { PaymentStatus } from '@/generated/prisma/enums';
import type { PencatatanRow } from './pencatatan';

/** One customer in the "Rekap per Customer" view: its invoices and their sums. */
export type CustomerRecapGroup = {
  customerKey: string;
  customerName: string;
  invoiceCount: number;
  count20: number;
  count40: number;
  countLcl: number;
  ppnAmount: number;
  pphAmount: number;
  grandTotal: number;
  /** Statuses of the group's invoices, each once, in PAYMENT_STATUS_ORDER. */
  paymentStatuses: PaymentStatus[];
  /** The group's invoices in the order the server returned them. */
  rows: PencatatanRow[];
};

export const UNNAMED_CUSTOMER_KEY = '__tanpa_nama__';
export const UNNAMED_CUSTOMER_LABEL = 'Tanpa Nama Customer';

const PAYMENT_STATUS_ORDER: readonly PaymentStatus[] = ['UNPAID', 'PARTIAL', 'PAID', 'OVERDUE'];

/** Customer names typed by different admins differ in case and spacing; they are one customer. */
function customerKeyOf(customer: string): string {
  return customer.trim().toLowerCase() || UNNAMED_CUSTOMER_KEY;
}

function emptyGroup(customerKey: string, customerName: string): CustomerRecapGroup {
  return {
    customerKey,
    customerName,
    invoiceCount: 0,
    count20: 0,
    count40: 0,
    countLcl: 0,
    ppnAmount: 0,
    pphAmount: 0,
    grandTotal: 0,
    paymentStatuses: [],
    rows: [],
  };
}

/**
 * Groups ledger rows per customer, the name shown being the first spelling met. Groups are ordered
 * by total billed, largest first, then by name, so the customers that matter most come first.
 */
export function groupRowsByCustomer(rows: readonly PencatatanRow[]): CustomerRecapGroup[] {
  const groups = new Map<string, CustomerRecapGroup>();

  for (const row of rows) {
    const key = customerKeyOf(row.customer);
    let group = groups.get(key);
    if (!group) {
      group = emptyGroup(
        key,
        key === UNNAMED_CUSTOMER_KEY ? UNNAMED_CUSTOMER_LABEL : row.customer.trim(),
      );
      groups.set(key, group);
    }
    group.invoiceCount += 1;
    group.count20 += row.count20;
    group.count40 += row.count40;
    group.countLcl += row.countLcl;
    group.ppnAmount += row.ppnAmount;
    group.pphAmount += row.pphAmount;
    group.grandTotal += row.grandTotal;
    group.rows.push(row);
  }

  const result = [...groups.values()].map((group) => ({
    ...group,
    paymentStatuses: PAYMENT_STATUS_ORDER.filter((status) =>
      group.rows.some((row) => row.payment.paymentStatus === status),
    ),
  }));
  return result.sort(
    (a, b) =>
      b.grandTotal - a.grandTotal ||
      a.customerName.localeCompare(b.customerName, 'id', { sensitivity: 'base' }),
  );
}

export type CustomerRecapSummary = Pick<
  CustomerRecapGroup,
  'invoiceCount' | 'count20' | 'count40' | 'countLcl' | 'grandTotal'
> & { customerCount: number };

/** Sums over every customer group, for the footer row of the recap. */
export function summarizeCustomerRecap(
  groups: readonly CustomerRecapGroup[],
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
