import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedApiMethods, allowedSiteMethods, isApiPath, isJsonMediaType, isServerBundlePath, requiresJsonBody, resolveHealth } from './http-guards.ts';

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

test('known API routes list their methods for 405 Allow; unknown paths do not', () => {
  assert.deepEqual(allowedApiMethods('/api/leads'), ['POST', 'OPTIONS']);
  assert.deepEqual(allowedApiMethods('/api/concierge'), ['POST', 'OPTIONS']);
  assert.deepEqual(allowedApiMethods('/api/analytics/events'), ['POST', 'OPTIONS']);
  assert.deepEqual(allowedApiMethods('/api/admin/login'), ['POST', 'OPTIONS']);
  assert.deepEqual(allowedApiMethods('/api/admin/logout'), ['POST', 'OPTIONS']);
  assert.deepEqual(allowedApiMethods('/api/admin/overview'), ['GET', 'HEAD', 'OPTIONS']);
  assert.deepEqual(allowedApiMethods('/api/health'), ['GET', 'HEAD', 'OPTIONS']);
  // Express routing here is case-insensitive and tolerates a trailing
  // slash, so the Allow lookup must agree or those forms 404 wrongly.
  assert.deepEqual(allowedApiMethods('/API/Leads/'), ['POST', 'OPTIONS']);
  assert.equal(allowedApiMethods('/api/nope'), null);
  assert.equal(allowedApiMethods('/api'), null);
  assert.equal(allowedApiMethods('/api/leads/extra'), null);
  assert.equal(allowedApiMethods('/admin'), null);
});

test('known site documents list GET/HEAD/OPTIONS for 405 Allow; others do not', () => {
  for (const route of ['/', '/admin', '/admin/', '/privacy', '/privacy/', '/privacy.html', '/terms', '/terms/', '/terms.html', '/og-image.jpg', '/robots.txt', '/sitemap.xml', '/favicon.svg', '/og-image.svg']) {
    assert.deepEqual(allowedSiteMethods(route), ['GET', 'HEAD', 'OPTIONS'], route);
  }
  // Exact matching mirrors resolveSpaRoute: case variants and unknown
  // or asset paths keep their existing 404, API paths keep round 4.
  assert.equal(allowedSiteMethods('/ADMIN'), null);
  assert.equal(allowedSiteMethods('/nope'), null);
  assert.equal(allowedSiteMethods('/assets/index-abc123.js'), null);
  assert.equal(allowedSiteMethods('/api/leads'), null);
  assert.equal(allowedSiteMethods('/admin/extra'), null);
});

test('API namespace check matches Express mounting, not lookalike paths', () => {
  assert.equal(isApiPath('/api'), true);
  assert.equal(isApiPath('/api/leads'), true);
  assert.equal(isApiPath('/API/Leads'), true);
  assert.equal(isApiPath('/apix'), false);
  assert.equal(isApiPath('/admin'), false);
  assert.equal(isApiPath('/'), false);
});

test('JSON-body routes are named for 415; bodyless and unknown routes are not', () => {
  for (const route of ['/api/leads', '/api/concierge', '/api/analytics/events', '/api/admin/login']) {
    assert.equal(requiresJsonBody(route), true, route);
  }
  assert.equal(requiresJsonBody('/API/Leads/'), true);
  // Logout takes no body; GET routes and unknown paths keep their
  // existing answers (204/200/404/405), never a media-type error.
  assert.equal(requiresJsonBody('/api/admin/logout'), false);
  assert.equal(requiresJsonBody('/api/health'), false);
  assert.equal(requiresJsonBody('/api/nope'), false);
  // Only the type express.json() parses counts, charset aside.
  assert.equal(isJsonMediaType('application/json'), true);
  assert.equal(isJsonMediaType('Application/JSON; charset=utf-8'), true);
  assert.equal(isJsonMediaType('text/plain;charset=UTF-8'), false);
  assert.equal(isJsonMediaType('application/x-www-form-urlencoded'), false);
  assert.equal(isJsonMediaType('application/vnd.api+json'), false);
  assert.equal(isJsonMediaType(undefined), false);
  assert.equal(isJsonMediaType(''), false);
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

test('rate limiter reports exact seconds until the window resets', () => {
  const limiter = createRateLimiter(60_000, 10);
  assert.deepEqual(limiter.checkWithRetry('a', 1, 0), { limited: false, retryAfterSeconds: 0 });
  // 1.5s into the window: 58.5s remain, rounded up so an honouring
  // client never retries a fraction early.
  assert.deepEqual(limiter.checkWithRetry('a', 1, 1_500), { limited: true, retryAfterSeconds: 59 });
  assert.deepEqual(limiter.checkWithRetry('a', 1, 59_999), { limited: true, retryAfterSeconds: 1 });
  assert.deepEqual(limiter.checkWithRetry('a', 1, 60_000), { limited: false, retryAfterSeconds: 0 });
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

import { SERVER_REQUEST_TIMEOUTS } from './http-guards.ts';

test('server request timeouts bound slow clients well inside Node defaults', () => {
  // Node defaults (60s headers / 300s whole request, checked every 30s)
  // let a trickling client hold a socket for minutes; this site's
  // largest request body is 32kb JSON, so far tighter bounds are safe.
  assert.ok(SERVER_REQUEST_TIMEOUTS.headersTimeoutMs > 0);
  assert.ok(SERVER_REQUEST_TIMEOUTS.headersTimeoutMs < 60_000);
  assert.ok(SERVER_REQUEST_TIMEOUTS.requestTimeoutMs > SERVER_REQUEST_TIMEOUTS.headersTimeoutMs);
  assert.ok(SERVER_REQUEST_TIMEOUTS.requestTimeoutMs < 300_000);
  // The periodic check must run often enough that the deadlines above
  // are not overshot by up to Node's 30s default checking interval.
  assert.ok(SERVER_REQUEST_TIMEOUTS.connectionsCheckingIntervalMs > 0);
  assert.ok(
    SERVER_REQUEST_TIMEOUTS.connectionsCheckingIntervalMs
      <= SERVER_REQUEST_TIMEOUTS.headersTimeoutMs / 2,
  );
});

import { SERVER_CONNECTION_LIMITS } from './http-guards.ts';

test('keep-alive sockets are recycled after a bounded number of requests', () => {
  // Node's default maxRequestsPerSocket is 0 (unlimited): a busy
  // proxy-to-origin socket that never goes idle is never recycled, so
  // it can pin traffic to one process/socket indefinitely. The cap
  // must still comfortably cover a full page load's assets reused on
  // one browser socket, and stay at or below nginx's
  // keepalive_requests default of 1000.
  assert.ok(Number.isInteger(SERVER_CONNECTION_LIMITS.maxRequestsPerSocket));
  assert.ok(SERVER_CONNECTION_LIMITS.maxRequestsPerSocket >= 50);
  assert.ok(SERVER_CONNECTION_LIMITS.maxRequestsPerSocket <= 1000);
});

test('request header count is capped well inside Node default', () => {
  // Node's default maxHeadersCount is 2000, but a browser request here
  // carries a dozen or two headers and a host proxy adds only a few
  // more. The cap must stay far above that legitimate shape (so no
  // real visitor or proxy hop is rejected) and far below the default
  // (so header-flood parsing work stays bounded; patched Node
  // rejects over-limit requests instead of silently truncating the
  // header set the guards read).
  assert.ok(Number.isInteger(SERVER_CONNECTION_LIMITS.maxHeadersCount));
  assert.ok(SERVER_CONNECTION_LIMITS.maxHeadersCount >= 50);
  assert.ok(SERVER_CONNECTION_LIMITS.maxHeadersCount <= 200);
});

test('concurrent connections are capped well inside the fd limit', () => {
  // Node's default maxConnections is Infinity, so a connection flood
  // is bounded only by the process file-descriptor limit — and hitting
  // that also breaks file and upstream-AI opens, not just new
  // visitors. Behind the host proxy, origin sockets are a small pooled
  // set; direct, a browser opens ~6 sockets per page load. The cap
  // must cover dozens of simultaneous page loads yet stay at or below
  // half a typical 1024 fd limit, leaving headroom for files/upstream.
  assert.ok(Number.isInteger(SERVER_CONNECTION_LIMITS.maxConnections));
  assert.ok(SERVER_CONNECTION_LIMITS.maxConnections >= 256);
  assert.ok(SERVER_CONNECTION_LIMITS.maxConnections <= 512);
});

import { PERMISSIONS_POLICY } from './http-guards.ts';

test('permissions policy denies powerful features the site never uses', () => {
  // The site has no in-browser payment, hardware, screen-capture or
  // sensor use (grep-verified), so those APIs must be denied to every
  // origin, not left at their default self allowlist where any script
  // on the page could prompt for them. Autoplay/fullscreen are NOT
  // denied: the product video uses them.
  const denied = new Map(PERMISSIONS_POLICY.split(', ').map((d) => {
    const [feature, allowlist] = d.split('=');
    return [feature, allowlist];
  }));
  for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb', 'bluetooth', 'serial', 'hid', 'display-capture', 'accelerometer', 'gyroscope', 'magnetometer', 'midi', 'screen-wake-lock', 'browsing-topics']) {
    assert.equal(denied.get(feature), '()', feature);
  }
  assert.equal(denied.has('autoplay'), false);
  assert.equal(denied.has('fullscreen'), false);
  assert.equal(denied.has('picture-in-picture'), false);
});

import { CONTENT_SECURITY_POLICY } from './http-guards.ts';

test('content security policy denies workers, frames and manifests outright', () => {
  // The site ships no web/service worker, embeds no iframe and links no
  // web app manifest (grep-verified), yet those directives fell back to
  // default-src 'self' — so injected markup could still spawn a
  // same-origin worker or frame. They must be 'none', while the sources
  // the page really loads (fonts, GitHub-hosted video) stay allowed.
  const directives = new Map(CONTENT_SECURITY_POLICY.split('; ').map((d) => {
    const [name, ...sources] = d.split(' ');
    return [name, sources.join(' ')];
  }));
  assert.equal(directives.get('worker-src'), "'none'");
  assert.equal(directives.get('child-src'), "'none'");
  assert.equal(directives.get('manifest-src'), "'none'");
  assert.equal(directives.get('object-src'), "'none'");
  assert.equal(directives.get('script-src'), "'self'");
  assert.match(directives.get('style-src') ?? '', /fonts\.googleapis\.com/);
  assert.match(directives.get('media-src') ?? '', /github\.com/);
});

import { discardResponseBody } from './http-guards.ts';

test('discarding an unread upstream body cancels it and never throws', async () => {
  // Undici only returns a fetch connection to its pool once the body is
  // consumed or cancelled; status-only callers (health probe, webhook,
  // AI-router errors) must cancel instead of leaving the socket checked
  // out until garbage collection or the abort deadline.
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    cancel() { cancelled = true; },
  });
  await discardResponseBody(body);
  assert.equal(cancelled, true);
  // No body (e.g. 204) is a no-op.
  await discardResponseBody(null);
  // A body that refuses cancellation (already locked/disturbed, or the
  // upstream errored first) must not turn a handled status into a throw.
  const refusing = new ReadableStream<Uint8Array>({
    cancel() { throw new Error('already disturbed'); },
  });
  await discardResponseBody(refusing);
  const locked = new Response('x').body!;
  locked.getReader();
  await discardResponseBody(locked);
});

import { createGracefulShutdown } from './http-guards.ts';

test('graceful shutdown sweeps connections that go idle after SIGTERM', () => {
  // server.close() only closes connections idle at the moment it is
  // called. A request in flight at SIGTERM becomes an idle keep-alive
  // socket when its response finishes, and nothing re-examines it: the
  // close callback (and exit) then waits out the keep-alive timeout,
  // and a proxy may reuse that socket for new work mid-shutdown. The
  // shutdown must keep sweeping idle connections until the server is
  // fully closed, then force-close whatever is left at the grace
  // deadline instead of vanishing via a bare process.exit.
  const calls: string[] = [];
  let closeCallback: (() => void) | null = null;
  const server = {
    close(cb: () => void) { calls.push('close'); closeCallback = cb; },
    closeIdleConnections() { calls.push('idle'); },
    closeAllConnections() { calls.push('all'); },
  };
  const timers: Array<{ fn: () => void; ms: number; cleared: boolean; unref(): void }> = [];
  const intervals: Array<{ fn: () => void; ms: number; cleared: boolean; unref(): void }> = [];
  const exits: number[] = [];
  const shutdown = createGracefulShutdown(server, {
    graceMs: 10_000,
    idleSweepMs: 250,
    exit: (code) => { exits.push(code); },
    log: () => undefined,
    setTimeoutFn: ((fn: () => void, ms: number) => {
      const t = { fn, ms, cleared: false, unref() { return t; } };
      timers.push(t); return t;
    }) as never,
    clearTimeoutFn: ((t: { cleared: boolean }) => { t.cleared = true; }) as never,
    setIntervalFn: ((fn: () => void, ms: number) => {
      const t = { fn, ms, cleared: false, unref() { return t; } };
      intervals.push(t); return t;
    }) as never,
    clearIntervalFn: ((t: { cleared: boolean }) => { t.cleared = true; }) as never,
  });

  assert.equal(shutdown.isShuttingDown(), false);
  assert.equal(shutdown.begin('SIGTERM'), true);
  assert.equal(shutdown.isShuttingDown(), true);
  // Repeat signals do not restart the sequence.
  assert.equal(shutdown.begin('SIGINT'), false);
  assert.deepEqual(calls, ['close', 'idle']);
  assert.equal(intervals.length, 1);
  assert.equal(intervals[0].ms, 250);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 10_000);

  // The in-flight response finishes later; the next sweep is what
  // releases its now-idle socket so close can complete promptly.
  intervals[0].fn();
  assert.deepEqual(calls, ['close', 'idle', 'idle']);

  closeCallback!();
  assert.deepEqual(exits, [0]);
  assert.equal(intervals[0].cleared, true);
  assert.equal(timers[0].cleared, true);

  // Grace deadline: force-close remaining connections, then exit.
  const calls2: string[] = [];
  const timers2: Array<{ fn: () => void }> = [];
  const exits2: number[] = [];
  const shutdown2 = createGracefulShutdown({
    close() { calls2.push('close'); },
    closeIdleConnections() { calls2.push('idle'); },
    closeAllConnections() { calls2.push('all'); },
  }, {
    exit: (code) => { exits2.push(code); },
    log: () => undefined,
    setTimeoutFn: ((fn: () => void) => { timers2.push({ fn }); return { unref() {} }; }) as never,
    clearTimeoutFn: (() => undefined) as never,
    setIntervalFn: (() => ({ unref() {} })) as never,
    clearIntervalFn: (() => undefined) as never,
  });
  shutdown2.begin('SIGTERM');
  timers2[0].fn();
  assert.deepEqual(calls2, ['close', 'idle', 'all']);
  assert.deepEqual(exits2, [0]);
});

import { buildAdminSessionCookie, readAdminSessionCookie } from './http-guards.ts';

test('production admin session cookie is __Host- bound; legacy name is not read', () => {
  // __Host- contract: Secure, Path=/, no Domain — the browser then
  // rejects any sibling-subdomain attempt to toss/overwrite it.
  assert.equal(
    buildAdminSessionCookie('123.abc', true),
    '__Host-hercules_admin=123.abc; Max-Age=28800; Path=/; HttpOnly; SameSite=Lax; Secure',
  );
  // Logout clears the same __Host- name with the same attributes.
  assert.equal(
    buildAdminSessionCookie('', true, 0),
    '__Host-hercules_admin=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure',
  );
  // Only the __Host- name is honoured in production: a tossed legacy
  // cookie (even beside a real one) can never become the session.
  assert.equal(readAdminSessionCookie('hercules_admin=999.forged', true), null);
  assert.equal(
    readAdminSessionCookie('hercules_admin=999.forged; __Host-hercules_admin=123.abc', true),
    '123.abc',
  );
  // Dev over plain HTTP cannot set Secure/__Host- cookies, so the
  // unprefixed name stays there — and only there.
  assert.equal(
    buildAdminSessionCookie('123.abc', false),
    'hercules_admin=123.abc; Max-Age=28800; Path=/; HttpOnly; SameSite=Lax',
  );
  assert.equal(readAdminSessionCookie('hercules_admin=123.abc', false), '123.abc');
  assert.equal(readAdminSessionCookie(undefined, true), null);
  assert.equal(readAdminSessionCookie('other=1; __Host-hercules_admin_extra=2', true), null);
});

import { ORIGIN_AGENT_CLUSTER, PERMITTED_CROSS_DOMAIN_POLICIES, XSS_PROTECTION, DOWNLOAD_OPTIONS } from './http-guards.ts';

test('origin agent cluster requests origin-keyed isolation', () => {
  // Structured-fields boolean true: the browser is asked to key this
  // origin's agent cluster by origin, not by site, so a sibling
  // subdomain cannot share a JS heap / synchronous DOM access via the
  // legacy document.domain relaxation (unused here, grep-verified).
  assert.equal(ORIGIN_AGENT_CLUSTER, '?1');
});

test('no cross-domain policy file is ever honoured', () => {
  // Adobe Acrobat / legacy plugin clients consult crossdomain.xml-style
  // policy files before loading this origin's data cross-origin. The
  // site serves no such file and needs no plugin data access, so the
  // meta-policy is 'none': even a policy file added by accident (or
  // maliciously) grants nothing. This is Helmet's default value.
  assert.equal(PERMITTED_CROSS_DOMAIN_POLICIES, 'none');
});

test('legacy XSS auditor is explicitly disabled', () => {
  // The reflected-XSS auditor in old IE/Chrome/Safari could be turned
  // against the page (removing legitimate scripts, leaking data) and
  // is removed from modern browsers; CSP is the real control. '0' —
  // Helmet's default — switches it off in engines that still default
  // it on, instead of enabling it with '1; mode=block'.
  assert.equal(XSS_PROTECTION, '0');
});

test('legacy IE cannot open downloads in this site context', () => {
  // IE8+ offered to open a downloaded file immediately, executing
  // downloaded HTML under this origin's privileges. 'noopen' — Helmet's
  // default and the header's only value — removes that Open button and
  // forces a save; modern browsers ignore the header entirely.
  assert.equal(DOWNLOAD_OPTIONS, 'noopen');
});

import { cacheControlForAsset } from './http-guards.ts';

test('only fingerprinted assets are cached immutable for a year', () => {
  // Vite content-hashes everything it bundles into /assets, so a changed
  // bundle gets a new URL and the old one can be cached forever.
  assert.equal(
    cacheControlForAsset('/srv/dist/assets/index-AbC123_xY.js'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(
    cacheControlForAsset('index-XyZ98765.css'),
    'public, max-age=31536000, immutable',
  );
  // public/ files are copied unhashed: the product-video poster keeps
  // its name across deploys, so a year of immutable would freeze the
  // old poster in returning browsers even after it is replaced. It
  // gets the same bounded hour as the other fixed-name documents,
  // then revalidates against its ETag/Last-Modified.
  assert.equal(
    cacheControlForAsset('/srv/dist/assets/hercules-product-poster.svg'),
    'public, max-age=3600, must-revalidate',
  );
  // Fail safe: anything without a fingerprint-shaped suffix is treated
  // as fixed-name, never immutable.
  assert.equal(
    cacheControlForAsset('hero-banner.svg'),
    'public, max-age=3600, must-revalidate',
  );
});

import { cacheControlForErrorStatus, DYNAMIC_RESPONSE_ETAG, JSON_BODY_INFLATE, QUERY_PARSER } from './http-guards.ts';

test('dynamic responses carry no ETag validator', () => {
  // Every res.json/res.send body here is no-store (API responses and
  // site errors), so an ETag can never legitimately revalidate a
  // stored copy — it only lets Express answer a matching
  // If-None-Match with an empty 304 and fingerprints the body.
  // Static files keep their own ETags via express.static/sendFile.
  assert.equal(DYNAMIC_RESPONSE_ETAG, false);
});

test('query strings are not parsed server-side', () => {
  // No route reads req.query (grep-verified), so Express's default
  // extended (qs) parser — nested-object/array construction from
  // bracket syntax on every request that touches it — is unused
  // surface. Off means req.query is always {}; the query string
  // itself stays in the browser URL for the client/analytics.
  assert.equal(QUERY_PARSER, false);
});

test('compressed JSON request bodies are not inflated', () => {
  // No client compresses its request body (browser fetch sends plain
  // JSON; Content-Encoding is not even settable there), so
  // body-parser's default inflate:true only exposes a decompression
  // stream to unauthenticated input — the surface behind
  // CVE-2026-111181, where one gzip body with trailing bytes crashed
  // the process. Off means a Content-Encoding body is rejected 415
  // before any decoder is created (server.ts maps that error).
  assert.equal(JSON_BODY_INFLATE, false);
});

test('heuristically cacheable error statuses are never stored', () => {
  // RFC 9110 §15.1 / RFC 9111 §4.2.2: 404 and 405 (among others) may
  // be stored and reused by a cache when no explicit freshness is
  // sent, so a page/asset that 404s during a deploy — or a wrong-
  // method probe — could keep answering from cache after it exists.
  for (const status of [404, 405, 410, 414, 501]) {
    assert.equal(cacheControlForErrorStatus(status), 'no-store', `status ${status}`);
  }
  // Statuses that are not cacheable by default need no override, and
  // success/redirect statuses keep their own explicit policies.
  for (const status of [200, 204, 301, 400, 401, 403, 413, 415, 429, 500, 503]) {
    assert.equal(cacheControlForErrorStatus(status), null, `status ${status}`);
  }
});
