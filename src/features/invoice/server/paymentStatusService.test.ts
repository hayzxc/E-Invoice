import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import { INITIAL_PAYMENT_STATE } from '../logic/paymentStatus';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import type { UpdatePaymentStatusRequest } from '../schema';
import { createInvoiceFirstWins, listInvoicesPaginated, reviseInvoice } from './invoiceService';
import { toPaymentState, updatePaymentStatus } from './paymentStatusService';

describe('toPaymentState', () => {
  it('sends a partial payment date as YYYY-MM-DD', () => {
    expect(
      toPaymentState({
        paymentStatus: 'PARTIAL',
        partialPaidAt: new Date('2026-12-01T00:00:00.000Z'),
        paidAt: null,
        paymentVersion: 1,
      }),
    ).toEqual({
      paymentStatus: 'PARTIAL',
      partialPaidAt: '2026-12-01',
      paidAt: null,
      paymentVersion: 1,
    });
  });

  it('sends paidAt as an ISO timestamp', () => {
    expect(
      toPaymentState({
        paymentStatus: 'PAID',
        partialPaidAt: null,
        paidAt: new Date('2026-12-05T08:30:00.000Z'),
        paymentVersion: 2,
      }),
    ).toEqual({
      paymentStatus: 'PAID',
      partialPaidAt: null,
      paidAt: '2026-12-05T08:30:00.000Z',
      paymentVersion: 2,
    });
  });

  it('refuses a column combination the database constraint forbids', () => {
    expect(() =>
      toPaymentState({
        paymentStatus: 'PARTIAL',
        partialPaidAt: null,
        paidAt: null,
        paymentVersion: 0,
      }),
    ).toThrow();
  });
});

// Proves the optimistic concurrency against PostgreSQL. Point TEST_DATABASE_URL at a disposable,
// migrated database: every test wipes the Invoice and InvoiceSequence tables.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)('updatePaymentStatus against PostgreSQL', () => {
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

  async function createInvoice() {
    const created = await createInvoiceFirstWins(
      db,
      { draft: { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '' } },
      'admin1',
    );
    return created;
  }

  const update = (id: string, request: UpdatePaymentStatusRequest, now?: Date) =>
    updatePaymentStatus(db, id, request, 'admin2', now);

  it('starts every invoice as UNPAID with paymentVersion 0', async () => {
    const created = await createInvoice();

    expect(created.row.payment).toEqual(INITIAL_PAYMENT_STATE);
    const page = await listInvoicesPaginated(db, {
      ppn: 'all',
      status: 'UNPAID',
      q: '',
      page: 1,
      pageSize: 10,
    });
    expect(page.rows.map((r) => r.id)).toEqual([created.row.id]);
  });

  it('marks PAID, stamps paidAt, increments only paymentVersion', async () => {
    const created = await createInvoice();
    const now = new Date('2026-12-05T08:30:00.000Z');

    const result = await update(created.row.id, { paymentStatus: 'PAID', paymentVersion: 0 }, now);

    expect(result).toEqual({
      ok: true,
      id: created.row.id,
      payment: {
        paymentStatus: 'PAID',
        partialPaidAt: null,
        paidAt: '2026-12-05T08:30:00.000Z',
        paymentVersion: 1,
      },
    });
    const stored = await db.invoice.findUniqueOrThrow({ where: { id: created.row.id } });
    expect(stored.version).toBe(created.version);
    expect(stored.updatedByUsername).toBe('admin2');
  });

  it('rejects a stale paymentVersion with PAYMENT_VERSION_CONFLICT', async () => {
    const created = await createInvoice();
    await update(created.row.id, { paymentStatus: 'OVERDUE', paymentVersion: 0 });

    const result = await update(created.row.id, { paymentStatus: 'PAID', paymentVersion: 0 });

    expect(result).toEqual({ ok: false, code: 'PAYMENT_VERSION_CONFLICT' });
  });

  it('lets exactly one of two concurrent updates with the same version win', async () => {
    const created = await createInvoice();

    const results = await Promise.all([
      update(created.row.id, { paymentStatus: 'PAID', paymentVersion: 0 }),
      update(created.row.id, {
        paymentStatus: 'PARTIAL',
        partialPaidAt: '2026-12-01',
        paymentVersion: 0,
      }),
    ]);

    expect(results.map((r) => (r.ok ? 'ok' : r.code)).sort()).toEqual([
      'PAYMENT_VERSION_CONFLICT',
      'ok',
    ]);
    const stored = await db.invoice.findUniqueOrThrow({ where: { id: created.row.id } });
    expect(stored.paymentVersion).toBe(1);
  });

  it('reports NOT_FOUND for an unknown id', async () => {
    expect(await update('missing-id', { paymentStatus: 'PAID', paymentVersion: 0 })).toEqual({
      ok: false,
      code: 'NOT_FOUND',
    });
  });

  it('keeps partialPaidAt through PAID and OVERDUE and clears it on UNPAID', async () => {
    const { row } = await createInvoice();
    const partial = await update(row.id, {
      paymentStatus: 'PARTIAL',
      partialPaidAt: '2026-12-01',
      paymentVersion: 0,
    });
    const paid = await update(row.id, { paymentStatus: 'PAID', paymentVersion: 1 });
    const overdue = await update(row.id, { paymentStatus: 'OVERDUE', paymentVersion: 2 });
    const unpaid = await update(row.id, { paymentStatus: 'UNPAID', paymentVersion: 3 });

    expect(partial.ok && partial.payment.partialPaidAt).toBe('2026-12-01');
    expect(paid.ok && paid.payment.partialPaidAt).toBe('2026-12-01');
    expect(overdue.ok && overdue.payment).toMatchObject({
      partialPaidAt: '2026-12-01',
      paidAt: null,
    });
    expect(unpaid.ok && unpaid.payment).toEqual({ ...INITIAL_PAYMENT_STATE, paymentVersion: 4 });
  });

  it('does not block a revision after a status change', async () => {
    const created = await createInvoice();
    await update(created.row.id, { paymentStatus: 'PAID', paymentVersion: 0 });

    const revised = await reviseInvoice(
      db,
      created.row.id,
      {
        expectedVersion: created.version,
        draft: { ...ALPHA_AGRO_SAMPLE, invoiceNumber: created.assignedInvoiceNumber },
      },
      'admin1',
    );

    expect(revised.ok).toBe(true);
    expect(revised.ok && revised.row.payment.paymentStatus).toBe('PAID');
  });
});
