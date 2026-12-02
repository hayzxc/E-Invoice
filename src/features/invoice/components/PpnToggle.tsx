'use client';

import { formatPpnRateLabel } from '../logic/codes';

export function PpnToggle({
  enabled,
  rateBps,
  onChange,
}: {
  enabled: boolean;
  rateBps: number;
  onChange: (next: boolean) => void;
}) {
  const rateLabel = formatPpnRateLabel(rateBps);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onChange(!enabled)}
        className="inline-flex min-h-10 items-center gap-2.5 rounded-[6px] px-2.5 py-1 text-[13px] font-medium text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <span>Tambahkan {rateLabel}</span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 ${
            enabled ? 'bg-[var(--accent)]' : 'bg-[var(--border)]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ${
              enabled ? 'translate-x-[22px]' : 'translate-x-[4px]'
            }`}
          />
        </span>
      </button>
    </div>
  );
}
