/**
 * Container / seal numbers: one entry per line. Up to 5 entries print as typed, one line under
 * another across the full value width. More entries print as a grid: 5 rows down, then the next
 * column to the side, 3 columns to a block; a full block continues with a new block below.
 */

export const CONTAINER_SEAL_ROWS_PER_COLUMN = 5;
export const CONTAINER_SEAL_COLUMNS = 3;
export const CONTAINER_SEAL_MAX_LINES = 60;
/** Line limit while the entries print one under another across the full width. */
export const CONTAINER_SEAL_WIDE_LINE_MAX = 100;
/** Line limit once the entries print in columns, a third of the width each. */
export const CONTAINER_SEAL_GRID_LINE_MAX = 30;

function rawLines(text: string): string[] {
  return text === '' ? [] : text.split(/\r?\n/);
}

/** The entries, without blank lines or surrounding spaces. */
export function containerSealEntries(text: string): string[] {
  return rawLines(text)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** The stored text for a list of entries: one entry per line. */
export function joinContainerSealEntries(entries: string[]): string {
  return entries.join('\n');
}

/**
 * Entries typed or pasted into the container input: new lines, commas, semicolons and tabs (a
 * column copied from a spreadsheet) separate them. Spaces do not, as an entry such as
 * "TLLU4037508 / 0097846" may hold them.
 */
export function splitContainerSealInput(raw: string): string[] {
  return raw
    .split(/[\r\n,;\t]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** Longest allowed entry for a list of `entryCount` entries (see containerSealIssue). */
export function containerSealLineLimit(entryCount: number): number {
  return entryCount > CONTAINER_SEAL_ROWS_PER_COLUMN
    ? CONTAINER_SEAL_GRID_LINE_MAX
    : CONTAINER_SEAL_WIDE_LINE_MAX;
}

/**
 * The grid for more than 5 entries: blocks, each a list of up to 5 rows of exactly 3 cells ('' for
 * an empty cell). Null when the entries print as plain lines instead.
 */
export function containerSealGrid(text: string): string[][][] | null {
  const entries = containerSealEntries(text);
  if (entries.length <= CONTAINER_SEAL_ROWS_PER_COLUMN) {
    return null;
  }
  const perBlock = CONTAINER_SEAL_ROWS_PER_COLUMN * CONTAINER_SEAL_COLUMNS;
  const blocks: string[][][] = [];
  for (let start = 0; start < entries.length; start += perBlock) {
    const blockEntries = entries.slice(start, start + perBlock);
    const rowCount = Math.min(CONTAINER_SEAL_ROWS_PER_COLUMN, blockEntries.length);
    blocks.push(
      Array.from({ length: rowCount }, (_, row) =>
        Array.from(
          { length: CONTAINER_SEAL_COLUMNS },
          (_, column) => blockEntries[column * CONTAINER_SEAL_ROWS_PER_COLUMN + row] ?? '',
        ),
      ),
    );
  }
  return blocks;
}

/** The validation message for the container / seal text, or null when it is valid. */
export function containerSealIssue(text: string): string | null {
  const lines = rawLines(text);
  if (lines.length > CONTAINER_SEAL_MAX_LINES) {
    return `Container / seal maksimal ${CONTAINER_SEAL_MAX_LINES} baris`;
  }
  const entries = containerSealEntries(text);
  if (entries.length > CONTAINER_SEAL_ROWS_PER_COLUMN) {
    return entries.some((entry) => entry.length > CONTAINER_SEAL_GRID_LINE_MAX)
      ? `Lebih dari ${CONTAINER_SEAL_ROWS_PER_COLUMN} baris dicetak ${CONTAINER_SEAL_COLUMNS} kolom: tiap baris container / seal maksimal ${CONTAINER_SEAL_GRID_LINE_MAX} karakter`
      : null;
  }
  return lines.some((line) => line.length > CONTAINER_SEAL_WIDE_LINE_MAX)
    ? `Tiap baris container / seal maksimal ${CONTAINER_SEAL_WIDE_LINE_MAX} karakter`
    : null;
}
