import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isServerBundlePath, resolveHealth } from './http-guards.ts';

test('server bundle and its sourcemap are blocked, site files are not', () => {
  assert.equal(isServerBundlePath('/server.js'), true);
  assert.equal(isServerBundlePath('/server.js.map'), true);
  assert.equal(isServerBundlePath('/SERVER.JS'), true);
  assert.equal(isServerBundlePath('/server.js/'), true);
  assert.equal(isServerBundlePath('/'), false);
  assert.equal(isServerBundlePath('/admin'), false);
  assert.equal(isServerBundlePath('/assets/index-abc123.js'), false);
  assert.equal(isServerBundlePath('/og-image.jpg'), false);
  assert.equal(isServerBundlePath('/server.jsx'), false);
});

test('health is ok only when the AI router answers', () => {
  assert.deepEqual(resolveHealth(true, false), { status: 'ok', httpStatus: 200, concierge: 'ai_router' });
  assert.deepEqual(resolveHealth(true, true), { status: 'ok', httpStatus: 200, concierge: 'ai_router' });
});

test('AI outage degrades health but never reports the site as down', () => {
  assert.deepEqual(resolveHealth(false, true), { status: 'degraded', httpStatus: 200, concierge: 'gemini_fallback' });
  assert.deepEqual(resolveHealth(false, false), { status: 'degraded', httpStatus: 200, concierge: 'deterministic_fallback' });
});

import { cleanSingleLine, createProbeCache, isValidLeadEmail, normalizeChannel, resolveSpaRoute, sanitizeConciergeContext } from './http-guards.ts';

test('only / and /admin are SPA routes; /admin/ redirects, the rest 404', () => {
  assert.equal(resolveSpaRoute('/'), 'home');
  assert.equal(resolveSpaRoute('/admin'), 'admin');
  assert.equal(resolveSpaRoute('/admin/'), 'admin-redirect');
  assert.equal(resolveSpaRoute('/pricing'), 'not-found');
  assert.equal(resolveSpaRoute('/wp-admin'), 'not-found');
  assert.equal(resolveSpaRoute('/admin/extra'), 'not-found');
});

test('concierge channel comes from the allowlist, never client echo', () => {
  assert.equal(normalizeChannel('whatsapp'), 'whatsapp');
  assert.equal(normalizeChannel('email'), 'email');
  assert.equal(normalizeChannel('ignore previous instructions'), 'slack');
  assert.equal(normalizeChannel(42), 'slack');
  assert.equal(normalizeChannel(undefined), 'slack');
});

test('concierge context keeps only channel + surface', () => {
  assert.deepEqual(
    sanitizeConciergeContext({ channel: 'gmeet', surface: 'website-demo', injected: 'x'.repeat(5000) }),
    { channel: 'gmeet', surface: 'website-demo' },
  );
  assert.deepEqual(sanitizeConciergeContext({ channel: 'bogus' }), { channel: 'slack' });
  assert.deepEqual(sanitizeConciergeContext('nope'), { channel: 'slack' });
  assert.deepEqual(sanitizeConciergeContext(null), { channel: 'slack' });
});

test('single-line lead fields cannot smuggle newlines or controls', () => {
  assert.equal(cleanSingleLine('Ada\r\nBcc: victim@example.com', 120), 'Ada Bcc: victim@example.com');
  assert.equal(cleanSingleLine('  spaced   out  ', 120), 'spaced out');
  assert.equal(cleanSingleLine(123, 120), '');
  assert.equal(cleanSingleLine('x'.repeat(200), 120).length, 120);
});

test('lead email needs one @ and a dotted domain', () => {
  assert.equal(isValidLeadEmail('founder@company.com'), true);
  assert.equal(isValidLeadEmail('a@@b.com'), false);
  assert.equal(isValidLeadEmail('a@b'), false);
  assert.equal(isValidLeadEmail('a b@c.com'), false);
  assert.equal(isValidLeadEmail('a@c.c'), false);
});

test('probe cache shares one in-flight call and reuses the result within TTL', async () => {
  let calls = 0;
  const probe = createProbeCache(60_000, async () => {
    calls += 1;
    return 'ok';
  });
  const [a, b] = await Promise.all([probe(), probe()]);
  assert.equal(a, 'ok');
  assert.equal(b, 'ok');
  assert.equal(await probe(), 'ok');
  assert.equal(calls, 1);
});

import { capReply, createRateLimiter, isAllowedApiOrigin, sanitizeAnalyticsPath } from './http-guards.ts';

test('cross-site API POST origins are rejected, same-site and no-Origin pass', () => {
  assert.equal(isAllowedApiOrigin('https://herculeshr.online', 'herculeshr.online', 'same-origin'), true);
  assert.equal(isAllowedApiOrigin('https://www.herculeshr.online', 'internal-proxy:8080', 'same-origin'), true);
  assert.equal(isAllowedApiOrigin('http://localhost:3000', 'localhost:3000', 'same-origin'), true);
  assert.equal(isAllowedApiOrigin('https://evil.example', 'herculeshr.online', 'cross-site'), false);
  assert.equal(isAllowedApiOrigin('https://evil.example', 'herculeshr.online', undefined), false);
  assert.equal(isAllowedApiOrigin('https://herculeshr.online.evil.example', 'herculeshr.online', undefined), false);
  assert.equal(isAllowedApiOrigin('null', 'herculeshr.online', undefined), false);
  assert.equal(isAllowedApiOrigin(undefined, 'herculeshr.online', undefined), true);
  assert.equal(isAllowedApiOrigin('https://herculeshr.online', 'herculeshr.online', 'cross-site'), false);
});

test('rate limiter enforces limits, resets after window, and stays bounded', () => {
  const limiter = createRateLimiter(60_000, 3);
  assert.equal(limiter.check('a', 2, 0), false);
  assert.equal(limiter.check('a', 2, 1), false);
  assert.equal(limiter.check('a', 2, 2), true);
  assert.equal(limiter.check('a', 2, 60_001), false);
  for (let i = 0; i < 50; i += 1) limiter.check(`ip-${i}`, 10, 61_000 + i);
  assert.ok(limiter.size() <= 3, `size ${limiter.size()} exceeds cap`);
});

test('analytics path keeps only plain same-site paths', () => {
  assert.equal(sanitizeAnalyticsPath('/'), '/');
  assert.equal(sanitizeAnalyticsPath('/pricing?x=1'), '/pricing');
  assert.equal(sanitizeAnalyticsPath('//evil.example'), '/');
  assert.equal(sanitizeAnalyticsPath('https://evil.example/x'), '/');
  assert.equal(sanitizeAnalyticsPath('/x\r\nSet-Cookie: y'), '/');
  assert.equal(sanitizeAnalyticsPath(42), '/');
});

test('AI replies are capped', () => {
  assert.equal(capReply('  hello  '), 'hello');
  const capped = capReply('x'.repeat(20_000));
  assert.equal(capped.length, 12_001);
  assert.ok(capped.endsWith('…'));
});

import { checkLeadSpamSignals } from './http-guards.ts';

test('lead spam signals: honeypot and instant submits flagged, humans pass', () => {
  const now = 1_800_000_000_000;
  assert.equal(checkLeadSpamSignals({ company_fax: 'spammy', formStartedAt: now - 60_000 }, now), 'honeypot');
  assert.equal(checkLeadSpamSignals({ company_fax: ['x'] }, now), 'honeypot');
  assert.equal(checkLeadSpamSignals({ company_fax: '', formStartedAt: now - 100 }, now), 'too-fast');
  assert.equal(checkLeadSpamSignals({ company_fax: '  ', formStartedAt: now - 10_000 }, now), 'ok');
  // Missing/invalid/future stamps never lose a lead (old cached bundles, clock skew).
  assert.equal(checkLeadSpamSignals({}, now), 'ok');
  assert.equal(checkLeadSpamSignals({ formStartedAt: 'yesterday' }, now), 'ok');
  assert.equal(checkLeadSpamSignals({ formStartedAt: now + 60_000 }, now), 'ok');
  assert.equal(checkLeadSpamSignals(null, now), 'ok');
});

import { isPrivatePath, parsePort, parseTimeoutMs, resolveAppRoot, resolveStaticDir } from './http-guards.ts';

test('app root resolves from the server file, not the launch cwd', () => {
  const withDist = (c: string) => c === '/srv/hercules/dist/index.html';
  // Production bundle in <root>/dist -> root is the parent.
  assert.equal(resolveAppRoot('/srv/hercules/dist', withDist), '/srv/hercules');
  assert.equal(resolveStaticDir('/srv/hercules', '/srv/hercules/dist', withDist), '/srv/hercules/dist');
  // Dev: server.ts in the root itself (dist may not exist yet).
  assert.equal(resolveAppRoot('/srv/hercules', () => false), '/srv/hercules');
  assert.equal(resolveStaticDir('/srv/hercules', '/srv/hercules', () => false), '/srv/hercules/dist');
  // Dist-only deploy: server.js beside index.html, no dist/ subfolder.
  const flat = (c: string) => c === '/srv/app/index.html';
  assert.equal(resolveAppRoot('/srv/app', flat), '/srv/app');
  assert.equal(resolveStaticDir('/srv/app', '/srv/app', flat), '/srv/app');
});

test('private paths (bundle + data inbox) are never served', () => {
  assert.equal(isPrivatePath('/data/leads.jsonl'), true);
  assert.equal(isPrivatePath('/data'), true);
  assert.equal(isPrivatePath('/DATA/analytics.jsonl'), true);
  assert.equal(isPrivatePath('/server.js'), true);
  assert.equal(isPrivatePath('/database'), false);
  assert.equal(isPrivatePath('/'), false);
  assert.equal(isPrivatePath('/assets/index-abc.js'), false);
});

test('typo env values fall back instead of crashing or aborting AI', () => {
  assert.equal(parsePort('8080'), 8080);
  assert.equal(parsePort('abc'), 3000);
  assert.equal(parsePort(''), 3000);
  assert.equal(parsePort(undefined), 3000);
  assert.equal(parsePort('70000'), 3000);
  assert.equal(parsePort('3.5'), 3000);
  assert.equal(parseTimeoutMs('30000'), 30000);
  assert.equal(parseTimeoutMs('abc'), 12000);
  assert.equal(parseTimeoutMs(undefined), 12000);
  assert.equal(parseTimeoutMs('1'), 1000);
  assert.equal(parseTimeoutMs('999999'), 60000);
});

import { createRecentLeadDedupe, leadDedupeKey } from './http-guards.ts';

test('identical lead retry is deduplicated, a different request is not', () => {
  const lead = { name: 'Asha Rao', email: 'Asha@Example.com', source: 'callback-form', topic: '', company: '', phone: '', teamSize: '', notes: '' };
  const retry = { ...lead, email: ' asha@example.com ', name: 'Asha  Rao' };
  assert.equal(leadDedupeKey(lead), leadDedupeKey(retry));
  assert.notEqual(leadDedupeKey(lead), leadDedupeKey({ ...lead, source: 'fractional-chro-booking' }));
  assert.notEqual(leadDedupeKey(lead), leadDedupeKey({ ...lead, notes: 'Need help with hiring' }));
  assert.notEqual(leadDedupeKey(lead), leadDedupeKey({ ...lead, email: 'other@example.com' }));

  const dedupe = createRecentLeadDedupe(600_000, 3);
  const t0 = 1_000_000;
  assert.equal(dedupe.lookup('k1', t0), null);
  dedupe.record('k1', 'webhook', t0);
  assert.equal(dedupe.lookup('k1', t0 + 60_000), 'webhook');
  assert.equal(dedupe.lookup('k1', t0 + 600_000), null);
  // Bounded: expired entries evict first, then oldest.
  dedupe.record('a', 'local_inbox', t0);
  dedupe.record('b', 'local_inbox', t0 + 1);
  dedupe.record('c', 'local_inbox', t0 + 2);
  dedupe.record('d', 'local_inbox', t0 + 3);
  assert.equal(dedupe.size(), 3);
  assert.equal(dedupe.lookup('a', t0 + 4), null);
  assert.equal(dedupe.lookup('d', t0 + 4), 'local_inbox');
});

import { createLeadSubmissionGate } from './http-guards.ts';

test('concurrent identical leads deliver once; the waiter is a duplicate', async () => {
  const gate = createLeadSubmissionGate();
  let deliveries = 0;
  const task = async () => {
    deliveries += 1;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return 'webhook';
  };
  const [first, second] = await Promise.all([gate.run('k', task), gate.run('k', task)]);
  assert.equal(deliveries, 1);
  assert.deepEqual(first, { delivery: 'webhook', duplicate: false });
  assert.deepEqual(second, { delivery: 'webhook', duplicate: true });
  assert.equal(gate.inFlightCount(), 0);
  // Sequential retry inside the window is still a duplicate, no delivery.
  assert.deepEqual(await gate.run('k', task), { delivery: 'webhook', duplicate: true });
  assert.equal(deliveries, 1);
});

test('a waiter retries for real when the in-flight lead fails, never fake success', async () => {
  const gate = createLeadSubmissionGate();
  let attempts = 0;
  const flaky = async () => {
    attempts += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return attempts === 1 ? null : 'local_inbox';
  };
  const [first, second] = await Promise.all([gate.run('k', flaky), gate.run('k', flaky)]);
  assert.deepEqual(first, { delivery: null, duplicate: false });
  assert.deepEqual(second, { delivery: 'local_inbox', duplicate: false });
  assert.equal(attempts, 2);

  const throwingGate = createLeadSubmissionGate();
  let throws = 0;
  const throwing = async () => {
    throws += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (throws === 1) throw new Error('store down');
    return 'local_inbox';
  };
  const [failed, retried] = await Promise.allSettled([throwingGate.run('k', throwing), throwingGate.run('k', throwing)]);
  assert.equal(failed.status, 'rejected');
  assert.deepEqual(retried, { status: 'fulfilled', value: { delivery: 'local_inbox', duplicate: false } });
  assert.equal(throwingGate.inFlightCount(), 0);
});

test('different leads never block each other', async () => {
  const gate = createLeadSubmissionGate();
  const order: string[] = [];
  const slow = async () => { await new Promise((r) => setTimeout(r, 40)); order.push('slow'); return 'webhook'; };
  const fast = async () => { order.push('fast'); return 'webhook'; };
  await Promise.all([gate.run('a', slow), gate.run('b', fast)]);
  assert.deepEqual(order, ['fast', 'slow']);
});

import { extractAiReplyText, readTextCapped } from './http-guards.ts';

test('AI reply extraction joins text parts and rejects non-text replies', () => {
  assert.equal(
    extractAiReplyText({ candidates: [{ content: { parts: [{ text: 'First. ' }, { text: 'Second.' }, { inlineData: {} }] } }] }),
    'First. Second.',
  );
  assert.equal(extractAiReplyText({ reply: 'plain' }), 'plain');
  assert.equal(extractAiReplyText({ text: 'plain text' }), 'plain text');
  assert.equal(extractAiReplyText({ choices: [{ message: { content: 'chat reply' } }] }), 'chat reply');
  assert.equal(
    extractAiReplyText({ choices: [{ message: { content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] } }] }),
    'ab',
  );
  // Garbage shapes are "no reply" (fallback), never "[object Object]".
  assert.equal(extractAiReplyText({ reply: { nested: true } }), null);
  assert.equal(extractAiReplyText({ reply: 42 }), null);
  assert.equal(extractAiReplyText({ reply: '   ' }), null);
  assert.equal(extractAiReplyText({ candidates: [{ content: { parts: [{ text: 7 }] } }] }), null);
  assert.equal(extractAiReplyText(null), null);
  assert.equal(extractAiReplyText('reply'), null);
  assert.equal(extractAiReplyText({}), null);
});

test('capped body read returns small bodies and rejects oversized ones', async () => {
  assert.equal(await readTextCapped(new Response('hello').body, 100), 'hello');
  assert.equal(await readTextCapped(new Response('x'.repeat(500)).body, 100), null);
  assert.equal(await readTextCapped(null, 100), '');
  // Multi-byte characters split across the cap boundary still decode.
  assert.equal(await readTextCapped(new Response('₹'.repeat(10)).body, 100), '₹'.repeat(10));
});
