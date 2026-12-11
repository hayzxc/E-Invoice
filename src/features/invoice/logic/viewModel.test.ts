import { describe, expect, it } from 'vitest';
import { TEMPLATE_LABELS } from '../constants';
import { createDefaultSettings } from '../defaults';
import { ALPHA_AGRO_SAMPLE, ARSANTA_CAFAM_SAMPLE, PALLETS_INDOKOM_SAMPLE } from '../samples';
import type { InvoiceDraft } from '../types';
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

  it('prints up to 5 container / seal lines one under another, as typed', () => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, containerSealNumber: 'C1\nC2\nC3\nC4\nC5' },
      settings,
    );
    const row = view.detailRows.find((r) => r.key === 'containerSeal');

    expect(row?.valueLines).toEqual(['C1', 'C2', 'C3', 'C4', 'C5']);
    expect(row?.valueGrid).toBeUndefined();
  });

  it('prints more than 5 container / seal lines as a grid of 5 rows per column', () => {
    const containers = Array.from({ length: 16 }, (_, i) => `C${i + 1}`).join('\n');
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, containerSealNumber: containers },
      settings,
    );
    const row = view.detailRows.find((r) => r.key === 'containerSeal');

    expect(row?.valueGrid?.[0]?.[0]).toEqual(['C1', 'C6', 'C11']);
    expect(row?.valueGrid?.[1]).toEqual([['C16', '', '']]);
  });

  it('counts grid rows, not entries, when estimating the page', () => {
    const containers = Array.from({ length: 15 }, (_, i) => `C${i + 1}`).join('\n');
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, containerSealNumber: containers },
      { ...settings, paperSize: 'A4' },
    );

    expect(view.warnings).not.toContain('Isi melebihi satu halaman.');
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
        description: 'PPH 22 2%',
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

describe('buildInvoiceView omits empty fields', () => {
  const settings = createDefaultSettings();

  const blankDetails: Partial<InvoiceDraft> = {
    referenceNumber: ' ',
    containerSealNumber: '',
    shipper: '\n',
    consignee: '',
    vessel: '  ',
    destination: '',
    fumigationDate: '',
    fumigationPlace: '',
    certificateNumbers: [],
    certificateDate: '',
  };

  const keysOf = (draft: InvoiceDraft) =>
    buildInvoiceView(draft, settings).detailRows.map((row) => row.key);

  it('prints only the filled detail rows of a fumigation invoice', () => {
    expect(keysOf({ ...ALPHA_AGRO_SAMPLE, ...blankDetails })).toEqual(['consignment', 'commodity']);
  });

  it('keeps the consignment row spaced when no commodity follows it', () => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, ...blankDetails, commodity: '' },
      settings,
    );
    expect(view.detailRows).toEqual([
      expect.objectContaining({ key: 'consignment', valueLines: ["1X20'"], gapAfter: 1 }),
    ]);
  });

  it('moves the consignment label onto the commodity when no consignment is printed', () => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, ...blankDetails, containerSize: '' },
      settings,
    );
    expect(view.detailRows).toEqual([
      expect.objectContaining({
        key: 'commodity',
        label: TEMPLATE_LABELS.consignment,
        labelSize: 12,
        gapAfter: 1,
      }),
    ]);
  });

  it('prints no detail rows when every detail is empty', () => {
    expect(
      keysOf({ ...ALPHA_AGRO_SAMPLE, ...blankDetails, containerSize: '', commodity: '' }),
    ).toEqual([]);
  });

  it('prints the fumigation date without a place column when the place is empty', () => {
    const row = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, fumigationPlace: ' ' },
      settings,
    ).detailRows.find((r) => r.key === 'fumigationDatePlace');
    expect(row?.valueLines).toEqual(['January 9, 2025']);
    expect(row?.extra).toBeUndefined();
  });

  it('prints the fumigation place even when the date is empty', () => {
    const row = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, fumigationDate: '' },
      settings,
    ).detailRows.find((r) => r.key === 'fumigationDatePlace');
    expect(row?.valueLines).toEqual(['']);
    expect(row?.extra).toEqual({ text: 'DEPO - PATRIOTS', startsAtColumn: 'H' });
  });

  it('omits empty shipper and delivery rows on a pallets invoice', () => {
    expect(
      keysOf({
        ...PALLETS_INDOKOM_SAMPLE,
        referenceNumber: '',
        shipper: '',
        deliveryDate: '',
        deliveryPlace: '',
      }),
    ).toEqual(['consignment', 'commodity']);
  });

  it('prints the pallets delivery place when only the place is filled', () => {
    const row = buildInvoiceView(
      { ...PALLETS_INDOKOM_SAMPLE, deliveryDate: '', deliveryPlace: 'Gudang Sidoarjo' },
      settings,
    ).detailRows.find((r) => r.key === 'deliveryDatePlace');
    expect(row?.extra).toEqual({ text: 'Gudang Sidoarjo', startsAtColumn: 'H' });
  });

  it('prints only the filled bank rows', () => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, bank: { bankName: 'BCA', accountName: ' ', accountNumber: '123' } },
      settings,
    );
    expect(view.bank.rows).toEqual([
      { label: TEMPLATE_LABELS.bankName, value: 'BCA' },
      { label: TEMPLATE_LABELS.accountNo, value: '123' },
    ]);
  });

  it('prints no bank rows when the bank details are empty', () => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, bank: { bankName: '', accountName: '', accountNumber: '' } },
      settings,
    );
    expect(view.bank.rows).toEqual([]);
  });
});

describe('buildInvoiceView bulk quantity text', () => {
  const settings = createDefaultSettings();
  const baseLine = ALPHA_AGRO_SAMPLE.lines[0];
  if (!baseLine) {
    throw new Error('Sample line missing');
  }

  const bulkLine = (quantity: number) => ({
    ...baseLine,
    id: 'bulk',
    description: 'Muat di Tilamuta',
    showQty: true,
    quantity,
    unitLabel: '',
    unitPrice: 10_000,
  });

  const bulkRow = (quantity: number) => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, lines: [...ALPHA_AGRO_SAMPLE.lines, bulkLine(quantity)] },
      settings,
    );
    return view.feeRows.find((row) => row.description === 'Muat di Tilamuta');
  };

  it('prints a decimal bulk quantity with a dot and no unit label', () => {
    expect(bulkRow(3981.5)).toMatchObject({
      qtyText: '3981.5',
      unitLabel: '',
      amountText: '39.815.000',
    });
  });

  it('prints a fractional quantity below one', () => {
    expect(bulkRow(0.25)).toMatchObject({ qtyText: '0.25' });
  });
});

describe('buildInvoiceView identity number', () => {
  const settings = createDefaultSettings();
  const keysOf = (draft: InvoiceDraft) =>
    buildInvoiceView(draft, settings).detailRows.map((row) => row.key);

  it('prints the identity number right below the reference number', () => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, identityNumber: ' ID-77/ab x ' },
      settings,
    );
    const keys = view.detailRows.map((row) => row.key);
    expect(keys.indexOf('identityNumber')).toBe(keys.indexOf('referenceNumber') + 1);
    expect(view.detailRows[keys.indexOf('identityNumber')]).toEqual(
      expect.objectContaining({ label: 'IDENTITY NUMBER', valueLines: ['ID-77/ab x'] }),
    );
  });

  it('prints the identity number on a Pallets invoice without a reference number', () => {
    expect(keysOf({ ...PALLETS_INDOKOM_SAMPLE, identityNumber: 'PO 123' })[0]).toBe(
      'identityNumber',
    );
  });

  it('leaves the row out when the identity number is blank or missing', () => {
    expect(keysOf({ ...ALPHA_AGRO_SAMPLE, identityNumber: '  ' })).not.toContain('identityNumber');
    const { identityNumber: _unused, ...legacy } = { ...ALPHA_AGRO_SAMPLE, identityNumber: '' };
    expect(keysOf(legacy)).not.toContain('identityNumber');
  });
});

describe('buildInvoiceView letterhead and stamp', () => {
  it('leaves the letterhead and stamp off by default', () => {
    const view = buildInvoiceView(ALPHA_AGRO_SAMPLE, createDefaultSettings());
    expect(view.page.letterheadAndStamp).toBe(false);
  });

  it('prints them when switched on, with the top space sized for the printed letterhead', () => {
    const view = buildInvoiceView(ALPHA_AGRO_SAMPLE, {
      ...createDefaultSettings(),
      letterheadUnits: 12,
      letterheadAndStamp: true,
    });
    expect(view.page.letterheadAndStamp).toBe(true);
    expect(view.page.letterheadUnits).toBe(4);
  });

  it('counts the stamp height when checking that the invoice fits one page', () => {
    const overflow = 'Isi melebihi satu halaman.';
    const base = { ...createDefaultSettings(), paperSize: 'A4' as const };
    // Without bank rows the stamp is taller than what is left below the signer lines.
    const fitsOnlyWithoutStamp = Array.from({ length: 60 }, (_, n) => ({
      ...ALPHA_AGRO_SAMPLE,
      bank: { bankName: '', accountName: '', accountNumber: '' },
      shipper: Array.from({ length: n + 1 }, (_, i) => `LINE ${i}`).join('\n'),
    })).some(
      (draft) =>
        !buildInvoiceView(draft, base).warnings.includes(overflow) &&
        buildInvoiceView(draft, { ...base, letterheadAndStamp: true }).warnings.includes(overflow),
    );
    expect(fitsOnlyWithoutStamp).toBe(true);
  });
});
