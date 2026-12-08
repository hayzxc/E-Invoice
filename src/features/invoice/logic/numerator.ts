export type NumeratorFormatConfig = {
  prefix: string;
  padLength: number;
};

export type SequenceState = NumeratorFormatConfig & { nextSeq: number };

export type AllocatedInvoiceNumber = {
  invoiceNumber: string;
  nextSeq: number;
  numberWasBumped: boolean;
};

export type InvoiceSequenceKind = 'ppn' | 'non-ppn';

export function sequenceIdForTax(ppnEnabled: boolean): InvoiceSequenceKind {
  return ppnEnabled ? 'ppn' : 'non-ppn';
}

// Starting points of the two independent archive sequences; the migration seeds the same values.
// Any seed from an earlier month is lifted to the current month's window on allocation.
export const DEFAULT_SEQUENCE_SEEDS: Record<InvoiceSequenceKind, SequenceState> = {
  ppn: { nextSeq: 26120001, prefix: '', padLength: 8 },
  'non-ppn': { nextSeq: 26125001, prefix: '', padLength: 8 },
};

/**
 * Invoice numbers are YYMM followed by a four-digit running number that restarts every month:
 * PPN uses 0001–4999, and Non-PPN uses 5001–5999 so that its first running digit is always the
 * 5 marker, e.g. 26120001 and 26125001 in December 2026.
 */
const RUNNING_NUMBER_RANGES: Record<InvoiceSequenceKind, { first: number; last: number }> = {
  ppn: { first: 1, last: 4999 },
  'non-ppn': { first: 5001, last: 5999 },
};
const RUNNING_NUMBER_SPAN = 10_000;
// Admins work in WIB (UTC+7, no daylight saving).
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export type SequenceWindow = { firstSeq: number; lastSeq: number };

/** YYMM of the WIB calendar month containing `now`, e.g. 2612 for December 2026. */
export function invoicePeriodCode(now: Date): number {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  return (wib.getUTCFullYear() % 100) * 100 + wib.getUTCMonth() + 1;
}

/** The sequence numbers a tax mode may use in the month containing `now`. */
export function sequenceWindow(kind: InvoiceSequenceKind, now: Date): SequenceWindow {
  const base = invoicePeriodCode(now) * RUNNING_NUMBER_SPAN;
  const range = RUNNING_NUMBER_RANGES[kind];
  return { firstSeq: base + range.first, lastSeq: base + range.last };
}

const MAX_INVOICE_NUMBER_LENGTH = 20;
const MAX_SKIPPED_NUMBERS = 1000;

// The month lives inside the sequence number itself (see sequenceWindow), so formatting only pads.
export function formatContinuousInvoiceNumber(seq: number, config: NumeratorFormatConfig): string {
  if (!Number.isSafeInteger(seq) || seq < 1) {
    throw new RangeError(`Invalid invoice sequence: ${seq}`);
  }
  const formatted = `${config.prefix}${String(seq).padStart(config.padLength, '0')}`;
  if (formatted.length > MAX_INVOICE_NUMBER_LENGTH) {
    throw new RangeError(`Invoice number exceeds ${MAX_INVOICE_NUMBER_LENGTH} characters`);
  }
  return formatted;
}

/**
 * Finds the first sequence number inside `window` whose formatted invoice number is not yet used.
 * A stored sequence from an earlier month starts again at the window's first number.
 * Callers must hold the sequence lock so that "first request wins": a later request
 * sees the earlier one's number as taken and advances automatically.
 */
export async function allocateInvoiceNumber(
  state: SequenceState,
  window: SequenceWindow,
  isTaken: (invoiceNumber: string) => Promise<boolean>,
  previewedInvoiceNumber?: string,
): Promise<AllocatedInvoiceNumber> {
  const start = Math.max(state.nextSeq, window.firstSeq);
  const end = Math.min(window.lastSeq, start + MAX_SKIPPED_NUMBERS - 1);
  for (let seq = start; seq <= end; seq++) {
    const invoiceNumber = formatContinuousInvoiceNumber(seq, state);
    if (!(await isTaken(invoiceNumber))) {
      return {
        invoiceNumber,
        nextSeq: seq + 1,
        numberWasBumped:
          Boolean(previewedInvoiceNumber) && previewedInvoiceNumber !== invoiceNumber,
      };
    }
  }
  throw new Error(
    `No free invoice number from ${start} up to ${end} (window ends at ${window.lastSeq})`,
  );
}
