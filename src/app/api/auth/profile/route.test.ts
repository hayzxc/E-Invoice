import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import * as service from '@/features/auth/server/profileService';
import { PATCH } from './route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));
vi.mock('@/features/auth/server/profileService', () => ({
  setSavedPreparerInitials: vi.fn(),
}));

const AUTH_HEADERS = { cookie: 'einvoice_session=raw-token', origin: 'http://localhost' };

function patch(body: string, headers: Record<string, string> = AUTH_HEADERS) {
  return new NextRequest('http://localhost/api/auth/profile', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}

function signedInAs(username: string) {
  vi.mocked(authenticateSessionToken).mockResolvedValue({
    ok: true,
    user: { id: 'u1', username, displayName: username, role: 'ADMIN' as const },
    sessionId: 's1',
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('PATCH /api/auth/profile', () => {
  it('saves the trimmed initials for the signed-in user', async () => {
    signedInAs('hari');

    const res = await PATCH(patch(JSON.stringify({ preparerInitials: ' hr ' })));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ preparerInitials: 'hr', effectiveInitials: 'hr' });
    expect(vi.mocked(service.setSavedPreparerInitials).mock.calls[0]?.slice(1)).toEqual([
      'u1',
      'hr',
    ]);
  });

  it('clears to automatic initials when blank', async () => {
    signedInAs('dila');

    const res = await PATCH(patch(JSON.stringify({ preparerInitials: '   ' })));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ preparerInitials: null, effectiveInitials: 'di' });
    expect(vi.mocked(service.setSavedPreparerInitials).mock.calls[0]?.slice(1)).toEqual([
      'u1',
      null,
    ]);
  });

  it('rejects initials longer than 10 characters', async () => {
    signedInAs('eva');

    const res = await PATCH(patch(JSON.stringify({ preparerInitials: 'abcdefghijk' })));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Inisial maksimal 10 karakter' });
    expect(service.setSavedPreparerInitials).not.toHaveBeenCalled();
  });

  it('rejects a body that is not JSON', async () => {
    signedInAs('eva');

    const res = await PATCH(patch('not json'));

    expect(res.status).toBe(400);
    expect(service.setSavedPreparerInitials).not.toHaveBeenCalled();
  });

  it('rejects a cross-origin request with 403', async () => {
    signedInAs('eva');

    const res = await PATCH(
      patch(JSON.stringify({ preparerInitials: 'ev' }), {
        cookie: 'einvoice_session=raw-token',
        origin: 'https://evil.example',
      }),
    );

    expect(res.status).toBe(403);
    expect(service.setSavedPreparerInitials).not.toHaveBeenCalled();
  });

  it('returns 401 without a valid session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });

    const res = await PATCH(patch(JSON.stringify({ preparerInitials: 'ev' })));

    expect(res.status).toBe(401);
  });

  it('returns 503 when saving fails', async () => {
    signedInAs('eva');
    vi.mocked(service.setSavedPreparerInitials).mockRejectedValue(new Error('db down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await PATCH(patch(JSON.stringify({ preparerInitials: 'ev' })));

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'Gagal menyimpan inisial.' });
  });
});
