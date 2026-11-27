# AEOBeacon — Vercel Frontend-Only Deployment Guide

AEOBeacon runs as a **static Vite + React SPA on Vercel**, backed directly by **Supabase** (PostgreSQL, Row Level Security, Authentication, Mandatory TOTP MFA, Storage, Realtime, and Edge Functions). There is no separate Node.js/Express server to deploy or maintain.

---

## 1. Build & Lockfile Alignment (`bun.lock`)

Vercel deployment settings are pinned in `/vercel.json`:
- **Framework Preset**: `Vite`
- **Install Command**: `bun install --frozen-lockfile` *(matches `/bun.lock`)*
- **Build Command**: `bun run build` *(outputs static assets into `/dist`)*
- **Output Directory**: `dist`
- **SPA Routing Rewrite**: `/(.*) -> /index.html`
- **HTTP Security Headers**: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security`.

---

## 2. Exact Environment Variables (Vercel Project Settings)

Add **only** these two public client variables under **Vercel → Project → Settings → Environment Variables**:

| Variable | Value | Scope |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://<your-project-ref>.supabase.co` | Production, Preview, Development |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `<your-supabase-publishable-or-anon-key>` | Production, Preview, Development |

> **Security Rule:** NEVER add `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or database connection strings to Vercel `VITE_*` variables. All privileged operations execute inside Supabase Edge Functions (`admin-console`, `public-ingest`, `run-aeo-audit`).

---

## 3. Deployment Steps

1. Complete **Supabase Setup** first using `SUPABASE_SETUP.md` (run `0001_initial_schema.sql`, promote your single `OWNER` profile, deploy the 3 Edge Functions, and set Supabase secrets including `ALLOWED_ORIGIN=https://<your-domain>.vercel.app`).
2. Import this repository into [Vercel](https://vercel.com/new).
3. Vercel automatically picks up `/vercel.json` (`bun install --frozen-lockfile` and `bun run build`).
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel Environment Variables.
5. Click **Deploy**.
6. After your Vercel URL is live (e.g. `https://aeobeacon.vercel.app`), add it to:
   - **Supabase → Authentication → URL Configuration → Site URL & Redirect URLs** (`https://aeobeacon.vercel.app/**`).
   - **Supabase Edge Function Secrets**: update `ALLOWED_ORIGIN` to match your exact Vercel domain(s).

---

## 4. Local Verification Before Deploying

```bash
bun install --frozen-lockfile
bun run lint
bun test tests
bun run build
bun audit
```
