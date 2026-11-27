-- ============================================================================
-- AEOBeacon Exclusive Platform Owner Setup Migration (Standalone Idempotent)
-- Paste and run in Supabase Dashboard -> SQL Editor -> New Query
-- Allows the first signed-in user (when zero OWNER accounts exist) to claim
-- exclusive Platform OWNER access atomically, permanently locking out others.
-- ============================================================================

-- 1. Allow transaction-local initial owner claim inside protect_profile_security_columns()
--    ONLY when auth.uid() matches the updated row and ZERO other OWNER rows exist.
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

  -- Transaction-local initial owner claim path (callable only via public.claim_initial_owner())
  IF TG_OP = 'UPDATE'
     AND current_setting('aeobeacon.owner_claim', true) = '1'
     AND auth.uid() IS NOT NULL
     AND NEW.id = auth.uid()
     AND OLD.id = auth.uid()
     AND NEW.email IS NOT DISTINCT FROM OLD.email
     AND NEW.role = 'OWNER'
     AND NEW.is_owner = TRUE
     AND NEW.status = 'active'
     AND NOT EXISTS (
       SELECT 1 FROM public.profiles p
       WHERE (p.role = 'OWNER' OR p.is_owner = TRUE)
         AND p.id <> auth.uid()
     )
  THEN
    RETURN NEW;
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

-- 2. Non-leaking status check for the currently signed-in user
CREATE OR REPLACE FUNCTION public.get_owner_setup_status()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_has_owner BOOLEAN := FALSE;
  v_is_current_owner BOOLEAN := FALSE;
  v_email TEXT := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'hasOwner', TRUE,
      'isCurrentUserOwner', FALSE,
      'canClaim', FALSE
    );
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.role = 'OWNER' OR p.is_owner = TRUE
  ) INTO v_has_owner;

  SELECT (p.role = 'OWNER' AND p.is_owner = TRUE), p.email
    INTO v_is_current_owner, v_email
    FROM public.profiles p
   WHERE p.id = v_uid;

  IF v_email IS NULL THEN
    SELECT LOWER(TRIM(u.email))
      INTO v_email
      FROM auth.users u
     WHERE u.id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'hasOwner', COALESCE(v_has_owner, FALSE),
    'isCurrentUserOwner', COALESCE(v_is_current_owner, FALSE),
    'canClaim', (NOT COALESCE(v_has_owner, FALSE)) AND (v_uid IS NOT NULL) AND (v_email IS NOT NULL),
    'email', v_email
  );
END;
$$;

-- 3. Atomic, single-shot exclusive Platform OWNER claim RPC
CREATE OR REPLACE FUNCTION public.claim_initial_owner()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_full_name TEXT;
  v_company TEXT;
  v_status public.account_status;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to claim platform ownership.';
  END IF;

  -- Serialize concurrent claim attempts so at most one user can ever win
  PERFORM pg_advisory_xact_lock(hashtext('aeobeacon_initial_owner_claim'));

  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.role = 'OWNER' OR p.is_owner = TRUE
  ) OR EXISTS (
    SELECT 1 FROM public.admin_assignments a
    WHERE a.assigned_role = 'OWNER'
  ) THEN
    RAISE EXCEPTION 'Platform OWNER has already been claimed. Only one exclusive OWNER can exist.';
  END IF;

  SELECT p.email, p.full_name, p.company, p.status
    INTO v_email, v_full_name, v_company, v_status
    FROM public.profiles p
   WHERE p.id = v_uid;

  -- Safety backfill if the auth user predated profile provisioning
  IF v_email IS NULL THEN
    SELECT
      COALESCE(NULLIF(LOWER(TRIM(u.email)), ''), u.id::text || '@users.local'),
      COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''), NULLIF(TRIM(u.raw_user_meta_data->>'name'), ''), 'Platform Owner')
      INTO v_email, v_full_name
      FROM auth.users u
     WHERE u.id = v_uid;

    IF v_email IS NULL THEN
      RAISE EXCEPTION 'Authenticated user record was not found.';
    END IF;

    v_company := COALESCE(v_full_name, 'AEOBeacon');
    INSERT INTO public.profiles (
      id, email, full_name, company, role, is_owner, status, mfa_enforced
    ) VALUES (
      v_uid, v_email, v_full_name, v_company, 'OWNER', TRUE, 'active', TRUE
    );
  ELSE
    IF v_status IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Suspended accounts cannot claim platform ownership.';
    END IF;

    PERFORM set_config('aeobeacon.owner_claim', '1', true);
    UPDATE public.profiles
       SET role = 'OWNER',
           is_owner = TRUE,
           mfa_enforced = TRUE,
           status = 'active'
     WHERE id = v_uid;
    PERFORM set_config('aeobeacon.owner_claim', '0', true);
  END IF;

  INSERT INTO public.admin_assignments (profile_id, assigned_role, appointed_by, is_active, notes)
  VALUES (v_uid, 'OWNER', v_uid, TRUE, 'Exclusive initial platform OWNER claimed via Owner Setup')
  ON CONFLICT (profile_id) DO UPDATE
    SET assigned_role = 'OWNER',
        appointed_by = v_uid,
        is_active = TRUE,
        notes = 'Exclusive initial platform OWNER claimed via Owner Setup';

  UPDATE public.private_platform_settings
     SET owner_profile_id = v_uid
   WHERE id = 1;

  INSERT INTO public.admin_audit_logs (actor_id, actor_email, actor_role, action, target)
  VALUES (
    v_uid,
    v_email,
    'OWNER',
    'Claimed exclusive platform OWNER access via setup',
    v_email
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'email', v_email,
    'role', 'OWNER'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_security_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_owner_setup_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_setup_status() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.claim_initial_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_initial_owner() TO authenticated, service_role;
