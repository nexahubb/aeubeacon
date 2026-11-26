# AEOBeacon — Standard Node.js Deployment Guide

AEOBeacon runs as a standard Node.js full-stack application (`server.ts` serving the built Vite SPA in `dist/` alongside hardened `/api/*` routes) and works cleanly on **Render**, **Railway**, **Fly.io**, **DigitalOcean App Platform**, or any **Node.js 22+ VPS**.

---

## 1. Environment Variables

Never commit `.env` files to Git (`.gitignore` already excludes `.env*` while keeping `.env.example`). Set these variables in your hosting provider's dashboard:

| Variable | Scope | Required in Prod | Description |
|---|---|---|---|
| `NODE_ENV` | Server | **Yes** | Set to `production` |
| `PORT` | Server | Auto / `3000` | Injected automatically by PaaS hosts (`server.ts` falls back to `3000`) |
| `APP_URL` | Server | **Yes** | Public HTTPS origin, e.g., `https://app.yourdomain.com` (used for strict CORS & cookie flags) |
| `SESSION_SECRET` | Server | **Yes** | Random 32+ character cryptographic secret (`openssl rand -hex 32`) |
| `ADMIN_EMAIL` | Server | Recommended | Primary `OWNER` email address |
| `ADMIN_PASSCODE` | Server | **Yes** | Strong server passcode for emergency/reauth verification |
| `VITE_SUPABASE_URL` | Client & Build | **Yes** | Supabase Project URL (`https://<ref>.supabase.co`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Client & Build | **Yes** | Supabase public publishable/anon key (safe for browser, guarded by RLS) |
| `SUPABASE_URL` | Server | **Yes** | Same Supabase Project URL for server verification |
| `SUPABASE_SECRET_KEY` | Server Only | **Yes** | Supabase server secret/service-role key (**never prefix with `VITE_`**) |
| `GEMINI_API_KEY` | Server Only | Optional | Server-side AI API key (never exposed to browser) |

---

## 2. Build & Start Commands

> **Build-Time Variable Note:** Vite inlines `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` during `npm run build`. Make sure those two `VITE_*` variables exist in your host's build environment before running `npm run build`.

- **Install dependencies**:
  ```bash
  npm ci
  ```
- **Build frontend assets**:
  ```bash
  npm run build
  ```
- **Start production server (Node.js 22+)**:
  ```bash
  npm start
  ```
  (`npm start` executes `NODE_ENV=production node server.ts` listening on `0.0.0.0:$PORT`.)

---

## 3. Health & Readiness Endpoints

Configure your host or load balancer health checks as follows:

- **Liveness Probe**: `GET /api/health`
  - Returns HTTP `200` with `{ status: "ok", uptimeSeconds, environment, timestamp }`.
- **Readiness Probe**: `GET /api/ready`
  - Verifies live Supabase PostgreSQL connectivity against `public_site_settings`.
  - Returns HTTP `200` `{ ready: true, persistenceMode: "supabase" }` when connected, or HTTP `503` in production if Supabase is unreachable or unconfigured.

---

## 4. Production Hosting Checklist

1. **HTTPS / Reverse Proxy**: Terminate TLS at your host/load balancer (`server.ts` has `app.set('trust proxy', 1)` enabled and automatically emits `HSTS`, `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned` session cookies on HTTPS requests).
2. **Graceful Shutdown**: `server.ts` handles `SIGTERM` and `SIGINT` so zero-downtime rolling deploys drain open connections cleanly.
3. **Database & Auth Order**:
   - First run `supabase/migrations/0001_initial_schema.sql` in Supabase (see `SUPABASE_SETUP.md`).
   - Next set all production environment variables and run `npm run build`.
   - Verify `GET /api/ready` returns HTTP `200` after deployment.
4. **Verify No Debug Artifacts**:
   - Confirm `GET /api/admin/status` returns `"allowPreviewBootstrap": false`.
   - Confirm `GET /api/public/config` returns only public banner/pricing fields with zero emails or credentials.
