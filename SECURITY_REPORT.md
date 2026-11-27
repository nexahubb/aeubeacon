# AEOBeacon — Security Architecture & Verification Report

This report documents the security controls, privilege boundaries, Edge Function protections, and automated verification results for **AEOBeacon** under the **Vercel Frontend + Supabase Authoritative Backend** architecture.

---

## 1. Critical Security Remediations Completed

1. **Fixed `is_service_role()` `SECURITY DEFINER` Privilege-Escalation Flaw**
   - Removed the unsafe `current_user IN ('postgres', ...)` check from `public.is_service_role()` in `supabase/migrations/0001_initial_schema.sql`. Inside `SECURITY DEFINER` triggers owned by `postgres`, `current_user` became `postgres` for ordinary authenticated callers.
   - Now evaluates strictly via verified JWT `request.jwt.claims->>'role' = 'service_role'` (or unauthenticated migration context where `request.jwt.claims` is null and `session_user IN ('postgres', 'supabase_admin')`).
2. **Secured All `SECURITY DEFINER` Functions & Role RPC (`owner_set_user_role`)**
   - Explicit `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated` on trigger functions (`protect_profile_security_columns`, `protect_workspace_billing_columns`, `enforce_prompt_quota`, `handle_new_user`) and explicit `SET search_path = public[, auth]`.
   - `public.owner_set_user_role(UUID, public.account_role)` strictly requires `public.is_owner() OR public.is_service_role()`, forbids promoting anyone to `OWNER`, and forbids modifying or demoting the existing `OWNER`.
3. **Eliminated Express `server.ts` & `ADMIN_PASSCODE` MFA Bypass Surface**
   - Deleted legacy `server.ts`, removed all `/api/*` Express endpoints and local `ADMIN_PASSCODE` flows, and migrated governance operations into `supabase/functions/admin-console`.
   - `OWNER` governance access strictly enforces Supabase Auth + TOTP MFA (`aal2`) across both PostgreSQL RLS (`public.owner_mfa_satisfied()`) and Edge Function RBAC (`supabase/functions/admin-console/rbac.ts`). Unenrolled `OWNER`s are guided directly into mandatory TOTP QR enrollment without any bypass path.
4. **Closed SSRF & DNS-Rebinding (TOCTOU) in `run-aeo-audit`**
   - Implemented deterministic IPv4/IPv6 CIDR validation (`supabase/functions/run-aeo-audit/security.ts`), including full 128-bit hextet IPv6 parsing catching loopback (`::1`), IPv4-mapped (`::ffff:127.0.0.1`), ULA (`fc00::/7`), link-local (`fe80::/10`), NAT64 (`64:ff9b::/96`), 6to4 (`2002::/16`), and Teredo (`2001::/32`).
   - Validates CNAME targets, fails closed if any returned `A` or `AAAA` IP is non-public, resolves DNS **once**, and connects TLS directly to the pinned IP via `node:tls` (`tls.connect({ host: pinnedIp, port: 443, servername: hostname, rejectUnauthorized: true })`) with `3xx` redirects disabled and 256 KB response capping.
5. **Database RLS, Customer Isolation, Storage Isolation & Public Ingestion Hardening**
   - `profiles`, `customers`, and `workspaces` block customer edits to `role`, `is_owner`, `mfa_enforced`, `email`, `plan`, `status`, `prompts_per_week_limit`, `audit_pages_limit`, `llms_count`, and `billing_permissions`.
   - Business Intelligence tables (`subscription_events`, `marketing_campaigns`) and private config (`private_platform_settings`) are strictly restricted to `OWNER` (`public.is_owner()`), denied (`403`) to both `CUSTOMER` and non-owner `ADMIN` accounts. High-value and churn-risk cohorts in BI reports mask contact emails (`a***@domain.com`).
   - Public lead & analytics writes are revoked from `anon`/`authenticated` tables and routed exclusively through rate-limited `supabase/functions/public-ingest`.
   - Storage bucket `workspace-reports` enforces private per-user folder isolation (`auth.uid()::text = (storage.foldername(name))[1]`).
6. **Aligned Dependencies & Deployment Configuration**
   - Removed unused Express/Node backend packages (`express`, `dotenv`, `tsx`, `@google/genai`), synced `bun.lock`, verified `vercel.json` uses `bun install --frozen-lockfile` + `bun run build` (`dist`), and verified `bun audit` reports `0` vulnerabilities across 154 packages.

---

## 2. Role Access Control Matrix

| Capability | `OWNER` (`aal2`) | `ADMIN` | `CUSTOMER` |
|---|---|---|---|
| Public site, free audit preview & own workspace | Yes | Yes | Own only |
| Inspect customers, site analytics, leads & audit logs | Yes | Yes | Blocked (`403`) |
| Suspend / reactivate non-owner `CUSTOMER` accounts | Yes | Yes | Blocked (`403`) |
| **SaaS Business Intelligence & Marketing Analytics** (`bi-report`, campaigns, lifecycle events) | **Yes** | **Blocked (`403`)** | **Blocked (`403`)** |
| Appoint or remove `ADMIN` privileges | **Yes** | **Blocked (`403`)** | **Blocked (`403`)** |
| Modify plans, usage quotas, global pricing, MFA policy | **Yes** | **Blocked (`403`)** | **Blocked (`403`)** |
| Create or delete customer accounts | **Yes** | **Blocked (`403`)** | **Blocked (`403`)** |
| Delete / demote `OWNER` or duplicate `OWNER` | **Immutable (`403`)** | **Blocked (`403`)** | **Blocked (`403`)** |

---

## 3. Executed Automated Verification Results (`bun` & TypeScript)

All automated checks below were executed directly against the final codebase:

| Verification Check | Command / Target | Outcome | Scope Verified |
|---|---|---|---|
| Automated Security & BI Suite | `bun test tests` (`tests/security.test.ts`) | **13 pass, 0 fail** | SSRF IPv4/IPv6/CNAME/DNS-rebinding single-lookup pinning, `CUSTOMER`/`ADMIN`/`OWNER` RBAC & mandatory `aal2` MFA, BI empty-state/metric/forecast/masking logic, `0001_initial_schema.sql` invariants, frontend secret & `/api/*` scan, `vercel.json`/`bun.lock` alignment |
| TypeScript Static Analysis | `npm run lint` (`tsc --noEmit`) | **Passed (0 errors)** | All frontend TypeScript modules under `src/` |
| Production Build | `bun run build` (`vite build`) | **Passed** | Clean bundle into `dist/` |
| Dependency Vulnerability Audit | `bun audit` | **Passed (0 vulnerabilities)** | 154 resolved dependency packages |

---

## 4. Remaining Live Environment Steps (Requires Your Connected Supabase & Vercel Accounts)

Because live external Supabase and Vercel accounts have not been connected yet in this workspace, the following checks must be executed once after deploying `supabase/migrations/0001_initial_schema.sql` and the 3 Edge Functions:
1. Run `0001_initial_schema.sql` in Supabase SQL Editor and run the live cross-customer `SET LOCAL ROLE authenticated` SQL verification script in `SUPABASE_SETUP.md`.
2. Enable Google OAuth and TOTP MFA in Supabase Dashboard, promote your `OWNER` email, and verify mandatory TOTP QR enrollment on first console sign-in.
3. Deploy `admin-console`, `public-ingest`, and `run-aeo-audit` via `supabase functions deploy` with your `ALLOWED_ORIGIN` secret matching your Vercel URL.
