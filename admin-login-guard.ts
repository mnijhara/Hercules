import crypto from 'crypto';

/**
 * Brute-force guard for the single-password admin login (issue #4).
 *
 * Only *failed* attempts count, so a legitimate admin is never locked out by
 * successful sign-ins. After `maxFailures` failures from one client key
 * inside a fixed window, further attempts are refused until the window ends.
 * State is in-memory: it resets on restart and is per-instance, which matches
 * the existing rate limiter for /api/concierge, /api/leads and analytics.
 * Passwords are never stored or logged here.
 */
export interface AdminLoginGuardOptions {
  maxFailures?: number;
  windowMs?: number;
  maxEntries?: number;
  now?: () => number;
}

export interface AdminLoginGuard {
  /** Seconds until the client may retry, or 0 when not blocked. */
  retryAfterSeconds(clientKey: string): number;
  recordFailure(clientKey: string): void;
  clear(clientKey: string): void;
}

export const ADMIN_LOGIN_MAX_FAILURES = 5;
export const ADMIN_LOGIN_WINDOW_MS = 15 * 60_000;

export function createAdminLoginGuard(options: AdminLoginGuardOptions = {}): AdminLoginGuard {
  const maxFailures = options.maxFailures ?? ADMIN_LOGIN_MAX_FAILURES;
  const windowMs = options.windowMs ?? ADMIN_LOGIN_WINDOW_MS;
  const maxEntries = options.maxEntries ?? 5_000;
  const now = options.now ?? Date.now;
  const failures = new Map<string, { startedAt: number; count: number }>();

  function prune(currentTime: number) {
    for (const [key, entry] of failures) {
      if (currentTime - entry.startedAt >= windowMs) failures.delete(key);
    }
    // Bound memory under a flood of distinct client keys: evict oldest first.
    while (failures.size > maxEntries) {
      const oldest = failures.keys().next().value;
      if (oldest === undefined) break;
      failures.delete(oldest);
    }
  }

  return {
    retryAfterSeconds(clientKey) {
      const entry = failures.get(clientKey);
      if (!entry) return 0;
      const remainingMs = entry.startedAt + windowMs - now();
      if (remainingMs <= 0) {
        failures.delete(clientKey);
        return 0;
      }
      return entry.count >= maxFailures ? Math.max(1, Math.ceil(remainingMs / 1000)) : 0;
    },
    recordFailure(clientKey) {
      const currentTime = now();
      const entry = failures.get(clientKey);
      if (!entry || currentTime - entry.startedAt >= windowMs) {
        prune(currentTime);
        failures.set(clientKey, { startedAt: currentTime, count: 1 });
        return;
      }
      entry.count += 1;
    },
    clear(clientKey) {
      failures.delete(clientKey);
    },
  };
}

/**
 * Constant-time password comparison that does not leak the expected
 * password's length: both sides are hashed to a fixed size first, so
 * timingSafeEqual never short-circuits on a length mismatch.
 */
export function passwordMatches(supplied: string, expected: string): boolean {
  const suppliedDigest = crypto.createHash('sha256').update(supplied).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(suppliedDigest, expectedDigest);
}
