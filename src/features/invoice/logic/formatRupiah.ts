const idNumberFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

export function formatAccountingNumber(amount: number): string {
  if (amount < 0) {
    return `-${idNumberFormatter.format(Math.abs(amount))}`;
  }
  return idNumberFormatter.format(amount);
}

export function formatAccountingParentheses(amount: number): string {
  if (amount < 0) {
    return `(${idNumberFormatter.format(Math.abs(amount))})`;
  }
  return idNumberFormatter.format(amount);
}

export function formatRupiah(amount: number): string {
  return `Rp ${formatAccountingNumber(amount)}`;
}
