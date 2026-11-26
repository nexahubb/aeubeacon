# AEOBeacon — Security Architecture & Verification Report

This report documents the security controls implemented across the AEOBeacon frontend, Express backend (`server.ts`), Supabase PostgreSQL schema (`supabase/migrations/0001_initial_schema.sql`), and Supabase Edge Function (`supabase/functions/run-aeo-audit/index.ts`).

---

## 1. Role-Based Access Control (3-Tier Hierarchy)

All permissions are enforced **server-side** in Express middleware (`requireAdminOrOwner`, `requireOwner`, `requireRecentReauth`) and **at the database layer** via PostgreSQL RLS policies and `BEFORE UPDATE` triggers.

| Capability | `OWNER` | `ADMIN` | `CUSTOMER` |
|---|---|---|---|
| Public landing site & free audit preview | Yes | Yes | Yes |
| Access own customer workspace | Yes | Yes | Yes (own only) |
| Inspect/view customers, leads & audit logs | Yes | Yes | No |
| Suspend / activate non-owner `CUSTOMER` accounts | Yes | Yes | No |
| Appoint existing user as `ADMIN` / remove `ADMIN` | **Yes (Reauth)** | **Blocked (`403`)** | **Blocked (`403`)** |
| Modify or delete `OWNER` account | **Immutable (`403`)** | **Blocked (`403`)** | **Blocked (`403`)** |
| Impersonate `OWNER` workspace | **Own account** | **Blocked (`403`)** | **Blocked (`403`)** |
| Create or delete customer accounts | **Yes (Reauth on delete)** | **Blocked (`403`)** | **Blocked (`403`)** |
| Edit subscription plans, quotas & global pricing | **Yes (Reauth on global)** | **Blocked (`403`)** | **Blocked (`403`)** |
| Clear rolling analytics & toggle MFA enforcement | **Yes (Reauth on MFA)** | **Blocked (`403`)** | **Blocked (`403`)** |
| Enforce `aal2` MFA on Supabase sign-in | **Yes (when enrolled)** | Optional | Optional |

---

## 2. Security Vulnerabilities Remediated

1. **Removed Local Disk Secret/User Store (`data/admin-store.json`)**
   - Deleted `data/` completely. Zero persistent admin credentials or customer lists are stored on disk.
   - Server falls back to a strictly in-memory preview store only during unconfigured local preview.
2. **Eliminated Public Config Email Leak**
   - Removed all administrator/owner emails from `GET /api/public/config` and `GET /api/admin/status`.
   - Split database settings into `public_site_settings` (anonymous UI banner/pricing) and `private_platform_settings` (`OWNER` + `service_role` only).
3. **Closed Public First-Admin Initialization Vulnerability**
   - `POST /api/admin/bootstrap` is strictly blocked (`403`) whenever `NODE_ENV=production`, Supabase is configured, or `ADMIN_PASSCODE` env secret exists.
   - `GET /api/admin/status` reports `allowPreviewBootstrap: false` in production.
4. **Hardened Session Handling (`HttpOnly` Cookies + Revocation + Reauthentication)**
   - Replaced client-side JS tokens with HMAC-SHA256 signed `HttpOnly` cookies (`aeobeacon_session`).
   - Uses `SameSite=None; Secure; Partitioned` over HTTPS/production (compatible with cross-origin previews) and `SameSite=Lax` on local HTTP.
   - Tracks `jti` tokens in `revoked_sessions` on logout, reauthentication, and owner email updates.
   - Sensitive `OWNER` routes (`POST /api/admin/roles`, `POST /api/admin/owner-email`, `DELETE /api/admin/users/:id`, `PATCH /api/admin/config`, `PATCH /api/admin/security-settings`) require a fresh 10-minute `reauthUntil` window (`REAUTH_REQUIRED`).
5. **CSRF & CORS Protection**
   - Cookie-authenticated mutations require same-host `Origin` validation and `X-Requested-With: XMLHttpRequest` (`verifyCsrf`).
   - API CORS headers echo only matched host/`APP_URL` origins with `Vary: Origin` (no wildcard `*` with credentials).
6. **Rate Limiting & Brute-Force Protection**
   - Sliding-window limiters on auth (`12/15m`), leads (`15/15m`), analytics (`120/m`), and admin routes (`160/m`).
   - Per-IP + email brute-force tracker locks authentication after 5 failed attempts for 15 minutes (`429 Retry-After`).
7. **Database Privilege Escalation Prevention (Supabase RLS + Triggers)**
   - `trg_protect_profile_security_columns` prevents customers/admins from modifying `role`, `is_owner`, or `status`.
   - `trg_protect_workspace_billing_columns` ensures customers cannot upgrade `plan`, `status`, `prompts_per_week_limit`, `audit_pages_limit`, or `llms_count`.
   - `idx_profiles_single_owner` prevents more than one `OWNER` account at the PostgreSQL constraint level.
8. **Edge Function SSRF Hardening (`run-aeo-audit`)**
   - Validates authenticated JWT + workspace ownership + monthly crawl limits + 30-second cooldown.
   - Resolves `A` and `AAAA` DNS records and blocks loopback (`127.0.0.0/8`, `::1`), RFC1918 private ranges (`10/8`, `172.16/12`, `192.168/16`), CGNAT (`100.64/10`), link-local/cloud metadata (`169.254/16`, `fe80::/10`), IPv4-mapped IPv6 (`::ffff:`), and unique-local IPv6 (`fc00::/7`).
   - Uses `redirect: 'manual'`, strict timeouts (`8s`), and 256 KB body size limits.

---

## 3. Executed Verification Results

Verified against the compiled production bundle (`npm run build` + `NODE_ENV=production node server.ts` on `Node v22.23.5`) as well as `tsc --noEmit`:

| Check | Outcome | Notes |
|---|---|---|
| TypeScript Check (`npm run lint`) | **Passed** | Exit code `0`, zero type errors across frontend & `server.ts` |
| Production Bundle (`npm run build`) | **Passed** | Built cleanly into `dist/` |
| `GET /api/health` in production mode | **Passed (`200`)** | Reported `status: "ok"`, `environment: "production"` |
| `GET /api/ready` before Supabase env set | **Expected (`503`)** | Correctly reports `memory-preview` not ready for prod DB |
| `GET /api/public/config` leak check | **Passed (`200`)** | Zero admin emails or private keys in response |
| `POST /api/admin/bootstrap` in production | **Blocked (`403`)** | Public first-admin bootstrap disabled in production |
| CSRF header missing on mutation | **Blocked (`403`)** | Rejected without `X-Requested-With` or valid `Origin` |
| `CUSTOMER` login on admin route | **Blocked (`403`)** | Customers rejected from admin console |
| `OWNER` login cookie flags | **Passed (`200`)** | `Set-Cookie` contains `HttpOnly` signed session cookie |
| `OWNER` appoints user as `ADMIN` | **Passed (`200`)** | `POST /api/admin/roles` succeeds with `OWNER` session |
| Delete/demote `OWNER` protection | **Blocked (`403`)** | Protected even against `OWNER` deletion/demotion calls |
| `ADMIN` privilege boundary checks | **Blocked (`403`)** | `ADMIN` blocked from roles, pricing/config, deletes, `OWNER` edit, & `OWNER` impersonation |
| Logout session `jti` revocation | **Passed (`401`)** | Replaying revoked `OWNER` cookie rejected |
| Brute-force lockout (`>= 5` failures) | **Blocked (`429`)** | Locked on repeated invalid passcodes |

---

## 4. Remaining Deployment Prerequisites (External Environment)

These items require your live credentials during final hosting & Supabase setup and are intentionally **not** connected yet:
1. Create `.env` (or platform environment secrets) using `.env.example` — especially a 32+ character random `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSCODE`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. Execute `supabase/migrations/0001_initial_schema.sql` in Supabase SQL Editor and run the two-user RLS cross-customer verification check in `SUPABASE_SETUP.md`.
3. Enable Google OAuth and TOTP MFA in Supabase Dashboard, then enroll `OWNER` TOTP MFA.
4. Deploy `supabase/functions/run-aeo-audit/index.ts` and configure `ALLOWED_ORIGINS`.
