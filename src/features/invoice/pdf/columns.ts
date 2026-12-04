export type ColumnLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L';

const COLUMN_ORDER: readonly ColumnLetter[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
];

export const COLUMN_WIDTH_PERCENT: Record<ColumnLetter, number> = {
  A: 8.43,
  B: 8.43,
  C: 6.9,
  D: 1.4,
  E: 16.9,
  F: 3.5,
  G: 2.6,
  H: 5.0,
  I: 12.9,
  J: 6.1,
  K: 9.4,
  L: 18.3,
};

export function spanWidthPercent(from: ColumnLetter, to: ColumnLetter = from): string {
  return `${spanWidthNumber(from, to).toFixed(2)}%`;
}

export function spanWidthNumber(from: ColumnLetter, to: ColumnLetter = from): number {
  const startIdx = COLUMN_ORDER.indexOf(from);
  const endIdx = COLUMN_ORDER.indexOf(to);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Invalid column span: ${from}..${to}`);
  }
  let total = 0;
  for (let i = startIdx; i <= endIdx; i += 1) {
    const col = COLUMN_ORDER[i];
    if (col) {
      total += COLUMN_WIDTH_PERCENT[col];
    }
  }
  return total;
}
