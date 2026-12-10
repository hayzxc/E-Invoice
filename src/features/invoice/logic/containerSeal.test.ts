import { describe, expect, it } from 'vitest';
import {
  CONTAINER_SEAL_GRID_LINE_MAX,
  CONTAINER_SEAL_MAX_LINES,
  containerSealGrid,
  containerSealIssue,
} from './containerSeal';

const entries = (count: number) => Array.from({ length: count }, (_, i) => `C${i + 1}`);

describe('containerSealGrid', () => {
  it('stays a single column up to 5 lines', () => {
    expect(containerSealGrid(entries(5).join('\n'))).toBeNull();
    expect(containerSealGrid('')).toBeNull();
  });

  it('fills 5 rows down, then the next column to the side', () => {
    expect(containerSealGrid(entries(7).join('\n'))).toEqual([
      [
        ['C1', 'C6', ''],
        ['C2', 'C7', ''],
        ['C3', '', ''],
        ['C4', '', ''],
        ['C5', '', ''],
      ],
    ]);
  });

  it('starts a new block of 5 rows below after 3 full columns', () => {
    const blocks = containerSealGrid(entries(17).join('\n'));

    expect(blocks).toHaveLength(2);
    expect(blocks?.[0]?.[0]).toEqual(['C1', 'C6', 'C11']);
    expect(blocks?.[0]?.[4]).toEqual(['C5', 'C10', 'C15']);
    expect(blocks?.[1]).toEqual([
      ['C16', '', ''],
      ['C17', '', ''],
    ]);
  });

  it('ignores blank lines and surrounding spaces', () => {
    const blocks = containerSealGrid(` C1 \n\nC2\nC3\n\nC4\nC5\nC6\n`);

    expect(blocks?.[0]?.[0]).toEqual(['C1', 'C6', '']);
  });
});

describe('containerSealIssue', () => {
  it('keeps the 100-character lines of 5 lines or fewer', () => {
    expect(containerSealIssue(['A'.repeat(100), 'B', 'C', 'D', 'E'].join('\n'))).toBeNull();
    expect(containerSealIssue('A'.repeat(101))).toMatch(/100 karakter/);
  });

  it('limits every line to 30 characters once it prints in columns', () => {
    const lines = entries(6).map((e, i) =>
      i === 0 ? 'X'.repeat(CONTAINER_SEAL_GRID_LINE_MAX) : e,
    );
    expect(containerSealIssue(lines.join('\n'))).toBeNull();

    lines[3] = 'Y'.repeat(CONTAINER_SEAL_GRID_LINE_MAX + 1);
    expect(containerSealIssue(lines.join('\n'))).toMatch(/30 karakter/);
  });

  it('allows up to 60 lines', () => {
    expect(containerSealIssue(entries(CONTAINER_SEAL_MAX_LINES).join('\n'))).toBeNull();
    expect(containerSealIssue(entries(CONTAINER_SEAL_MAX_LINES + 1).join('\n'))).toMatch(
      /60 baris/,
    );
  });
});
