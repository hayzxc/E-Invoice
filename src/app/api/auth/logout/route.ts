import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertSameOrigin } from '@/features/auth/csrf';
import { revokeSessionByToken } from '@/features/auth/server/authService';
import { SESSION_COOKIE_NAME, clearSessionCookie } from '@/features/auth/server/sessionCookie';

export async function POST(req: NextRequest) {
  const forbidden = assertSameOrigin(req);
  if (forbidden) {
    return forbidden;
  }

  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    try {
      await revokeSessionByToken(prisma, rawToken);
    } catch (error) {
      // Keep the cookie so the user can retry: clearing it would hide a still-valid session.
      console.error('POST /api/auth/logout failed:', error);
      return NextResponse.json({ error: 'Gagal logout. Silakan coba lagi.' }, { status: 503 });
    }
  }

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
