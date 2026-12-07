/**
 * Column layout of the Pencatatan report PDF.
 *
 * Every column is printed on one LEGAL landscape page width. A month can carry dozens of distinct
 * fee descriptions, so fixed widths either waste space or let text spill over its neighbours.
 * Instead the layout measures what each column has to hold (its widest number, its longest word)
 * in units of the font size, then picks the largest font size, up to MAX_FONT_SIZE, at which all
 * columns fit next to each other. Width left over at the maximum font size is shared out.
 */

import {
  computePencatatanTotals,
  type PencatatanRow,
  type PencatatanTotals,
} from '../logic/pencatatan';

// LEGAL landscape (14 in x 8.5 in) = 1008 pt wide; page paddingHorizontal = PAGE_MARGIN_X_PT each side.
// Table outer borderLeftWidth = 0.75 pt.
export const PAGE_MARGIN_X_PT = 10;
export const PAGE_INNER_WIDTH_PT = 1008 - 2 * PAGE_MARGIN_X_PT - 0.75;

export const MAX_FONT_SIZE = 6;

/** Horizontal cell padding on each side, as a fraction of the font size. */
export const CELL_PADDING_EM = 0.15;
/** Cell border plus slack for the layout engine rounding widths, in points. */
const CELL_EXTRA_PT = 1.5;
/** Extra room on every measurement, as font metrics are summed glyph by glyph. */
const SAFETY = 1.06;
/** A header word wider than this (and wider than the column's content) is broken over lines. */
const HEADER_WORD_CAP_EM = 4.2;

export function fmtNum(n: number): string {
  if (n === 0) return '-';
  const abs = Math.abs(Math.round(n));
  const formatted = abs.toLocaleString('id-ID');
  return n < 0 ? `-${formatted}` : formatted;
}

export function fmtDateShort(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '-';
  const [y = '', m = '', d = ''] = iso.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

export function formatKet(value: string): string {
  return value.trim().replace(/\s*,\s*/g, ', ') || '-';
}

// Carlito advance widths in em (from the font files in public/fonts).
const UPPER = {
  regular: [
    579, 544, 533, 615, 488, 459, 631, 623, 252, 319, 520, 420, 855, 646, 662, 517, 673, 543, 459,
    487, 642, 567, 890, 519, 487, 468,
  ],
  bold: [
    606, 561, 529, 630, 488, 459, 637, 631, 267, 331, 547, 423, 874, 659, 676, 532, 686, 563, 473,
    495, 653, 591, 906, 551, 520, 478,
  ],
};
const LOWER = {
  regular: [
    479, 525, 423, 525, 498, 305, 471, 525, 229, 239, 455, 229, 799, 525, 527, 525, 525, 349, 391,
    335, 525, 452, 715, 433, 453, 395,
  ],
  bold: [
    494, 537, 418, 537, 503, 316, 474, 537, 246, 255, 480, 246, 813, 537, 538, 537, 537, 355, 399,
    347, 537, 473, 745, 459, 474, 397,
  ],
};
const PUNCT: Record<string, number> = {
  ' ': 226,
  ',': 254,
  '.': 260,
  '-': 306,
  '/': 410,
  "'": 230,
  '(': 310,
  ')': 310,
  '&': 700,
  ':': 272,
};

/** Width of a single line of text, in em. */
export function textEm(text: string, bold = false): number {
  const weight = bold ? 'bold' : 'regular';
  let units = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) units += 507;
    else if (code >= 65 && code <= 90) units += UPPER[weight][code - 65] ?? 600;
    else if (code >= 97 && code <= 122) units += LOWER[weight][code - 97] ?? 500;
    else if (ch === '​') units += 0;
    else units += PUNCT[ch] ?? 560;
  }
  return (units / 1000) * SAFETY;
}

/** Width of the widest word, in em; text wraps at spaces. */
function longestWordEm(text: string, bold = false): number {
  return Math.max(0, ...text.split(/\s+/).map((word) => textEm(word, bold)));
}

const maxOf = (values: number[]) => Math.max(0, ...values);

export type ValueColumn =
  { kind: 'fee'; label: string } | { kind: 'ppn' } | { kind: 'pph' } | { kind: 'total' };

export const DETAIL_KEYS = [
  'wo',
  'cert',
  'tglPel',
  'invNo',
  'invDate',
  'cust',
  'shipper',
  'dest',
  'ket',
  'c20',
  'c40',
  'lcl',
  'noCont',
] as const;
export type DetailKey = (typeof DETAIL_KEYS)[number];

export const DETAIL_HEADERS: Record<DetailKey, string> = {
  wo: 'WO',
  cert: 'NO SERTIFIKAT',
  tglPel: 'TGL PELAKSANAAN',
  invNo: 'NO',
  invDate: 'TANGGAL',
  cust: 'CUSTOMER',
  shipper: 'SHIPPER',
  dest: 'DESTINATION',
  ket: 'KET',
  c20: "20'",
  c40: "40'",
  lcl: 'LCL',
  noCont: 'NO. CONTAINER',
};

export function valueHeaderLabel(column: ValueColumn): string {
  switch (column.kind) {
    case 'fee':
      return column.label.toUpperCase();
    case 'ppn':
      return 'PPN';
    case 'pph':
      return 'PPH';
    case 'total':
      return 'TAGIHAN';
  }
}

export function rowValue(row: PencatatanRow, column: ValueColumn): string {
  switch (column.kind) {
    case 'fee':
      return fmtNum(row.fees[column.label] ?? 0);
    case 'ppn':
      return fmtNum(row.ppnAmount);
    case 'pph':
      return row.pphAmount !== 0 ? fmtNum(-row.pphAmount) : '-';
    case 'total':
      return fmtNum(row.grandTotal);
  }
}

export function totalValue(totals: PencatatanTotals, column: ValueColumn): string {
  switch (column.kind) {
    case 'fee':
      return fmtNum(totals.fees[column.label] ?? 0);
    case 'ppn':
      return fmtNum(totals.ppnAmount);
    case 'pph':
      return totals.pphAmount !== 0 ? fmtNum(-totals.pphAmount) : '-';
    case 'total':
      return fmtNum(totals.grandTotal);
  }
}

export type PencatatanLayout = {
  fontSize: number;
  detail: Record<DetailKey, number>;
  values: Array<{ column: ValueColumn; width: number }>;
  /** Sum of every column width, in points. */
  tableWidth: number;
};

/**
 * Content width a column needs, in em, given its header and the longest content it holds.
 * A header word wider than `headerCapEm` (and the content) is broken over lines instead.
 */
function columnEm(header: string, contentEm: number, headerCapEm = Infinity): number {
  const headerEm = longestWordEm(header, true);
  return Math.max(contentEm, Math.min(headerEm, Math.max(contentEm, headerCapEm)));
}

/** Text that wraps over a few lines: wide enough for its longest word, at most `maxEm`. */
function wrappingEm(texts: string[], lines: number, maxEm: number): number {
  const longest = maxOf(texts.map((t) => textEm(t)));
  const word = maxOf(texts.map((t) => longestWordEm(t)));
  // A word wider than maxEm is broken by fitWords when the cell is printed.
  return Math.min(Math.max(longest / lines, word), maxEm);
}

/** "REVISI" badge under a revised invoice number: bold, 80% size, padded. */
const REVISI_BADGE_EM = textEm('REVISI', true) * 0.8 + 1;

export function planPencatatanLayout(input: {
  rows: readonly PencatatanRow[];
  feeColumns: readonly string[];
  showPpnCol: boolean;
  showPphCol: boolean;
}): PencatatanLayout {
  const rows = [...input.rows];
  const totals = computePencatatanTotals(rows, [...input.feeColumns]);
  const values: ValueColumn[] = [
    ...input.feeColumns.map((label): ValueColumn => ({ kind: 'fee', label })),
    ...(input.showPpnCol ? [{ kind: 'ppn' } as const] : []),
    ...(input.showPphCol ? [{ kind: 'pph' } as const] : []),
    { kind: 'total' },
  ];

  const col = (rowTexts: (row: PencatatanRow) => string) => rows.map(rowTexts);
  const containerCountEm = maxOf(
    [totals.count20, totals.count40, totals.countLcl].map((n) => textEm(String(n), true)),
  );

  const detailEm: Record<DetailKey, number> = {
    wo: maxOf(col((r) => r.wo || '-').map((t) => longestWordEm(t))),
    cert: maxOf(col((r) => r.noSertifikat || '-').map((t) => longestWordEm(t))),
    tglPel: maxOf(col((r) => fmtDateShort(r.tanggalPelaksanaan)).map((t) => textEm(t))),
    invNo: Math.max(
      maxOf(col((r) => r.invoiceNo).map((t) => longestWordEm(t))),
      rows.some((r) => r.isRevised) ? REVISI_BADGE_EM : 0,
    ),
    invDate: maxOf(col((r) => fmtDateShort(r.invoiceDate)).map((t) => textEm(t))),
    // Names and destinations wrap onto about three lines: narrower columns, a larger font.
    cust: wrappingEm(
      col((r) => r.customer || '-'),
      3,
      9,
    ),
    shipper: wrappingEm(
      col((r) => r.shipper || '-'),
      3,
      9,
    ),
    dest: wrappingEm(
      col((r) => r.destination || '-'),
      3,
      7,
    ),
    ket: wrappingEm(
      col((r) => formatKet(r.ket)),
      2,
      7,
    ),
    c20: containerCountEm,
    c40: containerCountEm,
    lcl: containerCountEm,
    noCont: maxOf(col((r) => r.noContainer || '-').map((t) => longestWordEm(t))),
  };

  const detailNeed = Object.fromEntries(
    DETAIL_KEYS.map((key) => [key, columnEm(DETAIL_HEADERS[key], detailEm[key])]),
  ) as Record<DetailKey, number>;

  const valueNeed = values.map((column) => {
    const contentEm = Math.max(
      maxOf(rows.map((r) => textEm(rowValue(r, column), column.kind === 'total'))),
      textEm(totalValue(totals, column), true),
    );
    // Fee names are long and many: break their header words rather than widen every column.
    return columnEm(valueHeaderLabel(column), contentEm, HEADER_WORD_CAP_EM);
  });

  // A column is (em + 2 * padding) * fontSize + border wide.
  const ems = [...Object.values(detailNeed), ...valueNeed].map((em) => em + 2 * CELL_PADDING_EM);
  const totalEm = ems.reduce((sum, em) => sum + em, 0);
  const borders = ems.length * CELL_EXTRA_PT;
  const fontSize = Math.min(MAX_FONT_SIZE, (PAGE_INNER_WIDTH_PT - borders) / totalEm);
  // At the maximum font size there is width to spare: share it out by column size.
  const stretch = (PAGE_INNER_WIDTH_PT - borders) / (totalEm * fontSize);
  const widthOf = (em: number) => (em + 2 * CELL_PADDING_EM) * fontSize * stretch + CELL_EXTRA_PT;

  const detail = Object.fromEntries(
    DETAIL_KEYS.map((key) => [key, widthOf(detailNeed[key])]),
  ) as Record<DetailKey, number>;
  const valueWidths = values.map((column, i) => ({ column, width: widthOf(valueNeed[i] ?? 0) }));
  const tableWidth =
    Object.values(detail).reduce((sum, w) => sum + w, 0) +
    valueWidths.reduce((sum, v) => sum + v.width, 0);

  return { fontSize, detail, values: valueWidths, tableWidth };
}

/**
 * Breaks every word of `text` that is wider than the cell over several lines. Carlito's
 * hyphenation is switched off (fonts.ts) and react-pdf does not break at zero-width spaces, so
 * an unbroken word would otherwise be cut off at the cell edge. Words that fit are left for
 * react-pdf to wrap at spaces.
 */
export function fitWords(text: string, cellWidth: number, fontSize: number, bold = false): string {
  if (!text) return text;
  const availableEm = (cellWidth - CELL_EXTRA_PT) / fontSize - 2 * CELL_PADDING_EM;
  return text
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part) || textEm(part, bold) <= availableEm) return part;
      const pieces: string[] = [];
      let current = '';
      for (const ch of part) {
        if (current && textEm(current + ch, bold) > availableEm) {
          pieces.push(current);
          current = '';
        }
        current += ch;
      }
      if (current) pieces.push(current);
      return pieces.join('\n');
    })
    .join('');
}
