// Supabase Edge Function: run-aeo-audit
// Deploy via: supabase functions deploy run-aeo-audit

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  MAX_RESPONSE_BYTES,
  pinnedHttpsGet,
  resolveAndPinPublicIp,
  validateAuditTargetUrl,
  type DnsResolver,
} from './security.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PLAN_MONTHLY_AUDIT_LIMITS: Record<string, number> = {
  starter: 2,
  growth: 40,
  agency: 200,
  enterprise: 1000,
};

const denoResolver: DnsResolver = {
  resolveA: (host) => Deno.resolveDns(host, 'A'),
  resolveAaaa: (host) => Deno.resolveDns(host, 'AAAA'),
  resolveCname: (host) => Deno.resolveDns(host, 'CNAME'),
};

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
    const authHeader = req.headers.get('Authorization') ?? '';

    if (!supabaseUrl || !supabaseAnonKey || !supabaseSecretKey) {
      return new Response(JSON.stringify({ error: 'Server configuration error.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Authentication required.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid user session.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as { workspaceId?: unknown; domain?: unknown };
    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim() : '';
    const rawDomain = typeof body.domain === 'string' ? body.domain.trim().slice(0, 160) : '';

    if (!UUID_RE.test(workspaceId) || !rawDomain) {
      return new Response(JSON.stringify({ error: 'Valid workspaceId and domain are required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify ownership via RLS on userClient
    const { data: workspace, error: wsErr } = await userClient
      .from('workspaces')
      .select('id, owner_id, domain, plan, status, audit_pages_limit, audit_runs_used_month, last_audit_at')
      .eq('id', workspaceId)
      .single();

    if (wsErr || !workspace) {
      return new Response(JSON.stringify({ error: 'Workspace not found or access denied.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (workspace.status !== 'active') {
      return new Response(JSON.stringify({ error: 'Workspace is currently suspended.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Server-side monthly subscription quota & cooldown enforcement
    const monthlyLimit = PLAN_MONTHLY_AUDIT_LIMITS[workspace.plan] ?? 2;
    const usedThisMonth = Number(workspace.audit_runs_used_month ?? 0);
    if (usedThisMonth >= monthlyLimit) {
      return new Response(
        JSON.stringify({
          error: `Monthly live AEO audit limit (${monthlyLimit}) reached for the ${workspace.plan} plan.`,
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (workspace.last_audit_at) {
      const elapsedMs = Date.now() - new Date(workspace.last_audit_at).getTime();
      if (elapsedMs < 30_000) {
        return new Response(
          JSON.stringify({ error: 'Please wait 30 seconds between live domain scans.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    const urlCheck = validateAuditTargetUrl(rawDomain, workspace.domain);
    if (!urlCheck.ok) {
      return new Response(JSON.stringify({ error: urlCheck.error }), {
        status: urlCheck.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Atomic DNS lookup + pinning to a verified public IP eliminates DNS rebinding (TOCTOU)
    const pinned = await resolveAndPinPublicIp(urlCheck.hostname, denoResolver);
    if (!pinned) {
      return new Response(
        JSON.stringify({ error: 'Target hostname failed public network validation.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const targetHost = urlCheck.hostname;
    const findings: Array<{
      workspace_id: string;
      category: string;
      severity: 'High' | 'Medium' | 'Pass';
      title: string;
      affected_url: string;
      detail: string;
      remediation: string;
    }> = [];

    // 1. Check robots.txt over pinned TLS IP (no redirects, no second DNS resolution)
    try {
      const robotsRes = await pinnedHttpsGet({
        hostname: targetHost,
        pinnedIp: pinned.ip,
        path: '/robots.txt',
        timeoutMs: 4000,
        maxBytes: MAX_RESPONSE_BYTES,
      });
      const robotsTxt = robotsRes.status === 200 ? robotsRes.body : '';
      const blocksAi =
        /Disallow:\s*\/\s*$/im.test(robotsTxt) &&
        /OAI-SearchBot|PerplexityBot|GPTBot|ClaudeBot/i.test(robotsTxt);

      findings.push({
        workspace_id: workspace.id,
        category: 'Indexability',
        severity: blocksAi ? 'High' : 'Pass',
        title: blocksAi
          ? 'AI retrieval user-agents appear restricted in robots.txt'
          : 'robots.txt allows public retrieval paths',
        affected_url: '/robots.txt',
        detail:
          robotsRes.status === 200
            ? 'Checked robots.txt directives for public AI search crawlers.'
            : `No robots.txt file blocked access (HTTP ${robotsRes.status}).`,
        remediation: blocksAi
          ? 'Permit /docs/, /pricing, and product pages for OAI-SearchBot and PerplexityBot.'
          : 'Keep public product and documentation paths accessible.',
      });
    } catch {
      findings.push({
        workspace_id: workspace.id,
        category: 'Indexability',
        severity: 'Medium',
        title: 'Could not verify robots.txt within timeout',
        affected_url: '/robots.txt',
        detail: 'Target domain did not return robots.txt within 4 seconds.',
        remediation: 'Ensure CDN/firewall allows standard crawler requests to /robots.txt.',
      });
    }

    // 2. Inspect Homepage JSON-LD & Canonical metadata over pinned TLS IP
    try {
      const htmlRes = await pinnedHttpsGet({
        hostname: targetHost,
        pinnedIp: pinned.ip,
        path: '/',
        timeoutMs: 5000,
        maxBytes: MAX_RESPONSE_BYTES,
      });
      const html = htmlRes.status >= 200 && htmlRes.status < 300 ? htmlRes.body : '';
      const hasJsonLd = /application\/ld\+json/i.test(html);
      const hasCanonical = /rel=["']canonical["']/i.test(html);

      findings.push({
        workspace_id: workspace.id,
        category: 'Structured Data',
        severity: hasJsonLd ? 'Pass' : 'High',
        title: hasJsonLd
          ? 'JSON-LD structured data detected on homepage'
          : 'Missing JSON-LD structured data on homepage',
        affected_url: '/',
        detail: hasJsonLd
          ? 'Detected <script type="application/ld+json"> metadata.'
          : 'No JSON-LD entity graph found on homepage HTML.',
        remediation: hasJsonLd
          ? 'Verify FAQPage and SoftwareApplication properties cover pricing & features.'
          : 'Add Organization, Product/SoftwareApplication, and FAQPage JSON-LD schema.',
      });

      findings.push({
        workspace_id: workspace.id,
        category: 'Technical',
        severity: hasCanonical ? 'Pass' : 'Medium',
        title: hasCanonical
          ? 'Canonical URL tag verified'
          : 'Missing canonical link tag on homepage',
        affected_url: '/',
        detail: hasCanonical
          ? 'Found rel="canonical" link tag.'
          : 'Pages without canonical tags risk duplicate URL fragmentation in citations.',
        remediation: `Add <link rel="canonical" href="https://${targetHost}/" />.`,
      });
    } catch {
      // Unreachable target handled safely without leaking internal details
    }

    const adminClient = createClient(supabaseUrl, supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (findings.length > 0) {
      await adminClient.from('audit_findings').insert(findings);
    }

    await Promise.all([
      adminClient
        .from('workspaces')
        .update({
          audit_runs_used_month: usedThisMonth + 1,
          last_audit_at: new Date().toISOString(),
        })
        .eq('id', workspace.id),
      adminClient
        .from('profiles')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', userData.user.id),
    ]);

    return new Response(
      JSON.stringify({
        ok: true,
        domain: targetHost,
        pageAllowance: workspace.audit_pages_limit,
        runsRemainingMonth: Math.max(0, monthlyLimit - (usedThisMonth + 1)),
        findingsCount: findings.length,
        findings,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch {
    return new Response(
      JSON.stringify({ error: 'Audit request could not be completed.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
