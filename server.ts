import express from 'express';
import { createServer } from 'http';
import path from 'path';
import { promises as fs, existsSync } from 'fs';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { createAdminLoginGuard, passwordMatches } from './admin-login-guard.ts';
import { capReply, checkLeadSpamSignals, cleanSingleLine, createProbeCache, createRateLimiter, createLeadSubmissionGate, isAllowedApiOrigin, leadDedupeKey, isPrivatePath, parsePort, parseTimeoutMs, resolveAppRoot, resolveStaticDir, isValidLeadEmail, resolveHealth, resolveSpaRoute, allowedApiMethods, allowedSiteMethods, isApiPath, requiresJsonBody, isJsonMediaType, sanitizeAnalyticsPath, sanitizeConciergeContext, extractAiReplyText, readTextCapped, discardResponseBody, createClientDisconnectSignal, createGracefulShutdown, signalWithDeadline, buildAdminSessionCookie, readAdminSessionCookie, SERVER_REQUEST_TIMEOUTS, SERVER_CONNECTION_LIMITS, PERMISSIONS_POLICY, CONTENT_SECURITY_POLICY, ORIGIN_AGENT_CLUSTER, PERMITTED_CROSS_DOMAIN_POLICIES, XSS_PROTECTION, DOWNLOAD_OPTIONS, cacheControlForAsset, cacheControlForErrorStatus, DYNAMIC_RESPONSE_ETAG, QUERY_PARSER, JSON_BODY_INFLATE } from './http-guards.ts';
import { ANALYTICS_KEEP_BYTES, ANALYTICS_MAX_BYTES, appendJsonl, appendJsonlBounded, readJsonlTail } from './jsonl-store.ts';

// Resolve everything from this file's location, never process.cwd(): a
// host that launches `node dist/server.js` from another directory used to
// get 404s for / and /admin and leads written under that cwd (see
// http-guards.resolveAppRoot). .env likewise loads from the app root.
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolveAppRoot(moduleDir, existsSync);
const STATIC_DIR = resolveStaticDir(APP_ROOT, moduleDir, existsSync);
dotenv.config({ path: path.join(APP_ROOT, '.env'), quiet: true });
const AI_ROUTER_BASE_URL = (process.env.AI_ROUTER_BASE_URL || 'https://getjobready-ai-proxy.mnijhara.workers.dev').replace(/\/$/, '');
const AI_ROUTER_MODEL = process.env.AI_ROUTER_MODEL || 'gemini-2.5-flash';
const AI_ROUTER_TIMEOUT_MS = parseTimeoutMs(process.env.AI_ROUTER_TIMEOUT_MS);
const LEAD_WEBHOOK_URL = process.env.LEAD_WEBHOOK_URL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || ADMIN_PASSWORD;
const TRUST_PROXY = process.env.TRUST_PROXY === 'true';
const ANALYTICS_SALT = process.env.ANALYTICS_HASH_SALT || 'hercules-analytics-v1';
// DATA_DIR may point at a persistent volume outside the app folder;
// relative values resolve against the app root, not the launch cwd.
const DATA_DIR = process.env.DATA_DIR ? path.resolve(APP_ROOT, process.env.DATA_DIR) : path.join(APP_ROOT, 'data');
const LEAD_STORE_PATH = path.join(DATA_DIR, 'leads.jsonl');
const ANALYTICS_STORE_PATH = path.join(DATA_DIR, 'analytics.jsonl');
const RATE_WINDOW_MS = 60_000;
const AI_REQUESTS_PER_WINDOW = 30;
const LEAD_REQUESTS_PER_WINDOW = 10;
const ANALYTICS_REQUESTS_PER_WINDOW = 120;
const MAX_RATE_BUCKETS = 5_000;
// Bounded limiter: distinct-IP floods cannot grow this without limit.
const rateLimiter = createRateLimiter(RATE_WINDOW_MS, MAX_RATE_BUCKETS);
const adminLoginGuard = createAdminLoginGuard();
// Identical lead re-submitted within 10 minutes (client-deadline retry,
// lost response) returns the original delivery instead of a duplicate
// inbox entry + second webhook; the gate also covers identical
// submissions still in flight at the same time. Keyed by a hash, so no
// lead PII is held.
const leadGate = createLeadSubmissionGate();
// Health is unauthenticated and polled by monitors: cache the AI-router
// probe for 30s (sharing one in-flight call) so health hits cannot each
// trigger an outbound request.
const probeAiRouter = createProbeCache(30_000, async (): Promise<string> => {
  try {
    const response = await fetch(`${AI_ROUTER_BASE_URL}/health`, { headers: { ...(process.env.AI_ROUTER_API_KEY ? { Authorization: `Bearer ${process.env.AI_ROUTER_API_KEY}` } : {}) }, signal: AbortSignal.timeout(5000) });
    // Status only: cancel the unread body so undici frees the socket
    // now instead of at GC/abort-deadline (see discardResponseBody).
    await discardResponseBody(response.body);
    return response.ok ? 'ok' : `http_${response.status}`;
  } catch {
    return 'unreachable';
  }
});

// Returns 0 when allowed, else the seconds until the window resets.
// Every 429 carries that as Retry-After (delay-seconds) plus a
// retryAfterSeconds body field, so visitors and API clients alike get
// an exact wait instead of "try again shortly" guesswork.
function rateLimitRetryAfter(req: express.Request, bucket: string, limit: number) { const result = rateLimiter.checkWithRetry(`${bucket}:${req.ip || 'unknown'}`, limit); return result.limited ? result.retryAfterSeconds : 0; }
function tooManyRequests(res: express.Response, retryAfterSeconds: number, error: string) { res.setHeader('Retry-After', String(retryAfterSeconds)); return res.status(429).json({ error, retryAfterSeconds }); }
function cleanText(value: unknown, maxLength: number) { return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''; }
function hash(value: string) { return crypto.createHash('sha256').update(`${ANALYTICS_SALT}:${value}`).digest('hex').slice(0, 24); }
function safeReferrer(value: unknown) { try { return value ? new URL(String(value)).origin.slice(0, 160) : ''; } catch { return ''; } }

function signAdminSession(timestamp: string) { return crypto.createHmac('sha256', ADMIN_SESSION_SECRET || '').update(timestamp).digest('hex'); }
function adminSessionValid(req: express.Request) { if (!ADMIN_PASSWORD || !ADMIN_SESSION_SECRET) return false; const raw = readAdminSessionCookie(req.headers.cookie, process.env.NODE_ENV === 'production'); if (!raw) return false; const [timestamp, signature] = raw.split('.'); const issuedAt = Number(timestamp); if (!timestamp || !signature || !Number.isFinite(issuedAt) || issuedAt > Date.now() || Date.now() - issuedAt > 8 * 60 * 60 * 1000) return false; const expected = signAdminSession(timestamp); try { return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected)); } catch { return false; } }
function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) { if (!adminSessionValid(req)) return res.status(401).json({ error: ADMIN_PASSWORD ? 'Admin authentication required' : 'Admin access is not configured' }); next(); }

// Leads are never pruned by a storage cap: this file is the lead inbox
// and its retention is an owner decision. Analytics (below) is capped,
// because it is unauthenticated append traffic sharing this disk.
async function storeLeadLocal(lead: Record<string, string>) { await appendJsonl(LEAD_STORE_PATH, DATA_DIR, { id: crypto.randomUUID(), receivedAt: new Date().toISOString(), ...lead }); }
async function callAiRouter(system: string, user: string, clientSignal: AbortSignal) {
  // Per-call deadline, plus immediate cancellation when the visitor
  // disconnects: without the disconnect half, a closed tab left this
  // (and then the Gemini fallback) running to timeout, burning AI quota
  // on a reply nobody would read.
  const signal = signalWithDeadline(clientSignal, AI_ROUTER_TIMEOUT_MS);
  // Primary: Cloudflare Worker POST /generate endpoint (the live endpoint on getjobready-ai-proxy)
  const generateUrl = AI_ROUTER_BASE_URL.endsWith('/generate')
    ? AI_ROUTER_BASE_URL
    : `${AI_ROUTER_BASE_URL}/generate`;
  const genResponse = await fetch(generateUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.AI_ROUTER_API_KEY ? { Authorization: `Bearer ${process.env.AI_ROUTER_API_KEY}` } : {})
    },
    body: JSON.stringify({
      prompt: `System: ${system}\n\nFounder request: ${user}`
    }),
    signal
  });
  if (genResponse.ok) {
    // Bounded read + strict extraction: the router is external input,
    // so its body cannot stream unbounded into memory and a non-string
    // reply must fall through to the next fallback, not render as
    // "[object Object]". Multi-part replies are joined, not truncated.
    const raw = await readTextCapped(genResponse.body, 262_144);
    const reply = raw ? extractAiReplyText(JSON.parse(raw)) : null;
    if (reply) return capReply(reply);
  } else if (genResponse.status === 404 && !AI_ROUTER_BASE_URL.includes('getjobready-ai-proxy')) {
    await discardResponseBody(genResponse.body);
    // Only fall back to OpenAI-compatible route for custom routers that expose /v1/chat/completions
    const response = await fetch(`${AI_ROUTER_BASE_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.AI_ROUTER_API_KEY ? { Authorization: `Bearer ${process.env.AI_ROUTER_API_KEY}` } : {})
      },
      body: JSON.stringify({
        model: AI_ROUTER_MODEL,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        temperature: 0.2
      }),
      signal
    });
    if (response.ok) {
      const raw = await readTextCapped(response.body, 262_144);
      const reply = raw ? extractAiReplyText(JSON.parse(raw)) : null;
      if (reply) return capReply(reply);
    } else {
      await discardResponseBody(response.body);
    }
  } else {
    // Router error reply: only the status is used (below), so release
    // its body before the Gemini fallback needs the pool.
    await discardResponseBody(genResponse.body);
  }

  throw new Error(`AI router unavailable (HTTP ${genResponse.status})`);
}

async function startServer() {
  const app = express(); const PORT = parsePort(process.env.PORT);
  // Assigned once the HTTP server exists (below); the header middleware
  // reads it per request, so requests arriving on a reused keep-alive
  // socket during shutdown can be told to close after their response.
  let gracefulShutdown: ReturnType<typeof createGracefulShutdown> | null = null; await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 }).catch(() => undefined); app.set('trust proxy', TRUST_PROXY); app.disable('x-powered-by');
  // Dynamic bodies are all no-store, so no ETag validator on them
  // (see DYNAMIC_RESPONSE_ETAG in http-guards); static files and
  // sendFile keep their own size/mtime ETags for revalidation.
  app.set('etag', DYNAMIC_RESPONSE_ETAG);
  // No route reads req.query, so query strings are not parsed at all
  // (see QUERY_PARSER in http-guards); they stay in the browser URL.
  app.set('query parser', QUERY_PARSER);
  // Helmet-style header set, hand-rolled to avoid a new dependency.
  // COOP same-origin: no OAuth/payment popups need window.opener access.
  // CORP same-site: apex/www may load assets, other sites may not embed
  // them (social scrapers fetch server-side and are unaffected). COEP is
  // deliberately omitted: require-corp would block the Google Fonts and
  // GitHub-hosted demo video, which send no CORP opt-in.
  app.use((_req, res, next) => { if (gracefulShutdown?.isShuttingDown()) res.setHeader('Connection', 'close'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); res.setHeader('X-Frame-Options', 'SAMEORIGIN'); res.setHeader('Permissions-Policy', PERMISSIONS_POLICY); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Resource-Policy', 'same-site'); res.setHeader('X-DNS-Prefetch-Control', 'off'); res.setHeader('Origin-Agent-Cluster', ORIGIN_AGENT_CLUSTER); res.setHeader('X-Permitted-Cross-Domain-Policies', PERMITTED_CROSS_DOMAIN_POLICIES); res.setHeader('X-XSS-Protection', XSS_PROTECTION); res.setHeader('X-Download-Options', DOWNLOAD_OPTIONS); if (process.env.NODE_ENV === 'production') { res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains'); res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY); } next(); });
  // API responses are never stored by any cache (OWASP REST guidance:
  // Cache-Control: no-store on browser-reachable APIs). Registered
  // before the body parser so parser failures (malformed/oversized/
  // wrong-charset JSON) carry it too, not just routed responses.
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  // Read-only site documents answer wrong methods with 405 + Allow
  // (OPTIONS gets the same Allow list as a 204 discovery answer),
  // instead of Express's default HTML 404. Registered before the body
  // parser so a rejected method's body is never parsed; API paths are
  // not site routes, so their precise 405 handling below is untouched.
  app.use((req, res, next) => {
    const allowed = allowedSiteMethods(req.path);
    if (!allowed) return next();
    if (req.method === 'OPTIONS') { res.setHeader('Allow', allowed.join(', ')); req.resume(); return res.status(204).end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', allowed.join(', ')); res.setHeader('Cache-Control', cacheControlForErrorStatus(405)!); req.resume(); return res.status(405).type('text/plain').send('Method not allowed'); }
    return next();
  });
  // No client compresses its JSON body, so compressed bodies are
  // rejected (415 below) instead of inflated (see JSON_BODY_INFLATE).
  app.use(express.json({ limit: '32kb', inflate: JSON_BODY_INFLATE }));
  // Body-parser failures (malformed/oversized JSON) must answer API clients
  // with JSON, not Express's default HTML error page.
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    const status = Number(err?.status ?? err?.statusCode);
    if (isApiPath(req.path) && (err?.type === 'charset.unsupported' || err?.type === 'encoding.unsupported')) {
      // Body-parser's own 415s (unsupported charset/content-encoding)
      // used to fall through to Express's HTML error page.
      res.setHeader('Accept-Post', 'application/json');
      return res.status(415).json({ error: 'Request body must be sent as application/json' });
    }
    if (isApiPath(req.path) && (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large' || status === 400 || status === 413)) {
      return res.status(status === 413 ? 413 : 400).json({ error: status === 413 ? 'Request body too large' : 'Request body must be valid JSON' });
    }
    return next(err);
  });
  // Cross-site POST guard: other sites cannot drive a visitor's browser
  // to spam leads, burn AI quota, pollute analytics, or hit admin
  // login/logout. No-Origin clients (curl/monitors) pass, rate-limited.
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS'
      && !isAllowedApiOrigin(req.headers.origin, req.headers.host, req.headers['sec-fetch-site'] as string | undefined)) {
      return res.status(403).json({ error: 'Cross-site requests are not allowed' });
    }
    return next();
  });
  // JSON-body routes answer 415 for a body sent in another format
  // instead of pretending the fields are missing (see http-guards);
  // a non-JSON admin login must not burn a lockout attempt either.
  // Accept-Post names the one accepted type so the client can fix the
  // header without guessing. Runs after the cross-site guard, so a
  // cross-site request still gets 403 first.
  app.use('/api', (req, res, next) => {
    const hasBody = req.headers['transfer-encoding'] !== undefined
      || Number(req.headers['content-length'] || 0) > 0;
    if (req.method === 'POST' && hasBody && requiresJsonBody(`${req.baseUrl}${req.path}`)
      && !isJsonMediaType(req.headers['content-type'])) {
      res.setHeader('Accept-Post', 'application/json');
      req.resume(); // discard the unread body; the connection stays usable
      return res.status(415).json({ error: 'Request body must be sent as application/json' });
    }
    return next();
  });
  // dist/ is both the static root and the server bundle's home: never serve
  // the bundle (or its sourcemap, which embeds the full server source), nor
  // the private data/ inbox if a dist-only deploy puts it in the static root.
  app.use((req, res, next) => {
    if (isPrivatePath(req.path)) { res.setHeader('Cache-Control', cacheControlForErrorStatus(404)!); return res.status(404).type('text/plain').send('Not found'); }
    return next();
  });
  // Canonical admin route: /admin/ used to render the marketing page
  // (the client matches the pathname exactly), and the dashboard shell
  // must never be indexed even though robots.txt already disallows it.
  app.use((req, res, next) => {
    // Legal pages are real static documents (linkable/shareable), not
    // modal-only copy; the extensionless forms redirect to them.
    if (req.path === '/privacy' || req.path === '/privacy/') return res.redirect(301, '/privacy.html');
    if (req.path === '/terms' || req.path === '/terms/') return res.redirect(301, '/terms.html');
    const route = resolveSpaRoute(req.path);
    if (route === 'admin-redirect') return res.redirect(301, '/admin');
    if (route === 'admin') res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return next();
  });
  const getAiClient = () => { const apiKey = process.env.GEMINI_API_KEY; if (!apiKey) return null; try { return new GoogleGenAI({ apiKey }); } catch (err) { console.error('Failed to initialize GoogleGenAI client:', err); return null; } };

  const buildFallbackReply = (message: string, channel = 'slack') => {
    const lower = message.toLowerCase();
    const channelLabel = channel === 'gmeet' ? 'Google Meet' : channel === 'whatsapp' ? 'WhatsApp' : channel === 'email' ? 'Email' : 'Slack';

    if (lower.includes('candidate') || lower.includes('follow-up') || lower.includes('follow up') || lower.includes('offer')) {
      const draft = channel === 'email'
        ? `**Subject:** Checking in on the [Role] role at [Company]\n\nHi [Name], thanks again for speaking with our team about [Role]. We're finalizing next steps this week and would love to confirm whether you're still keen to move forward and any timeline constraints we should plan around. Feel free to reply with two times that work for a brief check-in.`
        : channel === 'whatsapp'
        ? `Hi [Name]! Quick check-in on the [Role] conversation — we're finalizing next steps this week. Are you still keen to continue, and do you have any timelines we should keep in mind?`
        : channel === 'gmeet'
        ? `**15-min check-in agenda:**\n- Re-confirm interest & role scope\n- Review notice period / competing timelines\n- Confirm compensation expectations & decision date`
        : `Hi [Name] — quick nudge on the [Role] role! We're finalizing next steps this week. Let us know if you're still interested and whether you have any timelines we should keep in mind.`;
      return `### Draft candidate follow-up (${channelLabel})\n\n${draft}\n\n### Next actions\n1. **Confirm timeline:** Check competing offers or notice-period constraints before sending.\n2. **Align compensation range:** Have your Fractional CHRO review any exceptions or equity asks.\n3. **Automate follow-up:** Schedule a polite 72-hour reminder if there is no reply.`;
    }
    if (lower.includes('onboarding') || lower.includes('checklist') || lower.includes('workflow')) {
      return `### Repeatable onboarding workflow (${channelLabel})\n\n- **Before Day 1:** Confirm signed offer, collect payroll/tax details, provision email & workspace access, assign a buddy.\n- **Day 1:** Share welcome brief, 30-day goals, and book manager + founder intro check-ins.\n- **Day 7 & Day 30:** Run a quick pulse check to surface blockers early and summarize feedback for the manager.\n\n### Next actions\n1. **Assign owners:** Map each checklist item to IT, hiring manager, and ops.\n2. **Set trigger:** Kick off the workflow automatically once an offer is marked signed.\n3. **CHRO review:** Customize expectations for senior or first-time manager hires.`;
    }
    if (lower.includes('deal with first') || lower.includes('week') || lower.includes('priority')) {
      return `### Weekly people priority brief (${channelLabel})\n\n1. **High-risk or sensitive items first:** Performance exits, conflict between leads, or compensation grievances need immediate human review.\n2. **Delivery-blocking hires:** Unblock open offers or stalled interview loops before opening new roles.\n3. **Recurring operational noise:** Batch routine policy, leave, and onboarding questions into repeatable workspace answers.\n\n### Next actions\n1. **List top 3 open issues** with owner, urgency, and downside if delayed 2 weeks.\n2. **Escalate sensitive calls** to your Fractional CHRO with a concise written decision brief.\n3. **Delegate repeatable follow-ups** so they stop landing on your calendar.`;
    }
    if (lower.includes('decision brief') || lower.includes('prepare this for my fractional chro')) {
      return `### Fractional CHRO decision brief (${channelLabel})\n\n- **Context:** Summarize what happened, who is involved, and the timeline.\n- **Options & trade-offs:** Outline 2–3 realistic paths with cost, morale, and legal/policy impact.\n- **Recommendation & open questions:** Flag the exact call needed from your CHRO.\n\n### Next actions\n1. **Keep facts objective** and strip unnecessary personal details before sharing.\n2. **Attach relevant docs** (offer draft, policy excerpt, or review notes).\n3. **Book a 20-min decision review** to align before communicating to the team.`;
    }
    if (lower.includes('draft the message') || lower.includes('policy') || lower.includes('document')) {
      return `### Draft structure ready for review (${channelLabel})\n\n- **Summary:** State the decision or update plainly in 1–2 sentences.\n- **What changes & effective date:** Spell out who is affected and when it applies.\n- **Who to contact:** Give employees a clear escalation path for questions.\n\n### Next actions\n1. **Confirm jurisdiction nuances** with qualified counsel if employment terms are affected.\n2. **Run a tone check** with your Fractional CHRO before sharing widely.\n3. **Publish inside your team channel** with a pinned Q&A thread.`;
    }
    return `### Suggested approach (${channelLabel})\n\n1. **Clarify the situation:** Capture the role, team members involved, timeline, and desired outcome.\n2. **Separate execution from judgement:** Let AI draft the checklist, message, or summary while sensitive people decisions go to your Fractional CHRO.\n3. **Close the loop:** Confirm owner and next check-in date inside your team workspace.\n\n### Next actions\n1. Share the key constraints (deadline, budget, or sensitivity) with your CHRO.\n2. Draft the communication or checklist for human review before sending.\n3. Set a follow-up trigger so nothing slips past the week.`;
  };

  app.post('/api/analytics/events', async (req, res) => { const analyticsRetry = rateLimitRetryAfter(req, 'analytics', ANALYTICS_REQUESTS_PER_WINDOW); if (analyticsRetry) return tooManyRequests(res, analyticsRetry, 'Too many analytics events'); const event = cleanText(req.body?.event, 40); const allowed = new Set(['page_view', 'cta_click', 'ai_prompt', 'calculator_interaction', 'demo_interaction']); if (!allowed.has(event)) return res.status(400).json({ error: 'Unsupported analytics event' }); try { await appendJsonlBounded(ANALYTICS_STORE_PATH, DATA_DIR, { timestamp: new Date().toISOString(), event, label: cleanSingleLine(req.body?.label, 120), path: sanitizeAnalyticsPath(req.body?.path), session: hash(cleanText(req.body?.sessionId, 120) || `${req.ip}:${req.headers['user-agent'] || ''}`), referrer: safeReferrer(req.body?.referrer), ip: hash(req.ip || 'unknown') }, { maxBytes: ANALYTICS_MAX_BYTES, keepBytes: ANALYTICS_KEEP_BYTES }); return res.status(204).end(); } catch (error) { console.error('Analytics storage error:', error); return res.status(204).end(); } });

  app.post('/api/admin/login', (req, res) => {
    if (!ADMIN_PASSWORD || !ADMIN_SESSION_SECRET) return res.status(503).json({ error: 'Admin access is not configured. Set ADMIN_PASSWORD and ADMIN_SESSION_SECRET in the production environment.' });
    // req.ip honours the TRUST_PROXY setting above, so X-Forwarded-For is
    // only believed when a trusted reverse proxy supplies it.
    const clientKey = req.ip || 'unknown';
    const retryAfter = adminLoginGuard.retryAfterSeconds(clientKey);
    if (retryAfter > 0) {
      // Same 429 contract as every other route (README): Retry-After
      // header plus retryAfterSeconds body mirror, so the sign-in
      // form can show the exact wait instead of "try again later".
      return tooManyRequests(res, retryAfter, 'Too many failed sign-in attempts. Please try again later.');
    }
    const supplied = cleanText(req.body?.password, 200);
    if (!passwordMatches(supplied, ADMIN_PASSWORD)) {
      adminLoginGuard.recordFailure(clientKey);
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
    adminLoginGuard.clear(clientKey);
    const timestamp = String(Date.now());
    const value = `${timestamp}.${signAdminSession(timestamp)}`;
    res.setHeader('Set-Cookie', buildAdminSessionCookie(value, process.env.NODE_ENV === 'production'));
    return res.json({ ok: true });
  });
  app.post('/api/admin/logout', (_req, res) => { res.setHeader('Set-Cookie', buildAdminSessionCookie('', process.env.NODE_ENV === 'production', 0)); res.status(204).end(); });
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => { const [events, leads] = await Promise.all([readJsonlTail<any>(ANALYTICS_STORE_PATH), readJsonlTail<any>(LEAD_STORE_PATH)]); const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000; const recentEvents = events.filter((item) => Date.parse(item.timestamp) >= cutoff); const visits = recentEvents.filter((item) => item.event === 'page_view'); const unique = new Set(visits.map((item) => item.session)); const clicks = recentEvents.filter((item) => item.event === 'cta_click'); const ai = recentEvents.filter((item) => item.event === 'ai_prompt'); const calc = recentEvents.filter((item) => item.event === 'calculator_interaction'); const demo = recentEvents.filter((item) => item.event === 'demo_interaction'); const recentLeads = leads.filter((item) => Date.parse(item.receivedAt) >= cutoff).sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt)).slice(0, 100); const pageCounts = new Map<string, number>(); visits.forEach((item) => pageCounts.set(item.path, (pageCounts.get(item.path) || 0) + 1)); const actionCounts = new Map<string, number>(); clicks.forEach((item) => { const label = item.label || 'Untitled action'; actionCounts.set(label, (actionCounts.get(label) || 0) + 1); }); return res.json({ configured: Boolean(ADMIN_PASSWORD), metrics: { visits: visits.length, uniqueVisitors: unique.size, ctaClicks: clicks.length, aiRequests: ai.length, calculatorInteractions: calc.length, demoInteractions: demo.length, leads: recentLeads.length }, topPages: [...pageCounts.entries()].map(([path, count]) => ({ path, visits: count })).sort((a, b) => b.visits - a.visits).slice(0, 8), topActions: [...actionCounts.entries()].map(([label, count]) => ({ label, clicks: count })).sort((a, b) => b.clicks - a.clicks).slice(0, 10), leads: recentLeads }); });

  app.post('/api/concierge', async (req, res) => {
    // Validate before the rate limiter: empty/type-confused requests used
    // to burn the per-IP AI quota, so a burst of junk locked the same
    // visitor out of a real question for the rest of the window.
    const message = cleanText(req.body?.message, 4000);
    if (!message) return res.status(400).json({ error: 'Message string is required' });
    const aiRetry = rateLimitRetryAfter(req, 'ai', AI_REQUESTS_PER_WINDOW); if (aiRetry) return tooManyRequests(res, aiRetry, 'Too many AI requests. Please try again shortly.');
    // Only allowlisted context fields reach the prompt: the channel is
    // interpolated into the system prompt, and arbitrary client JSON was
    // previously forwarded verbatim (injection / prompt-cost surface).
    const context = sanitizeConciergeContext(req.body?.context);
    const channel = context.channel;
    const disconnect = createClientDisconnectSignal(res);
    const suggestions = [
      'Prepare this for my Fractional CHRO',
      'Turn this into an onboarding workflow',
      'Draft the message or document',
    ];
    try {
      const systemPrompt = `You are Hercules, the AI workforce supporting a Fractional CHRO for founders and CEOs. The Fractional CHRO owns judgement, strategy and sensitive decisions; you prepare, execute, follow up and surface what needs human attention. Be practical, concise and founder-friendly. Format for ${channel}. Do not present Hercules as a compliance-only product. When legal or employment-law issues arise, flag that jurisdiction-specific professional advice may be required. End with 3 useful next actions.`;
      const prompt = `Founder context: ${JSON.stringify(context)}\nFounder question: ${message}`;
      try {
        const reply = await callAiRouter(systemPrompt, prompt, disconnect.signal);
        return res.json({ reply, fallback: false, suggestions });
      } catch (routerError) {
        // Visitor gone: do not start (or pay for) the Gemini fallback.
        if (disconnect.signal.aborted) throw routerError;
        console.warn('AI router unavailable, trying direct Gemini fallback:', routerError);
        const ai = getAiClient();
        if (ai) {
          // Same per-call deadline as the router, and the same client-
          // disconnect cancellation; an empty reply must not be dressed
          // up as a successful AI answer instead of using the fallback.
          const response = await ai.models.generateContent({ model: AI_ROUTER_MODEL, contents: `${systemPrompt}\n\n${prompt}`, config: { abortSignal: signalWithDeadline(disconnect.signal, AI_ROUTER_TIMEOUT_MS) } });
          if (!response.text?.trim()) throw new Error('Gemini fallback returned no text');
          return res.json({ reply: capReply(response.text), fallback: false, suggestions });
        }
        throw routerError;
      }
    } catch (error) {
      // Nobody is waiting for the fallback reply; skip building/sending it
      // and do not log a routine disconnect as an AI error.
      if (disconnect.signal.aborted) return;
      console.error('Hercules AI Error:', error);
      return res.json({
        reply: buildFallbackReply(message, channel),
        fallback: true,
        suggestions,
      });
    } finally {
      disconnect.dispose();
    }
  });

  app.post('/api/leads', async (req, res) => {
    const leadRetry = rateLimitRetryAfter(req, 'lead', LEAD_REQUESTS_PER_WINDOW); if (leadRetry) return tooManyRequests(res, leadRetry, 'Too many submissions. Please try again later.');
    // Honeypot + time trap (see http-guards): a filled honeypot gets a
    // fake success and is neither stored nor webhooked, so bots cannot
    // learn which check caught them; a too-fast human (autofill) gets a
    // recoverable retry message instead of a silently lost lead.
    const spamVerdict = checkLeadSpamSignals(req.body);
    if (spamVerdict === 'honeypot') return res.status(202).json({ ok: true, delivery: 'local_inbox' });
    if (spamVerdict === 'too-fast') return res.status(400).json({ error: 'That was quick — please wait a moment and press send again.' });
    // Single-line fields are collapsed to one line: embedded newlines in a
    // name/email would otherwise ride into the webhook payload and any
    // mail/chat message it forwards to. Notes may stay multi-line.
    const lead = { name: cleanSingleLine(req.body?.name, 120), email: cleanSingleLine(req.body?.email, 254), phone: cleanSingleLine(req.body?.phone, 40), company: cleanSingleLine(req.body?.company, 160), topic: cleanSingleLine(req.body?.topic, 200), teamSize: cleanSingleLine(req.body?.teamSize, 80), notes: cleanText(req.body?.notes, 2000), source: cleanSingleLine(req.body?.source, 80) || 'hercules-website' };
    if (!lead.name || !lead.email) return res.status(400).json({ error: 'Name and email are required' });
    if (!isValidLeadEmail(lead.email)) return res.status(400).json({ error: 'Enter a valid email address' });
    const dedupeKey = hash(leadDedupeKey(lead));
    // The gate reserves this lead synchronously, so an identical
    // submission arriving while this one is still storing/webhooking
    // waits and is answered as a duplicate instead of delivering twice.
    const { delivery, duplicate } = await leadGate.run(dedupeKey, async () => {
      // Always record the lead in the private local inbox first: it is
      // the admin dashboard's source, so webhook-only delivery used to
      // make leads invisible in /admin. The webhook is an extra channel.
      let storedLocally = false;
      try {
        await storeLeadLocal(lead);
        storedLocally = true;
      } catch (error) {
        console.error('Local lead storage failed:', error);
      }
      if (LEAD_WEBHOOK_URL) {
        try {
          const response = await fetch(LEAD_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead), signal: AbortSignal.timeout(10000) });
          await discardResponseBody(response.body);
          if (!response.ok) throw new Error(`Lead webhook returned ${response.status}`);
          return 'webhook';
        } catch (error) {
          console.error('Lead webhook delivery failed:', error);
        }
      }
      return storedLocally ? 'local_inbox' : null;
    });
    if (!delivery) return res.status(503).json({ error: 'Lead capture is temporarily unavailable. Please try again shortly.' });
    return res.status(202).json({ ok: true, delivery, ...(duplicate ? { duplicate: true } : {}) });
  });

  app.get('/api/health', async (_req, res) => {
    const aiRouter = await probeAiRouter();
    const geminiFallback = Boolean(process.env.GEMINI_API_KEY);
    const leadCapture = LEAD_WEBHOOK_URL ? 'webhook_and_local_inbox' : 'local_inbox';
    const health = resolveHealth(aiRouter === 'ok', geminiFallback);
    return res.status(health.httpStatus).json({ status: health.status, name: 'Hercules Backend API', aiRouter, aiFallback: geminiFallback ? 'configured' : 'not_configured', concierge: health.concierge, leadCapture, admin: ADMIN_PASSWORD ? 'configured' : 'not_configured' });
  });

  // Unknown API routes answer JSON 404 instead of falling through to
  // the SPA shell with HTTP 200. A real route hit with the wrong method
  // is not unknown, though: RFC 9110 §15.5.6 wants 405 with an Allow
  // header naming the supported methods, so a misconfigured client or
  // monitor learns the fix from the response instead of chasing a
  // phantom missing route.
  app.use('/api', (req, res) => {
    // req.path is mount-relative inside app.use('/api', ...), so the
    // full route is baseUrl + path ('/api' + '/leads').
    const allowed = allowedApiMethods(`${req.baseUrl}${req.path}`);
    if (allowed) {
      res.setHeader('Allow', allowed.join(', '));
      // OPTIONS on a real route is a discovery request, not an error:
      // answer it with the Allow list (no CORS headers are granted, so
      // cross-origin browser calls remain blocked as before).
      if (req.method === 'OPTIONS') return res.status(204).end();
      return res.status(405).json({ error: 'Method not allowed', allowedMethods: allowed });
    }
    return res.status(404).json({ error: 'Not found' });
  });

  const sendOgImage = (_req: express.Request, res: express.Response) => {
    const candidatePaths = [
      path.join(STATIC_DIR, 'og-image.jpg'),
      path.join(APP_ROOT, 'public', 'og-image.jpg'),
      path.join(APP_ROOT, 'og-image.jpg')
    ];
    const imagePath = candidatePaths.find((p) => existsSync(p));
    if (imagePath) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(imagePath);
    }
    res.setHeader('Cache-Control', cacheControlForErrorStatus(404)!); return res.status(404).type('text/plain').send('Image not found');
  };

  app.get('/og-image.jpg', sendOgImage);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    // Hashed bundles cache for a year immutable; fixed-name files that
    // land here from public/ (the product-video poster) must not — see
    // cacheControlForAsset. setHeaders overrides the mount defaults.
    app.use('/assets', express.static(path.join(STATIC_DIR, 'assets'), {
      maxAge: '1y',
      immutable: true,
      setHeaders: (res, filePath) => {
        res.setHeader('Cache-Control', cacheControlForAsset(filePath));
      },
    }));
    app.use(express.static(STATIC_DIR, {
      maxAge: '1h',
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        }
      },
    }));
    app.get('*', (req, res) => {
      // Only / and /admin are real SPA routes. Unknown paths answer a real
      // 404 instead of the homepage with HTTP 200 (soft 404).
      if (resolveSpaRoute(req.path) === 'not-found') {
        // 404 is heuristically cacheable: never let a cache store it
        // (see cacheControlForErrorStatus in http-guards).
        res.setHeader('Cache-Control', cacheControlForErrorStatus(404)!);
        if (/\.(jpe?g|png|gif|svg|ico|webp|mp4|webm|js|css|map|json|txt|woff2?)$/i.test(req.path)) {
          return res.status(404).type('text/plain').send('Not found');
        }
        res.setHeader('X-Robots-Tag', 'noindex');
        return res.status(404).type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page not found — Hercules</title></head><body style="font-family:system-ui,sans-serif;margin:4rem auto;max-width:32rem;padding:0 1rem;color:#0f172a"><h1>Page not found</h1><p>That page doesn&rsquo;t exist. <a href="/">Go to the Hercules homepage</a>.</p></body></html>');
      }
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      return res.sendFile(path.join(STATIC_DIR, 'index.html'));
    });
  }
  // Explicit http server (not app.listen) so the slow-client timeouts
  // are createServer options: connectionsCheckingInterval is fixed
  // once listening starts, and headersTimeout must not exceed
  // requestTimeout. See SERVER_REQUEST_TIMEOUTS in http-guards.
  const server = createServer({
    headersTimeout: SERVER_REQUEST_TIMEOUTS.headersTimeoutMs,
    requestTimeout: SERVER_REQUEST_TIMEOUTS.requestTimeoutMs,
    connectionsCheckingInterval: SERVER_REQUEST_TIMEOUTS.connectionsCheckingIntervalMs,
  }, app);
  // Node's default is unlimited, so a busy pooled proxy socket would
  // never be recycled (see SERVER_CONNECTION_LIMITS in http-guards).
  // Set as a property: the pinned @types/node ServerOptions does not
  // declare it as a createServer option yet.
  server.maxRequestsPerSocket = SERVER_CONNECTION_LIMITS.maxRequestsPerSocket;
  // Bound header-flood parsing work well inside Node's 2000 default;
  // 100 is still several times a browser-plus-proxy request's shape
  // (see SERVER_CONNECTION_LIMITS in http-guards).
  server.maxHeadersCount = SERVER_CONNECTION_LIMITS.maxHeadersCount;
  // Bound simultaneous sockets well inside the fd limit (Node's
  // default is Infinity; see SERVER_CONNECTION_LIMITS in http-guards).
  server.maxConnections = SERVER_CONNECTION_LIMITS.maxConnections;
  server.listen(PORT, () => console.log(`Hercules server running on port ${PORT}`));
  // Hosts restart Node apps with SIGTERM (deploys, scaling): stop taking
  // new connections and let in-flight lead/AI requests finish instead of
  // dying mid-write. Force-exit if a connection hangs past the grace.
  // close() alone waits out the keep-alive timeout on sockets that go
  // idle after their in-flight response finishes; the helper sweeps
  // those until fully closed and force-closes at the 10s deadline
  // (see createGracefulShutdown in http-guards).
  gracefulShutdown = createGracefulShutdown(server);
  process.once('SIGTERM', () => gracefulShutdown?.begin('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown?.begin('SIGINT'));
}
startServer().catch((error) => { console.error('Failed to start Hercules:', error); process.exit(1); });
