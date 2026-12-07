import { describe, expect, it, vi } from 'vitest';
import type { LedgerTotals, PencatatanPage, PencatatanRow } from '../logic/pencatatan';
import { INITIAL_PAYMENT_STATE } from '../logic/paymentStatus';
import type { LedgerFilters } from '../logic/ledgerUrlState';
import type { CustomerRecap } from '../logic/customerRecap';
import {
  SessionExpiredError,
  fetchAllLedgerRows,
  fetchCustomerInvoices,
  fetchCustomerRecap,
  fetchLedgerPage,
  fetchLedgerTotals,
} from './ledgerApi';

function row(id: string): PencatatanRow {
  return {
    id,
    templateType: 'fumigation',
    isRevised: false,
    version: 1,
    payment: INITIAL_PAYMENT_STATE,
    wo: '',
    noSertifikat: '',
    tanggalPelaksanaan: '',
    invoiceNo: id,
    invoiceDate: '2026-12-01',
    customer: 'SJP',
    shipper: '',
    destination: '',
    ket: '',
    count20: 0,
    count40: 0,
    countLcl: 0,
    noContainer: '',
    tbk: '',
    ppnEnabled: false,
    fees: {},
    ppnAmount: 0,
    pphAmount: 0,
    grandTotal: 1000,
  };
}

/** A fake server holding `total` rows named r1..rN, answering pages of the requested size. */
function fakeServer(total: number, grandTotal = total * 1000) {
  const all = Array.from({ length: total }, (_, i) => row(`r${i + 1}`));
  return vi.fn(async (page: number, pageSize: number): Promise<PencatatanPage> => {
    const start = (page - 1) * pageSize;
    return {
      rows: all.slice(start, start + pageSize),
      pagination: {
        page,
        pageSize,
        totalCount: total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      summary: { grandTotal },
    };
  });
}

describe('fetchAllLedgerRows', () => {
  it('fetches every page so a recap covers all matching invoices, not only the first page', async () => {
    const fetchPage = fakeServer(230);
    const result = await fetchAllLedgerRows(fetchPage, { pageSize: 100, maxRows: 500 });

    expect(fetchPage.mock.calls.map(([page]) => page)).toEqual([1, 2, 3]);
    expect(result.rows).toHaveLength(230);
    expect(result.rows.at(-1)?.id).toBe('r230');
    expect(result).toMatchObject({
      totalCount: 230,
      truncated: false,
      summary: { grandTotal: 230_000 },
    });
  });

  it('makes a single request when everything fits on the first page', async () => {
    const fetchPage = fakeServer(7);
    const result = await fetchAllLedgerRows(fetchPage, { pageSize: 100, maxRows: 500 });
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(result.rows).toHaveLength(7);
  });

  it('stops at maxRows and reports that the result was cut off', async () => {
    const fetchPage = fakeServer(640);
    const result = await fetchAllLedgerRows(fetchPage, { pageSize: 100, maxRows: 500 });
    expect(fetchPage).toHaveBeenCalledTimes(5);
    expect(result.rows).toHaveLength(500);
    expect(result).toMatchObject({ totalCount: 640, truncated: true });
  });

  it('drops a row repeated across pages when the data shifted between requests', async () => {
    const fetchPage = vi.fn(async (page: number): Promise<PencatatanPage> => ({
      rows: page === 1 ? [row('a'), row('b')] : [row('b'), row('c')],
      pagination: { page, pageSize: 2, totalCount: 4, totalPages: 2 },
      summary: { grandTotal: 4000 },
    }));
    const result = await fetchAllLedgerRows(fetchPage, { pageSize: 2, maxRows: 500 });
    expect(result.rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('fetchLedgerPage', () => {
  const filters: LedgerFilters = {
    period: { mode: 'months', monthFrom: '2026-01', monthTo: '2026-05' },
    ppn: 'all',
    status: 'PAID',
    q: '',
  };
  const emptyPage: PencatatanPage = {
    rows: [],
    pagination: { page: 1, pageSize: 50, totalCount: 0, totalPages: 1 },
    summary: { grandTotal: 0 },
  };

  it('requests the filtered page from the invoices API', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(emptyPage)));
    await expect(fetchLedgerPage(filters, 2, 50, undefined, fetchFn)).resolves.toEqual(emptyPage);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/invoices?page=2&pageSize=50&monthFrom=2026-01&monthTo=2026-05&status=PAID',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('throws SessionExpiredError when the login session ended', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }));
    await expect(fetchLedgerPage(filters, 1, 50, undefined, fetchFn)).rejects.toBeInstanceOf(
      SessionExpiredError,
    );
  });

  it('throws the API error message for a rejected filter', async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ error: 'Filter pencatatan tidak valid.' }), { status: 400 }),
    );
    await expect(fetchLedgerPage(filters, 1, 50, undefined, fetchFn)).rejects.toThrow(
      'Filter pencatatan tidak valid.',
    );
  });
});

describe('fetchLedgerTotals', () => {
  const filters: LedgerFilters = {
    period: { mode: 'months', monthFrom: '2026-11', monthTo: '2026-12' },
    ppn: 'all',
    status: 'ALL',
    q: 'sjp',
  };
  const totals: LedgerTotals = {
    feeColumns: ['Fumigation'],
    fees: { Fumigation: 900_000 },
    count20: 1,
    count40: 0,
    countLcl: 0,
    ppnAmount: 99_000,
    pphAmount: 0,
    grandTotal: 999_000,
    showPpnCol: true,
    showPphCol: false,
  };

  it('asks the totals endpoint for the filters, never for a page', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(totals)));
    const signal = new AbortController().signal;

    await expect(fetchLedgerTotals(filters, signal, fetchFn)).resolves.toEqual(totals);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/invoices/totals?monthFrom=2026-11&monthTo=2026-12&q=sjp',
      { cache: 'no-store', signal },
    );
  });

  it('throws SessionExpiredError when the login session ended', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }));
    await expect(fetchLedgerTotals(filters, undefined, fetchFn)).rejects.toBeInstanceOf(
      SessionExpiredError,
    );
  });

  it('refuses a response that is not ledger totals, with the server message', async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ error: 'Filter total tidak valid.' }), { status: 400 }),
    );
    await expect(fetchLedgerTotals(filters, undefined, fetchFn)).rejects.toThrow(
      'Filter total tidak valid.',
    );
  });
});

describe('fetchCustomerRecap', () => {
  const filters: LedgerFilters = {
    period: { mode: 'week', dateFrom: '2026-11-30', dateTo: '2026-12-06' },
    ppn: 'non-ppn',
    status: 'UNPAID',
    q: '',
  };
  const recap: CustomerRecap = {
    groups: [
      {
        customerKey: 'sjp',
        customerName: 'SJP',
        invoiceCount: 2,
        count20: 1,
        count40: 0,
        countLcl: 0,
        grandTotal: 750_000,
        paymentStatuses: ['UNPAID'],
      },
    ],
    summary: {
      customerCount: 1,
      invoiceCount: 2,
      count20: 1,
      count40: 0,
      countLcl: 0,
      grandTotal: 750_000,
    },
  };

  it('asks the recap endpoint for the filters, with no pagination', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(recap)));
    const signal = new AbortController().signal;

    await expect(fetchCustomerRecap(filters, signal, fetchFn)).resolves.toEqual(recap);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/invoices/recap?dateFrom=2026-11-30&dateTo=2026-12-06&ppn=non-ppn&status=UNPAID',
      { cache: 'no-store', signal },
    );
  });

  it('throws SessionExpiredError when the login session ended', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }));
    await expect(fetchCustomerRecap(filters, undefined, fetchFn)).rejects.toBeInstanceOf(
      SessionExpiredError,
    );
  });

  it('refuses a response that is not a recap', async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ groups: [{ customerKey: 1 }] })),
    );
    await expect(fetchCustomerRecap(filters, undefined, fetchFn)).rejects.toThrow(
      'Gagal memuat rekap customer.',
    );
  });

  it('throws the API error message for a rejected filter', async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ error: 'Filter rekap tidak valid.' }), { status: 400 }),
    );
    await expect(fetchCustomerRecap(filters, undefined, fetchFn)).rejects.toThrow(
      'Filter rekap tidak valid.',
    );
  });
});

describe('fetchCustomerInvoices', () => {
  const filters: LedgerFilters = {
    period: { mode: 'months', monthFrom: '2026-12', monthTo: '2026-12' },
    ppn: 'all',
    status: 'PAID',
    q: '',
  };

  it('asks for the invoices of one customer key within the filters', async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ rows: [row('a'), row('b')] })),
    );

    const rows = await fetchCustomerInvoices(filters, 'pt. alpha & co', undefined, fetchFn);

    expect(rows.map((r) => r.id)).toEqual(['a', 'b']);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/invoices/recap/customer?monthFrom=2026-12&monthTo=2026-12&status=PAID&customerKey=pt.+alpha+%26+co',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('throws SessionExpiredError when the login session ended', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }));
    await expect(fetchCustomerInvoices(filters, 'sjp', undefined, fetchFn)).rejects.toBeInstanceOf(
      SessionExpiredError,
    );
  });

  it('throws when the response has no rows', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('{}', { status: 503 }));
    await expect(fetchCustomerInvoices(filters, 'sjp', undefined, fetchFn)).rejects.toThrow(
      'Gagal memuat detail invoice customer.',
    );
  });
});
