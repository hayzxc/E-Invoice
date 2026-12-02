import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { revokeSessionByToken } from '@/features/auth/server/authService';
import { POST } from './route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/auth/server/authService', () => ({ revokeSessionByToken: vi.fn() }));

function logout({ origin = 'http://localhost', cookie }: { origin?: string; cookie?: string }) {
  const headers: Record<string, string> = { origin };
  if (cookie) headers.cookie = cookie;
  return new NextRequest('http://localhost/api/auth/logout', { method: 'POST', headers });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('POST /api/auth/logout', () => {
  it('deletes the server session and expires the cookie', async () => {
    const res = await POST(logout({ cookie: 'einvoice_session=raw-token' }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(revokeSessionByToken).toHaveBeenCalledWith(expect.anything(), 'raw-token');
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('einvoice_session=;');
    expect(cookie).toMatch(/Max-Age=0/);
  });

  it('is idempotent when no session cookie is present', async () => {
    const res = await POST(logout({}));

    expect(res.status).toBe(200);
    expect(revokeSessionByToken).not.toHaveBeenCalled();
    expect(res.headers.get('set-cookie')).toMatch(/Max-Age=0/);
  });

  it('rejects a cross-origin logout with 403', async () => {
    const res = await POST(
      logout({ origin: 'https://evil.test', cookie: 'einvoice_session=raw-token' }),
    );

    expect(res.status).toBe(403);
    expect(revokeSessionByToken).not.toHaveBeenCalled();
  });

  it('keeps the cookie and reports 503 when the session cannot be revoked', async () => {
    vi.mocked(revokeSessionByToken).mockRejectedValue(new Error('db down'));

    const res = await POST(logout({ cookie: 'einvoice_session=raw-token' }));

    expect(res.status).toBe(503);
    expect(res.headers.get('set-cookie')).toBeNull();
  });
});
