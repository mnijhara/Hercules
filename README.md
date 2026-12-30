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
- Lead capture to an optional webhook, with a private local JSONL inbox
  fallback under `data/` (git-ignored, mode-restricted)
- First-party analytics events stored locally; IPs/session ids are hashed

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

CI (`.github/workflows/ci.yml`) runs typecheck and the production build on
every push/PR to `main`; run `npm test` locally (adding it to CI is a
pending one-line workflow change).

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
| `PORT` | Listen port (default `3000`). |

Never commit real values. `.env*` is git-ignored except `.env.example`.

## API

| Route | Notes |
| --- | --- |
| `GET /api/health` | AI router / fallback / lead-capture / admin status. |
| `POST /api/concierge` | AI HR assistant. Rate-limited per IP. |
| `POST /api/leads` | Lead capture. Rate-limited per IP. |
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
