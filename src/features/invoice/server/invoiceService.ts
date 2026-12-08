import { Prisma, type Invoice, type PrismaClient } from '@/generated/prisma/client';
import type { PaymentStatus } from '@/generated/prisma/enums';
import {
  DEFAULT_SEQUENCE_SEEDS,
  allocateInvoiceNumber,
  sequenceIdForTax,
  sequenceWindow,
  type InvoiceSequenceKind,
  type SequenceState,
} from '../logic/numerator';
import {
  bigIntToSafeNumber,
  buildPencatatanRow,
  extractCustomerShortName,
  resolveRevisedLedgerColumns,
  suggestKetFromLines,
  summarizeLedgerRows,
  type LedgerTotals,
  type PencatatanPage,
  type PencatatanRow,
} from '../logic/pencatatan';
import { computeTotals } from '../logic/totals';
import type {
  CreateInvoiceRequest,
  ListInvoicesQuery,
  PatchInvoiceMetadata,
  ReviseInvoiceRequest,
} from '../schema';
import type { InvoiceDraft } from '../types';
import { recordFieldMemoriesFromDraft } from './fieldMemoryService';
import { toPaymentState } from './paymentStatusService';

const MAX_CREATE_ATTEMPTS = 3;

type NotFound = { ok: false; code: 'NOT_FOUND' };

export type CreatedInvoice = {
  row: PencatatanRow;
  assignedInvoiceNumber: string;
  numberWasBumped: boolean;
  version: number;
};

export type ReviseInvoiceResult =
  | { ok: true; row: PencatatanRow; version: number }
  | NotFound
  | { ok: false; code: 'VERSION_CONFLICT' };

export type InvoiceForRevision = {
  id: string;
  invoiceNumber: string;
  isRevised: boolean;
  version: number;
  draft: InvoiceDraft;
};

function isPrismaError(error: unknown, code: 'P2002' | 'P2025'): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

// The payload column is only ever written by this service from a Zod-validated draft.
function readPayload(invoice: Pick<Invoice, 'payload'>): InvoiceDraft {
  return invoice.payload as unknown as InvoiceDraft;
}

/** The columns a ledger row is built from; the audit columns are never read for the list. */
export const LEDGER_ROW_SELECT = {
  id: true,
  invoiceNumber: true,
  referenceNumber: true,
  customerName: true,
  invoiceDate: true,
  ppnEnabled: true,
  grandTotal: true,
  ket: true,
  tbk: true,
  isRevised: true,
  version: true,
  payload: true,
  paymentStatus: true,
  partialPaidAt: true,
  paidAt: true,
  paymentVersion: true,
} as const satisfies Prisma.InvoiceSelect;

export type LedgerInvoiceRecord = Prisma.InvoiceGetPayload<{ select: typeof LEDGER_ROW_SELECT }>;

const LEDGER_ORDER_BY = [
  { invoiceDate: 'asc' },
  { invoiceNumber: 'asc' },
] as const satisfies Prisma.InvoiceOrderByWithRelationInput[];

type LedgerPageArgs = {
  where: Prisma.InvoiceWhereInput;
  orderBy: typeof LEDGER_ORDER_BY;
  skip: number;
  take: number;
  select: typeof LEDGER_ROW_SELECT;
};

type LedgerTotalsArgs = {
  where: Prisma.InvoiceWhereInput;
  _count: { _all: true };
  _sum: { grandTotal: true };
};

type LedgerAllRowsArgs = {
  where: Prisma.InvoiceWhereInput;
  orderBy: typeof LEDGER_ORDER_BY;
  select: typeof LEDGER_ROW_SELECT;
};

/** The one read the ledger totals make: every row of the filter. A PrismaClient satisfies it. */
export type InvoiceTotalsReader = {
  invoice: { findMany(args: LedgerAllRowsArgs): Promise<LedgerInvoiceRecord[]> };
};

/**
 * The two reads a ledger page makes: one page of rows and one aggregate that counts and sums the
 * whole filter. A PrismaClient satisfies it; tests pass a fake to pin the query plan.
 */
export type InvoiceLedgerReader = {
  invoice: {
    findMany(args: LedgerPageArgs): Promise<LedgerInvoiceRecord[]>;
    aggregate(
      args: LedgerTotalsArgs,
    ): Promise<{ _count: { _all: number }; _sum: { grandTotal: bigint | null } }>;
  };
};

// InvoiceDraft contains optional properties, which Prisma's JSON input type cannot express.
function toJsonPayload(draft: InvoiceDraft): Prisma.InputJsonValue {
  return draft as unknown as Prisma.InputJsonValue;
}

export function toRow(invoice: LedgerInvoiceRecord): PencatatanRow {
  return buildPencatatanRow({
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    referenceNumber: invoice.referenceNumber,
    customerName: invoice.customerName,
    invoiceDate: invoice.invoiceDate.toISOString().slice(0, 10),
    ppnEnabled: invoice.ppnEnabled,
    grandTotal: bigIntToSafeNumber(invoice.grandTotal),
    ket: invoice.ket,
    tbk: invoice.tbk,
    isRevised: invoice.isRevised,
    version: invoice.version,
    payload: readPayload(invoice),
    payment: toPaymentState(invoice),
  });
}

function draftColumns(draft: InvoiceDraft) {
  return {
    invoiceNumber: draft.invoiceNumber,
    referenceNumber: draft.referenceNumber,
    invoiceDate: new Date(`${draft.invoiceDate}T00:00:00.000Z`),
    ppnEnabled: draft.ppnEnabled,
    grandTotal: BigInt(computeTotals(draft).grandTotal),
    payload: toJsonPayload(draft),
  };
}

async function ensureSequenceRow(
  db: Pick<Prisma.TransactionClient, '$executeRaw'>,
  sequenceId: InvoiceSequenceKind,
) {
  const seed = DEFAULT_SEQUENCE_SEEDS[sequenceId];
  await db.$executeRaw`
    INSERT INTO "InvoiceSequence" ("id", "nextSeq", "prefix", "padLength", "updatedAt")
    VALUES (${sequenceId}, ${seed.nextSeq}, ${seed.prefix}, ${seed.padLength}, NOW())
    ON CONFLICT ("id") DO NOTHING`;
}

// FOR UPDATE holds the row lock until the transaction ends, so concurrent creates of the same
// tax mode are serialized: the second one only reads the sequence after the first committed.
async function lockSequence(
  tx: Prisma.TransactionClient,
  sequenceId: InvoiceSequenceKind,
): Promise<SequenceState> {
  await ensureSequenceRow(tx, sequenceId);
  const [sequence] = await tx.$queryRaw<SequenceState[]>`
    SELECT "nextSeq", "prefix", "padLength" FROM "InvoiceSequence"
    WHERE "id" = ${sequenceId} FOR UPDATE`;
  if (!sequence) {
    throw new Error('Invoice sequence row is missing');
  }
  return sequence;
}

async function isInvoiceNumberTaken(db: Prisma.TransactionClient, invoiceNumber: string) {
  const existing = await db.invoice.findUnique({ where: { invoiceNumber }, select: { id: true } });
  return existing !== null;
}

// Runs after the invoice committed and never fails the save: the directory is only autocomplete.
async function rememberFieldValues(db: PrismaClient, draft: InvoiceDraft): Promise<void> {
  try {
    await recordFieldMemoriesFromDraft(db, draft);
  } catch (error) {
    console.error('Recording field memories failed:', error);
  }
}

/**
 * Suggests the next free number of the PPN or Non-PPN sequence without consuming it. The month
 * prefix follows today's WIB date, never the invoice date.
 */
export async function previewNextInvoiceNumber(
  db: PrismaClient,
  ppnEnabled: boolean,
): Promise<string> {
  const sequenceId = sequenceIdForTax(ppnEnabled);
  await ensureSequenceRow(db, sequenceId);
  const sequence = await db.invoiceSequence.findUniqueOrThrow({ where: { id: sequenceId } });
  const allocated = await allocateInvoiceNumber(
    sequence,
    sequenceWindow(sequenceId, new Date()),
    (n) => isInvoiceNumberTaken(db, n),
  );
  return allocated.invoiceNumber;
}

/**
 * Creates a new invoice with a server-assigned number from the sequence of its tax mode. Never
 * updates an existing invoice: when another admin took the previewed number first, the next
 * free number is used.
 */
export async function createInvoiceFirstWins(
  db: PrismaClient,
  input: CreateInvoiceRequest,
  actorUsername: string,
): Promise<CreatedInvoice> {
  const created = await allocateAndCreate(db, input, actorUsername);
  await rememberFieldValues(db, input.draft);
  return created;
}

async function allocateAndCreate(
  db: PrismaClient,
  input: CreateInvoiceRequest,
  actorUsername: string,
): Promise<CreatedInvoice> {
  const sequenceId = sequenceIdForTax(input.draft.ppnEnabled);
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const sequence = await lockSequence(tx, sequenceId);
        const allocated = await allocateInvoiceNumber(
          sequence,
          sequenceWindow(sequenceId, new Date()),
          (n) => isInvoiceNumberTaken(tx, n),
          input.previewedInvoiceNumber,
        );
        const draft: InvoiceDraft = { ...input.draft, invoiceNumber: allocated.invoiceNumber };

        const created = await tx.invoice.create({
          data: {
            ...draftColumns(draft),
            customerName: extractCustomerShortName(draft.messrs),
            ket: input.ket ?? suggestKetFromLines(draft.lines, draft.containerSize),
            tbk: input.tbk ?? '',
            createdByUsername: actorUsername,
            updatedByUsername: actorUsername,
          },
        });
        await tx.invoiceSequence.update({
          where: { id: sequenceId },
          data: { nextSeq: allocated.nextSeq },
        });

        return {
          row: toRow(created),
          assignedInvoiceNumber: allocated.invoiceNumber,
          numberWasBumped: allocated.numberWasBumped,
          version: created.version,
        };
      });
    } catch (error) {
      // The sequence lock already serializes allocation; a unique violation can still come from a
      // number written outside the app (e.g. an import). A fresh transaction skips it as taken.
      if (attempt < MAX_CREATE_ATTEMPTS && isPrismaError(error, 'P2002')) {
        continue;
      }
      throw error;
    }
  }
}

/**
 * Applies a full-draft revision only if nobody else revised the invoice since `expectedVersion`.
 * The invoice keeps its stored number, also when the revision switches PPN / Non-PPN.
 */
export async function reviseInvoice(
  db: PrismaClient,
  id: string,
  input: ReviseInvoiceRequest,
  actorUsername: string,
): Promise<ReviseInvoiceResult> {
  const stored = await db.invoice.findUnique({ where: { id } });
  if (!stored) {
    return { ok: false, code: 'NOT_FOUND' };
  }
  if (stored.version !== input.expectedVersion) {
    return { ok: false, code: 'VERSION_CONFLICT' };
  }

  const columns = resolveRevisedLedgerColumns(
    { ...stored, payload: readPayload(stored) },
    input.draft,
    { ket: input.ket },
  );
  const draft: InvoiceDraft = { ...input.draft, invoiceNumber: columns.invoiceNumber };
  try {
    // The version in the filter still guards against a revision committed after the read above.
    const updated = await db.invoice.update({
      where: { id, version: input.expectedVersion },
      data: {
        ...draftColumns(draft),
        customerName: columns.customerName,
        ket: columns.ket,
        tbk: input.tbk,
        isRevised: true,
        version: { increment: 1 },
        updatedByUsername: actorUsername,
      },
    });
    await rememberFieldValues(db, draft);
    return { ok: true, row: toRow(updated), version: updated.version };
  } catch (error) {
    if (isPrismaError(error, 'P2025')) {
      const exists = await db.invoice.findUnique({ where: { id }, select: { id: true } });
      return { ok: false, code: exists ? 'VERSION_CONFLICT' : 'NOT_FOUND' };
    }
    throw error;
  }
}

export async function getInvoiceForRevision(
  db: PrismaClient,
  id: string,
): Promise<InvoiceForRevision | null> {
  const invoice = await db.invoice.findUnique({ where: { id } });
  if (!invoice) {
    return null;
  }
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    isRevised: invoice.isRevised,
    version: invoice.version,
    draft: readPayload(invoice),
  };
}

export async function patchInvoiceMetadata(
  db: PrismaClient,
  id: string,
  patch: PatchInvoiceMetadata,
  actorUsername: string,
): Promise<{ ok: true; row: PencatatanRow } | NotFound> {
  try {
    const updated = await db.invoice.update({
      where: { id },
      data: { ...patch, updatedByUsername: actorUsername },
    });
    return { ok: true, row: toRow(updated) };
  } catch (error) {
    if (isPrismaError(error, 'P2025')) {
      return { ok: false, code: 'NOT_FOUND' };
    }
    throw error;
  }
}

export async function deleteInvoice(
  db: PrismaClient,
  id: string,
): Promise<{ ok: true } | NotFound> {
  try {
    await db.invoice.delete({ where: { id } });
    return { ok: true };
  } catch (error) {
    if (isPrismaError(error, 'P2025')) {
      return { ok: false, code: 'NOT_FOUND' };
    }
    throw error;
  }
}

type InvoicePeriodQuery = Pick<
  ListInvoicesQuery,
  'month' | 'monthFrom' | 'monthTo' | 'dateFrom' | 'dateTo'
>;

/** UTC midnight of the first day of a YYYY-MM month, `monthOffset` months later. */
function monthStartUtc(yearMonth: string, monthOffset = 0): Date {
  const [year = 0, month = 1] = yearMonth.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + monthOffset, 1));
}

/** UTC midnight of a YYYY-MM-DD date, `dayOffset` days later. */
function dayStartUtc(isoDate: string, dayOffset = 0): Date {
  const [year = 0, month = 1, day = 1] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + dayOffset));
}

type InvoiceDateRange = { gte?: Date; lt?: Date };

/**
 * Half-open UTC range `[gte, lt)` of the period filter; every end is inclusive for the admin, so
 * `lt` is the start of the day (or month) after it. A date range wins over a month range, which
 * wins over the legacy single month; the request schema forbids sending more than one.
 */
function resolveInvoiceDateRange(query: InvoicePeriodQuery): InvoiceDateRange | undefined {
  if (query.dateFrom || query.dateTo) {
    return {
      ...(query.dateFrom ? { gte: dayStartUtc(query.dateFrom) } : {}),
      ...(query.dateTo ? { lt: dayStartUtc(query.dateTo, 1) } : {}),
    };
  }
  if (query.monthFrom || query.monthTo) {
    return {
      ...(query.monthFrom ? { gte: monthStartUtc(query.monthFrom) } : {}),
      ...(query.monthTo ? { lt: monthStartUtc(query.monthTo, 1) } : {}),
    };
  }
  if (query.month) {
    return { gte: monthStartUtc(query.month), lt: monthStartUtc(query.month, 1) };
  }
  return undefined;
}

export type InvoiceFilterQuery = InvoicePeriodQuery &
  Pick<ListInvoicesQuery, 'ppn' | 'q' | 'status'>;

/**
 * What the ledger filters ask for, decided once. The Prisma list (`buildInvoiceWhere`) and the
 * SQL of the customer recap (`buildInvoiceFilterSql`) only render it, so both always match the
 * same invoices.
 */
export type InvoiceFilter = {
  paymentStatus?: PaymentStatus;
  ppnEnabled?: boolean;
  invoiceDate?: InvoiceDateRange;
  /** Prefix of the invoice or reference number, or part of the customer name in any case. */
  search?: string;
};

export function resolveInvoiceFilter(query: InvoiceFilterQuery): InvoiceFilter {
  const filter: InvoiceFilter = {};
  if (query.status !== 'ALL') {
    filter.paymentStatus = query.status;
  }
  if (query.ppn !== 'all') {
    filter.ppnEnabled = query.ppn === 'ppn';
  }
  const invoiceDate = resolveInvoiceDateRange(query);
  if (invoiceDate) {
    filter.invoiceDate = invoiceDate;
  }
  if (query.q) {
    filter.search = query.q;
  }
  return filter;
}

export function buildInvoiceWhere(query: InvoiceFilterQuery): Prisma.InvoiceWhereInput {
  const filter = resolveInvoiceFilter(query);
  const where: Prisma.InvoiceWhereInput = {};

  if (filter.paymentStatus) {
    where.paymentStatus = filter.paymentStatus;
  }
  if (filter.ppnEnabled !== undefined) {
    where.ppnEnabled = filter.ppnEnabled;
  }
  if (filter.invoiceDate) {
    where.invoiceDate = filter.invoiceDate;
  }
  if (filter.search) {
    where.OR = [
      // B-Tree (text_pattern_ops) indexes serve the prefix lookups.
      { invoiceNumber: { startsWith: filter.search } },
      { referenceNumber: { startsWith: filter.search } },
      // GIN trigram index serves the case-insensitive substring search.
      { customerName: { contains: filter.search, mode: 'insensitive' } },
    ];
  }

  return where;
}

/** One page of the filter: two queries, the page rows and one aggregate for count and sum. */
export async function listInvoicesPaginated(
  db: InvoiceLedgerReader,
  query: ListInvoicesQuery,
): Promise<PencatatanPage> {
  const where = buildInvoiceWhere(query);
  const [invoices, aggregate] = await Promise.all([
    db.invoice.findMany({
      where,
      orderBy: LEDGER_ORDER_BY,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: LEDGER_ROW_SELECT,
    }),
    db.invoice.aggregate({ where, _count: { _all: true }, _sum: { grandTotal: true } }),
  ]);
  const totalCount = aggregate._count._all;

  return {
    rows: invoices.map(toRow),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / query.pageSize)),
    },
    summary: { grandTotal: bigIntToSafeNumber(aggregate._sum.grandTotal ?? 0n) },
  };
}

/**
 * Sums of every page of the filter, for the footer of the ledger table: one query. Fees, PPN and
 * PPh come from each stored draft through the same row code as the table, so the footer always
 * equals the sum of the rows on all pages; the client asks again only when the filters change.
 */
export async function listInvoiceTotals(
  db: InvoiceTotalsReader,
  query: InvoiceFilterQuery,
): Promise<LedgerTotals> {
  const invoices = await db.invoice.findMany({
    where: buildInvoiceWhere(query),
    orderBy: LEDGER_ORDER_BY,
    select: LEDGER_ROW_SELECT,
  });
  return summarizeLedgerRows(invoices.map(toRow));
}
