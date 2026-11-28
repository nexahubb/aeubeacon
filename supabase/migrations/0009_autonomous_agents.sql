-- ============================================================================
-- AEOBeacon Migration 0009: Autonomous Executive AI Agents & Governance
-- Creates public.autonomous_agents (with dynamic assigned_tasks JSONB) and
-- public.agent_execution_logs (with tasks_executed JSONB), locks RLS strictly
-- to verified OWNER sessions (public.is_owner() AND public.owner_mfa_satisfied()),
-- seeds 5 core executive officials at Permission Level 3 ('active', '15m'),
-- and provides ready pg_cron + pg_net scheduling SQL for 24/7 hands-free runs.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.autonomous_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_code TEXT NOT NULL CHECK (char_length(trim(role_code)) BETWEEN 2 AND 24),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  responsibilities TEXT NOT NULL CHECK (char_length(trim(responsibilities)) BETWEEN 5 AND 1000),
  assigned_tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  permission_level INTEGER NOT NULL DEFAULT 3 CHECK (permission_level BETWEEN 1 AND 4),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'stopped')),
  schedule_interval TEXT NOT NULL DEFAULT '15m' CHECK (schedule_interval IN ('15m', 'hourly', 'daily')),
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.autonomous_agents
  ADD COLUMN IF NOT EXISTS assigned_tasks JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.autonomous_agents
  ALTER COLUMN permission_level SET DEFAULT 3;

ALTER TABLE public.autonomous_agents
  ALTER COLUMN schedule_interval SET DEFAULT '15m';

CREATE INDEX IF NOT EXISTS idx_autonomous_agents_status_next_run
  ON public.autonomous_agents (status, next_run_at);

CREATE INDEX IF NOT EXISTS idx_autonomous_agents_role_code
  ON public.autonomous_agents (role_code);

CREATE TABLE IF NOT EXISTS public.agent_execution_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES public.autonomous_agents(id) ON DELETE CASCADE,
  run_status TEXT NOT NULL CHECK (run_status IN ('success', 'warning', 'action_taken', 'error')),
  metrics_analyzed JSONB NOT NULL DEFAULT '{}'::jsonb,
  tasks_executed JSONB NOT NULL DEFAULT '[]'::jsonb,
  findings_summary TEXT NOT NULL,
  recommended_or_taken_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.agent_execution_logs
  ADD COLUMN IF NOT EXISTS tasks_executed JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_agent_execution_logs_agent_created
  ON public.agent_execution_logs (agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_execution_logs_created_at
  ON public.agent_execution_logs (created_at DESC);

ALTER TABLE public.autonomous_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_execution_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.autonomous_agents FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.agent_execution_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.autonomous_agents TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.agent_execution_logs TO authenticated, service_role;

DROP POLICY IF EXISTS "Owner only manages autonomous agents" ON public.autonomous_agents;
CREATE POLICY "Owner only manages autonomous agents"
  ON public.autonomous_agents
  FOR ALL
  TO authenticated
  USING (public.is_owner() AND public.owner_mfa_satisfied())
  WITH CHECK (public.is_owner() AND public.owner_mfa_satisfied());

DROP POLICY IF EXISTS "Service role manages autonomous agents" ON public.autonomous_agents;
CREATE POLICY "Service role manages autonomous agents"
  ON public.autonomous_agents
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Owner only views and manages agent execution logs" ON public.agent_execution_logs;
CREATE POLICY "Owner only views and manages agent execution logs"
  ON public.agent_execution_logs
  FOR ALL
  TO authenticated
  USING (public.is_owner() AND public.owner_mfa_satisfied())
  WITH CHECK (public.is_owner() AND public.owner_mfa_satisfied());

DROP POLICY IF EXISTS "Service role manages agent execution logs" ON public.agent_execution_logs;
CREATE POLICY "Service role manages agent execution logs"
  ON public.agent_execution_logs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Seed the 5 core executive officials at Permission Level 3 ('active', '15m')
-- with live customer ROI delivery tasks if not already present.
INSERT INTO public.autonomous_agents (
  role_code,
  name,
  responsibilities,
  assigned_tasks,
  permission_level,
  status,
  schedule_interval,
  next_run_at
)
SELECT
  v.role_code,
  v.name,
  v.responsibilities,
  v.assigned_tasks,
  3,
  'active',
  '15m',
  NOW()
FROM (
  VALUES
    (
      'CTO',
      'CTO Agent — Infra & AEO Engine',
      'Handles every technical problem and platform maintenance task across workspaces: audits live AEO crawls and stalled jobs, tracks telemetry errors, verifies JSON-LD/canonical readiness, and auto-retries failed pipelines at Level 3+.',
      '[
        {
          "id": "cto-technical-maintenance",
          "title": "Handle every technical problem & platform maintenance",
          "instruction": "Monitor telemetry error events, stalled AEO pipelines, crawler blocks, and high-severity blockers across all workspaces and execute safe automated remediation at Level 3+.",
          "target_metric": "technicalMaintenance",
          "auto_fix_enabled": true,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        },
        {
          "id": "cto-retry-stalled-audits",
          "title": "Recover stalled or missed customer AEO audits",
          "instruction": "Verify active workspaces with tracked prompts are receiving timely AEO scans and automatically re-queue stalled audit jobs.",
          "target_metric": "stalledAudits",
          "auto_fix_enabled": true,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        },
        {
          "id": "cto-verify-schema-findings",
          "title": "Monitor High-severity JSON-LD & AI crawler blockers",
          "instruction": "Surface High-severity technical audit blockers and triage urgent Detected optimization tasks to Reviewed.",
          "target_metric": "highSeverityFindings",
          "auto_fix_enabled": true,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        }
      ]'::jsonb
    ),
    (
      'CFO',
      'CFO Agent — Revenue & Billing Ops',
      'Verifies active Growth and Scale subscribers in user_subscriptions have full paid workspace quotas unlocked, tracks live MRR/ARR, and flags past-due renewals.',
      '[
        {
          "id": "cfo-sync-paddle-entitlements",
          "title": "Verify paid subscribers receive unlocked workspace limits",
          "instruction": "Compare Paddle user_subscriptions against workspace plan limits and auto-sync mismatched entitlements immediately.",
          "target_metric": "planEntitlementMismatches",
          "auto_fix_enabled": true,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        },
        {
          "id": "cfo-past-due-guard",
          "title": "Flag past-due & involuntary churn risk",
          "instruction": "Monitor active MRR/ARR and alert Owner on any past_due subscription renewals.",
          "target_metric": "pastDueSubscriptions",
          "auto_fix_enabled": false,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        }
      ]'::jsonb
    ),
    (
      'CMO',
      'CMO Agent — Growth & Funnel Velocity',
      'Tracks real user signup velocity, Starter-to-Paid conversion rate, visitor Free Audit leads, and zero-audit dormant workspaces.',
      '[
        {
          "id": "cmo-zero-audit-dropoff",
          "title": "Identify workspaces with zero audits run",
          "instruction": "Track signed-up workspaces with zero AEO audits or prompts so onboarding activation campaigns target dormant accounts.",
          "target_metric": "unactivatedWorkspaces",
          "auto_fix_enabled": false,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        },
        {
          "id": "cmo-starter-conversion",
          "title": "Audit Starter-to-Paid conversion velocity",
          "instruction": "Measure real Starter-to-Paid rate and captured free audit leads for funnel optimization.",
          "target_metric": "starterToPaidRatePct",
          "auto_fix_enabled": false,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        }
      ]'::jsonb
    ),
    (
      'CPO',
      'CPO Agent — Product & AI Engine Adoption',
      'Analyzes multi-LLM snapshot telemetry, prompt schedules, and AEO optimization workflows so paying customers get accurate citation intelligence.',
      '[
        {
          "id": "cpo-llm-snapshot-coverage",
          "title": "Verify live AI visibility snapshot coverage",
          "instruction": "Monitor real AI engine snapshots recorded across ChatGPT, Perplexity, Gemini, and Claude.",
          "target_metric": "aiSnapshotsRecorded",
          "auto_fix_enabled": false,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        },
        {
          "id": "cpo-triage-detected-fixes",
          "title": "Advance stale Detected tasks to Reviewed",
          "instruction": "Promote stalled customer AEO optimization tasks from Detected to Reviewed so customers act on schema recommendations.",
          "target_metric": "tasksDetected",
          "auto_fix_enabled": true,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        }
      ]'::jsonb
    ),
    (
      'COO',
      'COO Agent — Customer Ops & Quotas',
      'Monitors prompt quota utilization, enterprise sales inquiries, unverified accounts, and SLA delivery across all customer workspaces.',
      '[
        {
          "id": "coo-quota-headroom",
          "title": "Monitor workspaces approaching weekly prompt limits",
          "instruction": "Detect active workspaces utilizing >=80% of weekly tracked prompt capacity before reports clip.",
          "target_metric": "nearQuotaWorkspaces",
          "auto_fix_enabled": false,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        },
        {
          "id": "coo-enterprise-sla",
          "title": "Track Enterprise leads & SLA delivery",
          "instruction": "Highlight pending Enterprise leads and suspended/unverified accounts for immediate Owner visibility.",
          "target_metric": "enterpriseLeads",
          "auto_fix_enabled": false,
          "active": true,
          "created_at": "2026-01-01T00:00:00.000Z"
        }
      ]'::jsonb
    )
) AS v(role_code, name, responsibilities, assigned_tasks)
WHERE NOT EXISTS (
  SELECT 1 FROM public.autonomous_agents a WHERE UPPER(a.role_code) = v.role_code
);

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.autonomous_agents;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_execution_logs;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- Optional 24/7 Hands-Free Scheduler (pg_cron + pg_net)
-- 1. Set CRON_SECRET in Supabase Edge Function Secrets:
--      supabase secrets set CRON_SECRET="replace-with-32-char-random-secret"
-- 2. Uncomment & replace <PROJECT_REF> and <CRON_SECRET>, then run once in SQL Editor:
--
-- CREATE EXTENSION IF NOT EXISTS pg_cron;
-- CREATE EXTENSION IF NOT EXISTS pg_net;
--
-- SELECT cron.unschedule('aeobeacon-autonomous-agents-15m')
-- WHERE EXISTS (
--   SELECT 1 FROM cron.job WHERE jobname = 'aeobeacon-autonomous-agents-15m'
-- );
--
-- SELECT cron.schedule(
--   'aeobeacon-autonomous-agents-15m',
--   '*/15 * * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://<PROJECT_REF>.supabase.co/functions/v1/run-autonomous-agents',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', '<CRON_SECRET>'
--     ),
--     body := '{"dueOnly": true}'::jsonb
--   ) AS request_id;
--   $$
-- );
-- ============================================================================
