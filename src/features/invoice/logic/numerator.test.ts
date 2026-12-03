import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEQUENCE_SEEDS,
  allocateInvoiceNumber,
  formatContinuousInvoiceNumber,
  sequenceIdForTax,
} from './numerator';

const plain = { prefix: '', padLength: 4 };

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
    const result = await allocateInvoiceNumber({ nextSeq: 1, ...plain }, takenLookup(new Set()));
    expect(result).toEqual({ invoiceNumber: '0001', nextSeq: 2, numberWasBumped: false });
  });

  it('skips numbers that already exist in the archive', async () => {
    const result = await allocateInvoiceNumber(
      { nextSeq: 3, ...plain },
      takenLookup(new Set(['0003', '0004'])),
    );
    expect(result).toEqual({ invoiceNumber: '0005', nextSeq: 6, numberWasBumped: false });
  });

  it('first request wins and the second automatically advances to the next number', async () => {
    const archive = new Set<string>();
    let state = { nextSeq: 1, ...plain };

    const first = await allocateInvoiceNumber(state, takenLookup(archive), '0001');
    archive.add(first.invoiceNumber);
    state = { ...state, nextSeq: first.nextSeq };

    const second = await allocateInvoiceNumber(state, takenLookup(archive), '0001');

    expect(first).toMatchObject({ invoiceNumber: '0001', numberWasBumped: false });
    expect(second).toMatchObject({ invoiceNumber: '0002', numberWasBumped: true });
  });

  it('does not report a bump when no number was previewed', async () => {
    const result = await allocateInvoiceNumber(
      { nextSeq: 5, ...plain },
      takenLookup(new Set(['0005'])),
    );
    expect(result.numberWasBumped).toBe(false);
  });

  it('gives up instead of looping forever when every candidate is taken', async () => {
    await expect(
      allocateInvoiceNumber({ nextSeq: 1, ...plain }, async () => true),
    ).rejects.toThrow();
  });
});

describe('sequenceIdForTax', () => {
  it('maps the tax mode to its own sequence row', () => {
    expect(sequenceIdForTax(true)).toBe('ppn');
    expect(sequenceIdForTax(false)).toBe('non-ppn');
  });
});

describe('DEFAULT_SEQUENCE_SEEDS', () => {
  it('starts PPN invoices at 26120001', async () => {
    const result = await allocateInvoiceNumber(DEFAULT_SEQUENCE_SEEDS.ppn, async () => false);
    expect(result.invoiceNumber).toBe('26120001');
  });

  it('starts Non-PPN invoices at 26125001', async () => {
    const result = await allocateInvoiceNumber(
      DEFAULT_SEQUENCE_SEEDS['non-ppn'],
      async () => false,
    );
    expect(result.invoiceNumber).toBe('26125001');
  });
});
