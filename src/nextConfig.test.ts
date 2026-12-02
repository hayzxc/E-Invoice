import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

describe('next.config security headers', () => {
  it('applies the baseline security headers to every route', async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const allRoutes = rules.find((rule) => rule.source === '/:path*');

    expect(Object.fromEntries(allRoutes?.headers.map((h) => [h.key, h.value]) ?? [])).toEqual({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      // SAMEORIGIN, not DENY: PreviewPane renders the PDF preview inside a same-origin iframe.
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
  });
});
