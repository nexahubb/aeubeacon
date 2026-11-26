-- ============================================================================
-- AEOBeacon Complete Supabase PostgreSQL Schema, RLS, Triggers, Storage & Realtime
-- Run this entire script inside Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Custom Types (safe idempotent creation)
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('user', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.plan_tier AS ENUM ('starter', 'growth', 'agency', 'enterprise');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.workspace_status AS ENUM ('active', 'suspended');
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
  role public.user_role NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3b. Workspaces (Domains monitored by users or managed by admin)
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  domain TEXT NOT NULL,
  plan public.plan_tier NOT NULL DEFAULT 'starter',
  status public.workspace_status NOT NULL DEFAULT 'active',
  prompts_per_week_limit INTEGER NOT NULL DEFAULT 5 CHECK (prompts_per_week_limit >= 1 AND prompts_per_week_limit <= 100000),
  audit_pages_limit INTEGER NOT NULL DEFAULT 15 CHECK (audit_pages_limit >= 1 AND audit_pages_limit <= 100000),
  llms_count INTEGER NOT NULL DEFAULT 2 CHECK (llms_count >= 1 AND llms_count <= 8),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id ON public.workspaces(owner_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_domain ON public.workspaces(domain);

-- 3c. Tracked Buyer-Intent Prompts
CREATE TABLE IF NOT EXISTS public.tracked_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL,
  intent_stage TEXT NOT NULL DEFAULT 'discovery',
  schedule TEXT NOT NULL DEFAULT 'weekly',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracked_prompts_workspace ON public.tracked_prompts(workspace_id);

-- 3d. AI Visibility Snapshots across 8 Engines
CREATE TABLE IF NOT EXISTS public.ai_visibility_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform_id TEXT NOT NULL CHECK (platform_id IN ('chatgpt', 'perplexity', 'claude', 'gemini', 'ai_overviews', 'copilot', 'grok', 'deepseek')),
  visibility_pct INTEGER NOT NULL CHECK (visibility_pct BETWEEN 0 AND 100),
  mention_count INTEGER NOT NULL DEFAULT 0,
  top_recommendation_rate INTEGER NOT NULL DEFAULT 0 CHECK (top_recommendation_rate BETWEEN 0 AND 100),
  avg_position NUMERIC(4,1),
  recorded_month TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visibility_workspace_platform ON public.ai_visibility_snapshots(workspace_id, platform_id);

-- 3e. Competitor Benchmarks
CREATE TABLE IF NOT EXISTS public.competitor_benchmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform_id TEXT NOT NULL DEFAULT 'all',
  brand TEXT NOT NULL,
  domain TEXT NOT NULL,
  is_own_brand BOOLEAN NOT NULL DEFAULT FALSE,
  mention_share INTEGER NOT NULL DEFAULT 0,
  recommendation_share INTEGER NOT NULL DEFAULT 0,
  avg_position NUMERIC(4,1) NOT NULL DEFAULT 1.0,
  citation_count INTEGER NOT NULL DEFAULT 0,
  trend_label TEXT NOT NULL DEFAULT '0%',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_competitors_workspace ON public.competitor_benchmarks(workspace_id);

-- 3f. Citation Sources
CREATE TABLE IF NOT EXISTS public.citation_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  category TEXT NOT NULL,
  url_path TEXT NOT NULL,
  frequency INTEGER NOT NULL DEFAULT 1,
  mentions_your_brand BOOLEAN NOT NULL DEFAULT FALSE,
  mentions_competitors TEXT[] NOT NULL DEFAULT '{}',
  opportunity_note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_citations_workspace ON public.citation_sources(workspace_id);

-- 3g. Website AEO Audit Findings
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

-- 3h. Optimization Tasks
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

-- 3i. Public Conversion Leads (Free Audit & Registration captures)
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_type TEXT NOT NULL CHECK (lead_type IN ('audit', 'register')),
  name TEXT NOT NULL DEFAULT 'Visitor',
  email TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'starter',
  source_section TEXT NOT NULL DEFAULT 'landing',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_created_at ON public.leads(created_at DESC);

-- 3j. Automatic Landing & Funnel Analytics Events
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'general',
  label TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  referrer_domain TEXT,
  landing_path TEXT NOT NULL DEFAULT '/',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_created_at ON public.analytics_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_event_name ON public.analytics_events(event_name);

-- 3k. Global Platform Settings (Single Row Config)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  announcement_text TEXT NOT NULL DEFAULT 'Annual plans now include 21% savings across Growth and Scale & Agency.',
  announcement_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  starter_prompts_per_week INTEGER NOT NULL DEFAULT 5,
  starter_audit_pages INTEGER NOT NULL DEFAULT 15,
  starter_llms_count INTEGER NOT NULL DEFAULT 2,
  growth_annual_price INTEGER NOT NULL DEFAULT 38,
  agency_annual_price INTEGER NOT NULL DEFAULT 118,
  admin_emails TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3l. Security & Admin Audit Logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created_at ON public.admin_audit_logs(created_at DESC);

-- 4. Helper Functions & Automatic Triggers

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

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON public.workspaces;
CREATE TRIGGER trg_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.optimization_tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.optimization_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_site_settings_updated_at ON public.site_settings;
CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON public.site_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Helper to verify admin role safely without infinite RLS recursion
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Automatically create profile & initial Starter workspace on auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company TEXT;
  v_domain TEXT;
  v_full_name TEXT;
  v_admin_emails TEXT[];
  v_role public.user_role := 'user';
BEGIN
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  v_company := COALESCE(NULLIF(NEW.raw_user_meta_data->>'company', ''), v_full_name);
  v_domain := COALESCE(NULLIF(NEW.raw_user_meta_data->>'domain', ''), split_part(NEW.email, '@', 2));

  SELECT admin_emails INTO v_admin_emails FROM public.site_settings WHERE id = 1;
  IF v_admin_emails IS NOT NULL AND LOWER(NEW.email) = ANY(v_admin_emails) THEN
    v_role := 'admin';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, company, role)
  VALUES (NEW.id, LOWER(NEW.email), v_full_name, v_company, v_role)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.workspaces (
    owner_id, company, domain, plan, status,
    prompts_per_week_limit, audit_pages_limit, llms_count
  ) VALUES (
    NEW.id, v_company, LOWER(v_domain), 'starter', 'active', 5, 15, 2
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. Enable Row Level Security (RLS) on Every Table

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracked_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_visibility_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_benchmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.citation_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.optimization_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Users read own profile or admin reads all" ON public.profiles;
CREATE POLICY "Users read own profile or admin reads all"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Users update own profile or admin updates all" ON public.profiles;
CREATE POLICY "Users update own profile or admin updates all"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = id AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()))
  );

-- Workspaces Policies
DROP POLICY IF EXISTS "Users manage own workspaces or admin all" ON public.workspaces;
CREATE POLICY "Users manage own workspaces or admin all"
  ON public.workspaces FOR ALL
  USING (owner_id = auth.uid() OR public.is_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_admin());

-- Workspace-Scoped Tables Policies
DROP POLICY IF EXISTS "Workspace owner or admin manages prompts" ON public.tracked_prompts;
CREATE POLICY "Workspace owner or admin manages prompts"
  ON public.tracked_prompts FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Workspace owner or admin reads snapshots" ON public.ai_visibility_snapshots;
CREATE POLICY "Workspace owner or admin reads snapshots"
  ON public.ai_visibility_snapshots FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Workspace owner or admin manages competitors" ON public.competitor_benchmarks;
CREATE POLICY "Workspace owner or admin manages competitors"
  ON public.competitor_benchmarks FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Workspace owner or admin manages citations" ON public.citation_sources;
CREATE POLICY "Workspace owner or admin manages citations"
  ON public.citation_sources FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Workspace owner or admin manages audit findings" ON public.audit_findings;
CREATE POLICY "Workspace owner or admin manages audit findings"
  ON public.audit_findings FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Workspace owner or admin manages tasks" ON public.optimization_tasks;
CREATE POLICY "Workspace owner or admin manages tasks"
  ON public.optimization_tasks FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.owner_id = auth.uid())
  );

-- Public Leads & Analytics (anyone can submit, only Admin can read/delete)
DROP POLICY IF EXISTS "Public can submit leads" ON public.leads;
CREATE POLICY "Public can submit leads"
  ON public.leads FOR INSERT
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Only admins view or manage leads" ON public.leads;
CREATE POLICY "Only admins view or manage leads"
  ON public.leads FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Public can record analytics events" ON public.analytics_events;
CREATE POLICY "Public can record analytics events"
  ON public.analytics_events FOR INSERT
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Only admins read or prune analytics" ON public.analytics_events;
CREATE POLICY "Only admins read or prune analytics"
  ON public.analytics_events FOR ALL
  USING (public.is_admin());

-- Site Settings & Admin Logs
DROP POLICY IF EXISTS "Public can read site settings" ON public.site_settings;
CREATE POLICY "Public can read site settings"
  ON public.site_settings FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "Only admins update site settings" ON public.site_settings;
CREATE POLICY "Only admins update site settings"
  ON public.site_settings FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins access audit logs" ON public.admin_audit_logs;
CREATE POLICY "Only admins access audit logs"
  ON public.admin_audit_logs FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6. Storage Bucket for Exported Workspace Reports (CSV / PDF)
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
    AND (auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin())
  );

DROP POLICY IF EXISTS "Owners delete own reports" ON storage.objects;
CREATE POLICY "Owners delete own reports"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'workspace-reports'
    AND (auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin())
  );

-- 7. Realtime Publication for Live Admin Dashboard Updates
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.leads;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.analytics_events;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.site_settings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.optimization_tasks;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
