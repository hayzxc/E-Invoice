import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import * as service from '@/features/invoice/server/fieldMemoryService';
import { GET } from './route';
import { DELETE } from './[id]/route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/invoice/server/fieldMemoryService');
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));

const ADMIN = { id: 'u1', username: 'admin1', displayName: 'Admin Satu', role: 'ADMIN' as const };
const AUTH_HEADERS = { cookie: 'einvoice_session=raw-token', origin: 'http://localhost' };

function get(query: string, headers: Record<string, string> = AUTH_HEADERS) {
  return new NextRequest(`http://localhost/api/field-memories${query}`, { headers });
}

function del(id: string, headers: Record<string, string> = AUTH_HEADERS) {
  return [
    new NextRequest(`http://localhost/api/field-memories/${id}`, { method: 'DELETE', headers }),
    { params: Promise.resolve({ id }) },
  ] as const;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user: ADMIN, sessionId: 's1' });
});

describe('GET /api/field-memories', () => {
  it('lists the memories matching the validated query', async () => {
    const items = [{ id: 'm1', value: 'PT. CAFAM BLESSING' }];
    vi.mocked(service.listFieldMemories).mockResolvedValue(items);

    const res = await GET(get('?type=SHIPPER&q=%20cafam%20'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items });
    expect(service.listFieldMemories).toHaveBeenCalledWith(expect.anything(), {
      type: 'SHIPPER',
      q: 'cafam',
      limit: 15,
    });
  });

  it.each(['', '?type=VESSEL', '?type=SHIPPER&limit=26'])(
    'rejects the invalid query "%s" with 400',
    async (query) => {
      const res = await GET(get(query));

      expect(res.status).toBe(400);
      expect(service.listFieldMemories).not.toHaveBeenCalled();
    },
  );

  it('returns 401 without a valid session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });

    expect((await GET(get('?type=SHIPPER'))).status).toBe(401);
    expect(service.listFieldMemories).not.toHaveBeenCalled();
  });

  it('returns 503 without leaking internal details', async () => {
    vi.mocked(service.listFieldMemories).mockRejectedValue(new Error('relation does not exist'));

    const res = await GET(get('?type=DESTINATION'));

    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('relation');
  });
});

describe('DELETE /api/field-memories/[id]', () => {
  it('deletes the memory', async () => {
    vi.mocked(service.deleteFieldMemory).mockResolvedValue({ ok: true });

    const res = await DELETE(...del('m1'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(service.deleteFieldMemory).toHaveBeenCalledWith(expect.anything(), 'm1');
  });

  it('returns 404 for an unknown memory', async () => {
    vi.mocked(service.deleteFieldMemory).mockResolvedValue({ ok: false, code: 'NOT_FOUND' });

    expect((await DELETE(...del('missing'))).status).toBe(404);
  });

  it('rejects an oversized id with 400', async () => {
    expect((await DELETE(...del('x'.repeat(65)))).status).toBe(400);
    expect(service.deleteFieldMemory).not.toHaveBeenCalled();
  });

  it('rejects a cross-origin delete with 403 even with a valid session cookie', async () => {
    const res = await DELETE(
      ...del('m1', { cookie: 'einvoice_session=raw-token', origin: 'https://evil.example' }),
    );

    expect(res.status).toBe(403);
    expect(service.deleteFieldMemory).not.toHaveBeenCalled();
  });

  it('returns 401 without a valid session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({
      ok: false,
      reason: 'INVALID_OR_EXPIRED',
    });

    expect((await DELETE(...del('m1'))).status).toBe(401);
    expect(service.deleteFieldMemory).not.toHaveBeenCalled();
  });

  it('returns 503 when the database is unavailable', async () => {
    vi.mocked(service.deleteFieldMemory).mockRejectedValue(new Error('db down'));

    expect((await DELETE(...del('m1'))).status).toBe(503);
  });
});
