import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import { INITIAL_PAYMENT_STATE } from '../logic/paymentStatus';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import { paymentStateSchema, type PaymentState, type UpdatePaymentStatusRequest } from '../schema';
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

  it.each([
    ['UNPAID with a partial date', 'UNPAID', new Date('2026-12-01T00:00:00.000Z'), null],
    ['UNPAID with paidAt', 'UNPAID', null, new Date('2026-12-05T08:30:00.000Z')],
    ['PARTIAL with paidAt', 'PARTIAL', new Date('2026-12-01T00:00:00.000Z'), new Date()],
    ['OVERDUE with paidAt', 'OVERDUE', null, new Date('2026-12-05T08:30:00.000Z')],
    ['PAID without paidAt', 'PAID', null, null],
  ] as const)('refuses %s', (_name, paymentStatus, partialPaidAt, paidAt) => {
    expect(() =>
      toPaymentState({ paymentStatus, partialPaidAt, paidAt, paymentVersion: 3 }),
    ).toThrow(/Invoice_payment_columns_check/);
  });

  it('keeps an earlier partial date on OVERDUE and PAID', () => {
    const partialPaidAt = new Date('2026-11-20T00:00:00.000Z');
    expect(
      toPaymentState({ paymentStatus: 'OVERDUE', partialPaidAt, paidAt: null, paymentVersion: 4 }),
    ).toEqual({
      paymentStatus: 'OVERDUE',
      partialPaidAt: '2026-11-20',
      paidAt: null,
      paymentVersion: 4,
    });
    expect(
      toPaymentState({
        paymentStatus: 'PAID',
        partialPaidAt,
        paidAt: new Date('2026-12-05T08:30:00.000Z'),
        paymentVersion: 5,
      }),
    ).toEqual({
      paymentStatus: 'PAID',
      partialPaidAt: '2026-11-20',
      paidAt: '2026-12-05T08:30:00.000Z',
      paymentVersion: 5,
    });
  });

  describe('on the hot read path', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('narrows the columns without running the Zod schema for every row', () => {
      const parse = vi.spyOn(paymentStateSchema, 'parse');
      const safeParse = vi.spyOn(paymentStateSchema, 'safeParse');

      const state = toPaymentState({
        paymentStatus: 'UNPAID',
        partialPaidAt: null,
        paidAt: null,
        paymentVersion: 0,
      });

      expect(state).toEqual(INITIAL_PAYMENT_STATE);
      expect(parse).not.toHaveBeenCalled();
      expect(safeParse).not.toHaveBeenCalled();
    });

    it('returns a value the API schema accepts for every status', () => {
      const states: PaymentState[] = [
        toPaymentState({
          paymentStatus: 'UNPAID',
          partialPaidAt: null,
          paidAt: null,
          paymentVersion: 0,
        }),
        toPaymentState({
          paymentStatus: 'PARTIAL',
          partialPaidAt: new Date('2026-12-01T00:00:00.000Z'),
          paidAt: null,
          paymentVersion: 1,
        }),
        toPaymentState({
          paymentStatus: 'OVERDUE',
          partialPaidAt: null,
          paidAt: null,
          paymentVersion: 2,
        }),
        toPaymentState({
          paymentStatus: 'PAID',
          partialPaidAt: null,
          paidAt: new Date('2026-12-05T08:30:00.000Z'),
          paymentVersion: 3,
        }),
      ];
      vi.restoreAllMocks();
      for (const state of states) {
        expect(paymentStateSchema.safeParse(state).success).toBe(true);
      }
    });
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

  const update = (id: string, request: UpdatePaymentStatusRequest) =>
    updatePaymentStatus(db, id, request, 'admin2');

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

  it('marks PAID on the picked date, increments only paymentVersion', async () => {
    const created = await createInvoice();

    const result = await update(created.row.id, {
      paymentStatus: 'PAID',
      paidAt: '2026-12-03',
      paymentVersion: 0,
    });

    expect(result).toEqual({
      ok: true,
      id: created.row.id,
      payment: {
        paymentStatus: 'PAID',
        partialPaidAt: null,
        paidAt: '2026-12-03T12:00:00.000Z',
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

    const result = await update(created.row.id, {
      paymentStatus: 'PAID',
      paidAt: '2026-12-05',
      paymentVersion: 0,
    });

    expect(result).toEqual({ ok: false, code: 'PAYMENT_VERSION_CONFLICT' });
  });

  it('lets exactly one of two concurrent updates with the same version win', async () => {
    const created = await createInvoice();

    const results = await Promise.all([
      update(created.row.id, { paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 0 }),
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
    expect(
      await update('missing-id', {
        paymentStatus: 'PAID',
        paidAt: '2026-12-05',
        paymentVersion: 0,
      }),
    ).toEqual({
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
    const paid = await update(row.id, {
      paymentStatus: 'PAID',
      paidAt: '2026-12-05',
      paymentVersion: 1,
    });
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
    await update(created.row.id, {
      paymentStatus: 'PAID',
      paidAt: '2026-12-05',
      paymentVersion: 0,
    });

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
