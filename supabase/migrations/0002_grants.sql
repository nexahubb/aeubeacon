-- ============================================================================
-- AEOBeacon Follow-Up Table Privileges Migration (Idempotent)
-- Ensures anon & authenticated roles have PostgreSQL table-level privileges
-- required prior to RLS policy checks (fixes 42501 permission denied on
-- public_site_settings, profiles, and workspaces when using sb_publishable_*).
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.public_site_settings TO anon, authenticated, service_role;
GRANT SELECT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers, public.admin_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces, public.tracked_prompts, public.optimization_tasks TO authenticated;
GRANT SELECT ON public.ai_visibility_snapshots, public.competitor_benchmarks, public.citation_sources, public.audit_findings TO authenticated;
GRANT SELECT, DELETE ON public.leads, public.analytics_events TO authenticated;
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_events, public.marketing_campaigns TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
