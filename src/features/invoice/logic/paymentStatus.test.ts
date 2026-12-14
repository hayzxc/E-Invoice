import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import { buildPencatatanRow, type PencatatanRow } from './pencatatan';
import {
  listInvoicesQuerySchema,
  paymentStateSchema,
  updatePaymentStatusRequestSchema,
} from '../schema';
import {
  INITIAL_PAYMENT_STATE,
  PAYMENT_STATUS_FILTER_OPTIONS,
  PAYMENT_STATUS_LABELS,
  decideStatusSelection,
  keepNewerPayment,
  ledgerBodyState,
  earliestPaymentDate,
  isPaymentDateSavable,
  paidAtToLocalDate,
  paidDateToInstant,
  paymentDateRequest,
  startPaymentDateEdit,
  resolvePaymentColumns,
} from './paymentStatus';

describe('updatePaymentStatusRequestSchema', () => {
  afterEach(() => vi.useRealTimers());
  const ok = (body: unknown) => updatePaymentStatusRequestSchema.safeParse(body).success;

  it('requires a valid partialPaidAt for PARTIAL', () => {
    expect(ok({ paymentStatus: 'PARTIAL', paymentVersion: 0 })).toBe(false);
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: '', paymentVersion: 0 })).toBe(false);
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: '2026-02-30', paymentVersion: 0 })).toBe(
      false,
    );
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: '2026-12-5', paymentVersion: 0 })).toBe(
      false,
    );
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: ' 2026-12-01', paymentVersion: 0 })).toBe(
      false,
    );
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: '1999-12-31', paymentVersion: 0 })).toBe(
      false,
    );
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: '2026-12-01', paymentVersion: 2 })).toBe(
      true,
    );
  });

  it('rejects a future payment date but accepts the WIB date just after local midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T18:30:00.000Z')); // 5 Dec 01:30 WIB
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: '2026-12-05', paymentVersion: 0 })).toBe(
      true,
    );
    expect(ok({ paymentStatus: 'PARTIAL', partialPaidAt: '2026-12-07', paymentVersion: 0 })).toBe(
      false,
    );
  });

  it('explains a future payment date in Indonesian', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T08:00:00.000Z'));
    const result = updatePaymentStatusRequestSchema.safeParse({
      paymentStatus: 'PARTIAL',
      partialPaidAt: '2027-01-01',
      paymentVersion: 0,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Tanggal pembayaran tidak boleh di masa depan');
  });

  it('requires a non-negative integer paymentVersion for every status', () => {
    const dates = { UNPAID: {}, OVERDUE: {}, PAID: { paidAt: '2026-12-01' } };
    for (const [paymentStatus, date] of Object.entries(dates)) {
      expect(ok({ paymentStatus, ...date, paymentVersion: 0 })).toBe(true);
      expect(ok({ paymentStatus, ...date, paymentVersion: -1 })).toBe(false);
      expect(ok({ paymentStatus, ...date, paymentVersion: 1.5 })).toBe(false);
      expect(ok({ paymentStatus, ...date })).toBe(false);
    }
    expect(ok({ paymentStatus: 'LUNAS', paymentVersion: 0 })).toBe(false);
  });

  it('requires a valid, non-future paidAt date for PAID', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T08:00:00.000Z'));
    expect(ok({ paymentStatus: 'PAID', paymentVersion: 0 })).toBe(false);
    expect(ok({ paymentStatus: 'PAID', paidAt: '', paymentVersion: 0 })).toBe(false);
    expect(ok({ paymentStatus: 'PAID', paidAt: '2026-02-30', paymentVersion: 0 })).toBe(false);
    expect(
      ok({ paymentStatus: 'PAID', paidAt: '2026-12-05T08:00:00.000Z', paymentVersion: 0 }),
    ).toBe(false);
    expect(ok({ paymentStatus: 'PAID', paidAt: '1999-12-31', paymentVersion: 0 })).toBe(false);
    expect(ok({ paymentStatus: 'PAID', paidAt: '2026-12-08', paymentVersion: 0 })).toBe(false);
    expect(ok({ paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 0 })).toBe(true);
  });
});

describe('listInvoicesQuerySchema status', () => {
  it('defaults to ALL and rejects unknown statuses', () => {
    expect(listInvoicesQuerySchema.parse({}).status).toBe('ALL');
    expect(listInvoicesQuerySchema.parse({ status: 'PAID' }).status).toBe('PAID');
    expect(listInvoicesQuerySchema.safeParse({ status: 'paid' }).success).toBe(false);
  });
});

describe('resolvePaymentColumns', () => {
  it('stores the picked paid-off date for PAID and keeps partialPaidAt', () => {
    expect(
      resolvePaymentColumns({ paymentStatus: 'PAID', paidAt: '2026-12-03', paymentVersion: 1 }),
    ).toEqual({
      paymentStatus: 'PAID',
      paidAt: new Date('2026-12-03T12:00:00.000Z'),
    });
  });

  it('stores the partial date and clears paidAt for PARTIAL', () => {
    expect(
      resolvePaymentColumns({
        paymentStatus: 'PARTIAL',
        partialPaidAt: '2026-12-01',
        paymentVersion: 0,
      }),
    ).toEqual({
      paymentStatus: 'PARTIAL',
      paidAt: null,
      partialPaidAt: new Date('2026-12-01T00:00:00.000Z'),
    });
  });

  it('clears both dates for UNPAID', () => {
    expect(resolvePaymentColumns({ paymentStatus: 'UNPAID', paymentVersion: 3 })).toEqual({
      paymentStatus: 'UNPAID',
      paidAt: null,
      partialPaidAt: null,
    });
  });

  it('clears paidAt but keeps partialPaidAt for OVERDUE', () => {
    expect(resolvePaymentColumns({ paymentStatus: 'OVERDUE', paymentVersion: 3 })).toEqual({
      paymentStatus: 'OVERDUE',
      paidAt: null,
    });
  });
});

describe('paid-off date round trip', () => {
  it('reads a picked date back unchanged in the time zone the tests run in', () => {
    const stored = paidDateToInstant('2026-12-03').toISOString();
    expect(paidAtToLocalDate(stored)).toBe('2026-12-03');
  });

  it('reads an instant stamped before dates could be picked as its local date', () => {
    const instant = new Date(2026, 11, 5, 23, 30); // 5 Dec 23:30 local time
    expect(paidAtToLocalDate(instant.toISOString())).toBe('2026-12-05');
  });
});

describe('paymentStateSchema', () => {
  it('rejects combinations the database forbids', () => {
    const v = { paymentVersion: 0 };
    const parses = (state: object) => paymentStateSchema.safeParse({ ...v, ...state }).success;
    expect(parses({ paymentStatus: 'PARTIAL', partialPaidAt: null, paidAt: null })).toBe(false);
    expect(parses({ paymentStatus: 'PAID', partialPaidAt: null, paidAt: null })).toBe(false);
    expect(parses({ paymentStatus: 'UNPAID', partialPaidAt: '2026-12-01', paidAt: null })).toBe(
      false,
    );
    expect(
      parses({ paymentStatus: 'OVERDUE', partialPaidAt: null, paidAt: '2026-12-05T08:00:00.000Z' }),
    ).toBe(false);
    expect(paymentStateSchema.safeParse(INITIAL_PAYMENT_STATE).success).toBe(true);
  });

  it('accepts a paid invoice that was partially paid before', () => {
    expect(
      paymentStateSchema.safeParse({
        paymentStatus: 'PAID',
        partialPaidAt: '2026-12-01',
        paidAt: '2026-12-05T08:00:00.000Z',
        paymentVersion: 2,
      }).success,
    ).toBe(true);
  });
});

describe('labels', () => {
  it('uses the Indonesian status labels', () => {
    expect(PAYMENT_STATUS_LABELS).toEqual({
      UNPAID: 'Belum Terbayar',
      PARTIAL: 'Terbayar Sebagian',
      PAID: 'Terbayar',
      OVERDUE: 'Jatuh Tempo',
    });
  });

  it('lists the filter options with Semua first', () => {
    expect(PAYMENT_STATUS_FILTER_OPTIONS.map((o) => o.value)).toEqual([
      'ALL',
      'UNPAID',
      'PARTIAL',
      'PAID',
      'OVERDUE',
    ]);
    expect(PAYMENT_STATUS_FILTER_OPTIONS[0]?.label).toBe('Semua');
  });
});

describe('keepNewerPayment', () => {
  function row(id: string, paymentVersion: number): PencatatanRow {
    return buildPencatatanRow({
      id,
      invoiceNumber: id,
      referenceNumber: '',
      customerName: 'ALPHA AGRO',
      invoiceDate: ALPHA_AGRO_SAMPLE.invoiceDate,
      ppnEnabled: ALPHA_AGRO_SAMPLE.ppnEnabled,
      grandTotal: 0,
      ket: '',
      tbk: '',
      isRevised: false,
      version: 1,
      payment: { ...INITIAL_PAYMENT_STATE, paymentVersion },
      payload: ALPHA_AGRO_SAMPLE,
    });
  }

  it('keeps a locally newer payment over a stale fetched row', () => {
    const result = keepNewerPayment([row('a', 2)], [row('a', 1), row('b', 0)]);
    expect(result.map((r) => [r.id, r.payment.paymentVersion])).toEqual([
      ['a', 2],
      ['b', 0],
    ]);
  });

  it('takes the fetched payment when it is newer or equal', () => {
    expect(keepNewerPayment([row('a', 1)], [row('a', 3)])[0]?.payment.paymentVersion).toBe(3);
    expect(keepNewerPayment([row('a', 2)], [row('a', 2)])[0]?.payment.paymentVersion).toBe(2);
  });

  it('keeps the other fetched columns of a row whose payment it preserves', () => {
    const fetched = { ...row('a', 1), tbk: 'baru' };
    expect(keepNewerPayment([row('a', 2)], [fetched])[0]?.tbk).toBe('baru');
  });
});

describe('ledgerBodyState', () => {
  it('keeps the rows on screen during a reload or after it failed', () => {
    expect(ledgerBodyState({ loading: true, failed: false, rowCount: 12 })).toBe('rows');
    expect(ledgerBodyState({ loading: false, failed: true, rowCount: 12 })).toBe('rows');
  });

  it('shows the spinner, never the empty state, while nothing is on screen yet', () => {
    expect(ledgerBodyState({ loading: true, failed: false, rowCount: 0 })).toBe('loading');
    expect(ledgerBodyState({ loading: true, failed: true, rowCount: 0 })).toBe('loading');
  });

  it('shows the error state when the load failed with nothing to show', () => {
    expect(ledgerBodyState({ loading: false, failed: true, rowCount: 0 })).toBe('error');
  });

  it('shows the empty state once a load returned no rows', () => {
    expect(ledgerBodyState({ loading: false, failed: false, rowCount: 0 })).toBe('empty');
    expect(ledgerBodyState({ loading: false, failed: false, rowCount: 3 })).toBe('rows');
  });
});

describe('decideStatusSelection', () => {
  const today = '2026-12-08';
  const partial = {
    paymentStatus: 'PARTIAL',
    partialPaidAt: '2026-12-01',
    paidAt: null,
    paymentVersion: 4,
  } as const;

  it('ignores picking the status the invoice already has', () => {
    expect(
      decideStatusSelection({ ...INITIAL_PAYMENT_STATE, paymentVersion: 2 }, 'UNPAID', today),
    ).toEqual({
      kind: 'none',
    });
  });

  it('submits a status without a date with the version the row holds', () => {
    expect(decideStatusSelection(partial, 'OVERDUE', today)).toEqual({
      kind: 'submit',
      request: { paymentStatus: 'OVERDUE', paymentVersion: 4 },
    });
  });

  it('opens the date form for PARTIAL, prefilled and pinned to the current version', () => {
    expect(decideStatusSelection(INITIAL_PAYMENT_STATE, 'PARTIAL', today)).toEqual({
      kind: 'openDateForm',
      form: { status: 'PARTIAL', date: '', baseVersion: 0 },
    });
  });

  it('opens the date form for PAID instead of saving, starting at today', () => {
    expect(decideStatusSelection(partial, 'PAID', today)).toEqual({
      kind: 'openDateForm',
      form: { status: 'PAID', date: today, baseVersion: 4 },
    });
  });
});

describe('startPaymentDateEdit', () => {
  it('lets the payment date of a PARTIAL invoice be corrected', () => {
    expect(
      startPaymentDateEdit(
        { paymentStatus: 'PARTIAL', partialPaidAt: '2026-12-01', paidAt: null, paymentVersion: 4 },
        'PARTIAL',
        '2026-12-08',
      ),
    ).toEqual({ status: 'PARTIAL', date: '2026-12-01', baseVersion: 4 });
  });

  it('lets the paid-off date of a PAID invoice be corrected', () => {
    expect(
      startPaymentDateEdit(
        {
          paymentStatus: 'PAID',
          partialPaidAt: null,
          paidAt: paidDateToInstant('2026-12-03').toISOString(),
          paymentVersion: 5,
        },
        'PAID',
        '2026-12-08',
      ),
    ).toEqual({ status: 'PAID', date: '2026-12-03', baseVersion: 5 });
  });
});

describe('earliestPaymentDate and isPaymentDateSavable', () => {
  const overdue = {
    paymentStatus: 'OVERDUE',
    partialPaidAt: '2026-12-02',
    paidAt: null,
    paymentVersion: 2,
  } as const;

  it('keeps the paid-off date on or after the partial payment', () => {
    const form = { status: 'PAID', date: '2026-12-01', baseVersion: 2 } as const;
    expect(earliestPaymentDate(form, overdue)).toBe('2026-12-02');
    expect(earliestPaymentDate({ ...form, status: 'PARTIAL' }, overdue)).toBeNull();
    expect(earliestPaymentDate(form, INITIAL_PAYMENT_STATE)).toBeNull();
  });

  it('accepts only a filled date between min and today', () => {
    expect(isPaymentDateSavable('', '2026-12-08', null)).toBe(false);
    expect(isPaymentDateSavable('2026-12-09', '2026-12-08', null)).toBe(false);
    expect(isPaymentDateSavable('2026-12-01', '2026-12-08', '2026-12-02')).toBe(false);
    expect(isPaymentDateSavable('2026-12-02', '2026-12-08', '2026-12-02')).toBe(true);
    expect(isPaymentDateSavable('2026-12-08', '2026-12-08', null)).toBe(true);
  });
});

describe('paymentDateRequest', () => {
  it('sends the version the form was opened with, so a change meanwhile becomes a 409', () => {
    // Form opened at version 2; another admin's change has since moved the row to version 3.
    expect(paymentDateRequest({ status: 'PARTIAL', date: '2026-12-01', baseVersion: 2 })).toEqual({
      paymentStatus: 'PARTIAL',
      partialPaidAt: '2026-12-01',
      paymentVersion: 2,
    });
  });

  it('sends the picked paid-off date for PAID', () => {
    expect(paymentDateRequest({ status: 'PAID', date: '2026-12-03', baseVersion: 4 })).toEqual({
      paymentStatus: 'PAID',
      paidAt: '2026-12-03',
      paymentVersion: 4,
    });
  });
});
