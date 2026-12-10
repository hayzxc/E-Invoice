'use client';

import { FolderInput } from 'lucide-react';

/** Offers once per account and browser to move the fee packages kept in this browser. */
export function LocalFeeTemplatesOffer({
  count,
  busy,
  onImport,
  onSkip,
}: {
  count: number;
  busy: boolean;
  onImport: () => void;
  onSkip: () => void;
}) {
  return (
    <div
      role="region"
      aria-label="Paket rincian biaya di browser ini"
      className="flex flex-wrap items-center gap-3 rounded-[6px] border border-[var(--accent)]/40 bg-[var(--accent)]/5 px-3 py-2.5"
    >
      <FolderInput className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
      <p className="min-w-[220px] flex-1 text-[13px] text-[var(--text)]">
        Ada <strong>{count} paket rincian biaya</strong> tersimpan di browser ini. Paket kini
        disimpan per akun. Impor ke akun Anda?
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onSkip}
          disabled={busy}
          className="min-h-8 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
        >
          Lewati
        </button>
        <button
          type="button"
          onClick={onImport}
          disabled={busy}
          className="min-h-8 rounded-[6px] bg-[var(--accent)] px-3 text-[12px] font-medium text-white hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
        >
          {busy ? 'Mengimpor…' : 'Impor'}
        </button>
      </div>
    </div>
  );
}
