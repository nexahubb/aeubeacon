-- ============================================================================
-- AEOBeacon Migration 0010: Full Workspace Execution Schema & Stopped Agent State
-- 1. Allows 'stopped' status on public.autonomous_agents and appends CTO
--    technical problem & maintenance task onto existing CTO agent rows.
-- 2. Adds full user onboarding & configuration columns to public.workspaces
--    (industry, target_region, work_email, competitors, enabled_llms,
--    setup_completed).
-- 3. Adds live prompt execution check columns to public.tracked_prompts.
-- ============================================================================

DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT con.conname
    INTO constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'autonomous_agents'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.autonomous_agents DROP CONSTRAINT IF EXISTS %I', constraint_name);
  END IF;

  ALTER TABLE public.autonomous_agents
    ADD CONSTRAINT autonomous_agents_status_check
    CHECK (status IN ('active', 'paused', 'stopped'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

UPDATE public.autonomous_agents
SET
  responsibilities = 'Handles every technical problem and platform maintenance task across workspaces: audits live AEO crawls and stalled jobs, tracks telemetry errors, verifies JSON-LD/canonical readiness, and auto-retries failed pipelines at Level 3+.',
  assigned_tasks = COALESCE(assigned_tasks, '[]'::jsonb) || '[
    {
      "id": "cto-technical-maintenance",
      "title": "Handle every technical problem & platform maintenance",
      "instruction": "Monitor telemetry error events, stalled AEO pipelines, crawler blocks, and high-severity blockers across all workspaces and execute safe automated remediation at Level 3+.",
      "target_metric": "technicalMaintenance",
      "auto_fix_enabled": true,
      "active": true,
      "created_at": "2026-01-01T00:00:00.000Z"
    }
  ]'::jsonb
WHERE UPPER(role_code) = 'CTO'
  AND NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(assigned_tasks, '[]'::jsonb)) elem
    WHERE elem->>'id' = 'cto-technical-maintenance'
  );

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS industry TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_region TEXT NOT NULL DEFAULT 'Global',
  ADD COLUMN IF NOT EXISTS work_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS competitors JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS enabled_llms JSONB NOT NULL DEFAULT '["chatgpt","perplexity"]'::jsonb,
  ADD COLUMN IF NOT EXISTS setup_completed BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.tracked_prompts
  ADD COLUMN IF NOT EXISTS last_checked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS latest_visibility_pct INTEGER,
  ADD COLUMN IF NOT EXISTS latest_mention_summary TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS engines_mentioned TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_tracked_prompts_workspace_active
  ON public.tracked_prompts (workspace_id, is_active, created_at DESC);
