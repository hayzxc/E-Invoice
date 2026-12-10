import { describe, expect, it } from 'vitest';
import {
  CONTAINER_SEAL_GRID_LINE_MAX,
  CONTAINER_SEAL_MAX_LINES,
  containerSealEntries,
  containerSealGrid,
  containerSealLineLimit,
  containerSealIssue,
  joinContainerSealEntries,
  splitContainerSealInput,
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

describe('containerSealEntries / joinContainerSealEntries', () => {
  it('reads one entry per line, without blank lines or surrounding spaces', () => {
    expect(containerSealEntries(' TLLU4037508/0097846 \n\nTCNU2158890, CSGU2254471\n')).toEqual([
      'TLLU4037508/0097846',
      'TCNU2158890, CSGU2254471',
    ]);
    expect(containerSealEntries('')).toEqual([]);
  });

  it('writes the entries back one per line', () => {
    expect(joinContainerSealEntries(['C1', 'C2'])).toBe('C1\nC2');
    expect(joinContainerSealEntries([])).toBe('');
  });
});

describe('splitContainerSealInput', () => {
  it('splits typed or pasted text at new lines, commas, semicolons and tabs', () => {
    expect(splitContainerSealInput('C1, C2;C3\tC4\r\nC5\n\n')).toEqual([
      'C1',
      'C2',
      'C3',
      'C4',
      'C5',
    ]);
  });

  it('keeps spaces inside an entry', () => {
    expect(splitContainerSealInput('TLLU4037508 / 0097846')).toEqual(['TLLU4037508 / 0097846']);
  });
});

describe('containerSealLineLimit', () => {
  it('allows 100 characters up to 5 entries and 30 once they print in columns', () => {
    expect(containerSealLineLimit(5)).toBe(100);
    expect(containerSealLineLimit(6)).toBe(CONTAINER_SEAL_GRID_LINE_MAX);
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
