const MAX_DECIMALS = 3;

const quantityInputFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: MAX_DECIMALS,
});

export function sanitizeQuantityText(raw: string): string {
  const kept = raw.replace(/[^\d.,]/g, '');
  const commaIndex = kept.indexOf(',');
  if (commaIndex === -1) return kept;
  const integerPart = kept.slice(0, commaIndex);
  const fractionPart = kept
    .slice(commaIndex + 1)
    .replace(/,/g, '')
    .replace(/\./g, '')
    .slice(0, MAX_DECIMALS);
  return `${integerPart},${fractionPart}`;
}

export function parseQuantityInput(text: string): number | null {
  const parts = text.trim().split(',');
  if (parts.length > 2) return null;
  const integerDigits = (parts[0] ?? '').replace(/\./g, '');
  const fractionDigits = parts[1] ?? '';
  if (!/^\d*$/.test(integerDigits) || !/^\d*$/.test(fractionDigits)) {
    return null;
  }
  if (integerDigits === '' && fractionDigits === '') return null;
  if (fractionDigits.length > MAX_DECIMALS) return null;
  const value = Number(`${integerDigits || '0'}.${fractionDigits || '0'}`);
  return value > 0 ? value : null;
}

export function formatQuantityInput(value: number): string {
  return quantityInputFormatter.format(value);
}

export function formatQuantityText(value: number): string {
  return String(Number(value.toFixed(MAX_DECIMALS)));
}
