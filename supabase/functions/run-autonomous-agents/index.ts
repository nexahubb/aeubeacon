// Supabase Edge Function: run-autonomous-agents
// Deploy via: supabase functions deploy run-autonomous-agents --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { runExecutiveAgentsServer } from './runner.ts';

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
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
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
    const geminiApiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
    const configuredCronSecret = (Deno.env.get('CRON_SECRET') || '').trim();
    const incomingCronSecret = (req.headers.get('x-cron-secret') || '').trim();
    const authHeader = req.headers.get('Authorization') ?? '';

    if (!supabaseUrl || !supabaseAnonKey || !supabaseSecretKey) {
      return new Response(JSON.stringify({ error: 'Server configuration error.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const isValidCronSecret =
      configuredCronSecret.length >= 16 &&
      incomingCronSecret.length === configuredCronSecret.length &&
      incomingCronSecret === configuredCronSecret;

    if (!isValidCronSecret && !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Authentication required.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminClient = createClient(supabaseUrl, supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let actorId: string | null = null;
    let actorEmail: string | null = isValidCronSecret ? 'cron@system.local' : null;

    if (!isValidCronSecret && bearerToken !== supabaseSecretKey) {
      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userRes, error: authErr } = await userClient.auth.getUser();
      if (authErr || !userRes.user) {
        return new Response(JSON.stringify({ error: 'Invalid or expired session.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: profile } = await adminClient
        .from('profiles')
        .select('id, email, role, is_owner, status')
        .eq('id', userRes.user.id)
        .maybeSingle();

      if (
        !profile ||
        profile.status !== 'active' ||
        profile.role !== 'OWNER' ||
        !profile.is_owner
      ) {
        return new Response(
          JSON.stringify({
            error: 'Only the active platform OWNER may trigger autonomous executive agents.',
          }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      actorId = profile.id;
      actorEmail = profile.email;
    }

    const body = (await req.json().catch(() => ({}))) as {
      agentId?: unknown;
      dueOnly?: unknown;
    };
    const agentId =
      typeof body.agentId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        body.agentId.trim()
      )
        ? body.agentId.trim()
        : undefined;
    const dueOnly = isValidCronSecret ? body.dueOnly !== false : Boolean(body.dueOnly);

    const result = await runExecutiveAgentsServer({
      adminClient,
      actorId,
      actorEmail,
      agentId,
      dueOnly,
      geminiApiKey,
    });

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Unable to execute autonomous agents.',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
