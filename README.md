# Hercules HR

Hercules gives growing companies a **Fractional CHRO backed by an AI HR
workforce** — senior HR leadership for judgement and sensitive decisions, with
AI preparing hiring follow-ups, onboarding workflows, manager support and
people-operations documentation inside the team's existing workspace.

Production site: <https://herculeshr.online/>

## Stack

- React 19 + Vite + Tailwind CSS 4 (marketing site and `/admin` dashboard)
- Express 4 (`server.ts`) serving the built site and the JSON API
- AI concierge via a shared Cloudflare AI router, with optional direct
  Gemini fallback and a deterministic offline fallback reply
- Lead capture always records to a private local JSONL inbox under
  `data/` (git-ignored, mode-restricted; this feeds `/admin`), with an
  optional webhook as an additional delivery channel
- First-party analytics events stored locally; IPs/session ids are hashed.
  The analytics file is size-capped (oldest events pruned past 20 MB; the
  dashboard only shows the last 30 days) so unauthenticated event traffic
  cannot fill the disk the lead inbox shares. Leads are never auto-pruned.

## Run locally

Requires Node.js `>=22.12 <25` (see `engines` in `package.json`).

```bash
npm install
cp .env.example .env   # fill in the values you need; never commit .env
npm run dev            # tsx server.ts (Vite middleware + API on $PORT, default 3000)
```

## Verify

```bash
npm run lint   # tsc --noEmit
npm test       # node:test unit tests (admin login guard)
npm run build  # vite build + esbuild server bundle into dist/
npm start      # node dist/server.js (production mode)
```

CI (`.github/workflows/ci.yml`) runs typecheck, `npm test` and the
production build on every push/PR to `main`.

## Configuration

All configuration is via environment variables — see `.env.example` for the
full list. The important ones:

| Variable | Purpose |
| --- | --- |
| `ADMIN_PASSWORD` | Password for `/admin`. Use a strong random value. |
| `ADMIN_SESSION_SECRET` | Separate strong secret signing admin session cookies. |
| `TRUST_PROXY` | Set `true` **only** behind a trusted reverse proxy that sets `X-Forwarded-For`; rate limits key on `req.ip`. |
| `AI_ROUTER_BASE_URL` / `AI_ROUTER_MODEL` / `AI_ROUTER_API_KEY` | Shared AI router for `/api/concierge`. |
| `GEMINI_API_KEY` | Optional direct Gemini fallback. |
| `LEAD_WEBHOOK_URL` | Optional external lead destination; local inbox is the fallback. |
| `ANALYTICS_HASH_SALT` | Salt for hashed analytics identifiers. |
| `PORT` | Listen port (default `3000`; invalid values fall back to `3000` instead of crashing startup). |
| `DATA_DIR` | Optional persistent folder for the leads/analytics JSONL inbox (default `data/` under the app root). Relative values resolve against the app root. |

The server resolves `dist/`, `data/` and `.env` from its own file location, not the launch directory, so `node dist/server.js` works from any cwd (hosts differ). It shuts down gracefully on SIGTERM/SIGINT, letting in-flight requests finish: idle keep-alive connections are swept until the server is fully closed (so a socket that goes idle after its last response cannot hold the process open for the keep-alive timeout, and requests arriving on a reused socket during shutdown get `Connection: close`), with a 10-second force-close deadline.

Never commit real values. `.env*` is git-ignored except `.env.example`.

## API

| Route | Notes |
| --- | --- |
| `GET /api/health` | AI router / fallback / lead-capture / admin status. Always HTTP 200 while the app serves: an AI outage reports `status: "degraded"` (site, leads and the deterministic concierge fallback keep working), never 503. |
| `POST /api/concierge` | AI HR assistant. Rate-limited per IP. If the visitor disconnects mid-request, the upstream AI call is cancelled instead of running to its timeout, and the website demo bounds its own wait so a stalled connection cannot spin forever. |
| `POST /api/leads` | Lead capture. Rate-limited per IP, plus a honeypot field and a minimum fill-time trap checked server-side (filled honeypot = fake success, nothing stored; too-fast submit = recoverable retry message). Submissions are idempotent: an identical lead retried within 10 minutes returns the original delivery (`duplicate: true`) without a second inbox entry or webhook, and the website forms give up after 15s with a safe-retry message instead of spinning forever. If spam still gets through, add a server-verified challenge such as Cloudflare Turnstile (needs site/secret keys and CSP allowances for challenges.cloudflare.com). |
| `POST /api/analytics/events` | First-party analytics. Rate-limited per IP. |
| `POST /api/admin/login` | Admin sign-in. Failed attempts are throttled per IP (5 failures / 15 min → HTTP 429 with `Retry-After`); a successful sign-in clears the counter. In production the session cookie is `__Host-`-prefixed (Secure, `Path=/`, no `Domain`), so a sibling subdomain cannot toss/overwrite it and only that name is honoured — existing sessions sign in once more after the deploy that introduces it. |
| `POST /api/admin/logout` | Clears the admin session cookie. |
| `GET /api/admin/overview` | Authenticated visits/leads dashboard data (last 30 days). |

The JSON-body routes (`/api/leads`, `/api/concierge`, `/api/analytics/events`, `/api/admin/login`) answer HTTP 415 with an `Accept-Post: application/json` header when a body arrives in another format (e.g. `text/plain` or form-encoded), instead of a misleading missing-field error — and a non-JSON admin login does not count toward the sign-in lockout. An empty body still gets the normal validation error; `/api/admin/logout` takes no body.

Every `/api/*` response — including body-parser errors for malformed, oversized or wrong-charset JSON, which answer in the same JSON `{error}` shape even on case-variant paths like `/API/leads` — carries `Cache-Control: no-store`, so no cache stores API responses.

Site error responses are never stored either: 404 (unknown page/asset, private path, missing social image) and wrong-method 405 carry `Cache-Control: no-store`, because both statuses are heuristically cacheable (RFC 9111 §4.2.2) — without an explicit directive a cache could store and reuse them, so a page that 404s during a deploy could keep answering "not found" after it exists.

Dynamic responses carry no `ETag` either: every API and site-error body is `no-store`, so a validator could never revalidate a stored copy — it would only let a matching `If-None-Match` turn a health/admin JSON answer into an empty 304. Static files and the HTML shell keep their file ETags, so `no-cache` revalidation there stays cheap.

Query strings are not parsed server-side (`query parser` off): no route reads `req.query`, so Express's default extended (qs) nested-object parsing is removed from the request path. Campaign parameters still work in the browser URL; routing and analytics are unaffected.

Compressed request bodies are not accepted either (`inflate: false` on the JSON body parser): no client compresses its JSON (browser `fetch` sends it plain, and the limit is 32 KB), so a `Content-Encoding: gzip`/`deflate` body answers the same JSON HTTP 415 instead of being decompressed. That removes the zlib stream body-parser would otherwise put in front of unauthenticated input — the surface behind CVE-2026-111181, where one gzip body with trailing bytes crashed Express processes on unpatched body-parser versions.

Request header count is capped at 100 (`maxHeadersCount` on the HTTP server, versus Node's default of 2000): a browser request carries a dozen or two headers and a host proxy adds only a few more, so the cap bounds header-flood parsing work without touching legitimate traffic. On patched Node versions an over-limit request is rejected rather than silently truncated.

Simultaneous connections are capped at 512 (`maxConnections`, versus Node's unlimited default): behind the host proxy the origin sees a small pooled socket set, and even direct a browser opens only about six sockets per page load, so the cap covers dozens of simultaneous visitors while keeping a connection flood from exhausting the process file-descriptor limit (which would also break data-file and upstream AI opens). Raise it if real traffic or the host's fd limit grows.

Only fingerprinted assets are cached long: Vite's content-hashed bundles under `/assets` carry `Cache-Control: public, max-age=31536000, immutable`, while fixed-name files copied from `public/` into the same folder (e.g. `/assets/hercules-product-poster.svg`, the product-video poster) carry `public, max-age=3600, must-revalidate` — their URL does not change when they are replaced, so a year of `immutable` would freeze the old file in returning browsers.

A real API route hit with the wrong method (e.g. `GET /api/leads`) answers HTTP 405 with an `Allow` header naming the supported methods (RFC 9110 §15.5.6) instead of a misleading 404; genuinely unknown `/api/*` paths still answer JSON 404.

The read-only site documents (`/`, `/admin`, `/privacy`, `/terms`, `/og-image.jpg`, `/og-image.svg`, `/robots.txt`, `/sitemap.xml`, `/favicon.svg`) likewise answer wrong methods (e.g. `PUT /`, `TRACE /admin`, `PUT /robots.txt`) with HTTP 405 and `Allow: GET, HEAD, OPTIONS`; `OPTIONS` on them answers 204 with that `Allow` list.

Every HTTP 429 (concierge, leads, analytics, admin login) carries a `Retry-After` delay-seconds header — the exact seconds until the window resets — mirrored as `retryAfterSeconds` in the JSON body; the website forms, demo and admin sign-in show that exact wait instead of a vague "try again shortly".

Rate-limit and login-throttle state is in-memory and per-instance: it resets
on restart, so run a single instance or put shared limiting in front if the
deployment ever scales out.

Slow clients are bounded at the HTTP server: headers must arrive within
10 seconds and the whole request (largest legitimate body is 32 KB JSON)
within 30 seconds, checked every 5 seconds — well inside Node's 60s/300s/30s
defaults, so a trickling connection cannot hold a socket for minutes. These
bound receiving the request only, never a slow response such as the AI
concierge. Keep-alive reuse is likewise bounded: a socket is recycled after
100 requests (`Connection: close` on the last response) instead of Node's
unlimited default, so a busy pooled proxy-to-origin connection cannot stay
pinned to one process/socket indefinitely; peers transparently reconnect.

Upstream calls whose reply body is not read (AI-router health probe and
error replies, lead webhook) cancel that body immediately: Node's fetch
only returns a connection to its pool once the body is consumed or
cancelled, so an unread error page would otherwise hold its socket until
garbage collection or the call's abort deadline — precisely while a
failing upstream makes the fallback need the pool.

Every response carries a `Permissions-Policy` denying the powerful
browser features this site never uses — camera, microphone, geolocation,
in-browser payment, USB/Bluetooth/Serial/HID hardware access, screen
capture, motion sensors, MIDI, screen wake lock and Topics — to every
origin, so no script on the page can prompt a visitor for them. Autoplay,
fullscreen and picture-in-picture stay allowed for the product video.

The production `Content-Security-Policy` likewise denies what the site
never uses outright — `worker-src`, `child-src` and `manifest-src` are
`'none'` (no web/service worker, no embedded frames, no web app
manifest) instead of falling back to `default-src 'self'` — while
Google Fonts and the GitHub-hosted product video stay allowed.

Every response also carries `Origin-Agent-Cluster: ?1`, asking the
browser to key this origin's agent cluster by origin rather than by
site, so a sibling subdomain shares no JavaScript heap or synchronous
DOM access with it and the legacy `document.domain` relaxation is off.
It is sent on all responses for consistency and only takes effect in
secure contexts.

Every response also carries `X-Permitted-Cross-Domain-Policies: none`
(Helmet's default), so Adobe Acrobat and legacy plugin clients honour
no `crossdomain.xml`-style policy file on this host — the site serves
none and needs no plugin cross-origin data access, and a policy file
added by accident would grant nothing.

Every response also carries `X-XSS-Protection: 0` (Helmet's default),
explicitly disabling the legacy reflected-XSS auditor in old
IE/Chrome/Safari — it could be turned against the page it guarded and
is removed from modern browsers, which ignore the header; the
production CSP is the real reflected-XSS control.

Every response also carries `X-Download-Options: noopen` (Helmet's
default), so legacy Internet Explorer cannot open a downloaded file
in this site's security context — it must be saved first. Modern
browsers ignore the header.

## Deploy

The app is a single Node process: build, then start.

```bash
npm install --no-audit --no-fund
npm run build
NODE_ENV=production npm start
```

On the host (e.g. Hostinger's Node.js application mode) confirm:

1. Git deployment is connected to this repository, branch `main`.
2. The build command is `npm run build` and the start command is `npm start`.
3. The document/runtime root is this Node application, not a static/default site.
4. The environment variables above are set in the host panel, with
   `NODE_ENV=production` (enables HSTS, CSP and `Secure` cookies).
5. After deploying, verify `/`, `/api/health` and `/admin` externally.

> Known open item: production deployment at herculeshr.online is not yet
> verified serving this app — see the open deployment issue in this repo.
>
> If the host is ever pointed at the built `dist/` folder as a plain
> Apache document root instead of the Node app, `dist/.htaccess`
> (from `public/.htaccess`) serves the marketing site with SPA fallback
> and blocks the server bundle; lead capture, the AI concierge and
> `/admin` data still require the Node app.
