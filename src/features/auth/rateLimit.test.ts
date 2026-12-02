import { describe, expect, it } from 'vitest';
import { createRateLimiter } from './rateLimit';

function setup(overrides: { maxKeys?: number } = {}) {
  let now = 1_000_000;
  const limiter = createRateLimiter({
    maxAttempts: 3,
    windowMs: 60_000,
    maxKeys: overrides.maxKeys ?? 100,
    now: () => now,
  });
  return {
    limiter,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe('createRateLimiter', () => {
  it('allows a key that has fewer failures than the limit', () => {
    const { limiter } = setup();
    limiter.recordFailure('ip|admin');
    limiter.recordFailure('ip|admin');

    expect(limiter.check('ip|admin')).toEqual({ ok: true });
  });

  it('blocks once the limit is reached and reports when to retry', () => {
    const { limiter, advance } = setup();
    limiter.recordFailure('ip|admin');
    advance(10_000);
    limiter.recordFailure('ip|admin');
    limiter.recordFailure('ip|admin');

    expect(limiter.check('ip|admin')).toEqual({ ok: false, retryAfterSeconds: 50 });
  });

  it('keeps keys independent', () => {
    const { limiter } = setup();
    for (let i = 0; i < 3; i++) limiter.recordFailure('ip|admin');

    expect(limiter.check('ip|other')).toEqual({ ok: true });
  });

  it('slides the window so old failures stop counting', () => {
    const { limiter, advance } = setup();
    limiter.recordFailure('k');
    advance(30_000);
    limiter.recordFailure('k');
    limiter.recordFailure('k');
    advance(30_001);

    expect(limiter.check('k')).toEqual({ ok: true });
  });

  it('clears a key on reset', () => {
    const { limiter } = setup();
    for (let i = 0; i < 3; i++) limiter.recordFailure('k');
    limiter.reset('k');

    expect(limiter.check('k')).toEqual({ ok: true });
  });

  it('evicts buckets whose failures have all expired', () => {
    const { limiter, advance } = setup();
    limiter.recordFailure('a');
    limiter.recordFailure('b');
    advance(60_001);
    limiter.recordFailure('c');

    expect(limiter.size()).toBe(1);
  });

  it('never tracks more than maxKeys buckets', () => {
    const { limiter } = setup({ maxKeys: 2 });
    limiter.recordFailure('a');
    limiter.recordFailure('b');
    limiter.recordFailure('c');

    expect(limiter.size()).toBe(2);
    expect(limiter.check('c')).toEqual({ ok: true });
  });
});
