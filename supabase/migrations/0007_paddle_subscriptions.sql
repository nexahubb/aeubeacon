-- ============================================================================
-- AEOBeacon Migration 0007: Paddle Billing User Subscriptions
-- Creates public.user_subscriptions with strict RLS (authenticated users can
-- SELECT only their own row; writes restricted strictly to service_role) and
-- automatically initializes new auth.users on the 'starter' plan.
-- Safe to paste and run in Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'starter'
    CHECK (plan IN ('starter', 'growth', 'scale', 'enterprise')),
  billing_cycle TEXT
    CHECK (billing_cycle IS NULL OR billing_cycle IN ('monthly', 'annual')),
  subscription_status TEXT NOT NULL DEFAULT 'active',
  paddle_customer_id TEXT,
  paddle_subscription_id TEXT,
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_paddle_customer
  ON public.user_subscriptions (paddle_customer_id)
  WHERE paddle_customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_paddle_subscription
  ON public.user_subscriptions (paddle_subscription_id)
  WHERE paddle_subscription_id IS NOT NULL;

ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_subscriptions FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_subscriptions FROM authenticated;
GRANT SELECT ON TABLE public.user_subscriptions TO authenticated;
GRANT ALL ON TABLE public.user_subscriptions TO service_role;

DROP POLICY IF EXISTS "Users select own subscription" ON public.user_subscriptions;
CREATE POLICY "Users select own subscription"
  ON public.user_subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role manages subscriptions" ON public.user_subscriptions;
CREATE POLICY "Service role manages subscriptions"
  ON public.user_subscriptions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Auto-initialize new auth.users to Starter plan
CREATE OR REPLACE FUNCTION public.handle_new_user_subscription()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  INSERT INTO public.user_subscriptions (
    user_id,
    plan,
    billing_cycle,
    subscription_status,
    updated_at
  ) VALUES (
    NEW.id,
    'starter',
    NULL,
    'active',
    NOW()
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user_subscription() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_auth_user_default_subscription ON auth.users;
CREATE TRIGGER trg_auth_user_default_subscription
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_subscription();

-- Backfill any existing auth.users rows that do not yet have a subscription record
INSERT INTO public.user_subscriptions (
  user_id,
  plan,
  billing_cycle,
  subscription_status,
  updated_at
)
SELECT
  u.id,
  'starter',
  NULL,
  'active',
  NOW()
FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;
