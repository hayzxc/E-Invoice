import { describe, expect, it } from 'vitest';
import type { PencatatanRow } from '../logic/pencatatan';
import { INITIAL_PAYMENT_STATE } from '../logic/paymentStatus';
import {
  CELL_PADDING_EM,
  MAX_FONT_SIZE,
  PAGE_INNER_WIDTH_PT,
  fitWords,
  planPencatatanLayout,
  rowValue,
  textEm,
} from './pencatatanLayout';

const fees = (count: number) => Array.from({ length: count }, (_, i) => `Biaya Nomor ${i + 1}`);

function makeRow(i: number, feeColumns: string[]): PencatatanRow {
  const rowFees: Record<string, number> = {};
  feeColumns.forEach((label, j) => {
    if ((i + j) % 4 === 0) rowFees[label] = 2_200_000 + j * 1000;
  });
  return {
    id: `r${i}`,
    templateType: 'fumigation',
    isRevised: i % 7 === 0,
    version: 1,
    payment: INITIAL_PAYMENT_STATE,
    wo: `6687${i}`,
    noSertifikat: '00473, 00474',
    tanggalPelaksanaan: '2026-11-22',
    invoiceNo: `26${i}`,
    invoiceDate: '2026-12-01',
    customer: 'PT. FORTUNE MULTI SEJAHTERA',
    shipper: 'CV. MAHAKA / PT. TARITA FURNITURE',
    destination: 'NHAVA SHEVA, INDIA',
    ket: 'F,ISPM,B.DEPO,PHY,PNBP',
    count20: 1,
    count40: 0,
    countLcl: 0,
    noContainer: 'TCNU2158890, CSGU2254471',
    tbk: '',
    ppnEnabled: true,
    fees: rowFees,
    ppnAmount: 473_000,
    pphAmount: i % 3 === 0 ? 44_000 : 0,
    grandTotal: 83_180_900,
  };
}

function plan(feeCount: number) {
  const feeColumns = fees(feeCount);
  const rows = Array.from({ length: 59 }, (_, i) => makeRow(i, feeColumns));
  return {
    rows,
    layout: planPencatatanLayout({ rows, feeColumns, showPpnCol: true, showPphCol: true }),
  };
}

describe('planPencatatanLayout', () => {
  it('fills the page width at the maximum font size when there are few fee columns', () => {
    const { layout } = plan(4);

    expect(layout.fontSize).toBe(MAX_FONT_SIZE);
    expect(layout.tableWidth).toBeCloseTo(PAGE_INNER_WIDTH_PT, 1);
  });

  it('keeps every column on one page width by shrinking the font when there are many', () => {
    const { layout } = plan(37);

    expect(layout.fontSize).toBeLessThan(MAX_FONT_SIZE);
    expect(layout.tableWidth).toBeCloseTo(PAGE_INNER_WIDTH_PT, 1);
  });

  it('makes every value column wide enough for its widest amount', () => {
    for (const count of [2, 12, 37, 50]) {
      const { rows, layout } = plan(count);
      for (const { column, width } of layout.values) {
        const widest = Math.max(...rows.map((r) => textEm(rowValue(r, column), true)));
        expect(width).toBeGreaterThanOrEqual((widest + 2 * CELL_PADDING_EM) * layout.fontSize);
      }
    }
  });

  it('keeps fee columns in order with PPN, PPH and TOTAL last', () => {
    const { layout } = plan(3);

    expect(layout.values.map((v) => v.column)).toEqual([
      { kind: 'fee', label: 'Biaya Nomor 1' },
      { kind: 'fee', label: 'Biaya Nomor 2' },
      { kind: 'fee', label: 'Biaya Nomor 3' },
      { kind: 'ppn' },
      { kind: 'pph' },
      { kind: 'total' },
    ]);
  });
});

describe('fitWords', () => {
  it('breaks a word that is wider than the cell', () => {
    const fontSize = 4;
    const width = 6 * fontSize;
    const pieces = fitWords('QUARANTINEINSPECTION', width, fontSize, true).split('\n');

    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join('')).toBe('QUARANTINEINSPECTION');
  });

  it('leaves words that fit alone', () => {
    expect(fitWords('PT. MEGA TRANS', 200, 6)).toBe('PT. MEGA TRANS');
  });
});
