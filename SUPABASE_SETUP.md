# AEOBeacon — Supabase Setup & Migration Guide

This guide prepares your AEOBeacon workspace for live **Supabase** persistence, **Google OAuth**, **3-tier Role-Based Access Control (`OWNER`, `ADMIN`, `CUSTOMER`)**, **OWNER TOTP MFA**, and the **SSRF-hardened Edge Function**.

> **Status Note:** All SQL migrations, client integrations, Edge Functions, and server adapters are implemented in the repository. No live Supabase project has been connected yet; follow the steps below when you are ready to go live.

---

## 1. Create Project & Configure Authentication

1. Create a new project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Navigate to **Authentication → Providers**:
   - **Email**: Enabled (recommended: **Confirm email** enabled in production).
   - **Google** *(for "Sign up with Google" and "Continue with Google")*:
     1. Enable **Google** under Auth Providers.
     2. In Google Cloud Console, create an OAuth 2.0 Web Client and add your Supabase callback URL:
        `https://<your-project-ref>.supabase.co/auth/v1/callback`
     3. Paste the **Client ID** and **Client Secret** into Supabase.
     4. Under **Authentication → URL Configuration**, add your production domain (e.g., `https://app.yourdomain.com`) and `http://localhost:3000` to **Redirect URLs**.
3. Navigate to **Authentication → Multi-Factor Authentication (MFA)**:
   - Enable **TOTP (App Authenticator)** so the platform `OWNER` can enroll MFA.

---

## 2. Run the Authoritative Database Migration

Open **SQL Editor → New Query** in Supabase, paste the entire contents of:

```text
supabase/migrations/0001_initial_schema.sql
```

Run the query once. It is **idempotent** (`CREATE IF NOT EXISTS`, `CREATE OR REPLACE`) and configures:
- **`public.profiles`**: Account role (`OWNER`, `ADMIN`, `CUSTOMER`), immutable `is_owner` flag, and account `status` (`active` / `suspended`).
  - Partial unique index `idx_profiles_single_owner` guarantees **at most one `OWNER`** in the entire database.
  - Trigger `trg_protect_profile_security_columns` blocks non-`OWNER` users from changing their own `role`, `is_owner`, or `status`.
- **`public.customers` & `public.workspaces`**:
  - Trigger `trg_protect_workspace_billing_columns` ensures `CUSTOMER` accounts always start on **Starter** (`5` prompts/wk, `15` pages, `2` LLMs) and prevents customers from altering `plan`, `status`, or quota limits.
  - Trigger `trg_enforce_prompt_quota` blocks inserting tracked prompts past `prompts_per_week_limit`.
- **`public.admin_assignments`**: Authoritative table mapping appointed `ADMIN` users.
- **`public.public_site_settings` vs `public.private_platform_settings`**:
  - Public UI pricing & announcement text sit in `public_site_settings` (readable anonymously, **zero emails or secrets**).
  - Security flags such as `require_owner_mfa` sit in `private_platform_settings` (locked to `OWNER` / `service_role` only).
- **`public.revoked_sessions`**: Tracks invalidated session `jti` identifiers across server restarts.
- **Role-management RPC**: `public.owner_set_user_role(target_user_id, new_role)` ensures only the `OWNER` (with `aal2` MFA when required) can appoint or remove `ADMIN`s, and forbids modifying/demoting `OWNER`.

---

## 3. Appoint the Single Platform OWNER

1. Register your owner account via the **Start Free Account** / **Google** sign-in flow on your live app (or create the user in **Authentication → Users**).
2. In **SQL Editor**, run **once** (replacing the email with your owner email):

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

3. Sign into the Admin Console using the **Supabase + MFA** tab, open **Roles, Admins & MFA**, and click **Enroll TOTP MFA** to bind an authenticator app to your `OWNER` account.
4. Once `OWNER` is active, you can appoint or remove `ADMIN`s directly from the console UI (**Workspaces & Users** or **Roles, Admins & MFA** tabs)—never manually edit roles in SQL unless recovering access.

---

## 4. Deploy & Configure the Edge Function (`run-aeo-audit`)

The live crawler Edge Function is located at:

```text
supabase/functions/run-aeo-audit/index.ts
```

1. Set the Edge Function secrets in Supabase CLI:

```bash
supabase secrets set \
  SUPABASE_URL="https://<your-project-ref>.supabase.co" \
  SUPABASE_SECRET_KEY="<your-supabase-secret-key>" \
  ALLOWED_ORIGINS="https://app.yourdomain.com,http://localhost:3000"
```

2. Deploy the function:

```bash
supabase functions deploy run-aeo-audit
```

The function enforces user JWT authentication, verifies workspace ownership (`workspaces.owner_id = user.id`), enforces monthly quota & 30-second cooldown, resolves DNS records to block loopback/private/link-local/metadata IPs (IPv4 & IPv6), disables redirects (`redirect: 'manual'`), and caps fetched HTML bodies at 256 KB.

---

## 5. Verify Cross-Customer Isolation (RLS Check)

After creating two test customer accounts (**Customer A** and **Customer B**), confirm isolation in **SQL Editor**:

```sql
-- Simulate Customer A JWT
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', '<customer-a-uuid>',
  'role', 'authenticated',
  'aal', 'aal1'
)::text, true);
SET LOCAL ROLE authenticated;

-- Should return 0 rows belonging to Customer B:
SELECT * FROM public.workspaces WHERE owner_id = '<customer-b-uuid>';

-- Should fail with trigger exception (self-upgrade blocked):
UPDATE public.workspaces SET plan = 'enterprise' WHERE owner_id = '<customer-a-uuid>';

-- Should fail with trigger exception (self-promotion blocked):
UPDATE public.profiles SET role = 'OWNER' WHERE id = '<customer-a-uuid>';

RESET ROLE;
```
