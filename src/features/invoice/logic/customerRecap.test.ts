import { describe, expect, it } from 'vitest';
import {
  compareRecapCustomers,
  orderPaymentStatuses,
  summarizeCustomerRecap,
  type CustomerRecapEntry,
} from './customerRecap';

function entry(customerName: string, sums: Partial<CustomerRecapEntry> = {}): CustomerRecapEntry {
  return {
    customerKey: customerName.trim().toLowerCase(),
    customerName,
    invoiceCount: 1,
    count20: 0,
    count40: 0,
    countLcl: 0,
    grandTotal: 0,
    paymentStatuses: ['UNPAID'],
    ...sums,
  };
}

describe('orderPaymentStatuses', () => {
  it('lists each status present once, in a fixed order', () => {
    expect(orderPaymentStatuses(['OVERDUE', 'PAID', 'UNPAID', 'PAID'])).toEqual([
      'UNPAID',
      'PAID',
      'OVERDUE',
    ]);
  });

  it('is empty for no statuses', () => {
    expect(orderPaymentStatuses([])).toEqual([]);
  });
});

describe('compareRecapCustomers', () => {
  it('orders by total billed, largest first, then by name ignoring case', () => {
    const sorted = [
      entry('Charlie', { grandTotal: 100 }),
      entry('bravo', { grandTotal: 600 }),
      entry('alpha', { grandTotal: 100 }),
      entry('Beta', { grandTotal: 100 }),
    ].sort(compareRecapCustomers);

    expect(sorted.map((group) => group.customerName)).toEqual([
      'bravo',
      'alpha',
      'Beta',
      'Charlie',
    ]);
  });
});

describe('summarizeCustomerRecap', () => {
  it('adds up every customer for the footer row', () => {
    const groups = [
      entry('Alpha', { invoiceCount: 2, count20: 3, grandTotal: 1_499_999 }),
      entry('Beta', { count40: 2, countLcl: 1, grandTotal: 2_500_001 }),
    ];
    expect(summarizeCustomerRecap(groups)).toEqual({
      customerCount: 2,
      invoiceCount: 3,
      count20: 3,
      count40: 2,
      countLcl: 1,
      grandTotal: 4_000_000,
    });
  });

  it('is all zero for no customers', () => {
    expect(summarizeCustomerRecap([])).toEqual({
      customerCount: 0,
      invoiceCount: 0,
      count20: 0,
      count40: 0,
      countLcl: 0,
      grandTotal: 0,
    });
  });
});
