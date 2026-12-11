import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertSameOrigin } from '../csrf';
import { SESSION_EXPIRED_MESSAGE } from '../messages';
import { VIEWER_FORBIDDEN_MESSAGE, VIEWER_HOME_PATH, isViewer } from '../roles';
import type { AuthenticatedUser } from '../types';
import { authenticateSessionToken } from './authService';
import { SESSION_COOKIE_NAME } from './sessionCookie';

export type ApiAuthResult =
  { ok: true; user: AuthenticatedUser; sessionId: string } | { ok: false; response: NextResponse };

/**
 * Route Handler guard. Mutating methods must first pass the same-origin (CSRF) check; identity
 * then comes only from the PostgreSQL session behind the HttpOnly cookie, never from request
 * headers or body.
 */
export async function requireAuthenticatedUser(req: NextRequest): Promise<ApiAuthResult> {
  const forbidden = assertSameOrigin(req);
  if (forbidden) {
    return { ok: false, response: forbidden };
  }

  try {
    const result = await authenticateSessionToken(
      prisma,
      req.cookies.get(SESSION_COOKIE_NAME)?.value,
    );
    if (result.ok) {
      return result;
    }
  } catch (error) {
    console.error('Session verification failed:', error);
    return {
      ok: false,
      response: NextResponse.json({ error: 'Gagal memverifikasi sesi login.' }, { status: 503 }),
    };
  }
  return {
    ok: false,
    response: NextResponse.json(
      { code: 'UNAUTHENTICATED', error: SESSION_EXPIRED_MESSAGE },
      { status: 401 },
    ),
  };
}

/**
 * Route Handler guard for everything but reading the ledger: a VIEWER session is refused with
 * 403, so a read-only account cannot write, delete or open the editor's data even by calling the
 * API directly.
 */
export async function requireAdminUser(req: NextRequest): Promise<ApiAuthResult> {
  const auth = await requireAuthenticatedUser(req);
  if (auth.ok && isViewer(auth.user)) {
    return {
      ok: false,
      response: NextResponse.json(
        { code: 'FORBIDDEN', error: VIEWER_FORBIDDEN_MESSAGE },
        { status: 403 },
      ),
    };
  }
  return auth;
}

/** Server Component lookup of the user behind the session cookie, verified in the DB. */
export async function getPageUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const result = await authenticateSessionToken(
    prisma,
    cookieStore.get(SESSION_COOKIE_NAME)?.value,
  );
  return result.ok ? result.user : null;
}

/** Server Component guard: redirects to /login unless the session cookie is valid in the DB. */
export async function requirePageUser(currentPath: string): Promise<AuthenticatedUser> {
  const user = await getPageUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(safeNextPath(currentPath))}`);
  }
  return user;
}

/** Server Component guard for the admin-only pages: a VIEWER is sent to the ledger instead. */
export async function requireAdminPage(currentPath: string): Promise<AuthenticatedUser> {
  const user = await requirePageUser(currentPath);
  if (isViewer(user)) {
    redirect(VIEWER_HOME_PATH);
  }
  return user;
}

// A single leading slash followed by no slash/backslash keeps the target on this site.
// Whitespace is refused because browsers strip tabs/newlines, turning "/\t/x" into "//x".
const SAME_SITE_PATH = /^\/(?![/\\])[^\s\\]*$/;

/** Returns a post-login redirect target that cannot leave this site or loop back to /login. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !SAME_SITE_PATH.test(value)) {
    return '/';
  }
  const pathname = value.split(/[?#]/, 1)[0];
  return pathname === '/login' ? '/' : value;
}
