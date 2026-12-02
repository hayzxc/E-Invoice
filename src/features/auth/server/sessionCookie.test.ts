import { NextResponse } from 'next/server';
import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE_NAME, clearSessionCookie, setSessionCookie } from './sessionCookie';

function setCookieHeader(res: NextResponse): string {
  return res.headers.get('set-cookie') ?? '';
}

describe('setSessionCookie', () => {
  const expiresAt = new Date(Date.now() + 60_000);

  it('sets an HttpOnly, SameSite=Lax, root-path cookie holding the raw token', () => {
    const res = NextResponse.json({});
    setSessionCookie(res, 'raw-token', expiresAt, { NODE_ENV: 'development' });

    const header = setCookieHeader(res);
    expect(header).toContain(`${SESSION_COOKIE_NAME}=raw-token`);
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=Lax/i);
    expect(header).toMatch(/Path=\//);
    expect(header).toMatch(/Max-Age=\d+/);
    expect(header).not.toMatch(/Secure/i);
  });

  it('marks the cookie Secure in production', () => {
    const res = NextResponse.json({});
    setSessionCookie(res, 'raw-token', expiresAt, { NODE_ENV: 'production' });

    expect(setCookieHeader(res)).toMatch(/Secure/i);
  });

  it('drops Secure in production only on the explicit AUTH_COOKIE_SECURE=false opt-out', () => {
    const optOut = NextResponse.json({});
    setSessionCookie(optOut, 't', expiresAt, {
      NODE_ENV: 'production',
      AUTH_COOKIE_SECURE: 'false',
    });
    const other = NextResponse.json({});
    setSessionCookie(other, 't', expiresAt, { NODE_ENV: 'production', AUTH_COOKIE_SECURE: '0' });

    expect(setCookieHeader(optOut)).not.toMatch(/Secure/i);
    expect(setCookieHeader(other)).toMatch(/Secure/i);
  });
});

describe('clearSessionCookie', () => {
  it('expires the cookie immediately', () => {
    const res = NextResponse.json({});
    clearSessionCookie(res, { NODE_ENV: 'development' });

    const header = setCookieHeader(res);
    expect(header).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(header).toMatch(/Max-Age=0/);
    expect(header).toMatch(/HttpOnly/i);
  });
});
