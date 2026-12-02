export type RateLimitDecision = { ok: true } | { ok: false; retryAfterSeconds: number };

export interface RateLimiter {
  check(key: string): RateLimitDecision;
  recordFailure(key: string): void;
  reset(key: string): void;
  size(): number;
}

type RateLimiterOptions = {
  maxAttempts: number;
  windowMs: number;
  /** Upper bound on tracked keys so a flood of distinct keys cannot exhaust memory. */
  maxKeys: number;
  now?: () => number;
};

/** In-memory sliding-window limiter over failure timestamps, scoped to one server process. */
export function createRateLimiter({
  maxAttempts,
  windowMs,
  maxKeys,
  now = Date.now,
}: RateLimiterOptions): RateLimiter {
  const buckets = new Map<string, number[]>();

  function liveFailures(key: string, at: number): number[] {
    const failures = (buckets.get(key) ?? []).filter((t) => t > at - windowMs);
    if (failures.length === 0) {
      buckets.delete(key);
    }
    return failures;
  }

  function evictExpired(at: number) {
    for (const key of buckets.keys()) {
      liveFailures(key, at);
    }
  }

  return {
    check(key) {
      const at = now();
      const failures = liveFailures(key, at);
      const oldest = failures[0];
      if (failures.length < maxAttempts || oldest === undefined) {
        return { ok: true };
      }
      return { ok: false, retryAfterSeconds: Math.ceil((oldest + windowMs - at) / 1000) };
    },

    recordFailure(key) {
      const at = now();
      evictExpired(at);
      const failures = [...liveFailures(key, at), at].slice(-maxAttempts);
      buckets.delete(key);
      // Map iteration follows insertion order, so the first key is the least recently failed.
      while (buckets.size >= maxKeys) {
        const leastRecent = buckets.keys().next();
        if (leastRecent.done) break;
        buckets.delete(leastRecent.value);
      }
      buckets.set(key, failures);
    },

    reset(key) {
      buckets.delete(key);
    },

    size() {
      return buckets.size;
    },
  };
}
