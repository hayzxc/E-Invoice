import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import { GET } from './route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));

const user = { id: 'u1', username: 'admin1', displayName: 'Admin Satu', role: 'ADMIN' as const };

function me(cookie?: string) {
  return new NextRequest('http://localhost/api/auth/me', { headers: cookie ? { cookie } : {} });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/auth/me', () => {
  it('returns the current user for a valid session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user, sessionId: 's1' });

    const res = await GET(me('einvoice_session=raw-token'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user });
  });

  it('returns 401 without a valid session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: false,
      reason: 'MISSING_COOKIE',
    });

    expect((await GET(me())).status).toBe(401);
  });
});
