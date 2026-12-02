import { describe, expect, it } from 'vitest';
import { formatAccountingNumber, formatRupiah } from './formatRupiah';

describe('formatRupiah', () => {
  it('formats positive and negative integers in id-ID style', () => {
    expect(formatRupiah(950_000)).toBe('Rp 950.000');
    expect(formatRupiah(5_988_850)).toBe('Rp 5.988.850');
    expect(formatRupiah(13_641_124)).toBe('Rp 13.641.124');
    expect(formatAccountingNumber(1_302_274)).toBe('1.302.274');
    expect(formatAccountingNumber(-100_000)).toBe('-100.000');
  });
});
