import { describe, expect, it } from 'vitest';
import {
  bigIntToSafeNumber,
  buildPencatatanRow,
  collectDynamicFeeColumns,
  computePencatatanTotals,
  extractContainerSummary,
  extractCustomerShortName,
  resolveRevisedLedgerColumns,
  suggestKetFromLines,
} from './pencatatan';
import type { InvoiceDraft } from '../types';
import { INITIAL_PAYMENT_STATE } from './paymentStatus';

function makeDraft(overrides: Partial<InvoiceDraft> = {}): InvoiceDraft {
  return {
    templateType: 'fumigation',
    invoiceNumber: '26110001',
    invoiceDate: '2026-11-05',
    invoicePlace: 'Surabaya',
    referenceNumber: '667884',
    messrs: ['SJP', 'JL. RAYA SURABAYA'],
    consignmentOverride: '',
    commodity: 'Wood',
    certificateNumbers: ['00603', '00604'],
    certificateDate: '2026-11-03',
    certificateDateLocale: 'en',
    fumigationDate: '2026-11-03',
    fumigationPlace: 'DEPO PATRIOT',
    shipper: 'SINAR BATU',
    consignee: 'BUYER',
    vessel: 'MV TEST',
    destination: 'BRISBANE',
    containerCount: 1,
    containerSize: '20',
    extraContainers: [{ count: 2, size: '40' }],
    containerSealNumber: 'CSGU2026983',
    ppnEnabled: true,
    ppnRateBps: 1100,
    pphEnabled: true,
    pphRateBps: 200,
    documentCodeOverride: '',
    preparerInitials: 'ev',
    bank: {
      bankName: 'BCA',
      accountName: 'PT PRANA',
      accountNumber: '123456',
    },
    lines: [
      {
        id: '1',
        description: 'Fumigation',
        showQty: true,
        quantity: 1,
        unitLabel: "20'",
        unitPrice: 900_000,
        taxable: true,
      },
      {
        id: '2',
        description: 'Biaya Depo Patriot',
        showQty: false,
        quantity: 1,
        unitLabel: '',
        unitPrice: 1_300_000,
        taxable: true,
      },
    ],
    ...overrides,
  };
}

describe('pencatatan helpers', () => {
  it('extracts first non-empty line of messrs as customer short name', () => {
    expect(extractCustomerShortName(['', '  MIP LOG  ', 'SURABAYA'])).toBe('MIP LOG');
    expect(extractCustomerShortName([])).toBe('');
  });

  it('suggests KET codes from invoice lines', () => {
    const draft = makeDraft();
    expect(suggestKetFromLines(draft.lines, draft.containerSize)).toBe('F,B.DEPO');
  });

  it('summarizes 20, 40, and LCL container counts', () => {
    expect(
      extractContainerSummary({
        containerCount: 1,
        containerSize: '20',
        extraContainers: [
          { count: 2, size: '40' },
          { count: 1, size: 'LCL' },
        ],
      }),
    ).toEqual({ count20: 1, count40: 2, countLcl: 1 });
  });

  it('builds PencatatanRow, dynamic fee columns, and totals accurately', () => {
    const draft = makeDraft();
    const row = buildPencatatanRow({
      id: 'inv-1',
      invoiceNumber: draft.invoiceNumber,
      referenceNumber: draft.referenceNumber,
      customerName: 'SJP',
      invoiceDate: draft.invoiceDate,
      ppnEnabled: draft.ppnEnabled,
      grandTotal: 2_398_000,
      ket: 'F,B.DEPO',
      tbk: 'Revisi Non Ppn',
      isRevised: true,
      version: 3,
      payment: INITIAL_PAYMENT_STATE,
      payload: draft,
    });

    expect(row.isRevised).toBe(true);
    expect(row.version).toBe(3);
    expect(row.wo).toBe('667884');
    expect(row.noSertifikat).toBe('00603, 00604');
    expect(row.count20).toBe(1);
    expect(row.count40).toBe(2);
    expect(row.fees).toEqual({
      Fumigation: 900_000,
      'Biaya Depo Patriot': 1_300_000,
    });
    expect(row.ppnAmount).toBe(242_000);
    expect(row.pphAmount).toBe(44_000);
    expect(row.grandTotal).toBe(2_398_000);

    const cols = collectDynamicFeeColumns([row]);
    expect(cols).toEqual(['Fumigation', 'Biaya Depo Patriot']);

    const totals = computePencatatanTotals([row], cols);
    expect(totals.grandTotal).toBe(2_398_000);
    expect(totals.ppnAmount).toBe(242_000);
    expect(totals.pphAmount).toBe(44_000);
  });
});

describe('resolveRevisedLedgerColumns', () => {
  const original = makeDraft();
  const stored = {
    invoiceNumber: '26120007',
    customerName: 'SJP',
    ket: 'F,B.DEPO',
    payload: original,
  };
  const phytoOnly = makeDraft({
    messrs: ['MIP LOG', 'SURABAYA'],
    lines: original.lines.slice(0, 1).map((line) => ({ ...line, description: 'Phytosanitary' })),
  });

  it('always keeps the stored invoice number, even when the draft carries another one', () => {
    const revised = makeDraft({ invoiceNumber: '26120001' });
    expect(resolveRevisedLedgerColumns(stored, revised, {}).invoiceNumber).toBe('26120007');
  });

  it('keeps the stored number when the revision switches PPN to Non-PPN', () => {
    const revised = makeDraft({ ppnEnabled: false });
    expect(resolveRevisedLedgerColumns(stored, revised, {}).invoiceNumber).toBe('26120007');
  });

  it('follows the revised draft while customer and KET still hold their automatic values', () => {
    expect(resolveRevisedLedgerColumns(stored, phytoOnly, {})).toMatchObject({
      customerName: 'MIP LOG',
      ket: 'PHY',
    });
  });

  it('keeps a customer and KET that an admin edited in Pencatatan', () => {
    const edited = { ...stored, customerName: 'SJP GROUP', ket: 'F,NOTA' };
    expect(resolveRevisedLedgerColumns(edited, phytoOnly, {})).toMatchObject({
      customerName: 'SJP GROUP',
      ket: 'F,NOTA',
    });
  });

  it('keeps a KET an admin deliberately cleared', () => {
    const cleared = { ...stored, ket: '' };
    expect(resolveRevisedLedgerColumns(cleared, phytoOnly, {}).ket).toBe('');
  });

  it('uses a KET sent with the revision over everything else', () => {
    expect(resolveRevisedLedgerColumns(stored, phytoOnly, { ket: 'MANUAL' }).ket).toBe('MANUAL');
  });
});

describe('bigIntToSafeNumber', () => {
  it('converts values inside the safe integer range exactly', () => {
    expect(bigIntToSafeNumber(0n)).toBe(0);
    expect(bigIntToSafeNumber(-2_398_000n)).toBe(-2_398_000);
    expect(bigIntToSafeNumber(BigInt(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
    expect(bigIntToSafeNumber(BigInt(Number.MIN_SAFE_INTEGER))).toBe(Number.MIN_SAFE_INTEGER);
  });

  it('throws instead of silently losing precision', () => {
    expect(() => bigIntToSafeNumber(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toThrow(RangeError);
    expect(() => bigIntToSafeNumber(BigInt(Number.MIN_SAFE_INTEGER) - 1n)).toThrow(RangeError);
  });
});
