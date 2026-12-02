import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/features/auth/server/sessionCookie';

/**
 * UX shortcut only: sends visitors without a session cookie straight to /login. It cannot tell a
 * valid cookie from a forged one, so every protected page and API route still verifies the
 * session against PostgreSQL itself.
 */
export function middleware(req: NextRequest) {
  if (req.cookies.has(SESSION_COOKIE_NAME)) {
    return NextResponse.next();
  }
  const loginUrl = new URL('/login', req.url);
  loginUrl.searchParams.set('next', `${req.nextUrl.pathname}${req.nextUrl.search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ['/', '/pallets', '/pencatatan', '/settings'],
};
