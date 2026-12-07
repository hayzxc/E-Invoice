import Link from 'next/link';
import { Pencil, Trash2 } from 'lucide-react';
import type { PencatatanRow } from '../logic/pencatatan';

/** "Revisi" link and delete button of one invoice, in the ledger table and the customer recap. */
export function InvoiceRowActions({
  row,
  onDelete,
}: {
  row: PencatatanRow;
  onDelete: (row: PencatatanRow) => void;
}) {
  const editorPath = row.templateType === 'pallets' ? '/pallets' : '/';
  return (
    <div className="inline-flex items-center gap-1">
      <Link
        href={`${editorPath}?editId=${encodeURIComponent(row.id)}`}
        aria-label={`Revisi invoice ${row.invoiceNo}`}
        title="Revisi invoice ini"
        className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:bg-[#e8f4f8] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <Pencil className="h-3 w-3" aria-hidden="true" />
        <span>Revisi</span>
      </Link>
      <button
        type="button"
        onClick={() => onDelete(row)}
        aria-label={`Hapus pencatatan invoice ${row.invoiceNo}`}
        title="Hapus dari pencatatan"
        className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--muted)] transition-colors hover:bg-rose-50 hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--danger)]"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
