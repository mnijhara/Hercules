import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRetryAfterSeconds, withRetryWait } from './src/retryAfter.ts';

// Admin sign-in lockout is 5 failures / 15 minutes, so its 429 wait
// is minutes-scale — unlike the 60s visitor-form windows. Pin the
// exact message the admin sees, header-first with body fallback.
test('admin lockout 429 shows the exact minutes-scale wait', () => {
  const message = 'Too many failed sign-in attempts. Please try again later.';
  assert.equal(
    withRetryWait(message, parseRetryAfterSeconds('900', undefined)),
    'Too many failed sign-in attempts. Please try again in about 15 minutes.',
  );
  assert.equal(
    withRetryWait(message, parseRetryAfterSeconds(null, 840)),
    'Too many failed sign-in attempts. Please try again in about 14 minutes.',
  );
  // No usable signal: original message untouched, never a fake wait.
  assert.equal(withRetryWait(message, parseRetryAfterSeconds(null, 'soon')), message);
});
