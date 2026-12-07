import { describe, expect, it } from 'vitest';
import { formatDateCell, formatMoneyCell, formatRupiahFull } from './ledgerFormat';

describe('ledger cell formatters', () => {
  it('formats money cells with a dash for zero and a sign for negatives', () => {
    expect(formatMoneyCell(0)).toBe('—');
    expect(formatMoneyCell(2_398_000)).toBe('2.398.000');
    expect(formatMoneyCell(-44_000.4)).toBe('-44.000');
  });

  it('formats full rupiah amounts, rounding to whole rupiah', () => {
    expect(formatRupiahFull(0)).toBe('Rp 0');
    expect(formatRupiahFull(1_090_000.6)).toBe('Rp 1.090.001');
    expect(formatRupiahFull(-500)).toBe('-Rp 500');
  });

  it('formats ISO dates as dd/mm/yyyy and leaves other text alone', () => {
    expect(formatDateCell('2026-12-07')).toBe('07/12/2026');
    expect(formatDateCell('')).toBe('—');
    expect(formatDateCell('7 Des')).toBe('7 Des');
  });
});
