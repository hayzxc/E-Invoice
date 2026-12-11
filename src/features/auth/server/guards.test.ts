import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from './authService';
import { requireAdminUser, requireAuthenticatedUser, safeNextPath } from './guards';
import { SESSION_COOKIE_NAME } from './sessionCookie';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('./authService', () => ({ authenticateSessionToken: vi.fn() }));

const user = { id: 'u1', username: 'admin1', displayName: 'Admin Satu', role: 'ADMIN' as const };

function request(cookie?: string) {
  return new NextRequest('http://localhost/api/invoices', {
    headers: cookie ? { cookie } : {},
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('requireAuthenticatedUser', () => {
  it('returns the user for a session the database accepts', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user, sessionId: 's1' });

    const auth = await requireAuthenticatedUser(request(`${SESSION_COOKIE_NAME}=raw-token`));

    expect(auth).toEqual({ ok: true, user, sessionId: 's1' });
    expect(authenticateSessionToken).toHaveBeenCalledWith(expect.anything(), 'raw-token');
  });

  it.each(['MISSING_COOKIE', 'INVALID_OR_EXPIRED', 'USER_INACTIVE'] as const)(
    'answers %s with a generic 401',
    async (reason) => {
      vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason });

      const auth = await requireAuthenticatedUser(request());

      expect(auth.ok).toBe(false);
      if (auth.ok) return;
      expect(auth.response.status).toBe(401);
      expect(await auth.response.json()).toEqual({
        code: 'UNAUTHENTICATED',
        error: 'Sesi login berakhir. Silakan login ulang untuk melanjutkan.',
      });
    },
  );

  it('rejects a cross-origin mutation with 403 before touching the session store', async () => {
    const req = new NextRequest('http://localhost/api/invoices', {
      method: 'DELETE',
      headers: { origin: 'https://evil.test', cookie: `${SESSION_COOKIE_NAME}=raw-token` },
    });

    const auth = await requireAuthenticatedUser(req);

    expect(auth.ok).toBe(false);
    if (auth.ok) return;
    expect(auth.response.status).toBe(403);
    expect(authenticateSessionToken).not.toHaveBeenCalled();
  });

  it('ignores identity headers sent by the client', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: false,
      reason: 'MISSING_COOKIE',
    });
    const req = new NextRequest('http://localhost/api/invoices', {
      headers: { 'x-user-id': 'u1', 'x-username': 'admin1' },
    });

    expect((await requireAuthenticatedUser(req)).ok).toBe(false);
  });
});

describe('requireAdminUser', () => {
  const viewer = { ...user, id: 'u2', username: 'pelihat', role: 'VIEWER' as const };

  it('lets an ADMIN session through', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user, sessionId: 's1' });

    const auth = await requireAdminUser(request(`${SESSION_COOKIE_NAME}=raw-token`));

    expect(auth).toEqual({ ok: true, user, sessionId: 's1' });
  });

  it('refuses a VIEWER session with 403', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: true,
      user: viewer,
      sessionId: 's2',
    });

    const auth = await requireAdminUser(request(`${SESSION_COOKIE_NAME}=raw-token`));

    expect(auth.ok).toBe(false);
    if (auth.ok) return;
    expect(auth.response.status).toBe(403);
    expect(await auth.response.json()).toEqual({
      code: 'FORBIDDEN',
      error: 'Akun pelihat hanya dapat melihat pencatatan.',
    });
  });

  it('still answers a missing session with 401', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });

    const auth = await requireAdminUser(request());

    expect(auth.ok).toBe(false);
    if (auth.ok) return;
    expect(auth.response.status).toBe(401);
  });
});

describe('safeNextPath', () => {
  it.each([
    ['/pencatatan', '/pencatatan'],
    ['/pallets?editId=abc', '/pallets?editId=abc'],
    ['/', '/'],
  ])('keeps the same-site path %j', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'javascript:alert(1)',
    'pencatatan',
    '/login',
    '/login?next=/',
  ])('falls back to / for the unsafe target %j', (input) => {
    expect(safeNextPath(input)).toBe('/');
  });
});
