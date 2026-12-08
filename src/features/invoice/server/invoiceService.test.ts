import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClient, type Prisma } from '@/generated/prisma/client';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import type { CreateInvoiceRequest, PatchInvoiceMetadata, ReviseInvoiceRequest } from '../schema';
import type { InvoiceDraft } from '../types';
import { summarizeLedgerRows } from '../logic/pencatatan';
import {
  LEDGER_ROW_SELECT,
  buildInvoiceWhere,
  createInvoiceFirstWins,
  deleteInvoice,
  getInvoiceForRevision,
  listInvoiceTotals,
  listInvoicesPaginated,
  patchInvoiceMetadata,
  previewNextInvoiceNumber,
  reviseInvoice,
  toRow,
  type InvoiceLedgerReader,
  type InvoiceTotalsReader,
  type LedgerInvoiceRecord,
} from './invoiceService';

// The stored payload column is JSON; a JSON round trip gives the sample that exact shape.
const SAMPLE_PAYLOAD: Prisma.JsonValue = JSON.parse(JSON.stringify(ALPHA_AGRO_SAMPLE));

function ledgerRecord(id: string, invoiceNumber: string): LedgerInvoiceRecord {
  return {
    id,
    invoiceNumber,
    referenceNumber: ALPHA_AGRO_SAMPLE.referenceNumber,
    customerName: 'ALPHA AGRO',
    invoiceDate: new Date('2026-12-01T00:00:00.000Z'),
    ppnEnabled: false,
    grandTotal: 1_500_000n,
    ket: 'F',
    tbk: '',
    isRevised: false,
    version: 1,
    payload: SAMPLE_PAYLOAD,
    paymentStatus: 'UNPAID',
    partialPaidAt: null,
    paidAt: null,
    paymentVersion: 0,
  };
}

/** A ledger reader with only the two delegate methods a page may use. */
function fakeLedgerReader(
  records: LedgerInvoiceRecord[],
  totalCount: number,
  grandTotal: bigint | null,
) {
  const findMany = vi.fn<InvoiceLedgerReader['invoice']['findMany']>(async () => records);
  const aggregate = vi.fn<InvoiceLedgerReader['invoice']['aggregate']>(async () => ({
    _count: { _all: totalCount },
    _sum: { grandTotal },
  }));
  const reader: InvoiceLedgerReader = { invoice: { findMany, aggregate } };
  return { reader, findMany, aggregate };
}

describe('listInvoiceTotals', () => {
  const filters = { month: '2026-12', ppn: 'all', status: 'ALL', q: '' } as const;

  it('reads every matching invoice in one unpaginated query and sums all of them', async () => {
    const records = [ledgerRecord('inv-1', '26120001'), ledgerRecord('inv-2', '26120002')];
    const findMany = vi.fn<InvoiceTotalsReader['invoice']['findMany']>(async () => records);

    const totals = await listInvoiceTotals({ invoice: { findMany } }, filters);

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({
      where: buildInvoiceWhere(filters),
      orderBy: [{ invoiceDate: 'asc' }, { invoiceNumber: 'asc' }],
      select: LEDGER_ROW_SELECT,
    });
    const one = toRow(ledgerRecord('inv-1', '26120001'));
    expect(totals.grandTotal).toBe(2 * one.grandTotal);
    expect(totals.feeColumns).toEqual(Object.keys(one.fees));
    expect(totals).toEqual(summarizeLedgerRows(records.map(toRow)));
  });

  it('is all zero when no invoice matches', async () => {
    const findMany = vi.fn<InvoiceTotalsReader['invoice']['findMany']>(async () => []);

    const totals = await listInvoiceTotals({ invoice: { findMany } }, filters);

    expect(totals.grandTotal).toBe(0);
    expect(totals.feeColumns).toEqual([]);
  });
});

describe('listInvoicesPaginated query plan', () => {
  const query = {
    month: '2026-12',
    ppn: 'all',
    status: 'UNPAID',
    q: '',
    page: 2,
    pageSize: 10,
  } as const;

  it('reads one page with an explicit select and counts and sums in one aggregate', async () => {
    const { reader, findMany, aggregate } = fakeLedgerReader(
      [ledgerRecord('inv-11', '26120011')],
      11,
      16_500_000n,
    );

    const page = await listInvoicesPaginated(reader, query);

    const where = buildInvoiceWhere(query);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where,
        orderBy: [{ invoiceDate: 'asc' }, { invoiceNumber: 'asc' }],
        skip: 10,
        take: 10,
        select: expect.objectContaining({ id: true, payload: true, paymentStatus: true }),
      }),
    );
    expect(aggregate).toHaveBeenCalledTimes(1);
    expect(aggregate).toHaveBeenCalledWith({
      where,
      _count: { _all: true },
      _sum: { grandTotal: true },
    });
    expect(page.pagination).toEqual({ page: 2, pageSize: 10, totalCount: 11, totalPages: 2 });
    expect(page.summary).toEqual({ grandTotal: 16_500_000 });
    expect(page.rows.map((row) => row.invoiceNo)).toEqual(['26120011']);
  });

  it('selects only the columns a ledger row needs, never the audit columns', async () => {
    const { reader, findMany } = fakeLedgerReader([], 0, 0n);

    await listInvoicesPaginated(reader, query);

    const select = findMany.mock.calls[0]?.[0].select ?? {};
    expect(Object.keys(select).sort()).toEqual(
      [
        'customerName',
        'grandTotal',
        'id',
        'invoiceDate',
        'invoiceNumber',
        'isRevised',
        'ket',
        'paidAt',
        'partialPaidAt',
        'payload',
        'paymentStatus',
        'paymentVersion',
        'ppnEnabled',
        'referenceNumber',
        'tbk',
        'version',
      ].sort(),
    );
  });

  it('reports a zero total when the aggregate finds no rows', async () => {
    const { reader } = fakeLedgerReader([], 0, null);

    const page = await listInvoicesPaginated(reader, query);

    expect(page.summary.grandTotal).toBe(0);
    expect(page.pagination.totalPages).toBe(1);
  });
});

describe('buildInvoiceWhere', () => {
  it('returns an empty filter for the default query', () => {
    expect(buildInvoiceWhere({ ppn: 'all', status: 'ALL', q: '' })).toEqual({});
  });

  it('filters one calendar month with a half-open UTC date range', () => {
    expect(buildInvoiceWhere({ month: '2026-12', ppn: 'all', status: 'ALL', q: '' })).toEqual({
      invoiceDate: {
        gte: new Date('2026-12-01T00:00:00.000Z'),
        lt: new Date('2027-01-01T00:00:00.000Z'),
      },
    });
  });

  it('maps the tax filter to ppnEnabled', () => {
    expect(buildInvoiceWhere({ ppn: 'ppn', status: 'ALL', q: '' })).toEqual({ ppnEnabled: true });
    expect(buildInvoiceWhere({ ppn: 'non-ppn', status: 'ALL', q: '' })).toEqual({
      ppnEnabled: false,
    });
  });

  it('searches invoice number, reference number, and customer', () => {
    expect(buildInvoiceWhere({ ppn: 'all', status: 'ALL', q: 'SJP' })).toEqual({
      OR: [
        { invoiceNumber: { startsWith: 'SJP' } },
        { referenceNumber: { startsWith: 'SJP' } },
        { customerName: { contains: 'SJP', mode: 'insensitive' } },
      ],
    });
  });

  it('filters by payment status unless ALL', () => {
    expect(buildInvoiceWhere({ ppn: 'all', q: '', status: 'PARTIAL' })).toEqual({
      paymentStatus: 'PARTIAL',
    });
    expect(buildInvoiceWhere({ ppn: 'all', q: '', status: 'ALL' })).toEqual({});
  });

  it('filters an inclusive month range up to the first day after the last month', () => {
    expect(
      buildInvoiceWhere({
        monthFrom: '2026-11',
        monthTo: '2027-02',
        ppn: 'all',
        status: 'ALL',
        q: '',
      }),
    ).toEqual({
      invoiceDate: {
        gte: new Date('2026-11-01T00:00:00.000Z'),
        lt: new Date('2027-03-01T00:00:00.000Z'),
      },
    });
  });

  it('filters a single month given as both range ends like the legacy month filter', () => {
    expect(
      buildInvoiceWhere({
        monthFrom: '2026-12',
        monthTo: '2026-12',
        ppn: 'all',
        status: 'ALL',
        q: '',
      }),
    ).toEqual(buildInvoiceWhere({ month: '2026-12', ppn: 'all', status: 'ALL', q: '' }));
  });

  it('leaves a month range open on the side that is missing', () => {
    expect(buildInvoiceWhere({ monthFrom: '2026-12', ppn: 'all', status: 'ALL', q: '' })).toEqual({
      invoiceDate: { gte: new Date('2026-12-01T00:00:00.000Z') },
    });
    expect(buildInvoiceWhere({ monthTo: '2026-12', ppn: 'all', status: 'ALL', q: '' })).toEqual({
      invoiceDate: { lt: new Date('2027-01-01T00:00:00.000Z') },
    });
  });

  it('filters an inclusive date range up to the start of the day after the last date', () => {
    expect(
      buildInvoiceWhere({
        dateFrom: '2026-12-28',
        dateTo: '2027-01-03',
        ppn: 'all',
        status: 'ALL',
        q: '',
      }),
    ).toEqual({
      invoiceDate: {
        gte: new Date('2026-12-28T00:00:00.000Z'),
        lt: new Date('2027-01-04T00:00:00.000Z'),
      },
    });
  });

  it('lets a date range take precedence over month filters', () => {
    expect(
      buildInvoiceWhere({
        month: '2026-01',
        monthFrom: '2026-01',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-01',
        ppn: 'all',
        status: 'ALL',
        q: '',
      }),
    ).toEqual({
      invoiceDate: {
        gte: new Date('2026-12-01T00:00:00.000Z'),
        lt: new Date('2026-12-02T00:00:00.000Z'),
      },
    });
  });

  it('combines a period range with status, tax, and search filters', () => {
    expect(
      buildInvoiceWhere({
        dateFrom: '2026-11-30',
        dateTo: '2026-12-06',
        ppn: 'non-ppn',
        status: 'OVERDUE',
        q: 'ALPHA',
      }),
    ).toEqual({
      paymentStatus: 'OVERDUE',
      ppnEnabled: false,
      invoiceDate: {
        gte: new Date('2026-11-30T00:00:00.000Z'),
        lt: new Date('2026-12-07T00:00:00.000Z'),
      },
      OR: [
        { invoiceNumber: { startsWith: 'ALPHA' } },
        { referenceNumber: { startsWith: 'ALPHA' } },
        { customerName: { contains: 'ALPHA', mode: 'insensitive' } },
      ],
    });
  });
});

// These tests prove the PostgreSQL locking and constraint behaviour, which cannot be
// faked meaningfully. Point TEST_DATABASE_URL at a disposable, migrated database: every
// test wipes the Invoice and InvoiceSequence tables.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)('invoiceService against PostgreSQL', () => {
  let db: PrismaClient;

  beforeAll(() => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl }) });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    // Numbers carry the current WIB month (YYMM), so pin "today" to December 2026. Only Date is
    // faked: the database driver keeps its real timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T03:00:00.000Z'));
    await db.invoice.deleteMany();
    await db.invoiceSequence.deleteMany();
    await db.fieldMemory.deleteMany();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function draft(overrides: Partial<InvoiceDraft> = {}): InvoiceDraft {
    return { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '', ...overrides };
  }

  const create = (input: CreateInvoiceRequest, actor = 'admin1') =>
    createInvoiceFirstWins(db, input, actor);
  const revise = (id: string, input: ReviseInvoiceRequest, actor = 'admin1') =>
    reviseInvoice(db, id, input, actor);
  const patch = (id: string, input: PatchInvoiceMetadata, actor = 'admin1') =>
    patchInvoiceMetadata(db, id, input, actor);

  function auditColumns(id: string) {
    return db.invoice.findUniqueOrThrow({
      where: { id },
      select: { createdByUsername: true, updatedByUsername: true },
    });
  }

  describe('audit trail', () => {
    it('records the creating admin as creator and last editor', async () => {
      const created = await create({ draft: draft() }, 'admin1');

      expect(await auditColumns(created.row.id)).toEqual({
        createdByUsername: 'admin1',
        updatedByUsername: 'admin1',
      });
    });

    it('records the revising admin without changing the creator', async () => {
      const created = await create({ draft: draft() }, 'admin1');

      await revise(
        created.row.id,
        { expectedVersion: 1, draft: draft({ invoiceNumber: created.assignedInvoiceNumber }) },
        'admin2',
      );

      expect(await auditColumns(created.row.id)).toEqual({
        createdByUsername: 'admin1',
        updatedByUsername: 'admin2',
      });
    });

    it('records the admin who patched ledger notes', async () => {
      const created = await create({ draft: draft() }, 'admin1');

      await patch(created.row.id, { tbk: 'Lunas' }, 'admin3');

      expect((await auditColumns(created.row.id)).updatedByUsername).toBe('admin3');
    });
  });

  describe('createInvoiceFirstWins', () => {
    it('assigns the first number and stores it inside the payload', async () => {
      const created = await create({ draft: draft() });

      expect(created).toMatchObject({
        assignedInvoiceNumber: '26125001',
        numberWasBumped: false,
        version: 1,
      });
      expect(created.row.isRevised).toBe(false);
      const stored = await getInvoiceForRevision(db, created.row.id);
      expect(stored?.draft.invoiceNumber).toBe('26125001');
    });

    it('lets the first of two concurrent saves win and advances the second', async () => {
      const [a, b] = await Promise.all([
        create({ draft: draft(), previewedInvoiceNumber: '26125001' }),
        create({ draft: draft(), previewedInvoiceNumber: '26125001' }),
      ]);

      expect([a.assignedInvoiceNumber, b.assignedInvoiceNumber].sort()).toEqual([
        '26125001',
        '26125002',
      ]);
      expect([a.numberWasBumped, b.numberWasBumped].sort()).toEqual([false, true]);
    });

    it('never duplicates or skips numbers under a burst of concurrent saves', async () => {
      const results = await Promise.all(
        Array.from({ length: 10 }, () => create({ draft: draft() })),
      );

      expect(results.map((r) => r.assignedInvoiceNumber).sort()).toEqual(
        Array.from({ length: 10 }, (_, i) => String(26125001 + i)),
      );
      expect(await db.invoice.count()).toBe(10);
    });

    it('takes the month prefix from today, not from the invoice date', async () => {
      const november = await create({
        draft: draft({ invoiceDate: '2026-11-30' }),
      });
      const december = await create({
        draft: draft({ invoiceDate: '2026-12-01' }),
      });

      expect(november.assignedInvoiceNumber).toBe('26125001');
      expect(december.assignedInvoiceNumber).toBe('26125002');
    });

    it('restarts both sequences under the new YYMM prefix when the month changes', async () => {
      await create({ draft: draft({ ppnEnabled: true }) });
      await create({ draft: draft({ ppnEnabled: false }) });

      vi.setSystemTime(new Date('2026-12-31T18:30:00.000Z')); // 1 Jan 2027 01:30 WIB
      const ppn = await create({ draft: draft({ ppnEnabled: true }) });
      const nonPpn = await create({ draft: draft({ ppnEnabled: false }) });

      expect(ppn.assignedInvoiceNumber).toBe('27010001');
      expect(nonPpn.assignedInvoiceNumber).toBe('27015001');
      expect(await previewNextInvoiceNumber(db, true)).toBe('27010002');
    });

    it('skips numbers already present in the archive instead of overwriting them', async () => {
      const legacy = await create({ draft: draft() });
      await db.invoiceSequence.update({ where: { id: 'non-ppn' }, data: { nextSeq: 26125001 } });

      const next = await create({ draft: draft() });

      expect(next.assignedInvoiceNumber).toBe('26125002');
      expect(await getInvoiceForRevision(db, legacy.row.id)).toMatchObject({
        invoiceNumber: '26125001',
        version: 1,
      });
    });
  });

  describe('previewNextInvoiceNumber', () => {
    it('suggests the next free number without consuming it', async () => {
      expect(await previewNextInvoiceNumber(db, false)).toBe('26125001');
      expect(await previewNextInvoiceNumber(db, false)).toBe('26125001');

      const created = await create({ draft: draft() });
      expect(created.assignedInvoiceNumber).toBe('26125001');
      expect(await previewNextInvoiceNumber(db, false)).toBe('26125002');
    });

    it('previews the sequence of the selected tax mode', async () => {
      await create({ draft: draft({ ppnEnabled: false }) });

      expect(await previewNextInvoiceNumber(db, true)).toBe('26120001');
      expect(await previewNextInvoiceNumber(db, false)).toBe('26125002');
    });
  });

  describe('shared field memory', () => {
    function memoryValues() {
      return db.fieldMemory.findMany({
        orderBy: { fieldType: 'asc' },
        select: { fieldType: true, value: true, usageCount: true },
      });
    }

    it('remembers shipper, consignee, and destination of a saved invoice', async () => {
      await create({ draft: draft() });

      expect(await memoryValues()).toEqual([
        { fieldType: 'SHIPPER', value: 'CV. ALPHA AGRO INDONESIA', usageCount: 1 },
        { fieldType: 'CONSIGNEE', value: 'VARDHMAN EXOTIC HERBS AND SPICES', usageCount: 1 },
        { fieldType: 'DESTINATION', value: 'NHAVA SHEVA, INDIA', usageCount: 1 },
      ]);
    });

    it('remembers the values of a saved revision', async () => {
      const created = await create({ draft: draft() });

      await revise(created.row.id, {
        expectedVersion: 1,
        draft: draft({ invoiceNumber: created.assignedInvoiceNumber, destination: 'CHENNAI' }),
      });

      expect(await memoryValues()).toContainEqual({
        fieldType: 'DESTINATION',
        value: 'CHENNAI',
        usageCount: 1,
      });
    });

    it('does not remember values of a rejected revision', async () => {
      const result = await revise('missing-id', {
        expectedVersion: 1,
        draft: draft({ invoiceNumber: '26125001', destination: 'CHENNAI' }),
      });

      expect(result.ok).toBe(false);
      expect(await memoryValues()).toEqual([]);
    });
  });

  describe('PPN and Non-PPN sequences', () => {
    it('numbers PPN invoices from 26120001, independently of Non-PPN invoices', async () => {
      const ppnFirst = await create({ draft: draft({ ppnEnabled: true }) });
      const nonPpn = await create({ draft: draft({ ppnEnabled: false }) });
      const ppnSecond = await create({ draft: draft({ ppnEnabled: true }) });

      expect(ppnFirst.assignedInvoiceNumber).toBe('26120001');
      expect(nonPpn.assignedInvoiceNumber).toBe('26125001');
      expect(ppnSecond.assignedInvoiceNumber).toBe('26120002');
    });

    it('never duplicates numbers within either sequence under concurrent mixed saves', async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) => create({ draft: draft({ ppnEnabled: i % 2 === 0 }) })),
      );

      expect(results.map((r) => r.assignedInvoiceNumber).sort()).toEqual([
        '26120001',
        '26120002',
        '26120003',
        '26125001',
        '26125002',
        '26125003',
      ]);
    });
  });

  describe('reviseInvoice', () => {
    it('updates the invoice, marks it revised, and increments the version', async () => {
      const created = await create({ draft: draft() });

      const result = await revise(created.row.id, {
        expectedVersion: 1,
        draft: draft({ invoiceNumber: created.assignedInvoiceNumber, vessel: 'MV REVISED' }),
      });

      expect(result).toMatchObject({ ok: true, version: 2 });
      expect(result.ok && result.row.isRevised).toBe(true);
      const stored = await getInvoiceForRevision(db, created.row.id);
      expect(stored?.draft.vessel).toBe('MV REVISED');
    });

    it('rejects a stale revision instead of overwriting the other admin', async () => {
      const created = await create({ draft: draft() });
      const revision = {
        expectedVersion: 1,
        draft: draft({ invoiceNumber: created.assignedInvoiceNumber }),
      };

      const [first, second] = await Promise.all([
        revise(created.row.id, {
          ...revision,
          draft: { ...revision.draft, vessel: 'A' },
        }),
        revise(created.row.id, {
          ...revision,
          draft: { ...revision.draft, vessel: 'B' },
        }),
      ]);

      const outcomes = [first, second].map((r) => (r.ok ? 'ok' : r.code)).sort();
      expect(outcomes).toEqual(['VERSION_CONFLICT', 'ok']);
      expect((await getInvoiceForRevision(db, created.row.id))?.version).toBe(2);
    });

    it('reports NOT_FOUND for an unknown invoice', async () => {
      const result = await revise('missing-id', {
        expectedVersion: 1,
        draft: draft({ invoiceNumber: '26125001' }),
      });
      expect(result).toEqual({ ok: false, code: 'NOT_FOUND' });
    });

    it("keeps the stored number when the draft carries another invoice's number", async () => {
      const first = await create({ draft: draft() });
      const second = await create({ draft: draft() });

      const result = await revise(second.row.id, {
        expectedVersion: 1,
        draft: draft({ invoiceNumber: first.assignedInvoiceNumber }),
      });

      expect(result.ok && result.row.invoiceNo).toBe(second.assignedInvoiceNumber);
      const stored = await getInvoiceForRevision(db, second.row.id);
      expect(stored?.draft.invoiceNumber).toBe(second.assignedInvoiceNumber);
    });

    it('keeps the old number and leaves both sequences alone when switching PPN', async () => {
      const created = await create({ draft: draft({ ppnEnabled: true }) });

      const result = await revise(created.row.id, {
        expectedVersion: 1,
        draft: draft({ invoiceNumber: created.assignedInvoiceNumber, ppnEnabled: false }),
      });

      expect(result.ok && result.row).toMatchObject({ invoiceNo: '26120001', ppnEnabled: false });
      expect(await previewNextInvoiceNumber(db, true)).toBe('26120002');
      expect(await previewNextInvoiceNumber(db, false)).toBe('26125001');
    });

    it('keeps customer and KET an admin edited in Pencatatan', async () => {
      const created = await create({ draft: draft() });
      await patch(created.row.id, { customerName: 'ALPHA GROUP', ket: 'F,NOTA' }, 'admin2');

      const result = await revise(
        created.row.id,
        { expectedVersion: 1, draft: draft({ invoiceNumber: created.assignedInvoiceNumber }) },
        'admin3',
      );

      expect(result.ok && result.row).toMatchObject({ customer: 'ALPHA GROUP', ket: 'F,NOTA' });
    });
  });

  describe('listInvoicesPaginated', () => {
    it('returns one bounded page with totals for the whole filter', async () => {
      for (let i = 0; i < 5; i++) {
        await create({ draft: draft() });
      }

      const page = await listInvoicesPaginated(db, {
        ppn: 'all',
        status: 'ALL',
        q: '',
        page: 3,
        pageSize: 2,
      });

      expect(page.rows.map((r) => r.invoiceNo)).toEqual(['26125005']);
      expect(page.pagination).toEqual({ page: 3, pageSize: 2, totalCount: 5, totalPages: 3 });
      const [onlyRow] = page.rows;
      expect(page.summary.grandTotal).toBe((onlyRow?.grandTotal ?? 0) * 5);
    });

    it('reports a single empty page when nothing matches', async () => {
      const page = await listInvoicesPaginated(db, {
        ppn: 'all',
        status: 'ALL',
        q: 'nothing',
        page: 1,
        pageSize: 50,
      });

      expect(page.rows).toEqual([]);
      expect(page.pagination).toEqual({ page: 1, pageSize: 50, totalCount: 0, totalPages: 1 });
      expect(page.summary.grandTotal).toBe(0);
    });
  });

  describe('metadata patch and delete', () => {
    it('patches ledger notes of an existing invoice', async () => {
      const created = await create({ draft: draft() });
      const result = await patch(created.row.id, { tbk: 'Lunas' });
      expect(result.ok && result.row.tbk).toBe('Lunas');
    });

    it('reports NOT_FOUND when patching or deleting a missing invoice', async () => {
      expect(await patch('missing-id', { ket: 'F' })).toEqual({
        ok: false,
        code: 'NOT_FOUND',
      });
      expect(await deleteInvoice(db, 'missing-id')).toEqual({ ok: false, code: 'NOT_FOUND' });
    });

    it('deletes an existing invoice', async () => {
      const created = await create({ draft: draft() });
      expect(await deleteInvoice(db, created.row.id)).toEqual({ ok: true });
      expect(await getInvoiceForRevision(db, created.row.id)).toBeNull();
    });
  });
});
