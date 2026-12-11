import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import * as service from '@/features/invoice/server/paymentStatusService';
import { PATCH } from './route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/invoice/server/paymentStatusService');
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));

const ADMIN = { id: 'u1', username: 'admin1', displayName: 'Admin Satu', role: 'ADMIN' as const };
const AUTH_HEADERS = { cookie: 'einvoice_session=raw-token', origin: 'http://localhost' };
const context = { params: Promise.resolve({ id: 'inv-1' }) };

function patch(body: unknown, headers: Record<string, string> = AUTH_HEADERS) {
  return new NextRequest('http://localhost/api/invoices/inv-1/status', {
    method: 'PATCH',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const paidState = {
  paymentStatus: 'PAID',
  partialPaidAt: null,
  paidAt: '2026-12-05T08:30:00.000Z',
  paymentVersion: 3,
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user: ADMIN, sessionId: 's1' });
});

describe('PATCH /api/invoices/[id]/status', () => {
  it('refuses a VIEWER account with 403 and never calls the service', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: true,
      user: { ...ADMIN, role: 'VIEWER' },
      sessionId: 's2',
    });

    const res = await PATCH(patch({ paymentStatus: 'UNPAID', paymentVersion: 0 }), context);

    expect(res.status).toBe(403);
    expect(service.updatePaymentStatus).not.toHaveBeenCalled();
  });

  it('returns the new payment state', async () => {
    vi.mocked(service.updatePaymentStatus).mockResolvedValue({
      ok: true,
      id: 'inv-1',
      payment: paidState,
    });
    const body = { paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 2 };

    const res = await PATCH(patch(body), context);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'inv-1', payment: paidState });
    expect(service.updatePaymentStatus).toHaveBeenCalledWith(
      expect.anything(),
      'inv-1',
      body,
      'admin1',
    );
  });

  it('rejects PARTIAL without partialPaidAt with 400 and never calls the service', async () => {
    const res = await PATCH(patch({ paymentStatus: 'PARTIAL', paymentVersion: 0 }), context);

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Status pembayaran tidak valid.');
    expect(service.updatePaymentStatus).not.toHaveBeenCalled();
  });

  it('rejects PAID without the picked paidAt date with 400 and never calls the service', async () => {
    const res = await PATCH(patch({ paymentStatus: 'PAID', paymentVersion: 0 }), context);

    expect(res.status).toBe(400);
    expect(service.updatePaymentStatus).not.toHaveBeenCalled();
  });

  it('rejects a malformed JSON body with 400', async () => {
    const res = await PATCH(patch('{not json'), context);

    expect(res.status).toBe(400);
    expect(service.updatePaymentStatus).not.toHaveBeenCalled();
  });

  it('maps NOT_FOUND to 404', async () => {
    vi.mocked(service.updatePaymentStatus).mockResolvedValue({ ok: false, code: 'NOT_FOUND' });

    const res = await PATCH(
      patch({ paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 0 }),
      context,
    );

    expect(res.status).toBe(404);
  });

  it('maps PAYMENT_VERSION_CONFLICT to 409 with its code', async () => {
    vi.mocked(service.updatePaymentStatus).mockResolvedValue({
      ok: false,
      code: 'PAYMENT_VERSION_CONFLICT',
    });

    const res = await PATCH(
      patch({ paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 0 }),
      context,
    );

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      code: 'PAYMENT_VERSION_CONFLICT',
      error: 'Status invoice ini baru saja diperbarui admin lain.',
    });
  });

  it('returns 503 when the database throws', async () => {
    vi.mocked(service.updatePaymentStatus).mockRejectedValue(new Error('connection refused'));

    const res = await PATCH(
      patch({ paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 0 }),
      context,
    );

    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('Gagal memperbarui status pembayaran.');
  });

  it('returns 401 without a session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: false,
      reason: 'MISSING_COOKIE',
    });

    const res = await PATCH(
      patch(
        { paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 0 },
        { origin: 'http://localhost' },
      ),
      context,
    );

    expect(res.status).toBe(401);
    expect(service.updatePaymentStatus).not.toHaveBeenCalled();
  });

  it('returns 403 for a cross-origin request', async () => {
    const res = await PATCH(
      patch(
        { paymentStatus: 'PAID', paidAt: '2026-12-05', paymentVersion: 0 },
        { ...AUTH_HEADERS, origin: 'https://evil.test' },
      ),
      context,
    );

    expect(res.status).toBe(403);
    expect(service.updatePaymentStatus).not.toHaveBeenCalled();
  });
});
