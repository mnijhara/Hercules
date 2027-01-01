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

The server resolves `dist/`, `data/` and `.env` from its own file location, not the launch directory, so `node dist/server.js` works from any cwd (hosts differ). It shuts down gracefully on SIGTERM/SIGINT, letting in-flight requests finish.

Never commit real values. `.env*` is git-ignored except `.env.example`.

## API

| Route | Notes |
| --- | --- |
| `GET /api/health` | AI router / fallback / lead-capture / admin status. Always HTTP 200 while the app serves: an AI outage reports `status: "degraded"` (site, leads and the deterministic concierge fallback keep working), never 503. |
| `POST /api/concierge` | AI HR assistant. Rate-limited per IP. If the visitor disconnects mid-request, the upstream AI call is cancelled instead of running to its timeout, and the website demo bounds its own wait so a stalled connection cannot spin forever. |
| `POST /api/leads` | Lead capture. Rate-limited per IP, plus a honeypot field and a minimum fill-time trap checked server-side (filled honeypot = fake success, nothing stored; too-fast submit = recoverable retry message). Submissions are idempotent: an identical lead retried within 10 minutes returns the original delivery (`duplicate: true`) without a second inbox entry or webhook, and the website forms give up after 15s with a safe-retry message instead of spinning forever. If spam still gets through, add a server-verified challenge such as Cloudflare Turnstile (needs site/secret keys and CSP allowances for challenges.cloudflare.com). |
| `POST /api/analytics/events` | First-party analytics. Rate-limited per IP. |
| `POST /api/admin/login` | Admin sign-in. Failed attempts are throttled per IP (5 failures / 15 min → HTTP 429 with `Retry-After`); a successful sign-in clears the counter. |
| `POST /api/admin/logout` | Clears the admin session cookie. |
| `GET /api/admin/overview` | Authenticated visits/leads dashboard data (last 30 days). |

Rate-limit and login-throttle state is in-memory and per-instance: it resets
on restart, so run a single instance or put shared limiting in front if the
deployment ever scales out.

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
