-- ============================================================================
-- AEOBeacon Migration 0006: Owner Email OTP / Magic Link Verification & Clean MFA Toggle
-- Replaces mandatory TOTP Authenticator QR (aal2) enforcement with Email
-- verification (Magic Link or 6-digit Email OTP via supabase.auth.signInWithOtp)
-- and makes toggling require_owner_mfa = FALSE cleanly allow Owner access.
-- Safe to paste and run directly in Supabase SQL Editor.
-- ============================================================================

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

REVOKE ALL ON FUNCTION public.owner_mfa_satisfied() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_mfa_satisfied() TO authenticated;
