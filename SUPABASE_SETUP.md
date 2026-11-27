# AEOBeacon — Supabase Setup & Migration Guide

Supabase is the single authoritative backend for **AEOBeacon**: PostgreSQL database, Row Level Security (`OWNER > ADMIN > CUSTOMER`), Google OAuth + Email Auth, mandatory `OWNER` TOTP MFA (`aal2`), Storage (`workspace-reports`), Realtime, and 3 hardened Edge Functions.

> **Status Note:** All SQL migrations, RLS policies, Edge Functions, and frontend bindings are ready in the repository. No live Supabase project has been connected or migrated yet; run the steps below against your Supabase project when ready to go live.

---

## 1. Create Project & Configure Authentication

1. Create a project in [Supabase Dashboard](https://supabase.com/dashboard).
2. Navigate to **Authentication → Providers**:
   - **Email**: Enabled (enable **Confirm email** in production).
   - **Google** *(for "Sign up with Google" and "Continue with Google")*:
     1. Enable **Google** under Auth Providers.
     2. In Google Cloud Console, create an OAuth 2.0 Web Client with authorized redirect URI:
        `https://<your-project-ref>.supabase.co/auth/v1/callback`
     3. Paste the **Client ID** and **Client Secret** into Supabase.
3. Under **Authentication → URL Configuration**, add `https://<your-app>.vercel.app` (and `http://localhost:3000` for local testing) to **Site URL** and **Redirect URLs**.
4. Under **Authentication → Multi-Factor Authentication (MFA)**, enable **TOTP (App Authenticator)**.

---

## 2. Run the Authoritative Database Migration

Open **SQL Editor → New Query** in Supabase and execute the entire contents of:

```text
supabase/migrations/0001_initial_schema.sql
```

This idempotent migration provisions and locks down:
- **`public.profiles`**: 3-tier roles (`OWNER`, `ADMIN`, `CUSTOMER`), immutable `is_owner`, `last_active_at`, `acquisition_source`, partial unique index `uidx_single_owner_profile` guaranteeing at most one `OWNER`, and trigger `trg_protect_profile_security` blocking non-`OWNER` edits to `role`, `is_owner`, `mfa_enforced`, or `email`.
- **`public.customers` & `public.workspaces`**: Trigger `trg_protect_workspace_billing` locks self-created workspaces to Starter (`5` prompts/wk, `15` pages, `2` LLMs) and blocks customer/admin changes to `plan`, `status`, quotas, or `billing_permissions`.
- **`public.subscription_events` & `public.marketing_campaigns`**: Historical subscription lifecycle ledger (`registered`, `trial_started`, `trial_converted`, `upgraded`, `downgraded`, `renewed`, `renewal_failed`, `canceled`, `suspended`, `reactivated`) and marketing spend tracking — strictly locked via RLS to `public.is_owner()` for the OWNER Business Intelligence dashboard.
- **`public.public_site_settings` vs `public.private_platform_settings`**: Public pricing/banners contain zero emails or secrets; security settings remain `OWNER`-only.
- **`public.revoked_sessions`**: Explicit server-side revocation registry checked by `admin-console`.
- **`public.leads` & `public.analytics_events`**: Direct `INSERT`/`UPDATE`/`DELETE` revoked from `anon` and `authenticated`; ingestion flows strictly through the rate-limited `public-ingest` Edge Function.
- **`storage.buckets` (`workspace-reports`)**: Private bucket isolated per user via `auth.uid()::text = (storage.foldername(name))[1]`.
- **Hardened `SECURITY DEFINER` & Helper Functions**:
  - `public.is_service_role()` checks `request.jwt.claims->>'role' = 'service_role'` (never `current_user`).
  - `public.owner_mfa_satisfied()` requires `aal2` on `OWNER` sessions whenever MFA is required or enrolled.
  - `public.owner_set_user_role(UUID, public.account_role)` strictly restricted to `authenticated, service_role` with internal `is_owner()` verification.

---

## 3. Appoint the Single Platform OWNER & Enroll Mandatory MFA

1. Register your owner account on the deployed site (via **Start Free Account** or **Google**).
2. In **SQL Editor**, run **once** (replace with your owner email):

```sql
UPDATE public.profiles
SET role = 'OWNER', is_owner = true
WHERE email = 'your-owner-email@yourdomain.com';

INSERT INTO public.admin_assignments (profile_id, assigned_role, is_active)
SELECT id, 'OWNER', true
FROM public.profiles
WHERE email = 'your-owner-email@yourdomain.com'
ON CONFLICT (profile_id) DO UPDATE SET assigned_role = 'OWNER', is_active = true;
```

3. Open **Owner & Admin Sign-In** in the app footer and sign in with your `OWNER` email and password.
4. Because `require_owner_mfa` is enabled by default, the sign-in modal immediately prompts mandatory **TOTP QR enrollment** (`aal2`). Scan with an authenticator app and enter the 6-digit verification code.
5. Appoint or remove `ADMIN`s directly from the console UI (**Roles, Admins & MFA** tab).

---

## 4. Deploy Secrets & Edge Functions

Set Edge Function secrets once via the Supabase CLI (never commit secrets or expose them in `VITE_*` frontend variables):

```bash
supabase secrets set \
  SUPABASE_URL="https://<your-project-ref>.supabase.co" \
  SUPABASE_ANON_KEY="<your-supabase-publishable-key>" \
  SUPABASE_SECRET_KEY="<your-supabase-secret-key>" \
  ALLOWED_ORIGIN="https://<your-app>.vercel.app,http://localhost:3000" \
  GEMINI_API_KEY="<optional-gemini-api-key>"
```

Deploy all three Edge Functions:

```bash
supabase functions deploy admin-console --no-verify-jwt
supabase functions deploy public-ingest --no-verify-jwt
supabase functions deploy run-aeo-audit --no-verify-jwt
```

*(Each Edge Function verifies JWTs/permissions internally via `userClient.auth.getUser()`, RBAC, MFA assurance checks, and rate limiters.)*

---

## 5. Exact Environment Variable Summary

### Vercel Frontend (Public Client Keys Only)
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

### Supabase Edge Functions (`supabase secrets set`)
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY`
- `ALLOWED_ORIGIN`
- `GEMINI_API_KEY` *(optional)*

---

## 6. Live Cross-Customer Isolation SQL Verification

After provisioning two test customers (`Customer A` and `Customer B`) in Supabase, verify RLS & trigger enforcement in **SQL Editor**:

```sql
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', '<customer-a-uuid>',
  'role', 'authenticated',
  'aal', 'aal1'
)::text, true);
SET LOCAL ROLE authenticated;

-- Expect 0 rows from Customer B:
SELECT * FROM public.workspaces WHERE owner_id = '<customer-b-uuid>';

-- Expect 0 rows (OWNER-only BI tables blocked):
SELECT * FROM public.subscription_events;
SELECT * FROM public.marketing_campaigns;

-- Expect trigger exceptions (self-upgrade & self-promotion blocked):
UPDATE public.workspaces SET plan = 'enterprise' WHERE owner_id = '<customer-a-uuid>';
UPDATE public.profiles SET role = 'OWNER' WHERE id = '<customer-a-uuid>';

RESET ROLE;
```
