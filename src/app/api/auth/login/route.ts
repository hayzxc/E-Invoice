import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertSameOrigin } from '@/features/auth/csrf';
import { createRateLimiter, type RateLimitDecision } from '@/features/auth/rateLimit';
import { loginSchema } from '@/features/auth/schema';
import { loginWithPassword } from '@/features/auth/server/authService';
import { setSessionCookie } from '@/features/auth/server/sessionCookie';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

const perClientLimiter = createRateLimiter({
  maxAttempts: 8,
  windowMs: FIFTEEN_MINUTES_MS,
  maxKeys: 10_000,
});

// Backstop for clients that rotate (or spoof) their IP: bounds guesses against one username.
const perUsernameLimiter = createRateLimiter({
  maxAttempts: 30,
  windowMs: FIFTEEN_MINUTES_MS,
  maxKeys: 10_000,
});

// The right-most X-Forwarded-For entry is the one appended by the nearest reverse proxy, so a
// client cannot choose it by sending its own header.
function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  return forwarded || req.headers.get('x-real-ip')?.trim() || 'unknown';
}

function tooManyAttempts(decision: Extract<RateLimitDecision, { ok: false }>) {
  return NextResponse.json(
    { error: 'Terlalu banyak percobaan login. Coba lagi beberapa saat lagi.' },
    { status: 429, headers: { 'Retry-After': String(decision.retryAfterSeconds) } },
  );
}

export async function POST(req: NextRequest) {
  const forbidden = assertSameOrigin(req);
  if (forbidden) {
    return forbidden;
  }

  const parsed = loginSchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Username atau password tidak valid.' }, { status: 400 });
  }

  const { username } = parsed.data;
  const clientKey = `${clientIp(req)}|${username}`;
  for (const decision of [perClientLimiter.check(clientKey), perUsernameLimiter.check(username)]) {
    if (!decision.ok) {
      return tooManyAttempts(decision);
    }
  }

  try {
    const result = await loginWithPassword(prisma, parsed.data);
    if (!result.ok) {
      perClientLimiter.recordFailure(clientKey);
      perUsernameLimiter.recordFailure(username);
      return NextResponse.json({ error: 'Username atau password salah.' }, { status: 401 });
    }

    perClientLimiter.reset(clientKey);
    perUsernameLimiter.reset(username);
    const res = NextResponse.json({ user: result.user });
    setSessionCookie(res, result.rawToken, result.expiresAt);
    return res;
  } catch (error) {
    console.error('POST /api/auth/login failed:', error);
    return NextResponse.json(
      { error: 'Login sedang tidak tersedia. Pastikan database berjalan.' },
      { status: 503 },
    );
  }
}
