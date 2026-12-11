import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import type { LedgerTotals } from '@/features/invoice/logic/pencatatan';
import * as invoiceService from '@/features/invoice/server/invoiceService';
import { GET } from './route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/invoice/server/invoiceService');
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

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  signInAs('hari');
});

describe('GET /api/invoices/totals', () => {
  it('sums every page of the validated filters', async () => {
    vi.mocked(invoiceService.listInvoiceTotals).mockResolvedValue(totals);

    const res = await GET(
      get('http://localhost/api/invoices/totals?monthFrom=2026-01&monthTo=2026-05&ppn=ppn&q=SJP'),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(totals);
    expect(invoiceService.listInvoiceTotals).toHaveBeenCalledWith(expect.anything(), {
      monthFrom: '2026-01',
      monthTo: '2026-05',
      ppn: 'ppn',
      status: 'ALL',
      q: 'SJP',
    });
  });

  it.each(['hari', 'ana', 'dila', 'eva', 'test'])(
    'gives admin %s the same access',
    async (user) => {
      signInAs(user);
      vi.mocked(invoiceService.listInvoiceTotals).mockResolvedValue(totals);

      expect((await GET(get('http://localhost/api/invoices/totals'))).status).toBe(200);
    },
  );

  it('answers 401 without a session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });

    const res = await GET(
      get('http://localhost/api/invoices/totals', { origin: 'http://localhost' }),
    );

    expect(res.status).toBe(401);
    expect(invoiceService.listInvoiceTotals).not.toHaveBeenCalled();
  });

  it('rejects mixed period filters with 400', async () => {
    const res = await GET(
      get('http://localhost/api/invoices/totals?month=2026-12&dateFrom=2026-12-01'),
    );

    expect(res.status).toBe(400);
    expect(invoiceService.listInvoiceTotals).not.toHaveBeenCalled();
  });

  it('returns 503 without leaking internal error details', async () => {
    vi.mocked(invoiceService.listInvoiceTotals).mockRejectedValue(
      new Error('ECONNREFUSED 10.0.0.5'),
    );

    const res = await GET(get('http://localhost/api/invoices/totals'));

    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('ECONNREFUSED');
  });
});
