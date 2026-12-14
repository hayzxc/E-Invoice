import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

/** One full-width body row, as tall as the empty state, so switching between them does not jump. */
function StatusRow({ colCount, children }: { colCount: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colCount} className="px-4 py-14 text-center">
        {children}
      </td>
    </tr>
  );
}

/** A centered spinner while a ledger table has nothing on screen yet. */
export function TableLoadingRow({ colCount, label }: { colCount: number; label: string }) {
  return (
    <StatusRow colCount={colCount}>
      <div role="status" className="flex flex-col items-center gap-2">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" aria-hidden="true" />
        <span className="text-[13px] text-[var(--muted)]">{label}</span>
      </div>
    </StatusRow>
  );
}

/** A failed load with nothing to show: the reason and a way to try again. */
export function TableErrorRow({
  colCount,
  message,
  onRetry,
}: {
  colCount: number;
  message: string;
  onRetry: () => void;
}) {
  return (
    <StatusRow colCount={colCount}>
      <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-2">
        <AlertCircle className="h-8 w-8 text-[var(--danger)]/70" aria-hidden="true" />
        <p className="text-[14px] font-medium text-[var(--text)]">Data gagal dimuat</p>
        <p className="text-[12px] text-[var(--muted)]">{message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
          <span>Coba Lagi</span>
        </button>
      </div>
    </StatusRow>
  );
}
