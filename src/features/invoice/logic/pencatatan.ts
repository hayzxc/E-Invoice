import { computeTotals } from './totals';
import type { InvoiceDraft, InvoiceLine, InvoiceTemplateType } from '../types';
import type { PaymentState } from '../schema';

export type PencatatanRow = {
  id: string;
  templateType: InvoiceTemplateType;
  isRevised: boolean;
  version: number;
  payment: PaymentState;
  wo: string;
  noSertifikat: string;
  tanggalPelaksanaan: string;
  invoiceNo: string;
  invoiceDate: string; // YYYY-MM-DD
  customer: string;
  shipper: string;
  destination: string;
  ket: string;
  count20: number;
  count40: number;
  countLcl: number;
  noContainer: string;
  tbk: string;
  ppnEnabled: boolean;
  fees: Record<string, number>;
  ppnAmount: number;
  pphAmount: number;
  grandTotal: number;
};

/** One page of the ledger; `summary` covers every invoice matching the filter, not just the page. */
export type PencatatanPage = {
  rows: PencatatanRow[];
  pagination: { page: number; pageSize: number; totalCount: number; totalPages: number };
  summary: { grandTotal: number };
};

export type StoredInvoiceRecord = {
  id: string;
  invoiceNumber: string;
  referenceNumber: string;
  customerName: string;
  invoiceDate: string; // YYYY-MM-DD
  ppnEnabled: boolean;
  grandTotal: number;
  ket: string;
  tbk: string;
  isRevised: boolean;
  version: number;
  payload: InvoiceDraft;
  payment: PaymentState;
};

export function bigIntToSafeNumber(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) {
    throw new RangeError(`Amount ${value} exceeds the safe integer range`);
  }
  return result;
}

export function extractCustomerShortName(messrs: string[]): string {
  for (const line of messrs) {
    const trimmed = line.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  return '';
}

const KET_RULES: ReadonlyArray<{ pattern: RegExp; code: string }> = [
  { pattern: /\bfumigat/i, code: 'F' },
  { pattern: /\bdepo\b/i, code: 'B.DEPO' },
  { pattern: /\bphyto/i, code: 'PHY' },
  { pattern: /\bhealth\s*cert|\bhc\b/i, code: 'HC' },
  { pattern: /\bqc\b/i, code: 'QC' },
  { pattern: /\bwc\b/i, code: 'WC' },
  { pattern: /\btc\b|\btally/i, code: 'TC' },
  { pattern: /\blumpsum\b|\blmp\b/i, code: 'LMP' },
  { pattern: /\btravel|\btrv\b/i, code: 'TRV' },
  { pattern: /\bispm|heat\s*treat/i, code: 'ISPM' },
  { pattern: /\bpnbp\b/i, code: 'PNBP' },
];

export function suggestKetFromLines(lines: InvoiceLine[], containerSize?: string): string {
  const codes: string[] = [];
  const addCode = (code: string) => {
    if (!codes.includes(code)) {
      codes.push(code);
    }
  };

  for (const line of lines) {
    const desc = line.description.trim();
    if (!desc) continue;
    for (const rule of KET_RULES) {
      if (rule.pattern.test(desc)) {
        addCode(rule.code);
      }
    }
  }

  if (codes.length === 0 && containerSize?.trim().toUpperCase() === 'LCL') {
    addCode('LCL');
  }

  return codes.join(',');
}

export type RevisedLedgerColumns = { invoiceNumber: string; customerName: string; ket: string };

/**
 * Ledger columns of a revision. The invoice number never changes, also when the revision
 * switches PPN / Non-PPN. Customer and KET only follow the revised draft while they still hold
 * the value derived automatically from the stored invoice: an edit an admin made in Pencatatan
 * is kept. A KET sent with the revision wins over both.
 */
export function resolveRevisedLedgerColumns(
  stored: { invoiceNumber: string; customerName: string; ket: string; payload: InvoiceDraft },
  draft: InvoiceDraft,
  explicit: { ket?: string },
): RevisedLedgerColumns {
  const storedAutoCustomer = extractCustomerShortName(stored.payload.messrs ?? []);
  const storedAutoKet = suggestKetFromLines(
    stored.payload.lines ?? [],
    stored.payload.containerSize,
  );

  return {
    invoiceNumber: stored.invoiceNumber,
    customerName:
      stored.customerName === storedAutoCustomer
        ? extractCustomerShortName(draft.messrs)
        : stored.customerName,
    ket:
      explicit.ket ??
      (stored.ket === storedAutoKet
        ? suggestKetFromLines(draft.lines, draft.containerSize)
        : stored.ket),
  };
}

export function extractContainerSummary(
  draft: Pick<InvoiceDraft, 'containerCount' | 'containerSize' | 'extraContainers'>,
): { count20: number; count40: number; countLcl: number } {
  let count20 = 0;
  let count40 = 0;
  let countLcl = 0;

  const entries = [
    { count: draft.containerCount, size: draft.containerSize },
    ...(draft.extraContainers ?? []),
  ];

  for (const entry of entries) {
    const sizeUpper = (entry.size ?? '').trim().toUpperCase();
    const qty = Number.isFinite(entry.count) ? Math.max(0, Math.floor(entry.count)) : 0;
    if (!sizeUpper) continue;

    if (sizeUpper.includes('LCL')) {
      countLcl += qty > 0 ? qty : 1;
    } else if (sizeUpper.startsWith('20')) {
      count20 += qty;
    } else if (sizeUpper.startsWith('40') || sizeUpper.startsWith('45')) {
      count40 += qty;
    }
  }

  return { count20, count40, countLcl };
}

export function buildPencatatanRow(record: StoredInvoiceRecord): PencatatanRow {
  const draft = record.payload;
  const totals = computeTotals(draft);
  const { count20, count40, countLcl } = extractContainerSummary(draft);

  const fees: Record<string, number> = {};
  for (const line of draft.lines) {
    const amount = totals.lineAmounts[line.id] ?? 0;
    if (amount === 0) continue;
    const label = line.description.trim() || 'Lain-lain';
    fees[label] = (fees[label] ?? 0) + amount;
  }

  const tanggalPelaksanaan =
    draft.templateType === 'pallets'
      ? draft.deliveryDate || draft.fumigationDate || ''
      : draft.fumigationDate || draft.deliveryDate || '';

  return {
    id: record.id,
    templateType: draft.templateType === 'pallets' ? 'pallets' : 'fumigation',
    isRevised: record.isRevised,
    version: record.version,
    payment: record.payment,
    wo: record.referenceNumber || draft.referenceNumber || '',
    noSertifikat: (draft.certificateNumbers ?? []).filter(Boolean).join(', '),
    tanggalPelaksanaan,
    invoiceNo: record.invoiceNumber || draft.invoiceNumber || '',
    invoiceDate: record.invoiceDate || draft.invoiceDate || '',
    customer: record.customerName || extractCustomerShortName(draft.messrs ?? []),
    shipper: draft.shipper ?? '',
    destination: draft.destination ?? '',
    ket: record.ket,
    count20,
    count40,
    countLcl,
    noContainer: draft.containerSealNumber ?? '',
    tbk: record.tbk,
    ppnEnabled: record.ppnEnabled,
    fees,
    ppnAmount: totals.ppnAmount,
    pphAmount: totals.pphAmount,
    grandTotal: totals.grandTotal,
  };
}

export function collectDynamicFeeColumns(rows: PencatatanRow[]): string[] {
  const columns: string[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    for (const [label, amount] of Object.entries(row.fees)) {
      if (amount !== 0 && !seen.has(label)) {
        seen.add(label);
        columns.push(label);
      }
    }
  }

  return columns;
}

/** Every distinct fee across the rows: the columns of the ledger table, in ledger order. */
export function mergeFeeColumns(primary: readonly string[], extra: readonly string[]): string[] {
  const columns = [...primary];
  const seen = new Set(primary);
  for (const label of extra) {
    if (!seen.has(label)) {
      seen.add(label);
      columns.push(label);
    }
  }
  return columns;
}

export function hasPpnColumn(rows: readonly PencatatanRow[]): boolean {
  return rows.some((r) => r.ppnEnabled || r.ppnAmount !== 0);
}

export function hasPphColumn(rows: readonly PencatatanRow[]): boolean {
  return rows.some((r) => r.pphAmount !== 0);
}

export type PencatatanTotals = {
  count20: number;
  count40: number;
  countLcl: number;
  fees: Record<string, number>;
  ppnAmount: number;
  pphAmount: number;
  grandTotal: number;
};

export function computePencatatanTotals(
  rows: PencatatanRow[],
  feeColumns: string[],
): PencatatanTotals {
  const fees: Record<string, number> = {};
  for (const col of feeColumns) {
    fees[col] = 0;
  }

  let count20 = 0;
  let count40 = 0;
  let countLcl = 0;
  let ppnAmount = 0;
  let pphAmount = 0;
  let grandTotal = 0;

  for (const row of rows) {
    count20 += row.count20;
    count40 += row.count40;
    countLcl += row.countLcl;
    ppnAmount += row.ppnAmount;
    pphAmount += row.pphAmount;
    grandTotal += row.grandTotal;
    for (const col of feeColumns) {
      fees[col] = (fees[col] ?? 0) + (row.fees[col] ?? 0);
    }
  }

  return {
    count20,
    count40,
    countLcl,
    fees,
    ppnAmount,
    pphAmount,
    grandTotal,
  };
}

/** Sums of every invoice of a ledger filter, across all its pages, with the columns they fill. */
export type LedgerTotals = PencatatanTotals & {
  feeColumns: string[];
  showPpnCol: boolean;
  showPphCol: boolean;
};

export function summarizeLedgerRows(rows: PencatatanRow[]): LedgerTotals {
  const feeColumns = collectDynamicFeeColumns(rows);
  return {
    ...computePencatatanTotals(rows, feeColumns),
    feeColumns,
    showPpnCol: hasPpnColumn(rows),
    showPphCol: hasPphColumn(rows),
  };
}

/** What the ledger table's footer and columns show for the page on screen. */
export type LedgerFooter = {
  /** 'all' when the sums cover every page of the filter, 'page' when only the rows shown. */
  scope: 'all' | 'page';
  totals: PencatatanTotals;
  feeColumns: string[];
  showPpnCol: boolean;
  showPphCol: boolean;
};

/**
 * The footer sums every page once `allPages` (from the server) is there; a single page is its own
 * total. Until then a multi-page ledger shows the page's sums, labelled as such. Columns follow
 * every page, so they stay put while paging, plus any fee on this page newer than `allPages`.
 */
export function resolveLedgerFooter(
  pageRows: PencatatanRow[],
  totalPages: number,
  allPages: LedgerTotals | null,
): LedgerFooter {
  const pageColumns = collectDynamicFeeColumns(pageRows);
  const feeColumns = allPages ? mergeFeeColumns(allPages.feeColumns, pageColumns) : pageColumns;
  const showPpnCol = (allPages?.showPpnCol ?? false) || hasPpnColumn(pageRows);
  const showPphCol = (allPages?.showPphCol ?? false) || hasPphColumn(pageRows);
  if (allPages) {
    return { scope: 'all', totals: allPages, feeColumns, showPpnCol, showPphCol };
  }
  return {
    scope: totalPages <= 1 ? 'all' : 'page',
    totals: computePencatatanTotals(pageRows, feeColumns),
    feeColumns,
    showPpnCol,
    showPphCol,
  };
}
