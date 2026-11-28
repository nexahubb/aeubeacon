-- ============================================================================
-- AEOBeacon Migration 0008: Remove Owner Verification / MFA Lock
-- Ensures every authenticated platform OWNER email sign-in enters the
-- Admin Governance Console directly without OTP, Magic Link, or TOTP gates.
-- Safe to paste and run directly in Supabase SQL Editor.
-- ============================================================================

ALTER TABLE public.private_platform_settings
  ALTER COLUMN require_owner_mfa SET DEFAULT FALSE;

INSERT INTO public.private_platform_settings (id, require_owner_mfa, maintenance_mode)
VALUES (1, FALSE, FALSE)
ON CONFLICT (id) DO UPDATE
SET require_owner_mfa = FALSE;

UPDATE public.profiles
SET mfa_enforced = FALSE
WHERE role = 'OWNER' OR is_owner = TRUE;

CREATE OR REPLACE FUNCTION public.owner_mfa_satisfied()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.uid() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.owner_mfa_satisfied() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_mfa_satisfied() TO authenticated, service_role;
