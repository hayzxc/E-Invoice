/** Cell formatters shared by the Pencatatan ledger table and the customer recap. */

export function formatMoneyCell(amount: number): string {
  if (amount === 0) return '—';
  const abs = Math.abs(Math.round(amount));
  const text = abs.toLocaleString('id-ID');
  return amount < 0 ? `-${text}` : text;
}

export function formatRupiahFull(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const prefix = amount < 0 ? '-Rp ' : 'Rp ';
  return `${prefix}${abs.toLocaleString('id-ID')}`;
}

export function formatDateCell(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
