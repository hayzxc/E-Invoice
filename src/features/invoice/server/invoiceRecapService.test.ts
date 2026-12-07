import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma, PrismaClient } from '@/generated/prisma/client';
import { UNNAMED_CUSTOMER_KEY, UNNAMED_CUSTOMER_LABEL } from '../logic/customerRecap';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import type { LedgerFilterQuery } from '../schema';
import type { InvoiceDraft } from '../types';
import { createInvoiceFirstWins, type LedgerInvoiceRecord } from './invoiceService';
import {
  buildInvoiceFilterSql,
  listCustomerInvoices,
  listCustomerRecap,
  type CustomerInvoicesReader,
  type CustomerRecapReader,
} from './invoiceRecapService';

const ALL: LedgerFilterQuery = { ppn: 'all', status: 'ALL', q: '' };

/** The SQL text with whitespace collapsed, so assertions do not depend on line breaks. */
const sqlText = (sql: Prisma.Sql) => sql.sql.replace(/\s+/g, ' ').trim();

describe('buildInvoiceFilterSql', () => {
  it('matches every invoice for the default filter', () => {
    const sql = buildInvoiceFilterSql(ALL);
    expect(sqlText(sql)).toBe('TRUE');
    expect(sql.values).toEqual([]);
  });

  it('renders every filter as a bound parameter, in the order of the Prisma filter', () => {
    const sql = buildInvoiceFilterSql({
      dateFrom: '2026-11-30',
      dateTo: '2026-12-06',
      ppn: 'non-ppn',
      status: 'OVERDUE',
      q: 'ALPHA',
    });

    expect(sqlText(sql)).toBe(
      '"paymentStatus" = ?::"PaymentStatus" AND "ppnEnabled" = ? AND "invoiceDate" >= ?::date' +
        ' AND "invoiceDate" < ?::date AND ("invoiceNumber" LIKE (? || \'%\')' +
        " OR \"referenceNumber\" LIKE (? || '%') OR \"customerName\" ILIKE ('%' || ? || '%'))",
    );
    expect(sql.values).toEqual([
      'OVERDUE',
      false,
      '2026-11-30',
      '2026-12-07',
      'ALPHA',
      'ALPHA',
      'ALPHA',
    ]);
  });

  it('uses the same half-open month range as the Prisma filter', () => {
    const sql = buildInvoiceFilterSql({ ...ALL, monthFrom: '2026-01', monthTo: '2026-05' });
    expect(sqlText(sql)).toBe('"invoiceDate" >= ?::date AND "invoiceDate" < ?::date');
    expect(sql.values).toEqual(['2026-01-01', '2026-06-01']);
  });

  it('keeps hostile search text out of the SQL text', () => {
    const hostile = `'; DROP TABLE "Invoice"; --`;
    const sql = buildInvoiceFilterSql({ ...ALL, q: hostile });
    expect(sql.sql).not.toContain('DROP');
    expect(sql.values).toEqual([hostile, hostile, hostile]);
  });
});

type RecapSqlRow = {
  customerKey: string;
  customerName: string | null;
  invoiceCount: number;
  count20: number;
  count40: number;
  countLcl: number;
  grandTotal: bigint;
  paymentStatuses: string[];
};

function recapRow(overrides: Partial<RecapSqlRow>): RecapSqlRow {
  return {
    customerKey: 'sjp',
    customerName: 'SJP',
    invoiceCount: 1,
    count20: 0,
    count40: 0,
    countLcl: 0,
    grandTotal: 0n,
    paymentStatuses: ['UNPAID'],
    ...overrides,
  };
}

describe('listCustomerRecap', () => {
  function fakeReader(rows: RecapSqlRow[]) {
    const queryRaw = vi.fn<CustomerRecapReader['$queryRaw']>(async () => rows);
    const reader: CustomerRecapReader = { $queryRaw: queryRaw };
    return { reader, queryRaw };
  }

  it('runs one grouped query keyed on the trimmed lower-case customer name', async () => {
    const { reader, queryRaw } = fakeReader([]);

    await listCustomerRecap(reader, { ...ALL, status: 'UNPAID', monthFrom: '2026-12' });

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const [sql] = queryRaw.mock.calls[0] ?? [];
    const text = sql ? sqlText(sql) : '';
    expect(text).toContain(
      `COALESCE(NULLIF(LOWER(BTRIM("customerName")), ''), '${UNNAMED_CUSTOMER_KEY}')`,
    );
    expect(text).toContain('GROUP BY "customerKey"');
    expect(text).not.toMatch(/\bLIMIT\b/i);
    expect(sql?.values).toEqual(['UNPAID', '2026-12-01']);
  });

  it('maps the rows, orders customers by total then name, and sums the footer', async () => {
    const { reader } = fakeReader([
      recapRow({
        customerKey: 'sjp',
        customerName: 'SJP',
        invoiceCount: 2,
        count20: 3,
        grandTotal: 750_000n,
        paymentStatuses: ['PAID', 'UNPAID'],
      }),
      recapRow({
        customerKey: 'pt. alpha',
        customerName: 'PT. Alpha',
        invoiceCount: 3,
        count40: 2,
        countLcl: 1,
        grandTotal: 2_000_000n,
        paymentStatuses: ['OVERDUE', 'PARTIAL'],
      }),
      recapRow({
        customerKey: UNNAMED_CUSTOMER_KEY,
        customerName: null,
        invoiceCount: 1,
        grandTotal: 750_000n,
      }),
    ]);

    const recap = await listCustomerRecap(reader, ALL);

    expect(recap.groups).toEqual([
      {
        customerKey: 'pt. alpha',
        customerName: 'PT. Alpha',
        invoiceCount: 3,
        count20: 0,
        count40: 2,
        countLcl: 1,
        grandTotal: 2_000_000,
        paymentStatuses: ['PARTIAL', 'OVERDUE'],
      },
      expect.objectContaining({ customerKey: 'sjp', paymentStatuses: ['UNPAID', 'PAID'] }),
      expect.objectContaining({
        customerKey: UNNAMED_CUSTOMER_KEY,
        customerName: UNNAMED_CUSTOMER_LABEL,
      }),
    ]);
    expect(recap.summary).toEqual({
      customerCount: 3,
      invoiceCount: 6,
      count20: 3,
      count40: 2,
      countLcl: 1,
      grandTotal: 3_500_000,
    });
  });

  it('refuses a row the query cannot have produced', async () => {
    const { reader } = fakeReader([recapRow({ paymentStatuses: ['LUNAS'] })]);
    await expect(listCustomerRecap(reader, ALL)).rejects.toThrow();
  });
});

const SAMPLE_PAYLOAD: Prisma.JsonValue = JSON.parse(JSON.stringify(ALPHA_AGRO_SAMPLE));

function ledgerRecord(id: string, invoiceNumber: string): LedgerInvoiceRecord {
  return {
    id,
    invoiceNumber,
    referenceNumber: '668833',
    customerName: 'PT. Alpha',
    invoiceDate: new Date('2026-12-01T00:00:00.000Z'),
    ppnEnabled: false,
    grandTotal: 1_000n,
    ket: '',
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

describe('listCustomerInvoices', () => {
  it('selects the ids by the recap customer key, then reads those rows in ledger order', async () => {
    const queryRaw = vi.fn<CustomerInvoicesReader['$queryRaw']>(async () => [
      { id: 'b' },
      { id: 'a' },
    ]);
    const findMany = vi.fn<CustomerInvoicesReader['invoice']['findMany']>(async () => [
      ledgerRecord('a', '26120001'),
      ledgerRecord('b', '26120002'),
    ]);
    const reader: CustomerInvoicesReader = { $queryRaw: queryRaw, invoice: { findMany } };

    const rows = await listCustomerInvoices(reader, { ...ALL, status: 'PAID' }, 'pt. alpha');

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const [sql] = queryRaw.mock.calls[0] ?? [];
    expect(sql ? sqlText(sql) : '').toContain(
      `COALESCE(NULLIF(LOWER(BTRIM("customerName")), ''), '${UNNAMED_CUSTOMER_KEY}') = ?`,
    );
    expect(sql?.values).toEqual(['PAID', 'pt. alpha']);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['b', 'a'] } },
        select: expect.objectContaining({ id: true, payload: true }),
      }),
    );
    expect(rows.map((row) => row.id)).toEqual(['b', 'a']);
  });

  it('skips the row read when the customer has no invoice in the filter', async () => {
    const queryRaw = vi.fn<CustomerInvoicesReader['$queryRaw']>(async () => []);
    const findMany = vi.fn<CustomerInvoicesReader['invoice']['findMany']>(async () => []);

    const rows = await listCustomerInvoices(
      { $queryRaw: queryRaw, invoice: { findMany } },
      ALL,
      'nobody',
    );

    expect(rows).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});

// Proves the grouping SQL against PostgreSQL. Point TEST_DATABASE_URL at a disposable, migrated
// database: every test wipes the Invoice and InvoiceSequence tables.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)('customer recap against PostgreSQL', () => {
  let db: PrismaClient;

  beforeAll(() => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl }) });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await db.invoice.deleteMany();
    await db.invoiceSequence.deleteMany();
    await db.fieldMemory.deleteMany();
  });

  async function create(overrides: Partial<InvoiceDraft>, customerName?: string) {
    const created = await createInvoiceFirstWins(
      db,
      { draft: { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '', ...overrides } },
      'admin1',
    );
    if (customerName !== undefined) {
      // Written straight to the column, as a legacy row or another client could have stored it.
      await db.invoice.update({ where: { id: created.row.id }, data: { customerName } });
    }
    return created.row;
  }

  it('groups names that differ only in case and spacing, and keeps blank names together', async () => {
    const alpha = await create({ containerCount: 2, containerSize: '20' }, 'PT. Alpha');
    await create({ containerCount: 1, containerSize: '40HC' }, '  pt. ALPHA ');
    await create({ containerCount: 3, containerSize: 'LCL' }, '');
    await create({ containerCount: 0, containerSize: 'LCL' }, '   ');

    const recap = await listCustomerRecap(db, ALL);

    expect(recap.groups).toEqual([
      {
        customerKey: 'pt. alpha',
        customerName: expect.stringMatching(/^pt\. alpha$/i),
        invoiceCount: 2,
        count20: 2,
        count40: 1,
        countLcl: 0,
        grandTotal: alpha.grandTotal * 2,
        paymentStatuses: ['UNPAID'],
      },
      {
        customerKey: UNNAMED_CUSTOMER_KEY,
        customerName: UNNAMED_CUSTOMER_LABEL,
        invoiceCount: 2,
        count20: 0,
        count40: 0,
        countLcl: 4,
        grandTotal: alpha.grandTotal * 2,
        paymentStatuses: ['UNPAID'],
      },
    ]);
  });

  it('counts containers like the ledger rows, extra containers included', async () => {
    const row = await create({
      containerCount: 2,
      containerSize: '20',
      extraContainers: [
        { count: 1, size: '40' },
        { count: 2, size: '45HC' },
        { count: 1, size: 'lcl' },
      ],
    });

    const recap = await listCustomerRecap(db, ALL);

    expect(
      recap.groups.map(({ count20, count40, countLcl }) => ({ count20, count40, countLcl })),
    ).toEqual([{ count20: row.count20, count40: row.count40, countLcl: row.countLcl }]);
    expect(row).toMatchObject({ count20: 2, count40: 3, countLcl: 1 });
  });

  it('applies the period, tax, status and search filters like the ledger list', async () => {
    const december = await create({ invoiceDate: '2026-12-03', ppnEnabled: false }, 'SJP');
    await create({ invoiceDate: '2026-11-28', ppnEnabled: false }, 'SJP');
    await create({ invoiceDate: '2026-12-04', ppnEnabled: true }, 'SJP');
    const paid = await create({ invoiceDate: '2026-12-05', ppnEnabled: false }, 'MIP LOG');
    await db.invoice.update({
      where: { id: paid.id },
      data: { paymentStatus: 'PAID', paidAt: new Date('2026-12-06T01:00:00.000Z') },
    });

    const week = { dateFrom: '2026-11-30', dateTo: '2026-12-06' };
    const unpaidNonPpn = await listCustomerRecap(db, {
      ...week,
      ppn: 'non-ppn',
      status: 'UNPAID',
      q: '',
    });
    expect(unpaidNonPpn.groups.map((g) => [g.customerKey, g.invoiceCount])).toEqual([['sjp', 1]]);
    expect(unpaidNonPpn.summary.grandTotal).toBe(december.grandTotal);

    const months = await listCustomerRecap(db, {
      ...ALL,
      monthFrom: '2026-11',
      monthTo: '2026-12',
    });
    expect(months.summary.invoiceCount).toBe(4);

    const search = await listCustomerRecap(db, { ...ALL, q: 'mip' });
    expect(search.groups.map((g) => [g.customerKey, g.paymentStatuses])).toEqual([
      ['mip log', ['PAID']],
    ]);
  });

  it('sums every matching invoice, far past the old 500-row client limit', async () => {
    const template = await create({}, 'BULK');
    const stored = await db.invoice.findUniqueOrThrow({ where: { id: template.id } });
    const payload: Prisma.InputJsonValue = JSON.parse(JSON.stringify(ALPHA_AGRO_SAMPLE));
    await db.invoice.createMany({
      data: Array.from({ length: 520 }, (_, i) => ({
        invoiceNumber: `BULK${String(i).padStart(5, '0')}`,
        referenceNumber: stored.referenceNumber,
        customerName: 'BULK',
        invoiceDate: stored.invoiceDate,
        ppnEnabled: stored.ppnEnabled,
        grandTotal: stored.grandTotal,
        payload,
      })),
    });

    const recap = await listCustomerRecap(db, ALL);

    expect(recap.groups).toHaveLength(1);
    expect(recap.summary.invoiceCount).toBe(521);
    expect(recap.summary.grandTotal).toBe(template.grandTotal * 521);
  });

  it('lists the invoices of one recap customer, matching its key exactly', async () => {
    const first = await create({ invoiceDate: '2026-12-01' }, 'PT_A');
    const second = await create({ invoiceDate: '2026-12-02' }, ' pt_a ');
    await create({ invoiceDate: '2026-12-03' }, 'PTXA');
    const blank = await create({ invoiceDate: '2026-12-04' }, '');

    const rows = await listCustomerInvoices(db, ALL, 'pt_a');
    expect(rows.map((row) => row.id)).toEqual([first.id, second.id]);

    const unnamed = await listCustomerInvoices(db, ALL, UNNAMED_CUSTOMER_KEY);
    expect(unnamed.map((row) => row.id)).toEqual([blank.id]);
  });
});
