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
  return {
    check(key: string, limit: number, now: number = Date.now()): boolean {
      const current = buckets.get(key);
      if (current && now - current.startedAt < windowMs) {
        current.count += 1;
        return current.count > limit;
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
      return false;
    },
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
