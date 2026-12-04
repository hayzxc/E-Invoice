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
  invoiceSchema,
  listInvoicesQuerySchema,
  reviseInvoiceRequestSchema,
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
    ).toEqual({ month: '2026-11', ppn: 'non-ppn', q: 'SJP', page: 3, pageSize: 100 });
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
});
