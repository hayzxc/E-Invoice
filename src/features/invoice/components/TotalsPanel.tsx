'use client';

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { DEFAULT_PPH_RATE_BPS } from '../constants';
import { formatPphRateLabel, formatPpnRateLabel } from '../logic/codes';
import { formatAccountingParentheses, formatRupiah } from '../logic/formatRupiah';
import { terbilangRupiah } from '../logic/terbilang';
import { computeTotals } from '../logic/totals';
import type { InvoiceDraft } from '../types';

export function TotalsPanel({
  draft,
  footer,
}: {
  draft: Pick<InvoiceDraft, 'lines' | 'ppnEnabled' | 'ppnRateBps'> &
    Partial<Pick<InvoiceDraft, 'pphEnabled' | 'pphRateBps'>>;
  footer?: React.ReactNode;
}) {
  const totals = computeTotals(draft);
  const ppnLabel = formatPpnRateLabel(draft.ppnRateBps);
  const pphLabel = formatPphRateLabel(draft.pphRateBps ?? DEFAULT_PPH_RATE_BPS);

  let sayText = '';
  try {
    sayText = terbilangRupiah(totals.grandTotal);
  } catch {
    sayText = 'Total di luar batas terbilang';
  }

  const [announcedTotal, setAnnouncedTotal] = useState(totals.grandTotal);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAnnouncedTotal(totals.grandTotal);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [totals.grandTotal]);

  const pphRow =
    draft.pphEnabled && totals.pphAmount !== 0 ? (
      <div className="flex items-center justify-between text-[var(--muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span>{pphLabel}</span>
          <Lock className="h-3 w-3" aria-hidden="true" />
          <span className="text-[11px]">(Potongan)</span>
        </span>
        <span className="tabular-nums">Rp {formatAccountingParentheses(-totals.pphAmount)}</span>
      </div>
    ) : null;

  return (
    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_-4px_18px_-6px_rgba(15,23,42,0.1)]">
      <div className="space-y-1.5 text-[13px]">
        {draft.ppnEnabled ? (
          <>
            <div className="flex items-center justify-between text-[var(--muted)]">
              <span>Subtotal kena PPN</span>
              <span className="tabular-nums">{formatRupiah(totals.taxableSubtotal)}</span>
            </div>

            {totals.nonTaxableSubtotal !== 0 ? (
              <div className="flex items-center justify-between text-[var(--muted)]">
                <span>Tidak kena PPN</span>
                <span className="tabular-nums">{formatRupiah(totals.nonTaxableSubtotal)}</span>
              </div>
            ) : null}

            {pphRow}

            {totals.hasTaxableBase ? (
              <div className="flex items-center justify-between text-[var(--muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span>{ppnLabel}</span>
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span className="text-[11px]">(Otomatis)</span>
                </span>
                <span className="tabular-nums">{formatRupiah(totals.ppnAmount)}</span>
              </div>
            ) : (
              <div className="rounded-[6px] bg-[var(--warn-bg)] px-2.5 py-1.5 text-[12px] text-[var(--warn-text)]">
                Tidak ada baris kena PPN, PPN tidak ditambahkan.
              </div>
            )}
          </>
        ) : (
          pphRow
        )}

        <div className="flex items-center justify-between border-t border-[var(--border)] pt-2 text-[15px] font-semibold text-[var(--text)]">
          <span>DUE TO US</span>
          <span className="tabular-nums">{formatRupiah(totals.grandTotal)}</span>
        </div>

        <p className="text-[12px] text-[var(--muted)]">
          <span className="font-medium text-[var(--text)]">Say:</span> {sayText}
        </p>

        <span className="sr-only" aria-live="polite">
          Total invoice {formatRupiah(announcedTotal)}
        </span>
      </div>

      {footer ? <div className="mt-3 border-t border-[var(--border)] pt-3">{footer}</div> : null}
    </div>
  );
}
