-- ============================================================================
-- AEOBeacon Production-Hardened Supabase PostgreSQL Schema, RBAC, Triggers & RLS
-- Role hierarchy: OWNER > ADMIN > CUSTOMER
-- Run this script inside Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Custom Types (Idempotent)
DO $$ BEGIN
  CREATE TYPE public.account_role AS ENUM ('OWNER', 'ADMIN', 'CUSTOMER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.account_status AS ENUM ('active', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.plan_tier AS ENUM ('starter', 'growth', 'agency', 'enterprise');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_status AS ENUM ('active', 'trialing', 'past_due', 'canceled', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.task_stage AS ENUM ('Detected', 'Reviewed', 'Approved', 'Completed', 'Verified');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.audit_severity AS ENUM ('High', 'Medium', 'Pass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Core Tables

-- 3a. User Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  company TEXT,
  role public.account_role NOT NULL DEFAULT 'CUSTOMER',
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  status public.account_status NOT NULL DEFAULT 'active',
  mfa_enforced BOOLEAN NOT NULL DEFAULT FALSE,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acquisition_source TEXT NOT NULL DEFAULT 'Direct Visitor',
  acquisition_campaign TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_owner_role_consistency CHECK (
    (role = 'OWNER' AND is_owner = TRUE) OR (role <> 'OWNER' AND is_owner = FALSE)
  )
);

-- Guarantee at database level that at most one OWNER can ever exist
CREATE UNIQUE INDEX IF NOT EXISTS uidx_single_owner_profile
  ON public.profiles ((role))
  WHERE role = 'OWNER';

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- 3b. Dedicated Customers Billing & Subscription Metadata
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  billing_email TEXT NOT NULL,
  account_status public.account_status NOT NULL DEFAULT 'active',
  subscription_plan public.plan_tier NOT NULL DEFAULT 'starter',
  subscription_status public.subscription_status NOT NULL DEFAULT 'active',
  monthly_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (monthly_price_cents >= 0),
  trial_ends_at TIMESTAMPTZ,
  canceled_at TIMESTAMPTZ,
  prompts_per_week_limit INTEGER NOT NULL DEFAULT 5 CHECK (prompts_per_week_limit BETWEEN 1 AND 100000),
  audit_pages_limit INTEGER NOT NULL DEFAULT 15 CHECK (audit_pages_limit BETWEEN 1 AND 100000),
  llms_count INTEGER NOT NULL DEFAULT 2 CHECK (llms_count BETWEEN 1 AND 8),
  billing_permissions JSONB NOT NULL DEFAULT '{"canManageBilling": false, "canUpgradeSelf": false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_profile_id ON public.customers(profile_id);
CREATE INDEX IF NOT EXISTS idx_customers_plan_status ON public.customers(subscription_plan, account_status);

-- 3c. Administrators & Role Assignments Registry (Managed strictly by OWNER)
CREATE TABLE IF NOT EXISTS public.admin_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_role public.account_role NOT NULL CHECK (assigned_role IN ('OWNER', 'ADMIN')),
  appointed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_single_owner_assignment
  ON public.admin_assignments ((assigned_role))
  WHERE assigned_role = 'OWNER';

-- 3d. Workspaces (Customer monitored domains; billing/limit fields locked from customer edits)
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  domain TEXT NOT NULL,
  plan public.plan_tier NOT NULL DEFAULT 'starter',
  status public.account_status NOT NULL DEFAULT 'active',
  prompts_per_week_limit INTEGER NOT NULL DEFAULT 5 CHECK (prompts_per_week_limit BETWEEN 1 AND 100000),
  audit_pages_limit INTEGER NOT NULL DEFAULT 15 CHECK (audit_pages_limit BETWEEN 1 AND 100000),
  llms_count INTEGER NOT NULL DEFAULT 2 CHECK (llms_count BETWEEN 1 AND 8),
  audit_runs_used_month INTEGER NOT NULL DEFAULT 0 CHECK (audit_runs_used_month >= 0),
  last_audit_at TIMESTAMPTZ,
  billing_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id ON public.workspaces(owner_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_domain ON public.workspaces(domain);

-- 3e. Tracked Buyer-Intent Prompts
CREATE TABLE IF NOT EXISTS public.tracked_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL CHECK (char_length(prompt_text) BETWEEN 3 AND 500),
  intent_stage TEXT NOT NULL DEFAULT 'discovery',
  schedule TEXT NOT NULL DEFAULT 'weekly',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracked_prompts_workspace ON public.tracked_prompts(workspace_id);

-- 3f. AI Visibility Results across 8 Engines
CREATE TABLE IF NOT EXISTS public.ai_visibility_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform_id TEXT NOT NULL CHECK (platform_id IN ('chatgpt', 'perplexity', 'claude', 'gemini', 'ai_overviews', 'copilot', 'grok', 'deepseek')),
  visibility_pct INTEGER NOT NULL CHECK (visibility_pct BETWEEN 0 AND 100),
  mention_count INTEGER NOT NULL DEFAULT 0 CHECK (mention_count >= 0),
  top_recommendation_rate INTEGER NOT NULL DEFAULT 0 CHECK (top_recommendation_rate BETWEEN 0 AND 100),
  avg_position NUMERIC(4,1),
  recorded_month TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visibility_workspace_platform ON public.ai_visibility_snapshots(workspace_id, platform_id);

-- 3g. Competitor Benchmarks
CREATE TABLE IF NOT EXISTS public.competitor_benchmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform_id TEXT NOT NULL DEFAULT 'all',
  brand TEXT NOT NULL,
  domain TEXT NOT NULL,
  is_own_brand BOOLEAN NOT NULL DEFAULT FALSE,
  mention_share INTEGER NOT NULL DEFAULT 0 CHECK (mention_share BETWEEN 0 AND 100),
  recommendation_share INTEGER NOT NULL DEFAULT 0 CHECK (recommendation_share BETWEEN 0 AND 100),
  avg_position NUMERIC(4,1) NOT NULL DEFAULT 1.0,
  citation_count INTEGER NOT NULL DEFAULT 0 CHECK (citation_count >= 0),
  trend_label TEXT NOT NULL DEFAULT '0%',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_competitors_workspace ON public.competitor_benchmarks(workspace_id);

-- 3h. Citation Sources
CREATE TABLE IF NOT EXISTS public.citation_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  category TEXT NOT NULL,
  url_path TEXT NOT NULL,
  frequency INTEGER NOT NULL DEFAULT 1 CHECK (frequency >= 0),
  mentions_your_brand BOOLEAN NOT NULL DEFAULT FALSE,
  mentions_competitors TEXT[] NOT NULL DEFAULT '{}',
  opportunity_note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_citations_workspace ON public.citation_sources(workspace_id);

-- 3i. Website AEO Audit Findings
CREATE TABLE IF NOT EXISTS public.audit_findings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  severity public.audit_severity NOT NULL,
  title TEXT NOT NULL,
  affected_url TEXT NOT NULL,
  detail TEXT NOT NULL,
  remediation TEXT NOT NULL,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_findings_workspace ON public.audit_findings(workspace_id);

-- 3j. Optimization Tasks
CREATE TABLE IF NOT EXISTS public.optimization_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  impact TEXT NOT NULL DEFAULT 'High',
  effort TEXT NOT NULL DEFAULT '1 hr',
  stage public.task_stage NOT NULL DEFAULT 'Detected',
  target_page TEXT NOT NULL,
  summary TEXT NOT NULL,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  expected_effect TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_workspace ON public.optimization_tasks(workspace_id);

-- 3k. Public Conversion Leads (No public read; Admin/Owner read only)
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_type TEXT NOT NULL CHECK (lead_type IN ('audit', 'register')),
  name TEXT NOT NULL DEFAULT 'Visitor' CHECK (char_length(name) <= 120),
  email TEXT NOT NULL DEFAULT '' CHECK (char_length(email) <= 160),
  domain TEXT NOT NULL CHECK (char_length(domain) BETWEEN 3 AND 160),
  plan TEXT NOT NULL DEFAULT 'starter' CHECK (char_length(plan) <= 40),
  source_section TEXT NOT NULL DEFAULT 'landing' CHECK (char_length(source_section) <= 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_created_at ON public.leads(created_at DESC);

-- 3l. Landing & Funnel Analytics Events (Write-only from public, read-only for Admin/Owner)
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id TEXT,
  event_name TEXT NOT NULL CHECK (char_length(event_name) BETWEEN 1 AND 64),
  section TEXT NOT NULL DEFAULT 'general' CHECK (char_length(section) <= 80),
  label TEXT NOT NULL DEFAULT '' CHECK (char_length(label) <= 120),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  referrer_domain TEXT,
  landing_path TEXT NOT NULL DEFAULT '/' CHECK (char_length(landing_path) <= 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_created_at ON public.analytics_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_event_name ON public.analytics_events(event_name);
CREATE INDEX IF NOT EXISTS idx_analytics_user_created ON public.analytics_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_session_created ON public.analytics_events(session_id, created_at DESC);

-- 3m. Public Site Settings (Strictly non-sensitive UI banner & public pricing display only — NO emails/credentials)
CREATE TABLE IF NOT EXISTS public.public_site_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  announcement_text TEXT NOT NULL DEFAULT 'Annual plans now include 21% savings across Growth and Scale & Agency.',
  announcement_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  starter_prompts_per_week INTEGER NOT NULL DEFAULT 5 CHECK (starter_prompts_per_week BETWEEN 1 AND 500),
  starter_audit_pages INTEGER NOT NULL DEFAULT 15 CHECK (starter_audit_pages BETWEEN 1 AND 500),
  starter_llms_count INTEGER NOT NULL DEFAULT 2 CHECK (starter_llms_count BETWEEN 1 AND 8),
  growth_annual_price INTEGER NOT NULL DEFAULT 38 CHECK (growth_annual_price BETWEEN 1 AND 999),
  agency_annual_price INTEGER NOT NULL DEFAULT 118 CHECK (agency_annual_price BETWEEN 1 AND 2999),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.public_site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3n. Private Platform Settings (Strictly OWNER controlled; never readable by public, customers, or regular admins)
CREATE TABLE IF NOT EXISTS public.private_platform_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  owner_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  require_owner_mfa BOOLEAN NOT NULL DEFAULT TRUE,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  integration_flags JSONB NOT NULL DEFAULT '{"geminiEnabled": false, "supabaseRealtime": true}'::jsonb,
  security_policy JSONB NOT NULL DEFAULT '{"sessionTtlMinutes": 240, "reauthWindowMinutes": 10, "maxFailedLogins": 5}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.private_platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3o. Immutable Security & Admin Audit Logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL DEFAULT 'SYSTEM',
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created_at ON public.admin_audit_logs(created_at DESC);

-- 3p. Server Session Revocation Registry
CREATE TABLE IF NOT EXISTS public.revoked_sessions (
  jti TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_revoked_sessions_exp ON public.revoked_sessions(expires_at);

-- 3q. Historical Subscription & Lifecycle Events (OWNER-only Business Intelligence source of truth)
CREATE TABLE IF NOT EXISTS public.subscription_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'registered',
      'trial_started',
      'trial_converted',
      'activated',
      'upgraded',
      'downgraded',
      'renewed',
      'renewal_failed',
      'canceled',
      'suspended',
      'reactivated'
    )
  ),
  previous_plan public.plan_tier,
  new_plan public.plan_tier NOT NULL DEFAULT 'starter',
  mrr_cents INTEGER NOT NULL DEFAULT 0 CHECK (mrr_cents >= 0),
  mrr_delta_cents INTEGER NOT NULL DEFAULT 0,
  cancellation_reason TEXT,
  acquisition_channel TEXT NOT NULL DEFAULT 'Direct Visitor',
  campaign_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sub_events_created_at ON public.subscription_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_events_type_created ON public.subscription_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_events_profile ON public.subscription_events(profile_id);

-- 3r. Marketing Channel Spend & Campaigns (OWNER-only CAC & ROI ledger)
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (char_length(channel) BETWEEN 1 AND 80),
  campaign_name TEXT NOT NULL CHECK (char_length(campaign_name) BETWEEN 1 AND 120),
  spend_cents INTEGER NOT NULL DEFAULT 0 CHECK (spend_cents >= 0),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_campaign_dates CHECK (period_end >= period_start)
);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_dates ON public.marketing_campaigns(period_start, period_end);

-- 4. Security Helper Functions & Triggers

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_admin_assignments_updated_at ON public.admin_assignments;
CREATE TRIGGER trg_admin_assignments_updated_at
  BEFORE UPDATE ON public.admin_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON public.workspaces;
CREATE TRIGGER trg_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.optimization_tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.optimization_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_public_site_settings_updated_at ON public.public_site_settings;
CREATE TRIGGER trg_public_site_settings_updated_at
  BEFORE UPDATE ON public.public_site_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_private_platform_settings_updated_at ON public.private_platform_settings;
CREATE TRIGGER trg_private_platform_settings_updated_at
  BEFORE UPDATE ON public.private_platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- NEVER check current_user here: inside SECURITY DEFINER functions (owned by postgres),
-- current_user becomes 'postgres' and would mistake ordinary users for privileged roles.
-- session_user remains the connection role ('authenticator' for API traffic) and request.jwt.claims
-- holds the verified JWT role.
CREATE OR REPLACE FUNCTION public.is_service_role()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->>'role',
    ''
  ) = 'service_role'
  OR (
    NULLIF(current_setting('request.jwt.claims', true), '') IS NULL
    AND session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin')
  );
$$;

-- Enforce verified Email OTP (or legacy aal2) for OWNER whenever require_owner_mfa is enabled;
-- toggling require_owner_mfa = FALSE cleanly disables secondary verification.
CREATE OR REPLACE FUNCTION public.owner_mfa_satisfied()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id = auth.uid()
        AND u.email_confirmed_at IS NOT NULL
    )
    AND (
      COALESCE((SELECT s.require_owner_mfa FROM public.private_platform_settings s WHERE s.id = 1), TRUE) = FALSE
      OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb
      OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->'amr', '[]'::jsonb) @> '["otp"]'::jsonb
      OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->'amr', '[]'::jsonb) @> '[{"method": "magiclink"}]'::jsonb
      OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->'amr', '[]'::jsonb) @> '["magiclink"]'::jsonb
      OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->>'aal', 'aal1') = 'aal2'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'OWNER'
        AND p.is_owner = TRUE
        AND p.status = 'active'
    )
    AND public.owner_mfa_satisfied();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.uid() IS NOT NULL
    AND (
      public.is_owner()
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role = 'ADMIN'
          AND p.is_owner = FALSE
          AND p.status = 'active'
      )
    );
$$;

-- Trigger: Protect profile roles, ownership immutability, and prevent self-promotion or OWNER removal
CREATE OR REPLACE FUNCTION public.protect_profile_security_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'OWNER' OR OLD.is_owner = TRUE THEN
      RAISE EXCEPTION 'Platform OWNER account cannot be deleted.';
    END IF;
    IF NOT (public.is_owner() OR public.is_service_role()) THEN
      RAISE EXCEPTION 'Only the platform OWNER may delete user accounts.';
    END IF;
    RETURN OLD;
  END IF;

  -- TG_OP = 'UPDATE'
  IF NOT public.is_service_role() THEN
    -- Block non-service callers from altering account email directly in profiles
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Profile email is managed strictly by Supabase Auth.';
    END IF;

    -- Nobody (not even ADMIN) may touch OWNER record except OWNER themselves (and never demote OWNER)
    IF OLD.role = 'OWNER' OR OLD.is_owner = TRUE THEN
      IF NOT public.is_owner() THEN
        RAISE EXCEPTION 'Administrators cannot modify the platform OWNER account.';
      END IF;
      IF NEW.role <> 'OWNER' OR NEW.is_owner <> TRUE OR NEW.status <> 'active' THEN
        RAISE EXCEPTION 'Platform OWNER role and active status are immutable.';
      END IF;
    END IF;

    -- Non-OWNER callers cannot change role, is_owner, status, or mfa_enforced
    IF NOT public.is_owner() THEN
      IF NEW.role IS DISTINCT FROM OLD.role
         OR NEW.is_owner IS DISTINCT FROM OLD.is_owner
         OR NEW.mfa_enforced IS DISTINCT FROM OLD.mfa_enforced THEN
        RAISE EXCEPTION 'Only the platform OWNER can assign or revoke role and MFA privileges.';
      END IF;
      IF NOT public.is_admin() AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Customers cannot change their own account status.';
      END IF;
      IF OLD.role = 'ADMIN' AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Only the platform OWNER can suspend or change administrator status.';
      END IF;
    ELSE
      -- Even OWNER cannot mint a second OWNER through normal updates
      IF OLD.role <> 'OWNER' AND (NEW.role = 'OWNER' OR NEW.is_owner = TRUE) THEN
        RAISE EXCEPTION 'Ownership cannot be duplicated or reassigned via profile update.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_security ON public.profiles;
CREATE TRIGGER trg_protect_profile_security
  BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_security_columns();

-- Trigger: Lock workspace billing, subscription plan, and usage limits from customer tampering
CREATE OR REPLACE FUNCTION public.protect_workspace_billing_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_internal_signup BOOLEAN := (current_setting('aeobeacon.internal_signup', true) = '1');
BEGIN
  IF public.is_service_role() OR public.is_owner() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Any customer self-created or internal-signup workspace is strictly forced to Starter defaults
    IF v_internal_signup AND NEW.owner_id IS NOT NULL THEN
      NEW.plan := 'starter';
      NEW.status := 'active';
      NEW.prompts_per_week_limit := 5;
      NEW.audit_pages_limit := 15;
      NEW.llms_count := 2;
      NEW.audit_runs_used_month := 0;
      NEW.billing_permissions := '{}'::jsonb;
      RETURN NEW;
    END IF;

    NEW.owner_id := auth.uid();
    NEW.plan := 'starter';
    NEW.status := 'active';
    NEW.prompts_per_week_limit := 5;
    NEW.audit_pages_limit := 15;
    NEW.llms_count := 2;
    NEW.audit_runs_used_month := 0;
    NEW.billing_permissions := '{}'::jsonb;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE': block changes to protected subscription, limit, status, and owner fields
  IF NOT public.is_admin() THEN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.prompts_per_week_limit IS DISTINCT FROM OLD.prompts_per_week_limit
       OR NEW.audit_pages_limit IS DISTINCT FROM OLD.audit_pages_limit
       OR NEW.llms_count IS DISTINCT FROM OLD.llms_count
       OR NEW.audit_runs_used_month IS DISTINCT FROM OLD.audit_runs_used_month
       OR NEW.billing_permissions IS DISTINCT FROM OLD.billing_permissions THEN
      RAISE EXCEPTION 'Subscription plan, status, billing permissions, and usage limits are server-managed.';
    END IF;
  ELSE
    -- Regular ADMIN cannot alter OWNER workspace or change subscription/billing settings
    IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.owner_id AND p.role = 'OWNER') THEN
      RAISE EXCEPTION 'Administrators cannot alter the platform OWNER workspace.';
    END IF;
    IF NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.prompts_per_week_limit IS DISTINCT FROM OLD.prompts_per_week_limit
       OR NEW.audit_pages_limit IS DISTINCT FROM OLD.audit_pages_limit
       OR NEW.llms_count IS DISTINCT FROM OLD.llms_count
       OR NEW.billing_permissions IS DISTINCT FROM OLD.billing_permissions THEN
      RAISE EXCEPTION 'Only the platform OWNER or billing backend can change plans and usage limits.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_workspace_billing ON public.workspaces;
CREATE TRIGGER trg_protect_workspace_billing
  BEFORE INSERT OR UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.protect_workspace_billing_columns();

-- Trigger: Enforce tracked prompt allowance per workspace
CREATE OR REPLACE FUNCTION public.enforce_prompt_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER;
  v_status public.account_status;
  v_count INTEGER;
BEGIN
  SELECT prompts_per_week_limit, status
    INTO v_limit, v_status
    FROM public.workspaces
   WHERE id = NEW.workspace_id;

  IF v_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Workspace is suspended.';
  END IF;

  SELECT COUNT(*) INTO v_count
    FROM public.tracked_prompts
   WHERE workspace_id = NEW.workspace_id AND is_active = TRUE;

  IF v_count >= COALESCE(v_limit, 5) THEN
    RAISE EXCEPTION 'Tracked prompt limit reached for your current plan (% prompts/week).', v_limit;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_prompt_quota ON public.tracked_prompts;
CREATE TRIGGER trg_enforce_prompt_quota
  BEFORE INSERT ON public.tracked_prompts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_prompt_quota();

-- Safe OWNER-only RPC to appoint or demote administrators cleanly
CREATE OR REPLACE FUNCTION public.owner_set_user_role(
  target_profile_id UUID,
  new_role public.account_role
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_email TEXT;
  v_target_role public.account_role;
  v_actor_email TEXT;
BEGIN
  IF NOT (public.is_owner() OR public.is_service_role()) THEN
    RAISE EXCEPTION 'Only the platform OWNER can appoint or remove administrators.';
  END IF;

  IF new_role = 'OWNER' THEN
    RAISE EXCEPTION 'Cannot appoint another OWNER account.';
  END IF;

  SELECT email, role INTO v_target_email, v_target_role
    FROM public.profiles
   WHERE id = target_profile_id;

  IF v_target_email IS NULL THEN
    RAISE EXCEPTION 'Target user profile not found.';
  END IF;

  IF v_target_role = 'OWNER' THEN
    RAISE EXCEPTION 'Cannot demote or modify the platform OWNER.';
  END IF;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();

  UPDATE public.profiles
     SET role = new_role, is_owner = FALSE
   WHERE id = target_profile_id;

  IF new_role = 'ADMIN' THEN
    INSERT INTO public.admin_assignments (profile_id, assigned_role, appointed_by, is_active)
    VALUES (target_profile_id, 'ADMIN', auth.uid(), TRUE)
    ON CONFLICT (profile_id) DO UPDATE
      SET assigned_role = 'ADMIN', appointed_by = auth.uid(), is_active = TRUE;
  ELSE
    DELETE FROM public.admin_assignments WHERE profile_id = target_profile_id;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_id, actor_email, actor_role, action, target)
  VALUES (
    auth.uid(),
    COALESCE(v_actor_email, 'OWNER'),
    'OWNER',
    CASE WHEN new_role = 'ADMIN' THEN 'Appointed administrator' ELSE 'Removed administrator privileges' END,
    v_target_email
  );
END;
$$;

-- Restrict direct RPC execution and lock down SECURITY DEFINER trigger functions
REVOKE ALL ON FUNCTION public.protect_profile_security_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_workspace_billing_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_prompt_quota() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_mfa_satisfied() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_mfa_satisfied() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.owner_set_user_role(UUID, public.account_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_set_user_role(UUID, public.account_role) TO authenticated, service_role;

-- Authenticated per-user telemetry recording & session attribution
CREATE OR REPLACE FUNCTION public.record_user_event(
  p_event_name TEXT,
  p_section TEXT DEFAULT 'general',
  p_label TEXT DEFAULT '',
  p_metadata JSONB DEFAULT '{}'::jsonb,
  p_session_id TEXT DEFAULT NULL,
  p_utm_source TEXT DEFAULT NULL,
  p_utm_medium TEXT DEFAULT NULL,
  p_utm_campaign TEXT DEFAULT NULL,
  p_referrer_domain TEXT DEFAULT NULL,
  p_landing_path TEXT DEFAULT '/'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_event TEXT;
  v_section TEXT;
  v_label TEXT;
  v_path TEXT;
  v_session TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
    RETURN;
  END IF;
  v_event := LEFT(COALESCE(NULLIF(regexp_replace(TRIM(p_event_name), '[<>\u0000-\u001F\u007F]', '', 'g'), ''), 'interaction'), 64);
  v_section := LEFT(COALESCE(NULLIF(regexp_replace(TRIM(p_section), '[<>\u0000-\u001F\u007F]', '', 'g'), ''), 'general'), 80);
  v_label := LEFT(COALESCE(regexp_replace(TRIM(p_label), '[<>\u0000-\u001F\u007F]', '', 'g'), ''), 120);
  v_path := LEFT(COALESCE(NULLIF(regexp_replace(TRIM(p_landing_path), '[<>\u0000-\u001F\u007F]', '', 'g'), ''), '/'), 160);
  v_session := NULLIF(LEFT(regexp_replace(TRIM(COALESCE(p_session_id, '')), '[^a-zA-Z0-9_-]', '', 'g'), 64), '');

  INSERT INTO public.analytics_events (
    user_id, session_id, event_name, section, label, metadata,
    utm_source, utm_medium, utm_campaign, referrer_domain, landing_path
  ) VALUES (
    v_uid, v_session, v_event, v_section, v_label, COALESCE(p_metadata, '{}'::jsonb),
    NULLIF(LEFT(TRIM(COALESCE(p_utm_source, '')), 80), ''),
    NULLIF(LEFT(TRIM(COALESCE(p_utm_medium, '')), 80), ''),
    NULLIF(LEFT(TRIM(COALESCE(p_utm_campaign, '')), 80), ''),
    NULLIF(LEFT(TRIM(COALESCE(p_referrer_domain, '')), 120), ''),
    v_path
  );

  UPDATE public.profiles SET last_active_at = NOW() WHERE id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.link_session_events_to_user(p_session_id TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session TEXT;
  v_updated INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN RETURN 0; END IF;
  v_session := NULLIF(LEFT(regexp_replace(TRIM(COALESCE(p_session_id, '')), '[^a-zA-Z0-9_-]', '', 'g'), 64), '');
  IF v_session IS NULL THEN RETURN 0; END IF;

  UPDATE public.analytics_events
     SET user_id = v_uid
   WHERE user_id IS NULL AND session_id = v_session AND created_at > NOW() - INTERVAL '4 hours';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  UPDATE public.profiles SET last_active_at = NOW() WHERE id = v_uid;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_event(TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_user_event(TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.link_session_events_to_user(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_session_events_to_user(TEXT) TO authenticated, service_role;

-- Automatically create CUSTOMER profile, customer billing row, and Starter workspace on signup
-- Note: NEVER auto-promotes to admin/owner from public site settings; only if NO OWNER exists yet
-- and an explicit migration/owner bootstrap is configured.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_email TEXT;
  v_company TEXT;
  v_domain TEXT;
  v_full_name TEXT;
  v_acq_source TEXT;
  v_acq_campaign TEXT;
  v_workspace_id UUID;
BEGIN
  PERFORM set_config('aeobeacon.internal_signup', '1', true);

  v_email := COALESCE(NULLIF(LOWER(TRIM(NEW.email)), ''), NEW.id::text || '@users.local');
  v_full_name := COALESCE(
    NULLIF(TRIM(v_meta->>'full_name'), ''),
    NULLIF(TRIM(v_meta->>'name'), ''),
    NULLIF(split_part(v_email, '@', 1), ''),
    'Member'
  );
  v_company := COALESCE(NULLIF(TRIM(v_meta->>'company'), ''), v_full_name);
  v_domain := LOWER(COALESCE(
    NULLIF(TRIM(v_meta->>'domain'), ''),
    NULLIF(TRIM(v_meta->>'website_domain'), ''),
    NULLIF(split_part(v_email, '@', 2), ''),
    'pending-setup.com'
  ));
  v_acq_source := COALESCE(NULLIF(TRIM(v_meta->>'acquisition_source'), ''), 'Direct Visitor');
  v_acq_campaign := NULLIF(TRIM(v_meta->>'acquisition_campaign'), '');

  INSERT INTO public.profiles (
    id, email, full_name, company, role, is_owner, status,
    acquisition_source, acquisition_campaign
  ) VALUES (
    NEW.id, v_email, v_full_name, v_company, 'CUSTOMER', FALSE, 'active',
    v_acq_source, v_acq_campaign
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customers (
    profile_id, billing_email, account_status, subscription_plan, subscription_status,
    monthly_price_cents, prompts_per_week_limit, audit_pages_limit, llms_count
  ) VALUES (
    NEW.id, v_email, 'active', 'starter', 'active', 0, 5, 15, 2
  )
  ON CONFLICT (profile_id) DO NOTHING;

  SELECT w.id INTO v_workspace_id
    FROM public.workspaces w
   WHERE w.owner_id = NEW.id
   ORDER BY w.created_at ASC
   LIMIT 1;

  IF v_workspace_id IS NULL THEN
    INSERT INTO public.workspaces (
      owner_id, company, domain, plan, status,
      prompts_per_week_limit, audit_pages_limit, llms_count
    ) VALUES (
      NEW.id, v_company, v_domain, 'starter', 'active', 5, 15, 2
    )
    RETURNING id INTO v_workspace_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.subscription_events se
     WHERE se.profile_id = NEW.id AND se.event_type = 'registered'
  ) THEN
    INSERT INTO public.subscription_events (
      profile_id, workspace_id, event_type, new_plan, mrr_cents, mrr_delta_cents,
      acquisition_channel, campaign_name
    ) VALUES (
      NEW.id, v_workspace_id, 'registered', 'starter', 0, 0,
      v_acq_source, v_acq_campaign
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 5. Enable Row Level Security (RLS) on Every Table

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracked_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_visibility_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_benchmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.citation_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.optimization_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revoked_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;

-- Profiles RLS
DROP POLICY IF EXISTS "Profiles read own or admin" ON public.profiles;
CREATE POLICY "Profiles read own or admin"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Profiles update own safe fields or owner all" ON public.profiles;
CREATE POLICY "Profiles update own safe fields or owner all"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id OR public.is_owner())
  WITH CHECK (auth.uid() = id OR public.is_owner());

DROP POLICY IF EXISTS "Only owner deletes non-owner profiles" ON public.profiles;
CREATE POLICY "Only owner deletes non-owner profiles"
  ON public.profiles FOR DELETE
  USING (public.is_owner() AND role <> 'OWNER');

-- Customers Billing RLS (Customers read own only; OWNER manages subscriptions/limits)
DROP POLICY IF EXISTS "Customer reads own billing or admin reads" ON public.customers;
CREATE POLICY "Customer reads own billing or admin reads"
  ON public.customers FOR SELECT
  USING (profile_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Only owner manages customer subscriptions" ON public.customers;
CREATE POLICY "Only owner manages customer subscriptions"
  ON public.customers FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- Admin Assignments RLS (Only OWNER appoints/modifies/removes admins)
DROP POLICY IF EXISTS "Admins and owner view assignments" ON public.admin_assignments;
CREATE POLICY "Admins and owner view assignments"
  ON public.admin_assignments FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only owner appoints or removes admins" ON public.admin_assignments;
CREATE POLICY "Only owner appoints or removes admins"
  ON public.admin_assignments FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner() AND assigned_role = 'ADMIN');

-- Workspaces RLS (Cross-customer isolated)
DROP POLICY IF EXISTS "Workspace select own or admin" ON public.workspaces;
CREATE POLICY "Workspace select own or admin"
  ON public.workspaces FOR SELECT
  USING (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Workspace insert own or owner" ON public.workspaces;
CREATE POLICY "Workspace insert own or owner"
  ON public.workspaces FOR INSERT
  WITH CHECK (owner_id = auth.uid() OR public.is_owner());

DROP POLICY IF EXISTS "Workspace update own safe fields or owner" ON public.workspaces;
CREATE POLICY "Workspace update own safe fields or owner"
  ON public.workspaces FOR UPDATE
  USING (owner_id = auth.uid() OR public.is_owner())
  WITH CHECK (owner_id = auth.uid() OR public.is_owner());

DROP POLICY IF EXISTS "Workspace delete own or owner" ON public.workspaces;
CREATE POLICY "Workspace delete own or owner"
  ON public.workspaces FOR DELETE
  USING (owner_id = auth.uid() OR public.is_owner());

-- Workspace-Scoped Tables (Strict cross-customer isolation)
DROP POLICY IF EXISTS "Workspace owner or admin manages prompts" ON public.tracked_prompts;
CREATE POLICY "Workspace owner or admin manages prompts"
  ON public.tracked_prompts FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid() AND w.status = 'active')
  )
  WITH CHECK (
    public.is_owner()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid() AND w.status = 'active')
  );

DROP POLICY IF EXISTS "Workspace owner reads snapshots or admin manages" ON public.ai_visibility_snapshots;
CREATE POLICY "Workspace owner reads snapshots or admin manages"
  ON public.ai_visibility_snapshots FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Only owner or backend writes snapshots" ON public.ai_visibility_snapshots;
CREATE POLICY "Only owner or backend writes snapshots"
  ON public.ai_visibility_snapshots FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS "Workspace owner reads competitors or admin manages" ON public.competitor_benchmarks;
CREATE POLICY "Workspace owner reads competitors or admin manages"
  ON public.competitor_benchmarks FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Only owner or backend writes competitors" ON public.competitor_benchmarks;
CREATE POLICY "Only owner or backend writes competitors"
  ON public.competitor_benchmarks FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS "Workspace owner reads citations or admin manages" ON public.citation_sources;
CREATE POLICY "Workspace owner reads citations or admin manages"
  ON public.citation_sources FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Only owner or backend writes citations" ON public.citation_sources;
CREATE POLICY "Only owner or backend writes citations"
  ON public.citation_sources FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS "Workspace owner reads audit findings" ON public.audit_findings;
CREATE POLICY "Workspace owner reads audit findings"
  ON public.audit_findings FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Only owner or backend writes audit findings" ON public.audit_findings;
CREATE POLICY "Only owner or backend writes audit findings"
  ON public.audit_findings FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS "Workspace owner or admin manages tasks" ON public.optimization_tasks;
CREATE POLICY "Workspace owner or admin manages tasks"
  ON public.optimization_tasks FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid() AND w.status = 'active')
  )
  WITH CHECK (
    public.is_owner()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid() AND w.status = 'active')
  );

-- Leads & Analytics (Ingested exclusively through rate-limited public-ingest Edge Function via service_role;
-- Admin/Owner read-only SELECT; Owner-only DELETE)
DROP POLICY IF EXISTS "Public can submit bounded leads" ON public.leads;
DROP POLICY IF EXISTS "Only admins read leads" ON public.leads;
CREATE POLICY "Only admins read leads"
  ON public.leads FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only owner deletes leads" ON public.leads;
CREATE POLICY "Only owner deletes leads"
  ON public.leads FOR DELETE
  USING (public.is_owner());

DROP POLICY IF EXISTS "Public can record bounded analytics" ON public.analytics_events;
DROP POLICY IF EXISTS "Only admins read analytics" ON public.analytics_events;
CREATE POLICY "Only admins read analytics"
  ON public.analytics_events FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only owner deletes analytics" ON public.analytics_events;
CREATE POLICY "Only owner deletes analytics"
  ON public.analytics_events FOR DELETE
  USING (public.is_owner());

REVOKE INSERT, UPDATE, DELETE ON public.leads FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.analytics_events FROM anon, authenticated;

-- Public Site Settings (Non-sensitive UI banner & public pricing only)
DROP POLICY IF EXISTS "Public reads non-sensitive site settings" ON public.public_site_settings;
CREATE POLICY "Public reads non-sensitive site settings"
  ON public.public_site_settings FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "Only owner updates public site settings" ON public.public_site_settings;
CREATE POLICY "Only owner updates public site settings"
  ON public.public_site_settings FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- Private Platform Settings (Strictly OWNER only)
DROP POLICY IF EXISTS "Only owner accesses private platform settings" ON public.private_platform_settings;
CREATE POLICY "Only owner accesses private platform settings"
  ON public.private_platform_settings FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- Immutable Admin Audit Logs (Append-only; no UPDATE or DELETE by anyone except DB owner)
DROP POLICY IF EXISTS "Admins read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins read audit logs"
  ON public.admin_audit_logs FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins insert audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins insert audit logs"
  ON public.admin_audit_logs FOR INSERT
  WITH CHECK (public.is_admin());

-- Revoked sessions table (Service role / OWNER only)
DROP POLICY IF EXISTS "Only owner manages revoked sessions" ON public.revoked_sessions;
CREATE POLICY "Only owner manages revoked sessions"
  ON public.revoked_sessions FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- Business Intelligence Tables (Strictly OWNER only — blocked from CUSTOMER and ADMIN)
DROP POLICY IF EXISTS "Only owner reads or writes subscription events" ON public.subscription_events;
CREATE POLICY "Only owner reads or writes subscription events"
  ON public.subscription_events FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS "Only owner manages marketing campaigns" ON public.marketing_campaigns;
CREATE POLICY "Only owner manages marketing campaigns"
  ON public.marketing_campaigns FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

REVOKE ALL ON public.subscription_events FROM anon, authenticated;
REVOKE ALL ON public.marketing_campaigns FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_events TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.marketing_campaigns TO authenticated, service_role;

-- Explicit table privileges required by PostgreSQL prior to RLS policy evaluation
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.public_site_settings TO anon, authenticated, service_role;
GRANT SELECT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers, public.admin_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces, public.tracked_prompts, public.optimization_tasks TO authenticated;
GRANT SELECT ON public.ai_visibility_snapshots, public.competitor_benchmarks, public.citation_sources, public.audit_findings TO authenticated;
GRANT SELECT, DELETE ON public.leads, public.analytics_events TO authenticated;
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- 6. Storage Bucket for Exported Workspace Reports (Private per-user folder isolation)
INSERT INTO storage.buckets (id, name, public)
VALUES ('workspace-reports', 'workspace-reports', FALSE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Owners read own reports or admin reads all" ON storage.objects;
CREATE POLICY "Owners read own reports or admin reads all"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'workspace-reports'
    AND (auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin())
  );

DROP POLICY IF EXISTS "Owners upload own reports" ON storage.objects;
CREATE POLICY "Owners upload own reports"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'workspace-reports'
    AND (auth.uid()::text = (storage.foldername(name))[1] OR public.is_owner())
  );

DROP POLICY IF EXISTS "Owners delete own reports" ON storage.objects;
CREATE POLICY "Owners delete own reports"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'workspace-reports'
    AND (auth.uid()::text = (storage.foldername(name))[1] OR public.is_owner())
  );

-- 7. Realtime Publication for Authorized Admin Updates
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.leads;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.analytics_events;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.public_site_settings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.optimization_tasks;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
