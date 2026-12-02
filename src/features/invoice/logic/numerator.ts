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

const MAX_INVOICE_NUMBER_LENGTH = 20;
const MAX_SKIPPED_NUMBERS = 1000;

// The format deliberately ignores dates: the archive numbering is continuous and never
// resets per month or year.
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
 * Finds the first sequence number whose formatted invoice number is not yet used.
 * Callers must hold the sequence lock so that "first request wins": a later request
 * sees the earlier one's number as taken and advances automatically.
 */
export async function allocateInvoiceNumber(
  state: SequenceState,
  isTaken: (invoiceNumber: string) => Promise<boolean>,
  previewedInvoiceNumber?: string,
): Promise<AllocatedInvoiceNumber> {
  for (let seq = state.nextSeq; seq < state.nextSeq + MAX_SKIPPED_NUMBERS; seq++) {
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
  throw new Error(`No free invoice number within ${MAX_SKIPPED_NUMBERS} of ${state.nextSeq}`);
}
