/** Placeholder rows while the first page of a ledger table loads. */
export function TableSkeleton({ colCount }: { colCount: number }) {
  return (
    <>
      {Array.from({ length: 5 }).map((_, idx) => (
        <tr key={idx} className="animate-pulse">
          {Array.from({ length: colCount }).map((__, cellIdx) => (
            <td key={cellIdx} className="border-b border-[var(--border)] px-3 py-2.5">
              <div className="h-3.5 rounded bg-slate-200/70" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
