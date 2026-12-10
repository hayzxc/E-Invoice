import { DEFAULT_PPH_RATE_BPS } from '../constants';
import { lineAmount, roundedPercentOf } from './money';
import type { InvoiceDraft, InvoiceTotals } from '../types';

export function computeTotals(
  draft: Pick<InvoiceDraft, 'lines' | 'ppnEnabled' | 'ppnRateBps'> &
    Partial<Pick<InvoiceDraft, 'pphEnabled' | 'pphRateBps'>>,
): InvoiceTotals {
  const lineAmounts: Record<string, number> = {};
  let taxableSubtotal = 0;
  let nonTaxableSubtotal = 0;

  for (const line of draft.lines) {
    const amount = lineAmount(line.quantity, line.unitPrice, line.showQty);
    lineAmounts[line.id] = amount;

    if (!draft.ppnEnabled || line.taxable) {
      taxableSubtotal += amount;
    } else {
      nonTaxableSubtotal += amount;
    }
  }

  const pphEnabled = Boolean(draft.pphEnabled);
  const pphRateBps = draft.pphRateBps ?? DEFAULT_PPH_RATE_BPS;

  if (!draft.ppnEnabled) {
    const pphAmount = pphEnabled ? roundedPercentOf(taxableSubtotal, pphRateBps) : 0;
    return {
      lineAmounts,
      taxableSubtotal: 0,
      nonTaxableSubtotal: taxableSubtotal,
      ppnAmount: 0,
      pphAmount,
      grandTotal: taxableSubtotal - pphAmount,
      hasTaxableBase: false,
    };
  }

  const hasTaxableBase = draft.lines.some((line) => line.taxable) && taxableSubtotal !== 0;
  const ppnAmount = hasTaxableBase ? roundedPercentOf(taxableSubtotal, draft.ppnRateBps) : 0;
  // Non-taxable lines print below the PPh and PPN rows, so neither tax is computed on them.
  const pphAmount = pphEnabled ? roundedPercentOf(taxableSubtotal, pphRateBps) : 0;
  const grandTotal = taxableSubtotal + nonTaxableSubtotal - pphAmount + ppnAmount;

  return {
    lineAmounts,
    taxableSubtotal,
    nonTaxableSubtotal,
    ppnAmount,
    pphAmount,
    grandTotal,
    hasTaxableBase,
  };
}
