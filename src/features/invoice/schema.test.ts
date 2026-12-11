import { describe, expect, it } from 'vitest';
import {
  ALPHA_AGRO_SAMPLE,
  ARSANTA_CAFAM_SAMPLE,
  LCL_BINAKARYA_SAMPLE,
  PALLETS_INDOKOM_SAMPLE,
} from './samples';
import { createDefaultSettings } from './defaults';
import {
  appSettingsSchema,
  createInvoiceRequestSchema,
  feeTemplateInputSchema,
  importFeeTemplatesRequestSchema,
  MAX_FEE_TEMPLATES_PER_USER,
  invoiceSchema,
  listInvoicesQuerySchema,
  reviseInvoiceRequestSchema,
  saveFeeTemplateRequestSchema,
} from './schema';

describe('invoiceSchema', () => {
  it('accepts Alpha Agro sample', () => {
    const result = invoiceSchema.safeParse(ALPHA_AGRO_SAMPLE);
    expect(result.success).toBe(true);
  });

  it('accepts Arsanta Cafam sample', () => {
    const result = invoiceSchema.safeParse(ARSANTA_CAFAM_SAMPLE);
    expect(result.success).toBe(true);
  });

  it('accepts Pallets Indokom sample with empty referenceNumber', () => {
    const result = invoiceSchema.safeParse(PALLETS_INDOKOM_SAMPLE);
    expect(result.success).toBe(true);
  });

  it('accepts any free-text identity number, or none at all', () => {
    for (const identityNumber of [undefined, '', 'ID 123/AB-x.9', '  no. khusus #7  ']) {
      expect(invoiceSchema.safeParse({ ...ALPHA_AGRO_SAMPLE, identityNumber }).success).toBe(true);
    }
  });

  it('keeps the identity number on one printed line', () => {
    const result = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      identityNumber: 'A'.repeat(51),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['identityNumber']);
  });

  it('accepts a fumigation invoice without a depot location', () => {
    const result = invoiceSchema.safeParse({ ...ALPHA_AGRO_SAMPLE, fumigationPlace: '' });
    expect(result.success).toBe(true);
  });

  it('accepts LCL Binakarya sample with decimal quantity', () => {
    const result = invoiceSchema.safeParse(LCL_BINAKARYA_SAMPLE);
    expect(result.success).toBe(true);
  });

  it('accepts an empty containerSize for shippers whose containers are recapped separately', () => {
    const result = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      containerSize: '',
      extraContainers: [],
    });
    expect(result.success).toBe(true);
  });

  it('still limits a filled containerSize to 6 characters', () => {
    const result = invoiceSchema.safeParse({ ...ALPHA_AGRO_SAMPLE, containerSize: '40HCXXX' });
    expect(result.success).toBe(false);
  });

  it('accepts up to 60 container / seal lines of 30 characters for large shipments', () => {
    const containers = Array.from({ length: 60 }, (_, i) => `TLLU${4037500 + i}/0097${800 + i}`);
    const result = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      containerSealNumber: containers.join('\n'),
    });
    expect(result.success).toBe(true);
  });

  it('keeps 100-character container / seal lines while there are 5 lines or fewer', () => {
    const line = 'TEMU0780200, BEAU2308601, FTAU1031990, TEMU0449975,';
    const result = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      containerSealNumber: [line, line, line, line, line].join('\n'),
    });
    expect(result.success).toBe(true);
  });

  it('rejects a long container / seal line once there are more than 5 lines', () => {
    const line = 'TEMU0780200, BEAU2308601, FTAU1031990, TEMU0449975,';
    const result = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      containerSealNumber: [line, 'A', 'B', 'C', 'D', 'E'].join('\n'),
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.message).join()).toMatch(/30 karakter/);
    }
  });

  it('rejects empty invoiceNumber and invalid dates', () => {
    const result = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      invoiceNumber: '   ',
      invoiceDate: '2025-02-30',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message);
      expect(messages).toContain('Nomor invoice wajib diisi');
      expect(messages).toContain('Tanggal invoice tidak valid');
    }
  });

  it('rejects more than 5 messrs lines or empty first line', () => {
    const emptyFirst = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      messrs: ['  ', 'Surabaya'],
    });
    expect(emptyFirst.success).toBe(false);

    const tooMany = invoiceSchema.safeParse({
      ...ALPHA_AGRO_SAMPLE,
      messrs: ['1', '2', '3', '4', '5', '6'],
    });
    expect(tooMany.success).toBe(false);
  });

  describe('line quantity', () => {
    const parseWithQuantity = (quantity: number) =>
      invoiceSchema.safeParse({
        ...ALPHA_AGRO_SAMPLE,
        lines: [
          { ...ALPHA_AGRO_SAMPLE.lines[0], showQty: true, quantity, unitPrice: 100 },
          ...ALPHA_AGRO_SAMPLE.lines.slice(1),
        ],
      });

    it.each([3981, 3981.5, 0.25, 25.125, 1.005, 0.001, 1_000_000])('accepts %s', (quantity) => {
      expect(parseWithQuantity(quantity).success).toBe(true);
    });

    it.each([0, -1])('rejects %s', (quantity) => {
      expect(parseWithQuantity(quantity).success).toBe(false);
    });

    it('rejects a quantity above 1.000.000', () => {
      const result = parseWithQuantity(1_000_001);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.map((i) => i.message)).toContain('Qty maksimal 1.000.000');
      }
    });

    it.each([0.1234, 3981.0001])('rejects %s for having more than 3 decimals', (quantity) => {
      const result = parseWithQuantity(quantity);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.map((i) => i.message)).toContain('Qty maksimal 3 angka desimal');
      }
    });
  });
});

describe('createInvoiceRequestSchema', () => {
  it('accepts a draft with an empty invoiceNumber because the server assigns it', () => {
    const result = createInvoiceRequestSchema.safeParse({
      draft: { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '' },
    });
    expect(result.success).toBe(true);
  });

  it('still validates the rest of the draft', () => {
    const result = createInvoiceRequestSchema.safeParse({
      draft: { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '', lines: [] },
    });
    expect(result.success).toBe(false);
  });

  it('accepts the previewed number shown to the admin', () => {
    const result = createInvoiceRequestSchema.safeParse({
      draft: ALPHA_AGRO_SAMPLE,
      previewedInvoiceNumber: '0007',
    });
    expect(result.success && result.data.previewedInvoiceNumber).toBe('0007');
  });
});

describe('reviseInvoiceRequestSchema', () => {
  it('requires a positive integer expectedVersion', () => {
    expect(reviseInvoiceRequestSchema.safeParse({ draft: ALPHA_AGRO_SAMPLE }).success).toBe(false);
    expect(
      reviseInvoiceRequestSchema.safeParse({ draft: ALPHA_AGRO_SAMPLE, expectedVersion: 0 })
        .success,
    ).toBe(false);
    expect(
      reviseInvoiceRequestSchema.safeParse({ draft: ALPHA_AGRO_SAMPLE, expectedVersion: 1.5 })
        .success,
    ).toBe(false);
    expect(
      reviseInvoiceRequestSchema.safeParse({ draft: ALPHA_AGRO_SAMPLE, expectedVersion: 3 })
        .success,
    ).toBe(true);
  });

  it('requires an invoiceNumber because a revision keeps a persisted number', () => {
    const result = reviseInvoiceRequestSchema.safeParse({
      draft: { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '' },
      expectedVersion: 1,
    });
    expect(result.success).toBe(false);
  });
});

describe('listInvoicesQuerySchema', () => {
  it('applies defaults for an empty query string', () => {
    expect(listInvoicesQuerySchema.parse({})).toEqual({
      ppn: 'all',
      status: 'ALL',
      q: '',
      page: 1,
      pageSize: 50,
    });
  });

  it('coerces numeric query params and trims the search text', () => {
    expect(
      listInvoicesQuerySchema.parse({
        month: '2026-11',
        ppn: 'non-ppn',
        q: '  SJP ',
        page: '3',
        pageSize: '100',
      }),
    ).toEqual({
      month: '2026-11',
      ppn: 'non-ppn',
      status: 'ALL',
      q: 'SJP',
      page: 3,
      pageSize: 100,
    });
  });

  it('rejects out-of-range paging and malformed filters', () => {
    expect(listInvoicesQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ pageSize: '0' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ page: 'abc' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ month: '2026-13' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ ppn: 'maybe' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ q: 'x'.repeat(81) }).success).toBe(false);
  });

  it('accepts an inclusive multi-month range, also a single month as both ends', () => {
    expect(
      listInvoicesQuerySchema.parse({ monthFrom: '2026-01', monthTo: '2026-05' }),
    ).toMatchObject({ monthFrom: '2026-01', monthTo: '2026-05' });
    expect(
      listInvoicesQuerySchema.safeParse({ monthFrom: '2026-03', monthTo: '2026-03' }).success,
    ).toBe(true);
  });

  it('accepts an inclusive date range such as one Monday–Sunday week', () => {
    expect(
      listInvoicesQuerySchema.parse({ dateFrom: '2026-11-30', dateTo: '2026-12-06' }),
    ).toMatchObject({ dateFrom: '2026-11-30', dateTo: '2026-12-06' });
  });

  it('rejects malformed range ends and impossible calendar dates', () => {
    expect(listInvoicesQuerySchema.safeParse({ monthFrom: '2026-13' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ monthTo: '2026-1' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ dateFrom: '2026-02-30' }).success).toBe(false);
    expect(listInvoicesQuerySchema.safeParse({ dateTo: '2026/12/01' }).success).toBe(false);
  });

  it('rejects a range whose start is after its end', () => {
    expect(
      listInvoicesQuerySchema.safeParse({ monthFrom: '2026-06', monthTo: '2026-05' }).success,
    ).toBe(false);
    expect(
      listInvoicesQuerySchema.safeParse({ dateFrom: '2026-12-07', dateTo: '2026-12-06' }).success,
    ).toBe(false);
  });

  it('rejects mixing period kinds in one request', () => {
    expect(
      listInvoicesQuerySchema.safeParse({ dateFrom: '2026-12-01', monthTo: '2026-12' }).success,
    ).toBe(false);
    expect(
      listInvoicesQuerySchema.safeParse({ month: '2026-12', monthFrom: '2026-11' }).success,
    ).toBe(false);
    expect(
      listInvoicesQuerySchema.safeParse({ month: '2026-12', dateTo: '2026-12-06' }).success,
    ).toBe(false);
  });

  it('keeps accepting the legacy single month parameter', () => {
    expect(listInvoicesQuerySchema.parse({ month: '2026-11' }).month).toBe('2026-11');
  });
});

describe('appSettingsSchema', () => {
  it('allows letterheadUnits from 0 up to 20 for tall physical letterheads', () => {
    const base = createDefaultSettings();
    expect(appSettingsSchema.safeParse({ ...base, letterheadUnits: 0 }).success).toBe(true);
    expect(appSettingsSchema.safeParse({ ...base, letterheadUnits: 12 }).success).toBe(true);
    expect(appSettingsSchema.safeParse({ ...base, letterheadUnits: 20 }).success).toBe(true);
    expect(appSettingsSchema.safeParse({ ...base, letterheadUnits: -1 }).success).toBe(false);
    expect(appSettingsSchema.safeParse({ ...base, letterheadUnits: 21 }).success).toBe(false);
  });

  it('keeps the letterhead and stamp switch, and accepts settings saved before it existed', () => {
    const base = createDefaultSettings();
    const parsed = appSettingsSchema.parse({ ...base, letterheadAndStamp: true });
    expect(parsed.letterheadAndStamp).toBe(true);
    const { letterheadAndStamp: _unused, ...legacy } = base;
    expect(appSettingsSchema.safeParse(legacy).success).toBe(true);
  });
});

describe('feeTemplateInputSchema', () => {
  const template = {
    name: '  PT Indokom   Pallet ',
    templateType: 'pallets',
    ourFeeTitle: ' Pallet Kayu ',
    ppnEnabled: true,
    ppnRateBps: 1100,
    pphEnabled: true,
    pphRateBps: 200,
    lines: [
      {
        id: 'line-1',
        description: '',
        showQty: false,
        quantity: 1,
        unitLabel: '',
        unitPrice: 0,
        taxable: true,
      },
    ],
  };

  it('collapses the name and title and keeps unfinished lines a package may hold', () => {
    const parsed = feeTemplateInputSchema.parse(template);
    expect(parsed.name).toBe('PT Indokom Pallet');
    expect(parsed.ourFeeTitle).toBe('Pallet Kayu');
    expect(parsed.lines).toEqual(template.lines);
  });

  it.each([
    ['a blank name', { name: '   ' }],
    ['a name over 60 characters', { name: 'A'.repeat(61) }],
    ['an unknown invoice type', { templateType: 'lcl' }],
    ['no lines', { lines: [] }],
    ['more than 20 lines', { lines: Array.from({ length: 21 }, () => template.lines[0]) }],
    ['a rate above 100%', { ppnRateBps: 10_001 }],
  ])('rejects %s', (_label, change) => {
    expect(feeTemplateInputSchema.safeParse({ ...template, ...change }).success).toBe(false);
  });

  it('rejects a price beyond the safe money limit', () => {
    const lines = [{ ...template.lines[0], unitPrice: 1_000_000_000_000 }];
    expect(feeTemplateInputSchema.safeParse({ ...template, lines }).success).toBe(false);
  });

  it('defaults a save request to not overwriting', () => {
    expect(saveFeeTemplateRequestSchema.parse({ template }).overwrite).toBe(false);
  });

  it(`imports between 1 and ${MAX_FEE_TEMPLATES_PER_USER} packages at once`, () => {
    const many = (n: number) => ({ templates: Array.from({ length: n }, () => template) });
    expect(importFeeTemplatesRequestSchema.safeParse(many(0)).success).toBe(false);
    expect(
      importFeeTemplatesRequestSchema.safeParse(many(MAX_FEE_TEMPLATES_PER_USER)).success,
    ).toBe(true);
    expect(
      importFeeTemplatesRequestSchema.safeParse(many(MAX_FEE_TEMPLATES_PER_USER + 1)).success,
    ).toBe(false);
  });
});
