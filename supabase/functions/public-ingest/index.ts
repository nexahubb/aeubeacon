// Supabase Edge Function: public-ingest
// Rate-limited public conversion lead & analytics ingestion for Vercel frontend

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const buckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function isValidDomain(raw: string): boolean {
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
    cleaned
  );
}

function normalizeDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].slice(0, 140);
}

function isAllowedPreviewOrigin(origin: string): boolean {
  return (
    origin === 'http://localhost:3000' ||
    origin === 'http://127.0.0.1:3000' ||
    /^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)
  );
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const configured = (
    Deno.env.get('ALLOWED_ORIGIN') ||
    Deno.env.get('ALLOWED_ORIGINS') ||
    Deno.env.get('APP_URL') ||
    ''
  )
    .split(',')
    .map((v) => v.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const reqOrigin = (req.headers.get('Origin') || '').trim().replace(/\/+$/, '');
  const matched =
    reqOrigin &&
    (configured.includes('*') ||
      configured.includes(reqOrigin) ||
      isAllowedPreviewOrigin(reqOrigin))
      ? reqOrigin
      : configured[0] || 'http://localhost:3000';

  return {
    'Access-Control-Allow-Origin': matched,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey =
      Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '';
    const supabaseSecretKey =
      Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !supabaseSecretKey) {
      return new Response(JSON.stringify({ error: 'Server configuration error.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      req.headers.get('cf-connecting-ip') ||
      'unknown';

    const body = (await req.json()) as Record<string, unknown>;
    const action = body.action === 'lead' ? 'lead' : body.action === 'analytics' ? 'analytics' : null;
    if (!action) {
      return new Response(JSON.stringify({ error: 'Invalid ingest action.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === 'lead') {
      if (!checkRateLimit(`lead:${clientIp}`, 15, 15 * 60 * 1000)) {
        return new Response(JSON.stringify({ error: 'Rate limit exceeded. Try again later.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const rawDomain = sanitizeText(body.domain, 160);
      if (!rawDomain || !isValidDomain(rawDomain)) {
        return new Response(JSON.stringify({ error: 'A valid public website domain is required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const leadType = body.type === 'audit' ? 'audit' : 'register';
      const name = sanitizeText(body.name, 120) || 'Visitor';
      const rawEmail = sanitizeText(body.email, 160).toLowerCase();
      const email = rawEmail && isValidEmail(rawEmail) ? rawEmail : '';
      const plan =
        body.plan === 'starter' ||
        body.plan === 'growth' ||
        body.plan === 'agency' ||
        body.plan === 'enterprise' ||
        body.plan === 'audit-preview'
          ? body.plan
          : 'starter';
      const sourceSection = sanitizeText(body.sourceSection, 80) || 'landing';

      const { error } = await adminClient.from('leads').insert({
        lead_type: leadType,
        name,
        email,
        domain: normalizeDomain(rawDomain),
        plan,
        source_section: sourceSection,
      });

      if (error) {
        return new Response(JSON.stringify({ error: 'Unable to record request.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // analytics event ingestion
    if (!checkRateLimit(`evt:${clientIp}`, 120, 60 * 1000)) {
      return new Response(JSON.stringify({ error: 'Rate limit exceeded.' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const eventName = sanitizeText(body.event, 60);
    if (!eventName) {
      return new Response(JSON.stringify({ error: 'Event name required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const section = sanitizeText(body.section, 80) || 'landing';
    const label = sanitizeText(body.label, 120);
    const metadata =
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? (body.metadata as Record<string, unknown>)
        : {};
    const attribution =
      body.attribution && typeof body.attribution === 'object' && !Array.isArray(body.attribution)
        ? (body.attribution as Record<string, unknown>)
        : {};

    const lcpMs =
      label === 'LCP' && typeof metadata.value_ms === 'number' && Number.isFinite(metadata.value_ms)
        ? Math.max(0, Math.min(60000, Math.round(metadata.value_ms)))
        : null;
    const sessionId = sanitizeText(body.sessionId, 64).replace(/[^a-zA-Z0-9_-]/g, '') || null;

    let verifiedUserId: string | null = null;
    const authHeader = req.headers.get('Authorization') ?? '';
    if (authHeader.startsWith('Bearer ') && supabaseAnonKey) {
      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userRes } = await userClient.auth.getUser().catch(() => ({ data: { user: null } }));
      if (userRes?.user?.id) {
        verifiedUserId = userRes.user.id;
      }
    }

    await adminClient.from('analytics_events').insert({
      user_id: verifiedUserId,
      session_id: sessionId,
      event_name: eventName,
      section,
      label,
      metadata: lcpMs !== null ? { value_ms: lcpMs } : {},
      utm_source: sanitizeText(attribution.utm_source, 80) || null,
      utm_medium: sanitizeText(attribution.utm_medium, 80) || null,
      utm_campaign: sanitizeText(attribution.utm_campaign, 80) || null,
      referrer_domain: sanitizeText(attribution.referrer_domain, 120) || null,
      landing_path: sanitizeText(attribution.landing_path, 120) || '/',
    });

    if (verifiedUserId) {
      await adminClient
        .from('profiles')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', verifiedUserId);
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 201,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Request failed.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
