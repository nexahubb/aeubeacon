// Supabase Edge Function: paddle-webhook
// Deploy with: supabase functions deploy paddle-webhook --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  extractPaddlePriceId,
  normalizePaddleSubscriptionStatus,
  PADDLE_PRICE_MAP,
  verifyPaddleSignature,
} from './paddle.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function extractPeriodEnd(data: Record<string, unknown>): string | null {
  const currentPeriod = data.current_billing_period as Record<string, unknown> | undefined;
  if (typeof currentPeriod?.ends_at === 'string' && currentPeriod.ends_at.trim()) {
    return currentPeriod.ends_at;
  }
  const billingPeriod = data.billing_period as Record<string, unknown> | undefined;
  if (typeof billingPeriod?.ends_at === 'string' && billingPeriod.ends_at.trim()) {
    return billingPeriod.ends_at;
  }
  if (typeof data.next_billed_at === 'string' && data.next_billed_at.trim()) {
    return data.next_billed_at;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const webhookSecret = (Deno.env.get('PADDLE_WEBHOOK_SECRET') || '').trim();
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
  const serviceRoleKey = (
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ??
    Deno.env.get('SUPABASE_SECRET_KEY') ??
    ''
  ).trim();

  if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Webhook configuration missing.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rawBody = await req.text();
  const signatureHeader = req.headers.get('Paddle-Signature');

  const signatureValid = await verifyPaddleSignature({
    signatureHeader,
    rawBody,
    webhookSecret,
    maxAgeSeconds: 600,
  });

  if (!signatureValid) {
    return new Response(JSON.stringify({ error: 'Invalid Paddle signature.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const eventType = typeof payload.event_type === 'string' ? payload.event_type.trim() : '';
  const data = (payload.data && typeof payload.data === 'object'
    ? payload.data
    : {}) as Record<string, unknown>;

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const customData = (data.custom_data && typeof data.custom_data === 'object'
    ? data.custom_data
    : {}) as Record<string, unknown>;
  const rawUserId =
    typeof customData.userId === 'string'
      ? customData.userId.trim()
      : typeof customData.user_id === 'string'
      ? customData.user_id.trim()
      : '';

  const paddleCustomerId =
    typeof data.customer_id === 'string' && data.customer_id.trim()
      ? data.customer_id.trim()
      : null;

  const paddleSubscriptionId = eventType.startsWith('subscription.')
    ? typeof data.id === 'string' && data.id.trim()
      ? data.id.trim()
      : null
    : typeof data.subscription_id === 'string' && data.subscription_id.trim()
    ? data.subscription_id.trim()
    : null;

  let resolvedUserId = UUID_RE.test(rawUserId) ? rawUserId : null;

  if (!resolvedUserId && paddleSubscriptionId) {
    const { data: subMatch } = await adminClient
      .from('user_subscriptions')
      .select('user_id')
      .eq('paddle_subscription_id', paddleSubscriptionId)
      .maybeSingle();
    if (subMatch?.user_id) resolvedUserId = subMatch.user_id;
  }

  if (!resolvedUserId && paddleCustomerId) {
    const { data: custMatch } = await adminClient
      .from('user_subscriptions')
      .select('user_id')
      .eq('paddle_customer_id', paddleCustomerId)
      .maybeSingle();
    if (custMatch?.user_id) resolvedUserId = custMatch.user_id;
  }

  if (!resolvedUserId) {
    return new Response(JSON.stringify({ received: true, ignored: 'No matching user found.' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (
    eventType === 'subscription.created' ||
    eventType === 'subscription.updated' ||
    eventType === 'transaction.completed'
  ) {
    const priceId = extractPaddlePriceId(data);
    const mapped = priceId ? PADDLE_PRICE_MAP[priceId] : undefined;
    if (!mapped) {
      return new Response(JSON.stringify({ received: true, ignored: 'Unmapped price ID.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const subscriptionStatus = normalizePaddleSubscriptionStatus(data.status);
    const currentPeriodEnd = extractPeriodEnd(data);

    const { error: upsertErr } = await adminClient.from('user_subscriptions').upsert(
      {
        user_id: resolvedUserId,
        plan: mapped.plan,
        billing_cycle: mapped.billing_cycle,
        subscription_status: subscriptionStatus,
        paddle_customer_id: paddleCustomerId,
        paddle_subscription_id: paddleSubscriptionId,
        current_period_end: currentPeriodEnd,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (upsertErr) {
      return new Response(JSON.stringify({ error: 'Failed to update subscription.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Sync workspace & customer allowances so dashboard features unlock immediately
    await Promise.all([
      adminClient
        .from('workspaces')
        .update({
          plan: mapped.workspacePlan,
          prompts_per_week_limit: mapped.promptsPerWeekLimit,
          audit_pages_limit: mapped.auditPagesLimit,
          llms_count: mapped.llmsCount,
        })
        .eq('owner_id', resolvedUserId),
      adminClient
        .from('customers')
        .update({
          subscription_plan: mapped.workspacePlan,
          subscription_status:
            subscriptionStatus === 'trialing' || subscriptionStatus === 'past_due'
              ? subscriptionStatus
              : 'active',
          monthly_price_cents: mapped.monthlyPriceCents,
          prompts_per_week_limit: mapped.promptsPerWeekLimit,
          audit_pages_limit: mapped.auditPagesLimit,
          llms_count: mapped.llmsCount,
          canceled_at: null,
        })
        .eq('profile_id', resolvedUserId),
    ]);

    return new Response(JSON.stringify({ received: true, plan: mapped.plan }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (eventType === 'subscription.canceled') {
    const { error: cancelErr } = await adminClient
      .from('user_subscriptions')
      .update({
        plan: 'starter',
        billing_cycle: null,
        subscription_status: 'canceled',
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', resolvedUserId);

    if (cancelErr) {
      return new Response(JSON.stringify({ error: 'Failed to cancel subscription.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await Promise.all([
      adminClient
        .from('workspaces')
        .update({
          plan: 'starter',
          prompts_per_week_limit: 5,
          audit_pages_limit: 15,
          llms_count: 2,
        })
        .eq('owner_id', resolvedUserId),
      adminClient
        .from('customers')
        .update({
          subscription_plan: 'starter',
          subscription_status: 'canceled',
          monthly_price_cents: 0,
          prompts_per_week_limit: 5,
          audit_pages_limit: 15,
          llms_count: 2,
          canceled_at: new Date().toISOString(),
        })
        .eq('profile_id', resolvedUserId),
    ]);

    return new Response(JSON.stringify({ received: true, status: 'canceled' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
