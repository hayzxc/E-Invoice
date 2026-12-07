import { describe, expect, it } from 'vitest';
import type { PaymentStatus } from '@/generated/prisma/enums';
import {
  UNNAMED_CUSTOMER_LABEL,
  groupRowsByCustomer,
  summarizeCustomerRecap,
} from './customerRecap';
import type { PencatatanRow } from './pencatatan';
import { INITIAL_PAYMENT_STATE } from './paymentStatus';
import type { PaymentState } from '../schema';

let nextId = 0;

function paymentWith(status: PaymentStatus): PaymentState {
  switch (status) {
    case 'UNPAID':
      return INITIAL_PAYMENT_STATE;
    case 'PARTIAL':
      return {
        paymentStatus: 'PARTIAL',
        partialPaidAt: '2026-12-01',
        paidAt: null,
        paymentVersion: 1,
      };
    case 'PAID':
      return {
        paymentStatus: 'PAID',
        partialPaidAt: null,
        paidAt: '2026-12-02T03:00:00.000Z',
        paymentVersion: 1,
      };
    case 'OVERDUE':
      return { paymentStatus: 'OVERDUE', partialPaidAt: null, paidAt: null, paymentVersion: 1 };
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function makeRow(
  customer: string,
  overrides: Partial<Omit<PencatatanRow, 'payment'>> & { status?: PaymentStatus } = {},
): PencatatanRow {
  nextId += 1;
  const { status = 'UNPAID', ...rest } = overrides;
  return {
    id: `inv-${nextId}`,
    templateType: 'fumigation',
    isRevised: false,
    version: 1,
    payment: paymentWith(status),
    wo: '',
    noSertifikat: '',
    tanggalPelaksanaan: '',
    invoiceNo: `26${nextId}`,
    invoiceDate: '2026-12-01',
    customer,
    shipper: '',
    destination: '',
    ket: '',
    count20: 0,
    count40: 0,
    countLcl: 0,
    noContainer: '',
    tbk: '',
    ppnEnabled: false,
    fees: {},
    ppnAmount: 0,
    pphAmount: 0,
    grandTotal: 0,
    ...rest,
  };
}

describe('groupRowsByCustomer', () => {
  it('returns no groups for no rows', () => {
    expect(groupRowsByCustomer([])).toEqual([]);
  });

  it('groups names that differ only in case and surrounding spaces', () => {
    const rows = [makeRow('PT. Alpha'), makeRow('  pt. alpha '), makeRow('PT. ALPHA')];
    const groups = groupRowsByCustomer(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      customerKey: 'pt. alpha',
      customerName: 'PT. Alpha',
      invoiceCount: 3,
    });
  });

  it('collects rows without a customer name in one unnamed group', () => {
    const groups = groupRowsByCustomer([makeRow(''), makeRow('   ')]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      customerKey: '__tanpa_nama__',
      customerName: UNNAMED_CUSTOMER_LABEL,
      invoiceCount: 2,
    });
  });

  it('adds up containers and amounts of every invoice of a customer', () => {
    const [group] = groupRowsByCustomer([
      makeRow('SJP', {
        count20: 2,
        count40: 1,
        ppnAmount: 242_000,
        pphAmount: 44_000,
        grandTotal: 2_398_000,
      }),
      makeRow('sjp', { count20: 1, countLcl: 3, ppnAmount: 0, pphAmount: 0, grandTotal: 750_000 }),
      makeRow('SJP', { count40: 4, ppnAmount: 110_001, pphAmount: 20_001, grandTotal: 1_090_001 }),
    ]);
    expect(group).toMatchObject({
      count20: 3,
      count40: 5,
      countLcl: 3,
      ppnAmount: 352_001,
      pphAmount: 64_001,
      grandTotal: 4_238_001,
    });
  });

  it('keeps the server order of the invoices inside a group', () => {
    const first = makeRow('ALPHA');
    const other = makeRow('BETA');
    const second = makeRow('alpha');
    const [alpha] = groupRowsByCustomer([first, other, second]);
    expect(alpha?.rows.map((row) => row.id)).toEqual([first.id, second.id]);
  });

  it('orders groups by total billed, largest first, then by name', () => {
    const groups = groupRowsByCustomer([
      makeRow('Charlie', { grandTotal: 100 }),
      makeRow('bravo', { grandTotal: 500 }),
      makeRow('Alpha', { grandTotal: 100 }),
      makeRow('Bravo', { grandTotal: 100 }),
    ]);
    expect(groups.map((group) => [group.customerName, group.grandTotal])).toEqual([
      ['bravo', 600],
      ['Alpha', 100],
      ['Charlie', 100],
    ]);
  });

  it('lists the payment statuses present in a group once each, in a fixed order', () => {
    const [group] = groupRowsByCustomer([
      makeRow('SJP', { status: 'PAID' }),
      makeRow('SJP', { status: 'UNPAID' }),
      makeRow('SJP', { status: 'PAID' }),
    ]);
    expect(group?.paymentStatuses).toEqual(['UNPAID', 'PAID']);
  });
});

describe('summarizeCustomerRecap', () => {
  it('adds up every customer group for the footer row', () => {
    const groups = groupRowsByCustomer([
      makeRow('Alpha', { count20: 1, grandTotal: 1_000_000 }),
      makeRow('Beta', { count40: 2, countLcl: 1, grandTotal: 2_500_001 }),
      makeRow('alpha', { count20: 2, grandTotal: 499_999 }),
    ]);
    expect(summarizeCustomerRecap(groups)).toEqual({
      customerCount: 2,
      invoiceCount: 3,
      count20: 3,
      count40: 2,
      countLcl: 1,
      grandTotal: 4_000_000,
    });
  });

  it('is all zero for no groups', () => {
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
