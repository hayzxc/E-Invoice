import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import type { CustomerRecap } from '@/features/invoice/logic/customerRecap';
import * as recapService from '@/features/invoice/server/invoiceRecapService';
import { GET } from './route';
import { GET as GET_CUSTOMER } from './customer/route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/invoice/server/invoiceRecapService');
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));

const AUTH_HEADERS = { cookie: 'einvoice_session=raw-token', origin: 'http://localhost' };

function get(url: string, headers: Record<string, string> = AUTH_HEADERS) {
  return new NextRequest(url, { headers });
}

function signInAs(username: string) {
  vi.mocked(authenticateSessionToken).mockResolvedValue({
    ok: true,
    user: { id: `id-${username}`, username, displayName: username, role: 'ADMIN' as const },
    sessionId: 's1',
  });
}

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

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  signInAs('hari');
});

describe('GET /api/invoices/recap', () => {
  it('passes the validated filters, without pagination, to the recap service', async () => {
    vi.mocked(recapService.listCustomerRecap).mockResolvedValue(recap);

    const res = await GET(
      get(
        'http://localhost/api/invoices/recap?monthFrom=2026-01&monthTo=2026-05&ppn=ppn&status=UNPAID&q=SJP',
      ),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(recap);
    expect(recapService.listCustomerRecap).toHaveBeenCalledWith(expect.anything(), {
      monthFrom: '2026-01',
      monthTo: '2026-05',
      ppn: 'ppn',
      status: 'UNPAID',
      q: 'SJP',
    });
  });

  it('accepts a weekly date range', async () => {
    vi.mocked(recapService.listCustomerRecap).mockResolvedValue(recap);

    const res = await GET(
      get('http://localhost/api/invoices/recap?dateFrom=2026-11-30&dateTo=2026-12-06&status=PAID'),
    );

    expect(res.status).toBe(200);
    expect(recapService.listCustomerRecap).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ dateFrom: '2026-11-30', dateTo: '2026-12-06', status: 'PAID' }),
    );
  });

  it.each(['hari', 'ana', 'dila', 'eva', 'test'])(
    'gives admin %s the same access',
    async (user) => {
      signInAs(user);
      vi.mocked(recapService.listCustomerRecap).mockResolvedValue(recap);

      expect((await GET(get('http://localhost/api/invoices/recap?status=UNPAID'))).status).toBe(
        200,
      );
    },
  );

  it('answers 401 without a session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });
    const res = await GET(
      get('http://localhost/api/invoices/recap', { origin: 'http://localhost' }),
    );

    expect(res.status).toBe(401);
    expect(recapService.listCustomerRecap).not.toHaveBeenCalled();
  });

  it('rejects mixed period filters with 400', async () => {
    const res = await GET(
      get('http://localhost/api/invoices/recap?month=2026-12&monthFrom=2026-01'),
    );

    expect(res.status).toBe(400);
    expect(recapService.listCustomerRecap).not.toHaveBeenCalled();
  });

  it('returns 503 without leaking internal error details', async () => {
    vi.mocked(recapService.listCustomerRecap).mockRejectedValue(new Error('ECONNREFUSED 10.0.0.5'));

    const res = await GET(get('http://localhost/api/invoices/recap'));

    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('ECONNREFUSED');
  });
});

describe('GET /api/invoices/recap/customer', () => {
  it('lists the invoices of one customer key within the filters', async () => {
    vi.mocked(recapService.listCustomerInvoices).mockResolvedValue([]);

    const res = await GET_CUSTOMER(
      get(
        `http://localhost/api/invoices/recap/customer?customerKey=${encodeURIComponent('pt. alpha/b')}&monthFrom=2026-12&monthTo=2026-12&status=OVERDUE`,
      ),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [] });
    expect(recapService.listCustomerInvoices).toHaveBeenCalledWith(
      expect.anything(),
      { monthFrom: '2026-12', monthTo: '2026-12', ppn: 'all', status: 'OVERDUE', q: '' },
      'pt. alpha/b',
    );
  });

  it('rejects a request without a customer key with 400', async () => {
    const res = await GET_CUSTOMER(get('http://localhost/api/invoices/recap/customer?status=PAID'));

    expect(res.status).toBe(400);
    expect(recapService.listCustomerInvoices).not.toHaveBeenCalled();
  });

  it('answers 401 without a session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });
    const res = await GET_CUSTOMER(
      get('http://localhost/api/invoices/recap/customer?customerKey=sjp', {
        origin: 'http://localhost',
      }),
    );

    expect(res.status).toBe(401);
    expect(recapService.listCustomerInvoices).not.toHaveBeenCalled();
  });

  it('returns 503 when the database is unavailable', async () => {
    vi.mocked(recapService.listCustomerInvoices).mockRejectedValue(new Error('timeout'));

    const res = await GET_CUSTOMER(
      get('http://localhost/api/invoices/recap/customer?customerKey=sjp'),
    );

    expect(res.status).toBe(503);
  });
});
