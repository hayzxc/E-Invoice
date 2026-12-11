import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loginWithPassword } from '@/features/auth/server/authService';
import { POST } from './route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/auth/server/authService', () => ({ loginWithPassword: vi.fn() }));

const user = { id: 'u1', username: 'admin1', displayName: 'Admin Satu', role: 'ADMIN' as const };
const RAW_TOKEN = 'raw-session-token-value';

function login(
  body: unknown,
  { origin = 'http://localhost', ip = '203.0.113.7' }: { origin?: string; ip?: string } = {},
) {
  return new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { origin, 'x-forwarded-for': ip, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function succeed() {
  vi.mocked(loginWithPassword).mockResolvedValue({
    ok: true,
    user,
    rawToken: RAW_TOKEN,
    expiresAt: new Date(Date.now() + 43_200_000),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('POST /api/auth/login', () => {
  it('sets an HttpOnly SameSite=Lax session cookie and returns only the safe user', async () => {
    succeed();

    const res = await POST(login({ username: 'Admin1', password: 'correct horse' }));
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toEqual({ user });
    expect(text).not.toContain(RAW_TOKEN);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`einvoice_session=${RAW_TOKEN}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    expect(loginWithPassword).toHaveBeenCalledWith(expect.anything(), {
      username: 'admin1',
      password: 'correct horse',
    });
  });

  it('answers bad credentials with a generic 401 and no cookie', async () => {
    vi.mocked(loginWithPassword).mockResolvedValue({ ok: false });

    const res = await POST(login({ username: 'admin2', password: 'wrong password' }));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Username atau password salah.' });
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it.each([{ username: 'a', password: 'x' }, '{not json', { username: 'admin1' }])(
    'rejects the invalid body %j with 400',
    async (body) => {
      const res = await POST(login(body));

      expect(res.status).toBe(400);
      expect(loginWithPassword).not.toHaveBeenCalled();
    },
  );

  it('rejects a cross-origin login with 403', async () => {
    const res = await POST(
      login({ username: 'admin1', password: 'correct horse' }, { origin: 'https://evil.test' }),
    );

    expect(res.status).toBe(403);
    expect(loginWithPassword).not.toHaveBeenCalled();
  });

  it('throttles repeated failures per IP and username with 429 and Retry-After', async () => {
    vi.mocked(loginWithPassword).mockResolvedValue({ ok: false });
    const attempt = () => POST(login({ username: 'victim1', password: 'guess-password' }));

    for (let i = 0; i < 8; i++) {
      expect((await attempt()).status).toBe(401);
    }
    const blocked = await attempt();

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(loginWithPassword).toHaveBeenCalledTimes(8);
    expect(
      (await POST(login({ username: 'victim1', password: 'x'.repeat(8) }, { ip: '198.51.100.9' })))
        .status,
    ).toBe(401);
  });

  it('caps failures per username even when the client rotates IP addresses', async () => {
    vi.mocked(loginWithPassword).mockResolvedValue({ ok: false });

    for (let i = 0; i < 30; i++) {
      await POST(login({ username: 'victim2', password: 'guess-password' }, { ip: `10.0.0.${i}` }));
    }
    const blocked = await POST(
      login({ username: 'victim2', password: 'guess-password' }, { ip: '10.0.1.1' }),
    );

    expect(blocked.status).toBe(429);
  });

  it('resets the failure counter after a successful login', async () => {
    vi.mocked(loginWithPassword).mockResolvedValue({ ok: false });
    for (let i = 0; i < 7; i++) {
      await POST(login({ username: 'admin3', password: 'guess-password' }));
    }
    succeed();
    expect((await POST(login({ username: 'admin3', password: 'correct horse' }))).status).toBe(200);

    vi.mocked(loginWithPassword).mockResolvedValue({ ok: false });
    expect((await POST(login({ username: 'admin3', password: 'typo-password' }))).status).toBe(401);
  });

  it('returns 503 without leaking internal details when the database fails', async () => {
    vi.mocked(loginWithPassword).mockRejectedValue(new Error('ECONNREFUSED 10.0.0.5'));

    const res = await POST(login({ username: 'admin4', password: 'correct horse' }));

    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('ECONNREFUSED');
  });
});
