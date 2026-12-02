import { NextResponse, type NextRequest } from 'next/server';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function toOrigin(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  try {
    const origin = new URL(value).origin;
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

function requestOrigin(req: NextRequest): string | null {
  const origin = req.headers.get('origin');
  if (origin !== null) {
    return toOrigin(origin);
  }
  return toOrigin(req.headers.get('referer'));
}

function allowedOrigins(req: NextRequest, appOrigin: string | undefined): Set<string> {
  const allowed = new Set([req.nextUrl.origin]);
  const host = req.headers.get('host');
  if (host) {
    const hostOrigin = toOrigin(`${req.nextUrl.protocol}//${host}`);
    if (hostOrigin) allowed.add(hostOrigin);
  }
  const configured = toOrigin(appOrigin);
  if (configured) allowed.add(configured);
  return allowed;
}

/**
 * CSRF guard for cookie-authenticated mutations: returns a 403 response unless the request's
 * Origin (or Referer, when a browser omits Origin) is this application. Returns null when allowed.
 */
export function assertSameOrigin(
  req: NextRequest,
  appOrigin: string | undefined = process.env.APP_ORIGIN,
): NextResponse | null {
  if (SAFE_METHODS.has(req.method)) {
    return null;
  }
  const origin = requestOrigin(req);
  if (origin !== null && allowedOrigins(req, appOrigin).has(origin)) {
    return null;
  }
  return NextResponse.json({ error: 'Permintaan ditolak.' }, { status: 403 });
}
