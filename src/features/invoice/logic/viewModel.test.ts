import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '../defaults';
import { ALPHA_AGRO_SAMPLE, ARSANTA_CAFAM_SAMPLE, PALLETS_INDOKOM_SAMPLE } from '../samples';
import { buildInvoiceView } from './viewModel';

describe('buildInvoiceView', () => {
  const settings = createDefaultSettings();

  it('matches Alpha Agro sample snapshot', () => {
    const view = buildInvoiceView(ALPHA_AGRO_SAMPLE, settings);
    expect(view.total.amountText).toBe('950.000');
    expect(view.say).toBe('sembilan ratus lima puluh ribu rupiah');
    expect(view.footer.documentCode).toBe('659687/PACS/025');
    expect(view.feeRows).toHaveLength(1);
    expect(view.warnings).toEqual([]);
    expect(view).toMatchSnapshot();
  });

  it('matches Arsanta Cafam sample snapshot', () => {
    const view = buildInvoiceView(ARSANTA_CAFAM_SAMPLE, settings);
    expect(view.total.amountText).toBe('13.641.124');
    expect(view.say).toBe(
      'tigabelas juta enam ratus empat puluh satu ribu seratus dua puluh empat rupiah',
    );
    expect(view.footer.documentCode).toBe('659070/PACS/024');
    expect(view.feeRows).toHaveLength(10);
    expect(view.feeRows[8]?.kind).toBe('ppn');
    expect(view.feeRows[8]?.amountText).toBe('1.302.274');
    expect(view.feeRows[9]?.description).toBe('PNBP');
    expect(view).toMatchSnapshot();
  });

  it('removes PPN row and calculates 12.338.850 when PPN is disabled on Arsanta', () => {
    const view = buildInvoiceView({ ...ARSANTA_CAFAM_SAMPLE, ppnEnabled: false }, settings);
    expect(view.total.amountText).toBe('12.338.850');
    expect(view.feeRows.some((row) => row.kind === 'ppn')).toBe(false);
    expect(view.feeRows).toHaveLength(9);
  });

  it('warns when PPN is enabled with no taxable lines', () => {
    const baseLine = ALPHA_AGRO_SAMPLE.lines[0];
    if (!baseLine) {
      throw new Error('Sample line missing');
    }
    const view = buildInvoiceView(
      {
        ...ALPHA_AGRO_SAMPLE,
        ppnEnabled: true,
        lines: [{ ...baseLine, taxable: false }],
      },
      settings,
    );
    expect(view.warnings).toContain('Tidak ada baris kena PPN, PPN tidak ditambahkan.');
    expect(view.feeRows.some((row) => row.kind === 'ppn')).toBe(false);
  });

  it('warns on content overflow for A4 with many lines', () => {
    const baseLine = ALPHA_AGRO_SAMPLE.lines[0];
    if (!baseLine) {
      throw new Error('Sample line missing');
    }
    const manyLines = Array.from({ length: 20 }, (_, i) => ({
      ...baseLine,
      id: `line-${i}`,
      description: `Biaya ${i}`,
    }));
    const view = buildInvoiceView(
      { ...ARSANTA_CAFAM_SAMPLE, lines: manyLines },
      { ...settings, paperSize: 'A4' },
    );
    expect(view.warnings).toContain('Isi melebihi satu halaman.');
  });

  it('builds Pallets Indokom view matching Template_Invoice_Pallets.pdf', () => {
    const view = buildInvoiceView(PALLETS_INDOKOM_SAMPLE, settings);
    expect(view.header.numberText).toBe('NO. 26110224');
    expect(view.header.dateText).toBe('November 27, 2026');
    expect(view.ourFeeTitle).toBe('Pallet Kayu Export Quality');
    expect(view.detailRows.find((r) => r.key === 'deliveryDatePlace')?.valueLines).toEqual([
      '3-Dec-26',
    ]);
    expect(view.detailRows.some((r) => r.key === 'containerSeal')).toBe(false);
    expect(view.detailRows.some((r) => r.key === 'certificateNo')).toBe(false);
    expect(view.feeRows).toEqual([
      {
        kind: 'heading',
        description: 'Standar ISPM 15',
        qtyText: '',
        unitLabel: '',
        priceText: '',
        amountText: '',
      },
      {
        kind: 'line',
        description: '',
        qtyPrefix: '@',
        qtyText: '100',
        unitLabel: 'Pcs',
        priceText: '210.000',
        amountText: '21.000.000',
      },
      {
        kind: 'line',
        description: 'Transport Pengiriman',
        qtyText: '',
        unitLabel: '',
        priceText: '1.000.000',
        amountText: '1.000.000',
      },
      {
        kind: 'line',
        description: 'Biaya Jasa',
        qtyText: '',
        unitLabel: '',
        priceText: '750.000',
        amountText: '750.000',
      },
      {
        kind: 'pph',
        description: 'PPH 23 2%',
        qtyText: '',
        unitLabel: '',
        priceText: '455.000',
        amountText: '(455.000)',
      },
      {
        kind: 'ppn',
        description: 'PPN 11%',
        qtyText: '',
        unitLabel: '',
        priceText: '2.502.500',
        amountText: '2.502.500',
      },
    ]);
    expect(view.total.amountText).toBe('24.797.500');
    expect(view.say).toBe(
      'dua puluh empat juta tujuh ratus sembilan puluh tujuh ribu lima ratus rupiah',
    );
    expect(view.footer.documentCode).toBe('0 /PACS/024');
    expect(view.footer.initials).toBe('EV');
  });
});
