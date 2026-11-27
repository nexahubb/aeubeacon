-- ============================================================================
-- AEOBeacon Owner Lockout + Per-User Individual Telemetry & Stats Preview
-- Paste and run in Supabase Dashboard -> SQL Editor -> New Query
-- 1. Permanently closes initial OWNER claim loops (only OWNER can ever appoint/remove ADMIN).
-- 2. Adds user_id + session_id tracking on analytics_events for per-user click & conversion stats.
-- 3. Adds OWNER/ADMIN RPCs to preview individual user telemetry while keeping general site overview.
-- ============================================================================

-- 1. Permanently close initial owner self-claim paths inside protect_profile_security_columns()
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

-- Permanently disable initial owner claim RPC & revoke from public/authenticated users
CREATE OR REPLACE FUNCTION public.claim_initial_owner()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  RAISE EXCEPTION 'Initial platform OWNER setup is permanently closed.';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_initial_owner() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_owner_setup_status() FROM PUBLIC, anon, authenticated;

-- 2. Extend analytics_events with verified user_id + anonymous pre-signup session_id
ALTER TABLE public.analytics_events
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS session_id TEXT;

CREATE INDEX IF NOT EXISTS idx_analytics_user_created
  ON public.analytics_events(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_session_created
  ON public.analytics_events(session_id, created_at DESC);

-- 3. Authenticated per-user event ingestion (user_id strictly derived from auth.uid())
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
    user_id,
    session_id,
    event_name,
    section,
    label,
    metadata,
    utm_source,
    utm_medium,
    utm_campaign,
    referrer_domain,
    landing_path
  ) VALUES (
    v_uid,
    v_session,
    v_event,
    v_section,
    v_label,
    COALESCE(p_metadata, '{}'::jsonb),
    NULLIF(LEFT(TRIM(COALESCE(p_utm_source, '')), 80), ''),
    NULLIF(LEFT(TRIM(COALESCE(p_utm_medium, '')), 80), ''),
    NULLIF(LEFT(TRIM(COALESCE(p_utm_campaign, '')), 80), ''),
    NULLIF(LEFT(TRIM(COALESCE(p_referrer_domain, '')), 120), ''),
    v_path
  );

  UPDATE public.profiles
     SET last_active_at = NOW()
   WHERE id = v_uid;
END;
$$;

-- Link recent pre-login anonymous browser clicks to the newly signed-in user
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
  IF v_uid IS NULL THEN
    RETURN 0;
  END IF;

  v_session := NULLIF(LEFT(regexp_replace(TRIM(COALESCE(p_session_id, '')), '[^a-zA-Z0-9_-]', '', 'g'), 64), '');
  IF v_session IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.analytics_events
     SET user_id = v_uid
   WHERE user_id IS NULL
     AND session_id = v_session
     AND created_at > NOW() - INTERVAL '4 hours';

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  UPDATE public.profiles
     SET last_active_at = NOW()
   WHERE id = v_uid;

  RETURN v_updated;
END;
$$;

-- 4. OWNER/ADMIN per-user summary rollup for the Workspaces & Users table
CREATE OR REPLACE FUNCTION public.get_all_users_telemetry_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only OWNER or appointed ADMIN can access user telemetry.';
  END IF;

  WITH per_user AS (
    SELECT
      ae.user_id AS profile_id,
      COUNT(*) FILTER (WHERE ae.event_name <> 'web_vital') AS total_actions,
      COUNT(*) FILTER (WHERE ae.event_name = 'page_view') AS page_views,
      COUNT(*) FILTER (
        WHERE ae.event_name IN (
          'hero_cta_click',
          'section_conversion',
          'dashboard_tab_click',
          'platform_filter',
          'pricing_interaction',
          'interactive_demo_action'
        )
      ) AS cta_clicks,
      COUNT(*) FILTER (
        WHERE ae.event_name IN (
          'registration_complete',
          'free_audit_complete',
          'workspace_setup_saved',
          'live_audit_run',
          'report_export'
        )
      ) AS conversions_count,
      MAX(ae.created_at) AS last_event_at
    FROM public.analytics_events ae
    WHERE ae.user_id IS NOT NULL
    GROUP BY ae.user_id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'profileId', pu.profile_id,
        'totalActions', pu.total_actions,
        'pageViews', pu.page_views,
        'ctaClicks', pu.cta_clicks,
        'conversionsCount', pu.conversions_count,
        'conversionRatePct',
        CASE
          WHEN pu.page_views > 0 THEN LEAST(100.0, ROUND((pu.conversions_count::numeric / pu.page_views::numeric) * 100.0, 1))
          WHEN pu.total_actions > 0 THEN LEAST(100.0, ROUND((pu.conversions_count::numeric / pu.total_actions::numeric) * 100.0, 1))
          ELSE 0.0
        END,
        'lastEventAt', pu.last_event_at
      )
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM per_user pu;

  RETURN v_result;
END;
$$;

-- 5. OWNER/ADMIN detailed individual telemetry preview (accepts profileId or workspaceId)
CREATE OR REPLACE FUNCTION public.get_user_telemetry_preview(p_target_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_ws public.workspaces%ROWTYPE;
  v_resolved_profile_id UUID;
  v_caller_is_owner BOOLEAN := public.is_owner();
  v_total_actions INTEGER := 0;
  v_page_views INTEGER := 0;
  v_cta_clicks INTEGER := 0;
  v_video_plays INTEGER := 0;
  v_video_completions INTEGER := 0;
  v_sandbox_clicks INTEGER := 0;
  v_pricing_clicks INTEGER := 0;
  v_audits_started INTEGER := 0;
  v_audits_completed INTEGER := 0;
  v_live_scans INTEGER := 0;
  v_exports_count INTEGER := 0;
  v_signups_started INTEGER := 0;
  v_signups_completed INTEGER := 0;
  v_conversions INTEGER := 0;
  v_conv_pct NUMERIC := 0.0;
  v_avg_lcp NUMERIC := NULL;
  v_top_sections JSONB := '[]'::jsonb;
  v_top_targets JSONB := '[]'::jsonb;
  v_top_sources JSONB := '[]'::jsonb;
  v_recent_activity JSONB := '[]'::jsonb;
  v_leads JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only OWNER or appointed ADMIN can inspect user telemetry.';
  END IF;

  SELECT w.* INTO v_ws FROM public.workspaces w WHERE w.id = p_target_id LIMIT 1;
  IF v_ws.id IS NOT NULL THEN
    v_resolved_profile_id := v_ws.owner_id;
  ELSE
    v_resolved_profile_id := p_target_id;
  END IF;

  SELECT p.* INTO v_profile FROM public.profiles p WHERE p.id = v_resolved_profile_id LIMIT 1;
  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Target user account was not found.';
  END IF;

  IF v_ws.id IS NULL THEN
    SELECT w.* INTO v_ws
      FROM public.workspaces w
     WHERE w.owner_id = v_profile.id
     ORDER BY w.created_at DESC
     LIMIT 1;
  END IF;

  -- Enforce RBAC target isolation matching admin-console/rbac.ts
  IF NOT v_caller_is_owner THEN
    IF v_profile.is_owner OR v_profile.role = 'OWNER' THEN
      RAISE EXCEPTION 'Administrators cannot inspect platform OWNER telemetry.';
    END IF;
    IF v_profile.role = 'ADMIN' AND v_profile.id <> auth.uid() THEN
      RAISE EXCEPTION 'Administrators cannot inspect another administrator.';
    END IF;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE ae.event_name <> 'web_vital'),
    COUNT(*) FILTER (WHERE ae.event_name = 'page_view'),
    COUNT(*) FILTER (
      WHERE ae.event_name IN (
        'hero_cta_click',
        'section_conversion',
        'dashboard_tab_click',
        'platform_filter',
        'pricing_interaction',
        'interactive_demo_action'
      )
    ),
    COUNT(*) FILTER (WHERE ae.event_name = 'demo_video_play'),
    COUNT(*) FILTER (WHERE ae.event_name = 'demo_video_complete'),
    COUNT(*) FILTER (WHERE ae.event_name = 'interactive_demo_action'),
    COUNT(*) FILTER (WHERE ae.event_name = 'pricing_interaction'),
    COUNT(*) FILTER (WHERE ae.event_name = 'free_audit_start'),
    COUNT(*) FILTER (WHERE ae.event_name = 'free_audit_complete'),
    COUNT(*) FILTER (WHERE ae.event_name = 'live_audit_run'),
    COUNT(*) FILTER (WHERE ae.event_name = 'report_export'),
    COUNT(*) FILTER (WHERE ae.event_name = 'registration_start'),
    COUNT(*) FILTER (WHERE ae.event_name = 'registration_complete'),
    COUNT(*) FILTER (
      WHERE ae.event_name IN (
        'registration_complete',
        'free_audit_complete',
        'workspace_setup_saved',
        'live_audit_run',
        'report_export'
      )
    ),
    ROUND(
      AVG(NULLIF((ae.metadata->>'value_ms')::numeric, 0))
        FILTER (WHERE ae.event_name = 'web_vital' AND ae.label = 'LCP')
    )
  INTO
    v_total_actions,
    v_page_views,
    v_cta_clicks,
    v_video_plays,
    v_video_completions,
    v_sandbox_clicks,
    v_pricing_clicks,
    v_audits_started,
    v_audits_completed,
    v_live_scans,
    v_exports_count,
    v_signups_started,
    v_signups_completed,
    v_conversions,
    v_avg_lcp
  FROM public.analytics_events ae
  WHERE ae.user_id = v_profile.id;

  IF v_page_views > 0 THEN
    v_conv_pct := LEAST(100.0, ROUND((v_conversions::numeric / v_page_views::numeric) * 100.0, 1));
  ELSIF v_total_actions > 0 THEN
    v_conv_pct := LEAST(100.0, ROUND((v_conversions::numeric / v_total_actions::numeric) * 100.0, 1));
  ELSE
    v_conv_pct := 0.0;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_top_sections
  FROM (
    SELECT ae.section, COUNT(*)::int AS count
      FROM public.analytics_events ae
     WHERE ae.user_id = v_profile.id AND ae.event_name <> 'web_vital'
     GROUP BY ae.section
     ORDER BY count DESC
     LIMIT 8
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_top_targets
  FROM (
    SELECT
      COALESCE(NULLIF(ae.label, ''), ae.event_name) AS label,
      ae.section,
      ae.event_name AS event,
      COUNT(*)::int AS count
      FROM public.analytics_events ae
     WHERE ae.user_id = v_profile.id AND ae.event_name <> 'web_vital'
     GROUP BY COALESCE(NULLIF(ae.label, ''), ae.event_name), ae.section, ae.event_name
     ORDER BY count DESC
     LIMIT 12
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_top_sources
  FROM (
    SELECT
      COALESCE(ae.utm_source, ae.referrer_domain, 'Direct Visitor') AS source,
      COUNT(*)::int AS count
      FROM public.analytics_events ae
     WHERE ae.user_id = v_profile.id AND ae.event_name <> 'web_vital'
     GROUP BY COALESCE(ae.utm_source, ae.referrer_domain, 'Direct Visitor')
     ORDER BY count DESC
     LIMIT 6
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_recent_activity
  FROM (
    SELECT
      ae.id,
      ae.event_name AS event,
      ae.section,
      ae.label,
      COALESCE(ae.utm_source, ae.referrer_domain, 'Direct Visitor') AS source,
      ae.landing_path AS "landingPath",
      ae.created_at AS timestamp
      FROM public.analytics_events ae
     WHERE ae.user_id = v_profile.id AND ae.event_name <> 'web_vital'
     ORDER BY ae.created_at DESC
     LIMIT 80
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_leads
  FROM (
    SELECT
      l.id,
      l.lead_type AS type,
      l.domain,
      l.plan,
      l.source_section AS "sourceSection",
      l.created_at AS "createdAt"
      FROM public.leads l
     WHERE LOWER(l.email) = LOWER(v_profile.email)
        OR (v_ws.domain IS NOT NULL AND LOWER(l.domain) = LOWER(v_ws.domain))
     ORDER BY l.created_at DESC
     LIMIT 20
  ) t;

  RETURN jsonb_build_object(
    'user', jsonb_build_object(
      'profileId', v_profile.id,
      'workspaceId', COALESCE(v_ws.id, v_profile.id),
      'name', COALESCE(v_profile.full_name, v_profile.email),
      'email', v_profile.email,
      'company', COALESCE(v_ws.company, v_profile.company, v_profile.email),
      'domain', COALESCE(v_ws.domain, 'pending-setup.com'),
      'role', v_profile.role,
      'isOwner', v_profile.is_owner,
      'plan', COALESCE(v_ws.plan::text, 'starter'),
      'status', COALESCE(v_ws.status::text, v_profile.status::text),
      'createdAt', v_profile.created_at,
      'lastActiveAt', v_profile.last_active_at
    ),
    'summary', jsonb_build_object(
      'totalActions', v_total_actions,
      'pageViews', v_page_views,
      'ctaClicks', v_cta_clicks,
      'videoPlays', v_video_plays,
      'videoCompletions', v_video_completions,
      'sandboxClicks', v_sandbox_clicks,
      'pricingClicks', v_pricing_clicks,
      'auditsStarted', v_audits_started,
      'auditsCompleted', v_audits_completed,
      'liveScansRun', v_live_scans,
      'exportsCount', v_exports_count,
      'signupsStarted', v_signups_started,
      'signupsCompleted', v_signups_completed,
      'conversionsCount', v_conversions,
      'conversionRatePct', v_conv_pct,
      'avgLoadSpeedMs', v_avg_lcp
    ),
    'topSections', v_top_sections,
    'topTargets', v_top_targets,
    'topSources', v_top_sources,
    'recentActivity', v_recent_activity,
    'leads', v_leads
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_event(TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_user_event(TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.link_session_events_to_user(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_session_events_to_user(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_all_users_telemetry_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_all_users_telemetry_summary() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_user_telemetry_preview(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_telemetry_preview(UUID) TO authenticated, service_role;
