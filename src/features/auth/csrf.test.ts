import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { assertSameOrigin } from './csrf';

function request(method: string, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost:3000/api/invoices', { method, headers });
}

describe('assertSameOrigin', () => {
  it.each(['GET', 'HEAD'])('lets safe %s requests through without an Origin', (method) => {
    expect(assertSameOrigin(request(method))).toBeNull();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('allows a same-origin %s', (method) => {
    expect(assertSameOrigin(request(method, { origin: 'http://localhost:3000' }))).toBeNull();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    'rejects a cross-origin %s with 403',
    async (method) => {
      const res = assertSameOrigin(request(method, { origin: 'https://evil.example' }));

      expect(res?.status).toBe(403);
      expect(await res?.json()).toEqual({ error: 'Permintaan ditolak.' });
    },
  );

  it('accepts the origin matching the Host header', () => {
    const req = new NextRequest('http://127.0.0.1:3000/api/invoices', {
      method: 'POST',
      headers: { origin: 'http://invoice.lan:3000', host: 'invoice.lan:3000' },
    });

    expect(assertSameOrigin(req)).toBeNull();
  });

  it('accepts the configured APP_ORIGIN', () => {
    const req = request('POST', { origin: 'https://invoice.example.com' });

    expect(assertSameOrigin(req, 'https://invoice.example.com/')).toBeNull();
  });

  it('ignores an invalid APP_ORIGIN instead of allowing everything', () => {
    const req = request('POST', { origin: 'https://evil.example' });

    expect(assertSameOrigin(req, 'not a url')?.status).toBe(403);
  });

  it('falls back to the Referer origin when Origin is absent', () => {
    const ok = request('POST', { referer: 'http://localhost:3000/pencatatan?x=1' });
    const evil = request('POST', { referer: 'https://evil.example/page' });

    expect(assertSameOrigin(ok)).toBeNull();
    expect(assertSameOrigin(evil)?.status).toBe(403);
  });

  it('rejects a mutating request with neither Origin nor Referer', () => {
    expect(assertSameOrigin(request('POST'))?.status).toBe(403);
  });

  it('rejects the opaque "null" origin', () => {
    expect(assertSameOrigin(request('DELETE', { origin: 'null' }))?.status).toBe(403);
  });

  it('rejects an origin that only shares a prefix with the app origin', () => {
    const req = request('POST', { origin: 'http://localhost:3000.evil.example' });

    expect(assertSameOrigin(req)?.status).toBe(403);
  });
});
