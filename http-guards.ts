import path from 'path';

/**
 * Small pure guards for the production HTTP surface, kept separate from
 * server.ts (which starts listening on import) so they can be unit-tested,
 * following the admin-login-guard.ts pattern.
 */

/**
 * The production server bundle is built into dist/server.js (+ sourcemap)
 * and dist/ is also the static root, so without this guard anyone could
 * download the full server source at /server.js and /server.js.map.
 */
export function isServerBundlePath(pathname: string): boolean {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '');
  return normalized === '/server.js' || normalized === '/server.js.map';
}

export interface HealthResolution {
  status: 'ok' | 'degraded';
  httpStatus: 200;
  concierge: 'ai_router' | 'gemini_fallback' | 'deterministic_fallback';
}

/**
 * Health reflects whether this app can serve visitors, not whether the
 * upstream AI router is up: the site, lead capture and the deterministic
 * concierge fallback all keep working with no AI provider, so an AI outage
 * is "degraded" (HTTP 200), never "unavailable" (HTTP 503) — a 503 here
 * would make host/uptime health checks treat a working site as down.
 */
export function resolveHealth(aiRouterOk: boolean, geminiFallbackConfigured: boolean): HealthResolution {
  if (aiRouterOk) return { status: 'ok', httpStatus: 200, concierge: 'ai_router' };
  return {
    status: 'degraded',
    httpStatus: 200,
    concierge: geminiFallbackConfigured ? 'gemini_fallback' : 'deterministic_fallback',
  };
}

/**
 * The SPA has exactly two real routes: `/` (marketing) and `/admin`.
 * Anything else used to fall through to the shell with HTTP 200 (a soft
 * 404 that masks broken links and pollutes search indexes), and `/admin/`
 * rendered the marketing page because the client matches the pathname
 * exactly — so the trailing-slash form redirects to the canonical route.
 */
export type SpaRoute = 'home' | 'admin' | 'admin-redirect' | 'not-found';

export function resolveSpaRoute(pathname: string): SpaRoute {
  if (pathname === '/' || pathname === '') return 'home';
  if (pathname === '/admin') return 'admin';
  if (pathname === '/admin/') return 'admin-redirect';
  return 'not-found';
}

/**
 * Methods each real API route supports, for wrong-method requests.
 * Those used to fall into the unknown-route handler and answer 404,
 * telling clients (and monitors debugging a bad integration) the route
 * does not exist when it does. RFC 9110 §15.5.6: a known resource hit
 * with an unsupported method answers 405 and MUST carry an Allow header
 * listing the supported methods. GET routes also list HEAD (Express
 * serves HEAD from the GET handler); OPTIONS is listed because the
 * catch-all answers it with this same Allow list. Path matching
 * mirrors Express's
 * defaults here: case-insensitive, one trailing slash tolerated.
 * Returns null for genuinely unknown paths (those stay 404).
 */
const API_ROUTE_METHODS: Record<string, readonly string[]> = {
  '/api/analytics/events': ['POST', 'OPTIONS'],
  '/api/admin/login': ['POST', 'OPTIONS'],
  '/api/admin/logout': ['POST', 'OPTIONS'],
  '/api/admin/overview': ['GET', 'HEAD', 'OPTIONS'],
  '/api/concierge': ['POST', 'OPTIONS'],
  '/api/leads': ['POST', 'OPTIONS'],
  '/api/health': ['GET', 'HEAD', 'OPTIONS'],
};

export function allowedApiMethods(pathname: string): readonly string[] | null {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '');
  return API_ROUTE_METHODS[normalized] ?? null;
}

/**
 * The site's own document routes (SPA shell, legal pages, social image)
 * are read-only. A wrong-method hit (PUT /, DELETE /admin, TRACE /)
 * used to fall through every handler to Express's default HTML 404,
 * claiming a real page does not exist — the same misleading answer
 * round 4 fixed for API routes. RFC 9110 §15.5.6: 405 + Allow.
 * Matching is exact, mirroring resolveSpaRoute and the legal-page
 * redirects (case variants are genuinely not-found here, unlike the
 * case-insensitive API mount). The fixed-name documents served from
 * the site root (robots.txt, sitemap.xml, favicon/og SVGs) are
 * included: a wrong-method hit on them (PUT /robots.txt) likewise
 * fell through to the default HTML 404. Hashed build assets under
 * /assets stay deliberately absent: their set is build-generated,
 * and express.static already answers only GET/HEAD. Returns null
 * for anything else (404 unchanged).
 */
const SITE_ROUTES = new Set([
  '/', '/admin', '/admin/',
  '/privacy', '/privacy/', '/privacy.html',
  '/terms', '/terms/', '/terms.html',
  '/og-image.jpg', '/og-image.svg',
  '/robots.txt', '/sitemap.xml', '/favicon.svg',
]);

export function allowedSiteMethods(pathname: string): readonly string[] | null {
  return SITE_ROUTES.has(pathname) ? ['GET', 'HEAD', 'OPTIONS'] : null;
}

/**
 * API routes whose POST body is JSON. express.json() silently skips a
 * body sent as anything else (text/plain from a fetch() string body,
 * form-encoded from a bare curl -d), leaving req.body empty — so a
 * mislabelled request used to surface as a misleading field error
 * ("Name and email are required", "Message string is required") and,
 * worst, a non-JSON admin login counted as a failed password attempt
 * toward the 15-minute lockout. RFC 9110 §15.5.16: a body format the
 * target resource does not support for this method answers 415, and
 * the response should name the accepted media type. Logout takes no
 * body, so it is deliberately absent; an empty body stays a normal
 * validation 400, so only a body actually sent is judged here.
 * Path matching mirrors allowedApiMethods (case/trailing-slash).
 */
const JSON_BODY_ROUTES = new Set([
  '/api/analytics/events',
  '/api/admin/login',
  '/api/concierge',
  '/api/leads',
]);

export function requiresJsonBody(pathname: string): boolean {
  return JSON_BODY_ROUTES.has(pathname.toLowerCase().replace(/\/+$/, ''));
}

/**
 * True only for the media type express.json() actually parses:
 * application/json, parameters (charset) stripped, case-insensitive.
 * A +json suffix type is NOT parsed by the default body parser, so
 * accepting it here would pass an unread body through to the same
 * misleading field errors this guard exists to replace.
 */
/**
 * True for the API namespace itself (/api and /api/*), matching how
 * Express mounts app.use('/api', ...) here: case-insensitive, but
 * /apix is a different path. The body-parser error handler runs
 * before the /api middleware stack, so it needs this check itself —
 * a case-sensitive '/api/' prefix let malformed JSON sent to
 * /API/leads (a route Express happily serves) fall through to
 * Express's HTML error page instead of the JSON API contract.
 */
export function isApiPath(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return normalized === '/api' || normalized.startsWith('/api/');
}

export function isJsonMediaType(contentType: string | undefined): boolean {
  if (!contentType) return false;
  return contentType.split(';', 1)[0].trim().toLowerCase() === 'application/json';
}

/** Channels the concierge demo can format for; anything else is not trusted. */
export const CONCIERGE_CHANNELS = ['slack', 'whatsapp', 'gmeet', 'email'] as const;
export type ConciergeChannel = (typeof CONCIERGE_CHANNELS)[number];

/**
 * The channel is interpolated into the AI system prompt, so it must come
 * from the allowlist — never echo a client-supplied string into the prompt.
 */
export function normalizeChannel(value: unknown): ConciergeChannel {
  return typeof value === 'string' && (CONCIERGE_CHANNELS as readonly string[]).includes(value)
    ? (value as ConciergeChannel)
    : 'slack';
}

/** Collapse a value to one trimmed line, dropping control characters. */
export function cleanSingleLine(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

/**
 * Only the two context fields the website demo actually sends may reach
 * the AI prompt. Previously up to 8 KB of arbitrary client JSON was
 * forwarded verbatim (prompt-cost and prompt-injection surface).
 */
export function sanitizeConciergeContext(value: unknown): { channel: ConciergeChannel; surface?: string } {
  const context = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const surface = cleanSingleLine(context.surface, 40);
  return { channel: normalizeChannel(context.channel), ...(surface ? { surface } : {}) };
}

/**
 * Lead email check: exactly one `@`, no whitespace/control characters, and
 * a dotted domain. The previous pattern accepted `a@@b.c` and embedded
 * newlines (header/log injection once a webhook forwards the lead).
 */
export function isValidLeadEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

/**
 * Cache an async probe for `ttlMs`, sharing one in-flight call. Used for
 * the health endpoint's AI-router check so unauthenticated health hits
 * cannot each trigger an outbound request (amplification / tie-up).
 */
export function createProbeCache<T>(ttlMs: number, probe: () => Promise<T>): () => Promise<T> {
  let cached: { at: number; value: T } | null = null;
  let inFlight: Promise<T> | null = null;
  return () => {
    if (cached && Date.now() - cached.at < ttlMs) return Promise.resolve(cached.value);
    if (!inFlight) {
      inFlight = probe()
        .then((value) => {
          cached = { at: Date.now(), value };
          return value;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    return inFlight;
  };
}

/** Canonical public hostnames; also allowed if a proxy rewrites Host. */
const CANONICAL_HOSTS = new Set(['herculeshr.online', 'www.herculeshr.online', 'localhost', '127.0.0.1']);

/**
 * Cross-site POST guard for /api/*: another website must not be able to
 * drive a visitor's browser to spam leads, burn AI quota, pollute
 * analytics, or hit admin login/logout. Browsers always send Origin (and
 * usually Sec-Fetch-Site) on POST, so a mismatched Origin is rejected.
 * Requests with no Origin (curl, health monitors, server-to-server) are
 * allowed and remain rate-limited — this is a browser CSRF/abuse guard,
 * not authentication. Hostname-only comparison (port-insensitive) so a
 * TLS-terminating proxy that changes the port cannot break legit posts.
 */
export function isAllowedApiOrigin(
  origin: string | undefined,
  hostHeader: string | undefined,
  secFetchSite: string | undefined,
): boolean {
  if (secFetchSite === 'cross-site') return false;
  if (!origin) return true;
  let originHost: string;
  try {
    originHost = new URL(origin).hostname.toLowerCase();
  } catch {
    return false; // includes the opaque Origin: null
  }
  if (!originHost) return false;
  if (CANONICAL_HOSTS.has(originHost)) return true;
  const requestHost = (hostHeader || '').trim().toLowerCase().replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1');
  return Boolean(requestHost) && originHost === requestHost;
}

/**
 * Bounded fixed-window rate limiter. The previous inline Map only pruned
 * expired buckets once it passed its cap, so a flood of distinct IPs
 * inside one window grew it without bound (memory DoS). This version
 * evicts expired buckets first, then the oldest, so size never exceeds
 * maxBuckets. Returns true when the key is over its limit.
 */
export function createRateLimiter(windowMs: number, maxBuckets: number) {
  const buckets = new Map<string, { startedAt: number; count: number }>();
  function checkWithRetry(
    key: string,
    limit: number,
    now: number = Date.now(),
  ): { limited: boolean; retryAfterSeconds: number } {
    const current = buckets.get(key);
    if (current && now - current.startedAt < windowMs) {
      current.count += 1;
      if (current.count <= limit) return { limited: false, retryAfterSeconds: 0 };
      // Seconds until this fixed window resets, rounded up so a client
      // honouring Retry-After never retries a fraction of a second early
      // (RFC 9110 delay-seconds form: clock-skew-proof, unlike a date).
      const retryAfterSeconds = Math.max(1, Math.ceil((current.startedAt + windowMs - now) / 1000));
      return { limited: true, retryAfterSeconds };
    }
    if (current) buckets.delete(key);
    if (buckets.size >= maxBuckets) {
      for (const [k, bucket] of buckets) {
        if (now - bucket.startedAt >= windowMs) buckets.delete(k);
      }
      while (buckets.size >= maxBuckets) {
        const oldest = buckets.keys().next().value;
        if (oldest === undefined) break;
        buckets.delete(oldest);
      }
    }
    buckets.set(key, { startedAt: now, count: 1 });
    return { limited: false, retryAfterSeconds: 0 };
  }
  return {
    check(key: string, limit: number, now: number = Date.now()): boolean {
      return checkWithRetry(key, limit, now).limited;
    },
    checkWithRetry,
    size(): number {
      return buckets.size;
    },
  };
}

/**
 * Analytics paths are stored and shown in /admin: keep only plain
 * same-site paths (no query, controls, backslashes, or scheme-relative
 * URLs), defaulting anything else to the homepage.
 */
export function sanitizeAnalyticsPath(value: unknown): string {
  const path = cleanSingleLine(value, 160).split('?')[0].split('#')[0];
  return /^\/[A-Za-z0-9/_-]*$/.test(path) && !path.startsWith('//') ? path : '/';
}

/** Cap an AI reply before returning it, so an upstream cannot stream an unbounded body to visitors. */
export function capReply(value: string, maxLength = 12_000): string {
  const text = value.trim();
  return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text;
}

/**
 * Lead-form spam signals (honeypot + time trap), checked server-side.
 *
 * The honeypot is a field humans never see (off-screen, aria-hidden,
 * tabindex=-1, autocomplete=off, dull name autofill will not touch);
 * scripts that fill every input fill it too. The time trap stamps when
 * the form became usable: nobody reads a form and types name + email in
 * under ~2.5s, while direct-POST scripts submit instantly. A missing,
 * invalid, future or day-old stamp is NOT treated as spam — cached old
 * bundles and clock skew must never lose a real lead, and a determined
 * bot can forge the stamp anyway; this is one cheap layer in front of
 * the existing per-IP rate limit, with a server-verified challenge
 * (e.g. Turnstile) as the next step only if spam still gets through.
 */
export type LeadSpamVerdict = 'ok' | 'honeypot' | 'too-fast';
export const LEAD_MIN_FILL_MS = 2_500;

export function checkLeadSpamSignals(body: unknown, now: number = Date.now()): LeadSpamVerdict {
  const fields = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const honeypot = fields.company_fax;
  if (typeof honeypot === 'string' ? honeypot.trim() !== '' : Boolean(honeypot)) return 'honeypot';
  const startedAt = fields.formStartedAt;
  if (typeof startedAt === 'number' && Number.isFinite(startedAt)) {
    const elapsed = now - startedAt;
    if (elapsed >= 0 && elapsed < LEAD_MIN_FILL_MS) return 'too-fast';
  }
  return 'ok';
}

/**
 * Launch-directory independence. The server used to resolve dist/, data/
 * and .env from process.cwd(), so a host that starts `node dist/server.js`
 * from any other directory (Passenger/systemd defaults vary) served 404
 * for / and /admin and silently wrote leads into a stray data/ folder
 * under that cwd — reproduced locally before this fix. Resolve from the
 * server file's own location instead: in production the bundle lives in
 * <root>/dist/, in dev server.ts lives in <root>/ itself.
 */
export function resolveAppRoot(moduleDir: string, exists: (candidate: string) => boolean): string {
  const dir = path.resolve(moduleDir);
  if (path.basename(dir) === 'dist' && exists(path.join(dir, 'index.html'))) return path.dirname(dir);
  return dir;
}

/**
 * Static root: normally <root>/dist. If only the built dist/ contents were
 * deployed (server.js beside index.html, no dist/ subfolder), serve that
 * folder itself rather than 404ing the whole site.
 */
export function resolveStaticDir(appRoot: string, moduleDir: string, exists: (candidate: string) => boolean): string {
  const dist = path.join(appRoot, 'dist');
  if (exists(path.join(dist, 'index.html'))) return dist;
  const dir = path.resolve(moduleDir);
  if (exists(path.join(dir, 'index.html'))) return dir;
  return dist;
}

/**
 * Paths that must never be served statically: the server bundle, and the
 * private data/ inbox (leads/analytics JSONL). data/ normally sits outside
 * the static root, but in a dist-only deploy it can land inside it, where
 * express.static would otherwise hand lead PII to anyone who asks.
 */
export function isPrivatePath(pathname: string): boolean {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '');
  return isServerBundlePath(pathname) || normalized === '/data' || normalized.startsWith('/data/');
}

/**
 * Lead-submission idempotency. The lead forms now give up after a client
 * deadline and invite a retry, and a response can also be lost after the
 * server stored the lead — either way the same submission used to be
 * stored (and webhooked) again, so /admin filled with duplicates and the
 * webhook fired twice. An identical lead (same contact, source, topic and
 * notes) re-submitted inside the window is answered with the original
 * delivery result instead of being recorded again. A genuinely different
 * request from the same person (another form, topic or message) has a
 * different key and is never suppressed; only successful deliveries are
 * recorded, so a retry after a real failure still goes through.
 */
export function leadDedupeKey(lead: Record<string, string>): string {
  const normalize = (value: string | undefined) => (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return [
    normalize(lead.email),
    normalize(lead.source),
    normalize(lead.topic),
    normalize(lead.name),
    normalize(lead.company),
    normalize(lead.phone).replace(/[^0-9+]/g, ''),
    normalize(lead.teamSize),
    normalize(lead.notes),
  ].join('\u0000');
}

export function createRecentLeadDedupe(windowMs = 10 * 60_000, maxEntries = 5_000) {
  const seen = new Map<string, { at: number; delivery: string }>();
  return {
    /** Delivery of the identical lead recorded inside the window, if any. */
    lookup(key: string, now: number = Date.now()): string | null {
      const entry = seen.get(key);
      if (!entry) return null;
      if (now - entry.at >= windowMs) {
        seen.delete(key);
        return null;
      }
      return entry.delivery;
    },
    record(key: string, delivery: string, now: number = Date.now()): void {
      if (!seen.has(key) && seen.size >= maxEntries) {
        for (const [k, entry] of seen) {
          if (now - entry.at >= windowMs) seen.delete(k);
        }
        while (seen.size >= maxEntries) {
          const oldest = seen.keys().next().value;
          if (oldest === undefined) break;
          seen.delete(oldest);
        }
      }
      seen.set(key, { at: now, delivery });
    },
    size(): number {
      return seen.size;
    },
  };
}

/**
 * In-flight lead-submission gate, closing the race the dedupe above left
 * open: lookup-then-record only suppressed retries that arrived AFTER the
 * first submission finished, so two identical submissions in flight at
 * once (retry from a second tab, or a client-deadline retry while the
 * webhook call was still running) both passed the lookup and were both
 * stored and webhooked — reproduced against the production build.
 *
 * `run(key, task)` reserves the key synchronously before `task` (local
 * store + webhook) starts. A concurrent identical submission waits for
 * that outcome instead of delivering again: on success it is answered as
 * a duplicate with the original delivery; on failure (task returns null
 * or throws) it makes its own attempt, so a real lead is never answered
 * with a fake success. Waiters serialize one at a time on repeated
 * failure, each still rate-limited at the route. Different keys never
 * block each other.
 */
export function createLeadSubmissionGate(windowMs = 10 * 60_000, maxEntries = 5_000) {
  const dedupe = createRecentLeadDedupe(windowMs, maxEntries);
  const inFlight = new Map<string, Promise<string | null>>();
  return {
    async run(
      key: string,
      task: () => Promise<string | null>,
    ): Promise<{ delivery: string | null; duplicate: boolean }> {
      for (;;) {
        const seen = dedupe.lookup(key);
        if (seen) return { delivery: seen, duplicate: true };
        const pending = inFlight.get(key);
        if (pending) {
          const delivery = await pending;
          if (delivery) return { delivery, duplicate: true };
          continue; // first attempt failed: make our own, don't fake success
        }
        let settle!: (delivery: string | null) => void;
        const reservation = new Promise<string | null>((resolve) => { settle = resolve; });
        inFlight.set(key, reservation);
        try {
          const delivery = await task();
          if (delivery) dedupe.record(key, delivery);
          settle(delivery);
          return { delivery, duplicate: false };
        } catch (error) {
          settle(null);
          throw error;
        } finally {
          if (inFlight.get(key) === reservation) inFlight.delete(key);
        }
      }
    },
    inFlightCount(): number {
      return inFlight.size;
    },
  };
}

/** A typo'd PORT (e.g. "abc") used to crash startup with ERR_SOCKET_BAD_PORT. */
export function parsePort(value: string | undefined, fallback = 3000): number {
  const port = Number((value ?? '').trim());
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : fallback;
}

/**
 * A typo'd AI timeout used to become NaN, which setTimeout treats as 1ms —
 * every AI call aborted instantly and the concierge silently fell back.
 * Clamp to a sane range instead.
 */
export function parseTimeoutMs(value: string | undefined, fallback = 12_000): number {
  const ms = Number((value ?? '').trim());
  if (!Number.isFinite(ms) || ms <= 0) return fallback;
  return Math.min(60_000, Math.max(1_000, Math.round(ms)));
}

/**
 * AI-router reply extraction. The router is an external service, so its
 * JSON is untrusted input: a non-string `reply` used to be String()-ed
 * into the visitor-facing answer ("[object Object]"), and a multi-part
 * Gemini reply was truncated to its first part. Only real text counts —
 * all text parts joined — and anything else is "no reply", which sends
 * the concierge to its next fallback instead of showing garbage.
 */
export function extractAiReplyText(payload: unknown): string | null {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const joinParts = (parts: unknown): string => {
    if (!Array.isArray(parts)) return '';
    let text = '';
    for (const part of parts) {
      const piece = part && typeof part === 'object' ? (part as Record<string, unknown>).text : undefined;
      if (typeof piece === 'string') text += piece;
      if (text.length >= 24_000) break;
    }
    return text.slice(0, 24_000);
  };
  const candidates = Array.isArray(root.candidates) ? root.candidates : [];
  const firstCandidate = candidates[0] && typeof candidates[0] === 'object'
    ? (candidates[0] as Record<string, unknown>) : {};
  const content = firstCandidate.content && typeof firstCandidate.content === 'object'
    ? (firstCandidate.content as Record<string, unknown>) : {};
  const fromCandidates = joinParts(content.parts);
  if (fromCandidates.trim()) return fromCandidates;
  if (typeof root.reply === 'string' && root.reply.trim()) return root.reply;
  if (typeof root.text === 'string' && root.text.trim()) return root.text;
  const choices = Array.isArray(root.choices) ? root.choices : [];
  const firstChoice = choices[0] && typeof choices[0] === 'object'
    ? (choices[0] as Record<string, unknown>) : {};
  const message = firstChoice.message && typeof firstChoice.message === 'object'
    ? (firstChoice.message as Record<string, unknown>) : {};
  if (typeof message.content === 'string' && message.content.trim()) return message.content;
  const fromChoiceParts = joinParts(message.content);
  return fromChoiceParts.trim() ? fromChoiceParts : null;
}

/**
 * Read a response body as text with a hard byte cap, cancelling the
 * stream once exceeded. `response.json()` buffered the AI router's whole
 * reply first — an upstream (or a compromised/misconfigured router URL)
 * could stream an unbounded body into this process's memory before
 * capReply ever saw it. Returns null when the cap is exceeded.
 */
export async function readTextCapped(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string | null> {
  if (!body) return '';
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

/** The slice of an Express/Node response the disconnect watcher needs. */
export interface ResponseCloseSource {
  writableFinished: boolean;
  once(event: 'close', listener: () => void): unknown;
  off(event: 'close', listener: () => void): unknown;
}

/**
 * Signal that aborts when the visitor disconnects before the response
 * completes, so expensive upstream work (the AI concierge) stops instead
 * of running to its timeout for nobody — burning provider quota after
 * the tab closed. Listen on the RESPONSE, not the request: since Node 16
 * `req` 'close' fires when the request body has been read, which for a
 * POST is immediately, while `res` 'close' means the response completed
 * OR its connection was terminated prematurely; `writableFinished`
 * (true only once the reply has been flushed) tells the two apart, so a
 * normal completion never aborts. Call `dispose()` when the handler is
 * done so no listener outlives the request.
 */
export function createClientDisconnectSignal(res: ResponseCloseSource): {
  signal: AbortSignal;
  dispose: () => void;
} {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableFinished) controller.abort(new Error('Client disconnected'));
  };
  res.once('close', onClose);
  return {
    signal: controller.signal,
    dispose: () => {
      res.off('close', onClose);
    },
  };
}

/**
 * One signal that aborts on whichever comes first: the caller's signal
 * (e.g. client disconnect) or a fresh per-call deadline. Each provider
 * attempt keeps its own full timeout, as before — disconnect is the only
 * new cancellation source. `AbortSignal.any` needs Node >=20.3; this app
 * requires >=22.12 (see package.json engines).
 */
export function signalWithDeadline(signal: AbortSignal, timeoutMs: number): AbortSignal {
  return AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
}

/**
 * Slow-client (slowloris) bounds for the HTTP server itself. Node's
 * defaults let a client take 60s to finish its headers and 300s to
 * finish the whole request, and only check for overdue connections
 * every 30s — so a trickling socket could be held for minutes. This
 * site's largest legitimate request is a 32kb JSON body, so headers
 * in 10s and the full request in 30s are generous for real visitors
 * (including slow mobile links) while freeing stuck sockets quickly.
 * These bound receiving the request only; they do not cut off a slow
 * response (e.g. waiting on the AI concierge). The checking interval
 * must be set alongside them, or a deadline can be overshot by up to
 * that interval. Passed as createServer options in server.ts, since
 * the checking interval is fixed when the server starts listening.
 */
export const SERVER_REQUEST_TIMEOUTS = {
  headersTimeoutMs: 10_000,
  requestTimeoutMs: 30_000,
  connectionsCheckingIntervalMs: 5_000,
} as const;

/**
 * Keep-alive reuse bound for the HTTP server. Node's default
 * maxRequestsPerSocket is 0 — unlimited — and the idle keep-alive
 * timeout only closes a socket that goes quiet, so a busy
 * proxy-to-origin connection (the normal shape behind a host's
 * reverse proxy, where many visitors share pooled sockets) is never
 * recycled: it stays pinned to this process/socket indefinitely,
 * surviving deploys' connection draining and any per-socket state
 * for as long as traffic keeps it busy. Capping requests per socket
 * makes Node answer the last response with `Connection: close`, so
 * the peer transparently opens a fresh connection. 100 matches
 * Apache's MaxKeepAliveRequests default and is far above a full page
 * load's assets on one browser socket, while still recycling a
 * pooled proxy socket regularly; reconnecting to a local origin is
 * cheap. Applied to the HTTP server in server.ts.
 *
 * maxHeadersCount caps how many request headers Node will parse.
 * The default is 2000, but a browser request here carries a dozen or
 * two headers and a host reverse proxy adds only a few more
 * (forwarded-for/proto/host), so 100 is several times the legitimate
 * shape while bounding the parsing/allocation work a header flood
 * can force inside the 16 KB header-size limit. On patched Node
 * (22.23.2+/24.18.1+, the CVE-2026-58044 fix) an over-limit request
 * is rejected outright instead of silently truncating the header set
 * the origin/cookie/content-type guards read; on older Node the
 * excess is dropped, which still fails closed here (a hidden cookie
 * or content-type cannot authenticate or parse, and a browser cannot
 * add filler headers cross-site without a preflight this API never
 * grants). Applied to the HTTP server in server.ts.
 *
 * maxConnections caps simultaneous sockets. Node's default is
 * Infinity, so a connection flood (many sockets trickling inside the
 * headers/request timeouts above) is bounded only by the process
 * file-descriptor limit — and exhausting that also breaks opening
 * data files and upstream AI connections, not just accepting new
 * visitors. Behind the host reverse proxy the origin sees a small
 * pooled socket set, and even direct a browser opens only ~6 sockets
 * per page load, so 512 covers dozens of simultaneous visitors while
 * staying at half a typical 1024 fd limit, leaving headroom for
 * files and upstream sockets. Past the cap Node drops new
 * connections instead of queueing them into fd exhaustion. Applied
 * to the HTTP server in server.ts; raise it if real traffic or the
 * host's fd limit grows.
 */
export const SERVER_CONNECTION_LIMITS = {
  maxRequestsPerSocket: 100,
  maxHeadersCount: 100,
  maxConnections: 512,
} as const;

/**
 * Permissions-Policy for every response. Only camera/microphone/
 * geolocation were denied before; the other powerful features this
 * site never uses (in-browser payment, WebUSB/Bluetooth/Serial/HID
 * hardware access, screen capture, motion sensors, MIDI, wake lock,
 * Topics) stayed at their default `self` allowlist, so any script
 * running on the page could still prompt a visitor for them. An
 * empty allowlist denies the feature to every origin, embedded
 * frames included. Autoplay, fullscreen and picture-in-picture are
 * deliberately absent: the product video uses autoplay, and denying
 * the others would break normal video controls. Applied in
 * server.ts alongside the other security headers.
 */
export const PERMISSIONS_POLICY = [
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'bluetooth=()',
  'serial=()',
  'hid=()',
  'display-capture=()',
  'accelerometer=()',
  'gyroscope=()',
  'magnetometer=()',
  'midi=()',
  'screen-wake-lock=()',
  'browsing-topics=()',
].join(', ');

/**
 * Content-Security-Policy for production responses. Directives the site
 * never uses are 'none' rather than left to fall back to
 * default-src 'self': it ships no web/service worker, embeds no iframe
 * and links no web app manifest, so worker-src/child-src/manifest-src
 * deny outright (child-src also covers frame-src in browsers without
 * the newer directives). The sources the page really loads stay:
 * Google Fonts styles/fonts and the GitHub-hosted product video.
 * Applied in server.ts only when NODE_ENV=production, alongside HSTS.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "worker-src 'none'",
  "child-src 'none'",
  "manifest-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "img-src 'self' data:",
  "media-src 'self' blob: https://github.com https://objects.githubusercontent.com https://release-assets.githubusercontent.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "script-src 'self'",
  "connect-src 'self'",
].join('; ');

/**
 * Origin-Agent-Cluster value for every response. `?1` (structured-fields
 * boolean true) asks the browser to key this origin's agent cluster by
 * origin rather than by site, so a sibling subdomain does not share a
 * JavaScript heap or synchronous DOM access with this origin, and the
 * legacy `document.domain` relaxation is disabled. The site uses no
 * document.domain, SharedArrayBuffer or cross-origin WebAssembly
 * transfer (grep-verified), and COOP same-origin already severs opener
 * access, so nothing here needs same-site synchronous scripting.
 * Browsers only honour it in secure contexts and only when it is sent
 * consistently, so server.ts sends it on every response (not just
 * production documents); elsewhere it is ignored harmlessly. It is a
 * hint, not a process-isolation guarantee.
 */
export const ORIGIN_AGENT_CLUSTER = '?1';

/**
 * X-Permitted-Cross-Domain-Policies value for every response. Adobe
 * Acrobat and legacy plugin clients (Flash/Silverlight era) consult
 * crossdomain.xml-style policy files before loading this origin's data
 * cross-origin; CORP/CORS do not govern them. The site serves no such
 * policy file (grep-verified: no crossdomain.xml or
 * clientaccesspolicy.xml in the checkout) and needs no plugin data
 * access, so the meta-policy is 'none' — the value Helmet sends by
 * default — meaning no policy file anywhere on this host is honoured,
 * even one added by accident or maliciously. Sent on every response
 * (not production-only) so the response for a would-be policy-file
 * path itself carries the denial.
 */
export const PERMITTED_CROSS_DOMAIN_POLICIES = 'none';

/**
 * X-XSS-Protection value for every response. This non-standard header
 * controlled the reflected-XSS auditor in old IE/Chrome/Safari; that
 * auditor could be turned against the page it guarded (removing
 * legitimate scripts whose text appeared in the request, leaking
 * cross-origin data), so modern browsers removed it and CSP is the
 * real reflected-XSS control (production CSP above). Sending '0' —
 * Helmet's default — explicitly switches the auditor off in any
 * legacy engine that still defaults it on, rather than enabling it
 * with the outdated '1; mode=block'. Modern browsers ignore it.
 * Sent on every response so error pages carry it too.
 */
export const XSS_PROTECTION = '0';

/**
 * X-Download-Options value for every response. Internet Explorer 8+
 * offered an Open button on downloads that executed downloaded HTML
 * in this site's security context, so a file served from (or planted
 * on) this host could run script with this origin's privileges.
 * 'noopen' — Helmet's default and the header's only defined value —
 * removes that button and forces the file to be saved first. Modern
 * browsers ignore the header; it costs nothing and completes the
 * hand-rolled Helmet-style set in server.ts. Sent on every response
 * (not production-only) so any download-shaped response carries it.
 */
export const DOWNLOAD_OPTIONS = 'noopen';

/**
 * Cache-Control for a file served from the /assets mount, decided by
 * whether its name is fingerprinted. Vite content-hashes everything it
 * bundles (index-<hash>.js), so a changed bundle gets a new URL and the
 * old one never changes: a year of `immutable` (RFC 8246) is safe and
 * skips reload revalidation. But files dropped in public/ are copied
 * unhashed — public/assets/hercules-product-poster.svg keeps its name
 * across deploys — and the blanket `maxAge: '1y', immutable: true` on
 * the mount froze it too: replacing the poster would never reach a
 * returning browser for up to a year, with no purge that reaches it.
 * Fixed-name assets get the same bounded hour as the other static
 * documents, then revalidate against the ETag/Last-Modified
 * express.static already sends. The fingerprint test fails safe:
 * anything without a hash-shaped suffix is treated as fixed-name,
 * never immutable.
 */
// The hash is the segment after the last hyphen (8+ chars, no hyphen
// of its own — a Vite hash containing one simply fails safe to the
// bounded policy instead of risking a fixed name like
// hercules-product-poster.svg matching across its hyphens).
const FINGERPRINTED_ASSET = /-[A-Za-z0-9_]{8,}\.[^.]+$/;

export function cacheControlForAsset(filePath: string): string {
  const basename = filePath.split(/[\\/]/).pop() ?? filePath;
  return FINGERPRINTED_ASSET.test(basename)
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=3600, must-revalidate';
}

/**
 * Cache-Control override for error responses whose status is
 * heuristically cacheable. RFC 9110 §15.1 lists 404 and 405 (with
 * 410, 414, 501) as cacheable by default, and RFC 9111 §4.2.2 lets a
 * cache invent a freshness lifetime when the origin sends none — so
 * the site's 404s (unknown page/asset, private path, missing og
 * image) and wrong-method 405s, which carried no Cache-Control at
 * all, could be stored and reused: a page or asset that 404s during
 * a deploy could keep answering "not found" from a visitor's or
 * proxy's cache after it exists. `no-store` forbids storing the
 * error at all. Other statuses return null: they are not cacheable
 * by default, or already carry their own explicit policy (API
 * responses are no-store wholesale; documents/assets set theirs).
 */
const HEURISTICALLY_CACHEABLE_ERROR_STATUSES = new Set([404, 405, 410, 414, 501]);

export function cacheControlForErrorStatus(status: number): string | null {
  return HEURISTICALLY_CACHEABLE_ERROR_STATUSES.has(status) ? 'no-store' : null;
}

/**
 * Express `etag` setting for dynamic responses: off. Express hashes
 * every res.json/res.send body into a weak ETag by default and
 * answers a matching If-None-Match with an empty 304 — but every
 * dynamic body here is `Cache-Control: no-store` (all API responses,
 * site 404/405 errors), so no cache may keep the copy an ETag would
 * revalidate. The validator bought nothing and cost two things: a
 * client or monitor echoing it back got a bodyless 304 instead of
 * the health/admin JSON it asked for, and the tag fingerprints
 * sensitive bodies (admin overview) by length + hash. File responses
 * are unaffected: express.static and res.sendFile generate their own
 * ETags from size/mtime, so the no-cache HTML shell and fixed-name
 * assets still revalidate cheaply. Applied in server.ts via
 * app.set('etag', ...).
 */
export const DYNAMIC_RESPONSE_ETAG = false;

/**
 * Express `query parser` setting: off. Express 4 defaults to the
 * extended (qs) parser, which builds nested objects and arrays from
 * bracket syntax (`?a[b]=1`, `?a[]=1&a[]=2`) — a long history of
 * prototype-pollution / type-confusion edge cases in a value handlers
 * expect to be a string. No route or middleware here reads req.query
 * (grep-verified across server and client code), so parsing buys
 * nothing: campaign/UTM parameters still ride in the browser URL for
 * the client, and routing uses req.path, which is query-independent.
 * `false` makes req.query always `{}` and removes the parser from
 * the request path entirely; a future route that needs a parameter
 * should opt back in explicitly (preferably 'simple') and validate
 * the value. Applied in server.ts via app.set('query parser', ...).
 */
export const QUERY_PARSER = false;

/**
 * body-parser `inflate` option for express.json(): off. The parser
 * defaults to inflating gzip/deflate request bodies, but no client
 * here ever compresses one — the website's fetch() calls send plain
 * JSON (browsers do not let page script set Content-Encoding), and
 * the largest legitimate body is 32 KB, so compression would save
 * nothing. The default only put a zlib decompression stream in front
 * of unauthenticated input: CVE-2026-111181 (GHSA-27r3-jxmh-p828)
 * crashed Express processes with a single gzip body carrying
 * trailing bytes, and the advisory's workaround for apps that do not
 * need compressed bodies is exactly this setting. It also keeps the
 * 32 KB limit meaning wire bytes, with no decompression CPU spent on
 * junk. `false` makes body-parser reject a Content-Encoding body
 * with encoding.unsupported before any decoder exists; server.ts
 * already maps that to the JSON 415 + Accept-Post contract. Applied
 * in server.ts via express.json({ limit, inflate: ... }).
 */
export const JSON_BODY_INFLATE = false;

/**
 * Release an upstream response body nobody is going to read. Node's
 * fetch (undici) only returns a connection to its pool once the body
 * is consumed or cancelled; the status-only calls here — the AI-router
 * health probe, AI-router error replies, the lead webhook — used to
 * leave their bodies unread, so each held its socket (and any buffered
 * error page) until garbage collection or the call's abort deadline.
 * Under a failing upstream that is exactly when the pool is needed for
 * the fallback. Cancelling frees it immediately. Never throws: a body
 * already locked/disturbed, or one whose upstream errored first, must
 * not turn a handled status into an exception.
 */
export async function discardResponseBody(
  body: ReadableStream<Uint8Array> | null,
): Promise<void> {
  try {
    await body?.cancel();
  } catch {
    // Already disturbed/errored: nothing left to release.
  }
}

/** The slice of http.Server the graceful shutdown needs. */
export interface ShutdownServer {
  close(callback: () => void): unknown;
  closeIdleConnections(): void;
  closeAllConnections(): void;
}

export interface GracefulShutdownOptions {
  /** Hard deadline for in-flight requests before force-close + exit. */
  graceMs?: number;
  /** How often to re-sweep for connections that went idle mid-shutdown. */
  idleSweepMs?: number;
  exit?: (code: number) => void;
  log?: (message: string) => void;
  // Injectable timers so the sequence is unit-testable without waiting.
  setTimeoutFn?: typeof setTimeout;
  clearTimeoutFn?: typeof clearTimeout;
  setIntervalFn?: typeof setInterval;
  clearIntervalFn?: typeof clearInterval;
}

/**
 * Graceful shutdown that actually finishes. server.close() stops new
 * connections and closes the ones idle at that moment, but a request in
 * flight at SIGTERM becomes an idle keep-alive socket when its response
 * finishes and nothing re-examines it: the close callback then waits
 * out the keep-alive timeout (5s + buffer by default), and a reverse
 * proxy may reuse that socket for new work while the process is trying
 * to die. So keep sweeping idle connections until the server reports
 * fully closed, and at the grace deadline force-close whatever remains
 * before exiting instead of vanishing mid-write via a bare exit.
 * Requests that still arrive on a reused socket during shutdown are
 * the caller's half: answer them with `Connection: close` (server.ts
 * checks isShuttingDown()) so the client reconnects elsewhere.
 */
export function createGracefulShutdown(
  server: ShutdownServer,
  options: GracefulShutdownOptions = {},
): { begin(signal: string): boolean; isShuttingDown(): boolean } {
  const graceMs = options.graceMs ?? 10_000;
  const idleSweepMs = options.idleSweepMs ?? 250;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const log = options.log ?? ((message: string) => console.log(message));
  const setTimeoutFn = options.setTimeoutFn ?? setTimeout;
  const clearTimeoutFn = options.clearTimeoutFn ?? clearTimeout;
  const setIntervalFn = options.setIntervalFn ?? setInterval;
  const clearIntervalFn = options.clearIntervalFn ?? clearInterval;
  let shuttingDown = false;

  return {
    isShuttingDown: () => shuttingDown,
    begin(signal: string): boolean {
      if (shuttingDown) return false;
      shuttingDown = true;
      log(`Received ${signal}, shutting down gracefully`);
      const sweep = setIntervalFn(() => server.closeIdleConnections(), idleSweepMs);
      sweep.unref?.();
      const deadline = setTimeoutFn(() => {
        clearIntervalFn(sweep);
        server.closeAllConnections();
        exit(0);
      }, graceMs);
      deadline.unref?.();
      server.close(() => {
        clearIntervalFn(sweep);
        clearTimeoutFn(deadline);
        exit(0);
      });
      server.closeIdleConnections();
      return true;
    },
  };
}

/**
 * Admin session cookie name/attributes. In production the cookie
 * already met every `__Host-` requirement (Secure, Path=/, no Domain)
 * except the name — so a sibling subdomain could still toss a
 * same-named `Domain=herculeshr.online` cookie into the browser and
 * have it sent alongside (or instead of) the real session, and the
 * parser took the first match. With the `__Host-` prefix the browser
 * itself rejects any cookie of that name set without Secure/Path=/,
 * with a Domain, or from a non-secure origin, binding the session to
 * this exact host. Only the prefixed name is read in production, so
 * a legacy/tossed cookie can never be honoured; existing sessions
 * simply sign in once more after deploy (8h max lifetime). Dev over
 * plain HTTP cannot set Secure cookies at all, so the unprefixed
 * name stays there — and only there.
 */
export function buildAdminSessionCookie(
  value: string,
  isProduction: boolean,
  maxAgeSeconds = 28_800,
): string {
  const name = isProduction ? '__Host-hercules_admin' : 'hercules_admin';
  return `${name}=${value}; Max-Age=${maxAgeSeconds}; Path=/; HttpOnly; SameSite=Lax${isProduction ? '; Secure' : ''}`;
}

export function readAdminSessionCookie(
  cookieHeader: string | undefined,
  isProduction: boolean,
): string | null {
  if (!cookieHeader) return null;
  const prefix = `${isProduction ? '__Host-hercules_admin' : 'hercules_admin'}=`;
  const match = cookieHeader
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}
