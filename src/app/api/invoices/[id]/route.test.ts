import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPencatatanRow } from '@/features/invoice/logic/pencatatan';
import { INITIAL_PAYMENT_STATE } from '@/features/invoice/logic/paymentStatus';
import { ALPHA_AGRO_SAMPLE } from '@/features/invoice/samples';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import * as service from '@/features/invoice/server/invoiceService';
import { DELETE, GET, PATCH, PUT } from './route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/invoice/server/invoiceService');
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));

const ADMIN = { id: 'u1', username: 'admin1', displayName: 'Admin Satu', role: 'ADMIN' as const };
const AUTH_HEADERS = { cookie: 'einvoice_session=raw-token', origin: 'http://localhost' };

const context = { params: Promise.resolve({ id: 'inv-1' }) };

const row = buildPencatatanRow({
  id: 'inv-1',
  invoiceNumber: ALPHA_AGRO_SAMPLE.invoiceNumber,
  referenceNumber: ALPHA_AGRO_SAMPLE.referenceNumber,
  customerName: 'ALPHA AGRO',
  invoiceDate: ALPHA_AGRO_SAMPLE.invoiceDate,
  ppnEnabled: ALPHA_AGRO_SAMPLE.ppnEnabled,
  grandTotal: 0,
  ket: '',
  tbk: '',
  isRevised: true,
  version: 2,
  payment: INITIAL_PAYMENT_STATE,
  payload: ALPHA_AGRO_SAMPLE,
});

function request(method: string, body?: unknown, headers: Record<string, string> = AUTH_HEADERS) {
  return new NextRequest('http://localhost/api/invoices/inv-1', {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const validRevision = { expectedVersion: 1, draft: ALPHA_AGRO_SAMPLE };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user: ADMIN, sessionId: 's1' });
});

describe('GET /api/invoices/[id]', () => {
  it('returns the invoice with its version for revision', async () => {
    const invoice = {
      id: 'inv-1',
      invoiceNumber: ALPHA_AGRO_SAMPLE.invoiceNumber,
      isRevised: false,
      version: 4,
      draft: ALPHA_AGRO_SAMPLE,
    };
    vi.mocked(service.getInvoiceForRevision).mockResolvedValue(invoice);

    const res = await GET(request('GET'), context);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(invoice);
  });

  it('returns 404 for an unknown invoice', async () => {
    vi.mocked(service.getInvoiceForRevision).mockResolvedValue(null);

    expect((await GET(request('GET'), context)).status).toBe(404);
  });
});

describe('PUT /api/invoices/[id]', () => {
  it('saves the revision and returns the new version', async () => {
    vi.mocked(service.reviseInvoice).mockResolvedValue({ ok: true, row, version: 2 });

    const res = await PUT(request('PUT', validRevision), context);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ row, version: 2 });
    expect(service.reviseInvoice).toHaveBeenCalledWith(
      expect.anything(),
      'inv-1',
      expect.objectContaining({ expectedVersion: 1 }),
      'admin1',
    );
  });

  it('rejects a revision without expectedVersion with 400', async () => {
    const res = await PUT(request('PUT', { draft: ALPHA_AGRO_SAMPLE }), context);

    expect(res.status).toBe(400);
    expect(service.reviseInvoice).not.toHaveBeenCalled();
  });

  it('returns 404 when the invoice no longer exists', async () => {
    vi.mocked(service.reviseInvoice).mockResolvedValue({ ok: false, code: 'NOT_FOUND' });

    expect((await PUT(request('PUT', validRevision), context)).status).toBe(404);
  });

  it('returns 409 with code VERSION_CONFLICT', async () => {
    vi.mocked(service.reviseInvoice).mockResolvedValue({ ok: false, code: 'VERSION_CONFLICT' });

    const res = await PUT(request('PUT', validRevision), context);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe('VERSION_CONFLICT');
    expect(typeof body.error).toBe('string');
  });

  it('returns 503 without leaking internal details', async () => {
    vi.mocked(service.reviseInvoice).mockRejectedValue(new Error('relation does not exist'));

    const res = await PUT(request('PUT', validRevision), context);

    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('relation');
  });
});

describe('PATCH /api/invoices/[id]', () => {
  it('returns the updated row', async () => {
    vi.mocked(service.patchInvoiceMetadata).mockResolvedValue({ ok: true, row });

    const res = await PATCH(request('PATCH', { tbk: 'Lunas' }), context);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ row });
    expect(service.patchInvoiceMetadata).toHaveBeenCalledWith(
      expect.anything(),
      'inv-1',
      { tbk: 'Lunas' },
      'admin1',
    );
  });

  it('returns 404 for an unknown invoice', async () => {
    vi.mocked(service.patchInvoiceMetadata).mockResolvedValue({ ok: false, code: 'NOT_FOUND' });

    expect((await PATCH(request('PATCH', { ket: 'F' }), context)).status).toBe(404);
  });

  it('rejects oversized notes with 400', async () => {
    const res = await PATCH(request('PATCH', { ket: 'x'.repeat(121) }), context);

    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/invoices/[id]', () => {
  it('deletes the invoice', async () => {
    vi.mocked(service.deleteInvoice).mockResolvedValue({ ok: true });

    const res = await DELETE(request('DELETE'), context);

    expect(res.status).toBe(200);
  });

  it('returns 404 for an unknown invoice', async () => {
    vi.mocked(service.deleteInvoice).mockResolvedValue({ ok: false, code: 'NOT_FOUND' });

    expect((await DELETE(request('DELETE'), context)).status).toBe(404);
  });
});

describe('authentication and CSRF on /api/invoices/[id]', () => {
  const calls = {
    GET: (headers: Record<string, string>) => GET(request('GET', undefined, headers), context),
    PUT: (headers: Record<string, string>) => PUT(request('PUT', validRevision, headers), context),
    PATCH: (headers: Record<string, string>) =>
      PATCH(request('PATCH', { tbk: 'Lunas' }, headers), context),
    DELETE: (headers: Record<string, string>) =>
      DELETE(request('DELETE', undefined, headers), context),
  };

  function expectNoInvoiceAccess() {
    expect(service.getInvoiceForRevision).not.toHaveBeenCalled();
    expect(service.reviseInvoice).not.toHaveBeenCalled();
    expect(service.patchInvoiceMetadata).not.toHaveBeenCalled();
    expect(service.deleteInvoice).not.toHaveBeenCalled();
  }

  it.each(['MISSING_COOKIE', 'INVALID_OR_EXPIRED', 'USER_INACTIVE'] as const)(
    'returns 401 for GET, PUT, PATCH and DELETE when the session is %s',
    async (reason) => {
      vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason });

      for (const call of Object.values(calls)) {
        expect((await call({ origin: 'http://localhost' })).status).toBe(401);
      }
      expectNoInvoiceAccess();
    },
  );

  it.each(['PUT', 'PATCH', 'DELETE'] as const)(
    'rejects a cross-origin %s with 403 even with a valid session cookie',
    async (method) => {
      const res = await calls[method]({ ...AUTH_HEADERS, origin: 'https://evil.test' });

      expect(res.status).toBe(403);
      expectNoInvoiceAccess();
    },
  );
});
