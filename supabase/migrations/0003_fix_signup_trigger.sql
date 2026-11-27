-- ============================================================================
-- AEOBeacon Sign-Up Trigger Fix (Standalone Idempotent Patch)
-- Paste and run in Supabase Dashboard -> SQL Editor -> New Query
-- Fixes "Database error saving new user" during Auth signUp / Google OAuth when
-- website_domain and plan are omitted and Auth runs as supabase_auth_admin.
-- ============================================================================

-- 1. Recognize Supabase Auth internal role (supabase_auth_admin) ONLY when no JWT
--    claims exist (server/GoTrue internal trigger traffic), never from API JWTs.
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

-- 2. Allow internal signup trigger inserts while still forcing Starter limits
--    and keeping all customer self-updates / billing columns locked.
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
    -- Customer self-created or internal-signup workspaces are always forced to Starter defaults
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

-- 3. Harden handle_new_user() for frictionless email & OAuth signups where
--    website_domain / domain and plan are omitted or empty.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_email TEXT;
  v_full_name TEXT;
  v_company TEXT;
  v_domain TEXT;
  v_acq_source TEXT;
  v_acq_campaign TEXT;
  v_workspace_id UUID;
BEGIN
  PERFORM set_config('aeobeacon.internal_signup', '1', true);

  v_email := COALESCE(
    NULLIF(LOWER(TRIM(NEW.email)), ''),
    NEW.id::text || '@users.local'
  );

  v_full_name := COALESCE(
    NULLIF(TRIM(v_meta->>'full_name'), ''),
    NULLIF(TRIM(v_meta->>'name'), ''),
    NULLIF(split_part(v_email, '@', 1), ''),
    'Member'
  );

  v_company := COALESCE(
    NULLIF(TRIM(v_meta->>'company'), ''),
    v_full_name
  );

  v_domain := LOWER(COALESCE(
    NULLIF(TRIM(v_meta->>'domain'), ''),
    NULLIF(TRIM(v_meta->>'website_domain'), ''),
    NULLIF(split_part(v_email, '@', 2), ''),
    'pending-setup.com'
  ));

  v_acq_source := COALESCE(
    NULLIF(TRIM(v_meta->>'acquisition_source'), ''),
    'Direct Visitor'
  );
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

GRANT USAGE ON SCHEMA public TO postgres, supabase_auth_admin, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
