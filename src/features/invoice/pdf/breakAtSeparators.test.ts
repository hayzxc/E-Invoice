import { describe, expect, it } from 'vitest';
import { breakAtSeparators } from './breakAtSeparators';

describe('breakAtSeparators', () => {
  it('leaves an entry that fits alone', () => {
    expect(breakAtSeparators('TLLU4037500/0097800', 119, 11)).toBe('TLLU4037500/0097800');
  });

  it('breaks after a separator instead of inside a number', () => {
    expect(breakAtSeparators('WHSU2443494/WHA1859629', 119, 11)).toBe('WHSU2443494/\nWHA1859629');
  });

  it('breaks a long list only after its separators', () => {
    const list = 'TLLU4037508/0097846,TLLU4037509/0097847,TLLU4037510/0097848';
    const pieces = breakAtSeparators(list, 150, 11).split('\n');

    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join('')).toBe(list);
    for (const piece of pieces.slice(0, -1)) {
      expect(piece).toMatch(/[,/;]$/);
    }
  });

  it('never leaves a piece wider than the width, even when the separator comes first', () => {
    const pieces = breakAtSeparators(`,${'0097846'.repeat(9)}`, 150, 11).split('\n');

    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) {
      expect(breakAtSeparators(piece, 150, 11)).toBe(piece);
    }
  });

  it('breaks a run with no separator between characters', () => {
    const pieces = breakAtSeparators('X'.repeat(40), 60, 11).split('\n');

    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join('')).toBe('X'.repeat(40));
  });
});
