import type { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'einvoice_session';

type CookieEnv = { NODE_ENV?: string; AUTH_COOKIE_SECURE?: string };

function baseCookieOptions(env: CookieEnv) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    // AUTH_COOKIE_SECURE=false exists only for plain-HTTP LAN testing of a production build.
    secure: env.NODE_ENV === 'production' && env.AUTH_COOKIE_SECURE !== 'false',
  };
}

export function setSessionCookie(
  res: NextResponse,
  rawToken: string,
  expiresAt: Date,
  env: CookieEnv = process.env,
): void {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    ...baseCookieOptions(env),
    expires: expiresAt,
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}

export function clearSessionCookie(res: NextResponse, env: CookieEnv = process.env): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', { ...baseCookieOptions(env), maxAge: 0 });
}
