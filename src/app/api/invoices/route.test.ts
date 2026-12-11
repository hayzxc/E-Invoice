import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPencatatanRow } from '@/features/invoice/logic/pencatatan';
import { INITIAL_PAYMENT_STATE } from '@/features/invoice/logic/paymentStatus';
import { ALPHA_AGRO_SAMPLE } from '@/features/invoice/samples';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import * as service from '@/features/invoice/server/invoiceService';
import { GET, POST } from './route';
import { GET as GET_NEXT_NUMBER } from './next-number/route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/invoice/server/invoiceService');
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));

const ADMIN = { id: 'u1', username: 'admin1', displayName: 'Admin Satu', role: 'ADMIN' as const };
const AUTH_HEADERS = { cookie: 'einvoice_session=raw-token', origin: 'http://localhost' };

function get(url: string, headers: Record<string, string> = AUTH_HEADERS) {
  return new NextRequest(url, { headers });
}

function sampleRow() {
  return buildPencatatanRow({
    id: 'inv-1',
    invoiceNumber: '0002',
    referenceNumber: ALPHA_AGRO_SAMPLE.referenceNumber,
    customerName: 'ALPHA AGRO',
    invoiceDate: ALPHA_AGRO_SAMPLE.invoiceDate,
    ppnEnabled: ALPHA_AGRO_SAMPLE.ppnEnabled,
    grandTotal: 0,
    ket: '',
    tbk: '',
    isRevised: false,
    version: 1,
    payment: INITIAL_PAYMENT_STATE,
    payload: ALPHA_AGRO_SAMPLE,
  });
}

const emptyPage = {
  rows: [],
  pagination: { page: 2, pageSize: 10, totalCount: 0, totalPages: 1 },
  summary: { grandTotal: 0 },
};

function post(body: string, headers: Record<string, string> = AUTH_HEADERS) {
  return new NextRequest('http://localhost/api/invoices', { method: 'POST', body, headers });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user: ADMIN, sessionId: 's1' });
});

describe('GET /api/invoices', () => {
  it('lets a VIEWER account read the ledger', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: true,
      user: { ...ADMIN, role: 'VIEWER' },
      sessionId: 's2',
    });
    vi.mocked(service.listInvoicesPaginated).mockResolvedValue(emptyPage);

    const res = await GET(get('http://localhost/api/invoices?month=2026-11'));

    expect(res.status).toBe(200);
  });

  it('passes the validated query to the paginated service', async () => {
    vi.mocked(service.listInvoicesPaginated).mockResolvedValue(emptyPage);

    const res = await GET(
      get('http://localhost/api/invoices?month=2026-11&ppn=ppn&page=2&pageSize=10'),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(emptyPage);
    expect(service.listInvoicesPaginated).toHaveBeenCalledWith(expect.anything(), {
      month: '2026-11',
      ppn: 'ppn',
      status: 'ALL',
      q: '',
      page: 2,
      pageSize: 10,
    });
  });

  it('rejects an unknown status filter with 400', async () => {
    const res = await GET(get('http://localhost/api/invoices?status=LUNAS'));

    expect(res.status).toBe(400);
    expect(service.listInvoicesPaginated).not.toHaveBeenCalled();
  });

  it('passes the status filter to the service', async () => {
    vi.mocked(service.listInvoicesPaginated).mockResolvedValue(emptyPage);

    const res = await GET(get('http://localhost/api/invoices?status=PAID'));

    expect(res.status).toBe(200);
    expect(service.listInvoicesPaginated).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'PAID' }),
    );
  });

  it('rejects a page size above the maximum with 400', async () => {
    const res = await GET(get('http://localhost/api/invoices?pageSize=101'));

    expect(res.status).toBe(400);
    expect(service.listInvoicesPaginated).not.toHaveBeenCalled();
  });

  it('returns 503 without leaking internal error details', async () => {
    vi.mocked(service.listInvoicesPaginated).mockRejectedValue(new Error('ECONNREFUSED 10.0.0.5'));

    const res = await GET(get('http://localhost/api/invoices'));
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
  });
});

describe('POST /api/invoices', () => {
  it('refuses a VIEWER account with 403 and never creates an invoice', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: true,
      user: { ...ADMIN, role: 'VIEWER' },
      sessionId: 's2',
    });

    const response = await POST(post(JSON.stringify({})));

    expect(response.status).toBe(403);
    expect(service.createInvoiceFirstWins).not.toHaveBeenCalled();
  });

  it('creates a new invoice with 201 and returns the assigned number', async () => {
    const created = {
      row: sampleRow(),
      assignedInvoiceNumber: '0002',
      numberWasBumped: true,
      version: 1,
    };
    vi.mocked(service.createInvoiceFirstWins).mockResolvedValue(created);

    const response = await POST(
      post(
        JSON.stringify({
          draft: { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '0001' },
          previewedInvoiceNumber: '0001',
        }),
      ),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(created);
    expect(service.createInvoiceFirstWins).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ previewedInvoiceNumber: '0001' }),
      'admin1',
    );
  });

  it('takes the audit actor from the session, never from the request body', async () => {
    vi.mocked(service.createInvoiceFirstWins).mockResolvedValue({
      row: sampleRow(),
      assignedInvoiceNumber: '0001',
      numberWasBumped: false,
      version: 1,
    });

    await POST(
      post(
        JSON.stringify({
          draft: ALPHA_AGRO_SAMPLE,
          createdByUsername: 'forged',
          actorUsername: 'forged',
        }),
      ),
    );

    const [, input, actor] = vi.mocked(service.createInvoiceFirstWins).mock.calls[0] ?? [];
    expect(actor).toBe('admin1');
    expect(JSON.stringify(input)).not.toContain('forged');
  });

  it('rejects an invalid draft with 400', async () => {
    const response = await POST(post(JSON.stringify({ draft: { invoiceNumber: '' } })));

    expect(response.status).toBe(400);
    expect(service.createInvoiceFirstWins).not.toHaveBeenCalled();
  });

  it('rejects a malformed JSON body with 400', async () => {
    const response = await POST(post('{not json'));

    expect(response.status).toBe(400);
  });

  it('returns 503 when the database is unavailable', async () => {
    vi.mocked(service.createInvoiceFirstWins).mockRejectedValue(new Error('db down'));

    const response = await POST(post(JSON.stringify({ draft: ALPHA_AGRO_SAMPLE })));

    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain('db down');
  });
});

describe('GET /api/invoices/next-number', () => {
  it('returns the suggested number of the PPN sequence', async () => {
    vi.mocked(service.previewNextInvoiceNumber).mockResolvedValue('26120007');

    const res = await GET_NEXT_NUMBER(get('http://localhost/api/invoices/next-number?ppn=true'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestedInvoiceNumber: '26120007', ppnEnabled: true });
    expect(service.previewNextInvoiceNumber).toHaveBeenCalledWith(expect.anything(), true);
  });

  it('previews the Non-PPN sequence when the tax mode is omitted', async () => {
    vi.mocked(service.previewNextInvoiceNumber).mockResolvedValue('26125003');

    const res = await GET_NEXT_NUMBER(get('http://localhost/api/invoices/next-number'));

    expect(await res.json()).toEqual({ suggestedInvoiceNumber: '26125003', ppnEnabled: false });
    expect(service.previewNextInvoiceNumber).toHaveBeenCalledWith(expect.anything(), false);
  });

  it('rejects an unknown tax mode with 400', async () => {
    const res = await GET_NEXT_NUMBER(get('http://localhost/api/invoices/next-number?ppn=yes'));

    expect(res.status).toBe(400);
    expect(service.previewNextInvoiceNumber).not.toHaveBeenCalled();
  });

  it('returns 503 when the database is unavailable', async () => {
    vi.mocked(service.previewNextInvoiceNumber).mockRejectedValue(new Error('db down'));

    expect((await GET_NEXT_NUMBER(get('http://localhost/api/invoices/next-number'))).status).toBe(
      503,
    );
  });
});

describe('authentication and CSRF on /api/invoices', () => {
  const NO_SESSION = { origin: 'http://localhost' };
  const routes = [
    ['GET /api/invoices', () => GET(get('http://localhost/api/invoices', NO_SESSION))],
    [
      'POST /api/invoices',
      () => POST(post(JSON.stringify({ draft: ALPHA_AGRO_SAMPLE }), NO_SESSION)),
    ],
    [
      'GET /api/invoices/next-number',
      () => GET_NEXT_NUMBER(get('http://localhost/api/invoices/next-number', NO_SESSION)),
    ],
  ] as const;

  it.each(['MISSING_COOKIE', 'INVALID_OR_EXPIRED', 'USER_INACTIVE'] as const)(
    'returns 401 for every method when the session is %s, without touching invoices',
    async (reason) => {
      vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason });

      for (const [, call] of routes) {
        expect((await call()).status).toBe(401);
      }
      expect(service.listInvoicesPaginated).not.toHaveBeenCalled();
      expect(service.createInvoiceFirstWins).not.toHaveBeenCalled();
      expect(service.previewNextInvoiceNumber).not.toHaveBeenCalled();
    },
  );

  it('rejects a cross-origin POST with 403 even with a valid session cookie', async () => {
    const res = await POST(
      post(JSON.stringify({ draft: ALPHA_AGRO_SAMPLE }), {
        ...AUTH_HEADERS,
        origin: 'https://evil.test',
      }),
    );

    expect(res.status).toBe(403);
    expect(service.createInvoiceFirstWins).not.toHaveBeenCalled();
  });
});
