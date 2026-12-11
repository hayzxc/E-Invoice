'use client';

import { Stamp } from 'lucide-react';

/** Switches the printed letterhead (kop surat) and stamp (stempel) on the invoice PDF. */
export function LetterheadStampToggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex justify-end">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onChange(!enabled)}
        className={`group inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-2.5 rounded-[6px] border bg-[var(--surface)] px-3 text-[13px] font-medium transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
          enabled
            ? 'border-[var(--accent)] text-[var(--accent)]'
            : 'border-[var(--border)] text-[var(--text)]'
        }`}
      >
        <Stamp className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Kop &amp; stempel</span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
            enabled ? 'bg-[var(--accent)]' : 'bg-[var(--border)] group-hover:bg-[var(--accent)]/40'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform duration-150 ${
              enabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
            }`}
          />
        </span>
      </button>
    </div>
  );
}
