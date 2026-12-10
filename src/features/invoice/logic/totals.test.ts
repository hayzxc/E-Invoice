import { describe, expect, it } from 'vitest';
import {
  ALPHA_AGRO_SAMPLE,
  ARSANTA_CAFAM_SAMPLE,
  LCL_BINAKARYA_SAMPLE,
  PALLETS_INDOKOM_SAMPLE,
} from '../samples';
import { roundedPercentOf } from './money';
import { computeTotals } from './totals';

describe('totals & PPN calculations (C1-C13)', () => {
  it('C1: Sample Alpha, PPN nonaktif', () => {
    const res = computeTotals(ALPHA_AGRO_SAMPLE);
    expect(res.ppnAmount).toBe(0);
    expect(res.grandTotal).toBe(950_000);
    expect(res.hasTaxableBase).toBe(false);
  });

  it('C2: Sample Arsanta, PPN aktif', () => {
    const res = computeTotals(ARSANTA_CAFAM_SAMPLE);
    expect(res.taxableSubtotal).toBe(11_838_850);
    expect(res.ppnAmount).toBe(1_302_274);
    expect(res.nonTaxableSubtotal).toBe(500_000);
    expect(res.grandTotal).toBe(13_641_124);
    expect(res.hasTaxableBase).toBe(true);
  });

  it('C3: Sample Arsanta, PPN dimatikan', () => {
    const res = computeTotals({ ...ARSANTA_CAFAM_SAMPLE, ppnEnabled: false });
    expect(res.ppnAmount).toBe(0);
    expect(res.grandTotal).toBe(12_338_850);
  });

  it('Sample Pallets Indokom: PPh 22 2% sebelum PPN + PPN 11%', () => {
    const res = computeTotals(PALLETS_INDOKOM_SAMPLE);
    expect(res.taxableSubtotal).toBe(22_750_000);
    expect(res.pphAmount).toBe(455_000);
    expect(res.ppnAmount).toBe(2_502_500);
    expect(res.grandTotal).toBe(24_797_500);
  });

  it('PPh 22 tidak memotong baris non-taxable yang dicetak di bawah PPN dan PPh', () => {
    const res = computeTotals({
      ...ARSANTA_CAFAM_SAMPLE,
      pphEnabled: true,
      pphRateBps: 200,
    });
    // taxableSubtotal = 11.838.850, nonTaxableSubtotal = 500.000 (printed below PPh and PPN)
    // PPh 22 2% of 11.838.850 = 236.777; PPN 11% of 11.838.850 = 1.302.274
    expect(res.pphAmount).toBe(236_777);
    expect(res.ppnAmount).toBe(1_302_274);
    expect(res.grandTotal).toBe(12_338_850 - 236_777 + 1_302_274);
  });

  it('Invoice 26120069: Jasa Phyto di bawah PPN tidak ikut dipotong PPh 22', () => {
    const line = (id: string, unitPrice: number, taxable: boolean) => ({
      id,
      description: id,
      showQty: false,
      quantity: 1,
      unitLabel: '',
      unitPrice,
      taxable,
    });
    const res = computeTotals({
      ppnEnabled: true,
      ppnRateBps: 1100,
      pphEnabled: true,
      pphRateBps: 200,
      lines: [
        line('fumigation', 760_000, true),
        line('certs', 900_000, true),
        line('phyto', 980_100, false),
      ],
    });
    // PPh 22 2% of 1.660.000 = 33.200; PPN 11% of 1.660.000 = 182.600
    expect(res.pphAmount).toBe(33_200);
    expect(res.ppnAmount).toBe(182_600);
    expect(res.grandTotal).toBe(2_640_100 - 33_200 + 182_600);
  });

  it('PPh 22 memotong 2% saat PPN nonaktif', () => {
    const res = computeTotals({
      ...PALLETS_INDOKOM_SAMPLE,
      ppnEnabled: false,
    });
    expect(res.ppnAmount).toBe(0);
    expect(res.pphAmount).toBe(455_000);
    expect(res.grandTotal).toBe(22_295_000);
  });

  it('Sample LCL Binakarya: decimal qty 6.9 Cbm', () => {
    const res = computeTotals(LCL_BINAKARYA_SAMPLE);
    expect(res.lineAmounts['lcl-2']).toBe(3_105_000);
    expect(res.lineAmounts['lcl-3']).toBe(1_725_000);
    expect(res.grandTotal).toBe(5_580_000);
  });

  it('C4: PPN aktif, semua baris non-taxable', () => {
    const res = computeTotals({
      ppnEnabled: true,
      ppnRateBps: 1100,
      lines: [
        {
          id: '1',
          description: 'PNBP',
          showQty: false,
          quantity: 1,
          unitLabel: '',
          unitPrice: 500_000,
          taxable: false,
        },
      ],
    });
    expect(res.ppnAmount).toBe(0);
    expect(res.hasTaxableBase).toBe(false);
    expect(res.grandTotal).toBe(500_000);
  });

  it('C5-C10 & C13: roundedPercentOf half-up integer rounding', () => {
    expect(roundedPercentOf(4, 1100)).toBe(0); // C5
    expect(roundedPercentOf(5, 1100)).toBe(1); // C6
    expect(roundedPercentOf(10, 1100)).toBe(1); // C7
    expect(roundedPercentOf(45, 1100)).toBe(5); // C8
    expect(roundedPercentOf(50, 1100)).toBe(6); // C9
    expect(roundedPercentOf(1_000_000, 1100)).toBe(110_000); // C10
    expect(roundedPercentOf(-50, 1100)).toBe(-6); // C13
  });

  it('C11: qty 2 x 1.800.000 = 3.600.000', () => {
    const res = computeTotals({
      ppnEnabled: false,
      ppnRateBps: 1100,
      lines: [
        {
          id: '1',
          description: 'Fumigation',
          showQty: true,
          quantity: 2,
          unitLabel: "40'",
          unitPrice: 1_800_000,
          taxable: true,
        },
      ],
    });
    expect(res.lineAmounts['1']).toBe(3_600_000);
    expect(res.grandTotal).toBe(3_600_000);
  });

  it('C12: Baris diskon -100.000 taxable pada basis 1.000.000', () => {
    const res = computeTotals({
      ppnEnabled: true,
      ppnRateBps: 1100,
      lines: [
        {
          id: '1',
          description: 'Fumigation',
          showQty: false,
          quantity: 1,
          unitLabel: '',
          unitPrice: 1_000_000,
          taxable: true,
        },
        {
          id: '2',
          description: 'Diskon',
          showQty: false,
          quantity: 1,
          unitLabel: '',
          unitPrice: -100_000,
          taxable: true,
        },
      ],
    });
    expect(res.taxableSubtotal).toBe(900_000);
    expect(res.ppnAmount).toBe(99_000);
    expect(res.grandTotal).toBe(999_000);
  });

  it('property test: 200 random invoices always satisfy grandTotal invariant and integer ppnAmount', () => {
    let seed = 42;
    const nextRand = (): number => {
      seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      return seed / 4_294_967_296;
    };

    for (let i = 0; i < 200; i += 1) {
      const lineCount = Math.floor(nextRand() * 10) + 1;
      const lines = Array.from({ length: lineCount }, (_, idx) => ({
        id: `l-${idx}`,
        description: `Item ${idx}`,
        showQty: nextRand() > 0.5,
        quantity: Math.floor(nextRand() * 10) + 1,
        unitLabel: "20'",
        unitPrice: Math.floor(nextRand() * 10_000_000) - 500_000,
        taxable: nextRand() > 0.3,
      }));
      const ppnEnabled = nextRand() > 0.4;
      const ppnRateBps = nextRand() > 0.5 ? 1100 : 1200;
      const res = computeTotals({ lines, ppnEnabled, ppnRateBps });

      expect(Number.isInteger(res.ppnAmount)).toBe(true);
      expect(Number.isInteger(res.grandTotal)).toBe(true);
      expect(res.grandTotal).toBe(res.taxableSubtotal + res.ppnAmount + res.nonTaxableSubtotal);
    }
  });

  describe('decimal bulk quantities', () => {
    const bulkDraft = (quantity: number, unitPrice: number, showQty = true) => ({
      ppnEnabled: false,
      ppnRateBps: 1100,
      lines: [
        {
          id: 'bulk',
          description: 'Muat di Tilamuta',
          showQty,
          quantity,
          unitLabel: '',
          unitPrice,
          taxable: false,
        },
      ],
    });

    it('multiplies a decimal qty by the unit price', () => {
      const res = computeTotals(bulkDraft(3981.5, 10_000));
      expect(res.lineAmounts['bulk']).toBe(39_815_000);
      expect(res.grandTotal).toBe(39_815_000);
    });

    it('rounds a fractional line amount half-up', () => {
      expect(computeTotals(bulkDraft(0.25, 10_001)).lineAmounts['bulk']).toBe(2_500);
    });

    it('ignores qty when showQty is off', () => {
      expect(computeTotals(bulkDraft(3981.5, 10_000, false)).lineAmounts['bulk']).toBe(10_000);
    });
  });
});
