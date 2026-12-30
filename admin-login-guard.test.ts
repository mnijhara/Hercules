import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdminLoginGuard, passwordMatches } from './admin-login-guard.ts';

test('blocks after the failure threshold and reports Retry-After seconds', () => {
  let now = 1_000_000;
  const guard = createAdminLoginGuard({ maxFailures: 5, windowMs: 15 * 60_000, now: () => now });

  for (let attempt = 0; attempt < 4; attempt += 1) {
    assert.equal(guard.retryAfterSeconds('203.0.113.7'), 0);
    guard.recordFailure('203.0.113.7');
  }
  assert.equal(guard.retryAfterSeconds('203.0.113.7'), 0, 'four failures must not block yet');

  guard.recordFailure('203.0.113.7');
  assert.equal(guard.retryAfterSeconds('203.0.113.7'), 900);

  now += 60_000;
  assert.equal(guard.retryAfterSeconds('203.0.113.7'), 840);

  now += 14 * 60_000;
  assert.equal(guard.retryAfterSeconds('203.0.113.7'), 0, 'window expiry unblocks the client');
});

test('tracks clients independently and a success clears failures', () => {
  const guard = createAdminLoginGuard({ maxFailures: 2, windowMs: 60_000, now: () => 0 });

  guard.recordFailure('198.51.100.1');
  guard.recordFailure('198.51.100.1');
  assert.ok(guard.retryAfterSeconds('198.51.100.1') > 0);
  assert.equal(guard.retryAfterSeconds('198.51.100.2'), 0);

  guard.clear('198.51.100.1');
  assert.equal(guard.retryAfterSeconds('198.51.100.1'), 0);
});

test('passwordMatches accepts only the exact password', () => {
  assert.equal(passwordMatches('correct horse', 'correct horse'), true);
  assert.equal(passwordMatches('correct hors', 'correct horse'), false);
  assert.equal(passwordMatches('correct horse battery', 'correct horse'), false);
  assert.equal(passwordMatches('', 'correct horse'), false);
});
