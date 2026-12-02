import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { config, middleware } from './middleware';

function visit(path: string, cookie?: string) {
  return new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} });
}

describe('middleware', () => {
  it.each([
    ['/', '/'],
    ['/pencatatan', '/pencatatan'],
    ['/pallets?editId=inv-1', '/pallets?editId=inv-1'],
    ['/settings', '/settings'],
  ])('redirects %s without a session cookie to /login, remembering the page', (path, next) => {
    const res = middleware(visit(path));

    expect(res.status).toBe(307);
    const location = new URL(res.headers.get('location') ?? '');
    expect(location.pathname).toBe('/login');
    expect(location.searchParams.get('next')).toBe(next);
  });

  it('lets a request carrying the session cookie through to the server-side check', () => {
    const res = middleware(visit('/pencatatan', 'einvoice_session=anything'));

    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('only runs on the protected pages, never on API routes or /login', () => {
    expect(config.matcher).toEqual(['/', '/pallets', '/pencatatan', '/settings']);
  });
});
