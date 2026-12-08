import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { NON_PPN_DEFAULT_BANK, PPN_DEFAULT_BANK } from '../constants';
import type { CustomerRecapEntry } from '../logic/customerRecap';
import { INITIAL_PAYMENT_STATE } from '../logic/paymentStatus';
import type { PencatatanRow } from '../logic/pencatatan';
import { PencatatanReportDocument, type PencatatanReportProps } from './PencatatanReportDocument';

function collectText(node: ReactNode): string[] {
  if (typeof node === 'string' || typeof node === 'number') {
    return [String(node)];
  }
  if (Array.isArray(node)) {
    return node.flatMap(collectText);
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return collectText(node.props.children);
  }
  return [];
}

function row(id: string, customer: string, grandTotal: number): PencatatanRow {
  return {
    id,
    templateType: 'fumigation',
    isRevised: false,
    version: 1,
    payment: INITIAL_PAYMENT_STATE,
    wo: `WO-${id}`,
    noSertifikat: '',
    tanggalPelaksanaan: '2026-12-01',
    invoiceNo: `INV-${id}`,
    invoiceDate: '2026-12-02',
    customer,
    shipper: '',
    destination: '',
    ket: '',
    count20: 1,
    count40: 0,
    countLcl: 0,
    noContainer: '',
    tbk: '',
    ppnEnabled: false,
    fees: { Fumigasi: grandTotal },
    ppnAmount: 0,
    pphAmount: 0,
    grandTotal,
  };
}

const rows = [
  row('1', 'PT. ALPHA', 1_500_000),
  row('2', 'pt. alpha', 500_000),
  row('3', 'SJP', 750_000),
];

/** The server recap of `rows`: both PT. ALPHA spellings are one customer. */
const customerRecap: CustomerRecapEntry[] = [
  {
    customerKey: 'pt. alpha',
    customerName: 'PT. ALPHA',
    invoiceCount: 2,
    count20: 2,
    count40: 0,
    countLcl: 0,
    grandTotal: 2_000_000,
    paymentStatuses: ['UNPAID'],
  },
  {
    customerKey: 'sjp',
    customerName: 'SJP',
    invoiceCount: 1,
    count20: 1,
    count40: 0,
    countLcl: 0,
    grandTotal: 750_000,
    paymentStatuses: ['UNPAID'],
  },
];

const baseProps: PencatatanReportProps = {
  rows,
  feeColumns: ['Fumigasi'],
  showPpnCol: false,
  showPphCol: false,
  periodLabel: '01/12/2026 – 07/12/2026',
  taxLabel: 'Semua • Belum Terbayar',
};

const textOf = (props: PencatatanReportProps) =>
  collectText(PencatatanReportDocument(props)).join('');

describe('PencatatanReportDocument customer recap', () => {
  it('leaves out the recap when no customer recap is given', () => {
    expect(textOf(baseProps)).not.toContain('REKAP PER CUSTOMER');
  });

  it('prints one recap line per customer with its invoice count and total', () => {
    const text = textOf({ ...baseProps, customerRecap });

    expect(text).toContain('REKAP PER CUSTOMER');
    expect(text).toContain('PT. ALPHA');
    expect(text).toContain('2.000.000');
    expect(text).toContain('750.000');
    expect(text).toContain('TOTAL (2 customer)');
    expect(text).toContain('2.750.000');
  });

  it('prints the customer recap above the invoice table', () => {
    const text = textOf({ ...baseProps, customerRecap });

    const recapAt = text.indexOf('REKAP PER CUSTOMER');
    const firstInvoiceRowAt = text.indexOf('WO-1');
    expect(recapAt).toBeGreaterThanOrEqual(0);
    expect(firstInvoiceRowAt).toBeGreaterThan(recapAt);
  });
});

describe('PencatatanReportDocument bank accounts', () => {
  it('prints no account when none is given (download semua)', () => {
    expect(textOf(baseProps)).not.toContain('PEMBAYARAN DITRANSFER KE');
    expect(textOf({ ...baseProps, bankAccounts: [] })).not.toContain('PEMBAYARAN DITRANSFER KE');
  });

  it('prints the one account of the report after the TOTAL row', () => {
    const text = textOf({
      ...baseProps,
      bankAccounts: [{ label: 'Non-PPN', bank: NON_PPN_DEFAULT_BANK }],
    });

    expect(text).toContain('PEMBAYARAN DITRANSFER KE');
    expect(text).toContain(`No. Rekening: ${NON_PPN_DEFAULT_BANK.bankName}`);
    expect(text).toContain(NON_PPN_DEFAULT_BANK.accountNumber);
    expect(text).toContain(`a.n. ${NON_PPN_DEFAULT_BANK.accountName}`);
    expect(text.indexOf('PEMBAYARAN DITRANSFER KE')).toBeGreaterThan(text.lastIndexOf('TOTAL'));
  });

  it('labels each account when the report mixes PPN and non-PPN invoices', () => {
    const text = textOf({
      ...baseProps,
      bankAccounts: [
        { label: 'PPN', bank: PPN_DEFAULT_BANK },
        { label: 'Non-PPN', bank: NON_PPN_DEFAULT_BANK },
      ],
    });

    expect(text).toContain(`Rek. PPN: ${PPN_DEFAULT_BANK.bankName}`);
    expect(text).toContain(PPN_DEFAULT_BANK.accountNumber);
    expect(text).toContain(`Rek. Non-PPN: ${NON_PPN_DEFAULT_BANK.bankName}`);
    expect(text).toContain(NON_PPN_DEFAULT_BANK.accountNumber);
  });
});
