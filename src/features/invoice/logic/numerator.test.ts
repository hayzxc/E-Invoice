import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEQUENCE_SEEDS,
  allocateInvoiceNumber,
  formatContinuousInvoiceNumber,
  invoicePeriodCode,
  sequenceIdForTax,
  sequenceWindow,
} from './numerator';

const plain = { prefix: '', padLength: 4 };
// A window wide enough that the generic allocation tests below never reach its edges.
const open = { firstSeq: 1, lastSeq: 9999 };
const DEC_2026 = new Date('2026-12-08T03:00:00.000Z');

describe('formatContinuousInvoiceNumber', () => {
  it('zero-pads the sequence to padLength', () => {
    expect(formatContinuousInvoiceNumber(1, plain)).toBe('0001');
    expect(formatContinuousInvoiceNumber(42, plain)).toBe('0042');
  });

  it('prepends the configured prefix', () => {
    expect(formatContinuousInvoiceNumber(7, { prefix: 'INV-', padLength: 5 })).toBe('INV-00007');
  });

  it('keeps growing past padLength instead of truncating', () => {
    expect(formatContinuousInvoiceNumber(9999, plain)).toBe('9999');
    expect(formatContinuousInvoiceNumber(10000, plain)).toBe('10000');
  });

  it('rejects non-positive or fractional sequences', () => {
    expect(() => formatContinuousInvoiceNumber(0, plain)).toThrow();
    expect(() => formatContinuousInvoiceNumber(-3, plain)).toThrow();
    expect(() => formatContinuousInvoiceNumber(1.5, plain)).toThrow();
  });

  it('rejects numbers longer than the 20-character invoice number limit', () => {
    expect(() =>
      formatContinuousInvoiceNumber(1, { prefix: 'A-VERY-LONG-PREFIX-', padLength: 4 }),
    ).toThrow();
  });
});

function takenLookup(taken: Set<string>) {
  return async (invoiceNumber: string) => taken.has(invoiceNumber);
}

describe('allocateInvoiceNumber', () => {
  it('uses the next sequence when it is free', async () => {
    const result = await allocateInvoiceNumber(
      { nextSeq: 1, ...plain },
      open,
      takenLookup(new Set()),
    );
    expect(result).toEqual({ invoiceNumber: '0001', nextSeq: 2, numberWasBumped: false });
  });

  it('skips numbers that already exist in the archive', async () => {
    const result = await allocateInvoiceNumber(
      { nextSeq: 3, ...plain },
      open,
      takenLookup(new Set(['0003', '0004'])),
    );
    expect(result).toEqual({ invoiceNumber: '0005', nextSeq: 6, numberWasBumped: false });
  });

  it('first request wins and the second automatically advances to the next number', async () => {
    const archive = new Set<string>();
    let state = { nextSeq: 1, ...plain };

    const first = await allocateInvoiceNumber(state, open, takenLookup(archive), '0001');
    archive.add(first.invoiceNumber);
    state = { ...state, nextSeq: first.nextSeq };

    const second = await allocateInvoiceNumber(state, open, takenLookup(archive), '0001');

    expect(first).toMatchObject({ invoiceNumber: '0001', numberWasBumped: false });
    expect(second).toMatchObject({ invoiceNumber: '0002', numberWasBumped: true });
  });

  it('does not report a bump when no number was previewed', async () => {
    const result = await allocateInvoiceNumber(
      { nextSeq: 5, ...plain },
      open,
      takenLookup(new Set(['0005'])),
    );
    expect(result.numberWasBumped).toBe(false);
  });

  it('gives up instead of looping forever when every candidate is taken', async () => {
    await expect(
      allocateInvoiceNumber({ nextSeq: 1, ...plain }, open, async () => true),
    ).rejects.toThrow();
  });
});

describe('sequenceIdForTax', () => {
  it('maps the tax mode to its own sequence row', () => {
    expect(sequenceIdForTax(true)).toBe('ppn');
    expect(sequenceIdForTax(false)).toBe('non-ppn');
  });
});

describe('invoicePeriodCode', () => {
  it('is the two-digit year followed by the month', () => {
    expect(invoicePeriodCode(DEC_2026)).toBe(2612);
    expect(invoicePeriodCode(new Date('2027-01-15T03:00:00.000Z'))).toBe(2701);
  });

  it('follows the WIB calendar, not UTC', () => {
    // 31 Dec 2026 18:30 UTC is already 1 Jan 2027 01:30 WIB.
    expect(invoicePeriodCode(new Date('2026-12-31T18:30:00.000Z'))).toBe(2701);
    // 31 Dec 2026 16:59 UTC is still 31 Dec 23:59 WIB.
    expect(invoicePeriodCode(new Date('2026-12-31T16:59:00.000Z'))).toBe(2612);
  });
});

describe('sequenceWindow', () => {
  it('gives PPN invoices YYMM0001 to YYMM4999', () => {
    expect(sequenceWindow('ppn', DEC_2026)).toEqual({ firstSeq: 26120001, lastSeq: 26124999 });
  });

  it('gives Non-PPN invoices YYMM5001 to YYMM5999, keeping the 5 marker', () => {
    expect(sequenceWindow('non-ppn', DEC_2026)).toEqual({
      firstSeq: 26125001,
      lastSeq: 26125999,
    });
  });
});

describe('allocateInvoiceNumber within a month', () => {
  const state = (nextSeq: number) => ({ nextSeq, prefix: '', padLength: 8 });
  const jan2027 = new Date('2027-01-02T03:00:00.000Z');

  it('continues the running number inside the same month', async () => {
    const result = await allocateInvoiceNumber(
      state(26120008),
      sequenceWindow('ppn', DEC_2026),
      async () => false,
    );
    expect(result).toMatchObject({ invoiceNumber: '26120008', nextSeq: 26120009 });
  });

  it('restarts PPN at YYMM0001 when a new month begins', async () => {
    const result = await allocateInvoiceNumber(
      state(26120057),
      sequenceWindow('ppn', jan2027),
      async () => false,
    );
    expect(result).toMatchObject({ invoiceNumber: '27010001', nextSeq: 27010002 });
  });

  it('restarts Non-PPN at YYMM5001 when a new month begins', async () => {
    const result = await allocateInvoiceNumber(
      state(26125123),
      sequenceWindow('non-ppn', jan2027),
      async () => false,
    );
    expect(result).toMatchObject({ invoiceNumber: '27015001', nextSeq: 27015002 });
  });

  it('refuses to spill PPN numbers into the Non-PPN range', async () => {
    await expect(
      allocateInvoiceNumber(
        state(26124999),
        sequenceWindow('ppn', DEC_2026),
        async (n) => n === '26124999',
      ),
    ).rejects.toThrow();
  });

  it('never gives a Non-PPN number without the 5 marker', async () => {
    await expect(
      allocateInvoiceNumber(
        state(26125999),
        sequenceWindow('non-ppn', DEC_2026),
        async (n) => n === '26125999',
      ),
    ).rejects.toThrow();
  });
});

describe('DEFAULT_SEQUENCE_SEEDS', () => {
  it('starts PPN invoices at 26120001 in December 2026', async () => {
    const result = await allocateInvoiceNumber(
      DEFAULT_SEQUENCE_SEEDS.ppn,
      sequenceWindow('ppn', DEC_2026),
      async () => false,
    );
    expect(result.invoiceNumber).toBe('26120001');
  });

  it('starts Non-PPN invoices at 26125001 in December 2026', async () => {
    const result = await allocateInvoiceNumber(
      DEFAULT_SEQUENCE_SEEDS['non-ppn'],
      sequenceWindow('non-ppn', DEC_2026),
      async () => false,
    );
    expect(result.invoiceNumber).toBe('26125001');
  });
});
