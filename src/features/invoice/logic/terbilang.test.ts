import { describe, expect, it } from 'vitest';
import { terbilangRupiah } from './terbilang';

describe('terbilangRupiah (Section 10.2)', () => {
  const cases: Array<[number, string]> = [
    [0, 'nol rupiah'],
    [1, 'satu rupiah'],
    [10, 'sepuluh rupiah'],
    [11, 'sebelas rupiah'],
    [12, 'duabelas rupiah'],
    [15, 'limabelas rupiah'],
    [19, 'sembilanbelas rupiah'],
    [20, 'dua puluh rupiah'],
    [21, 'dua puluh satu rupiah'],
    [100, 'seratus rupiah'],
    [111, 'seratus sebelas rupiah'],
    [1_000, 'seribu rupiah'],
    [1_100, 'seribu seratus rupiah'],
    [2_000, 'dua ribu rupiah'],
    [11_000, 'sebelas ribu rupiah'],
    [100_000, 'seratus ribu rupiah'],
    [950_000, 'sembilan ratus lima puluh ribu rupiah'],
    [1_000_000, 'satu juta rupiah'],
    [1_001_000, 'satu juta seribu rupiah'],
    [1_000_000_000, 'satu milyar rupiah'],
    [13_641_124, 'tigabelas juta enam ratus empat puluh satu ribu seratus dua puluh empat rupiah'],
    [-500, 'minus lima ratus rupiah'],
  ];

  it.each(cases)('formats %i as "%s"', (input, expected) => {
    expect(terbilangRupiah(input)).toBe(expected);
  });

  it('throws for non-integer or out-of-range numbers', () => {
    expect(() => terbilangRupiah(12.5)).toThrow();
    expect(() => terbilangRupiah(1_000_000_000_000_000)).toThrow();
  });
});
