// Supabase Edge Function: run-aeo-audit
// Deploy via: supabase functions deploy run-aeo-audit

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const authHeader = req.headers.get('Authorization') ?? '';

    if (!authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Authentication required.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const client = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await client.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid user session.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as { workspaceId?: string; domain?: string };
    const workspaceId = body.workspaceId?.trim();
    const rawDomain = body.domain?.trim() || '';

    if (!workspaceId || !rawDomain) {
      return new Response(JSON.stringify({ error: 'workspaceId and domain are required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify ownership via RLS
    const { data: workspace, error: wsErr } = await client
      .from('workspaces')
      .select('id, domain, plan, audit_pages_limit')
      .eq('id', workspaceId)
      .single();

    if (wsErr || !workspace) {
      return new Response(JSON.stringify({ error: 'Workspace not found or access denied.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const normalized = rawDomain.startsWith('http') ? rawDomain : `https://${rawDomain}`;
    const parsedUrl = new URL(normalized);
    if (parsedUrl.protocol !== 'https:' || isBlockedPrivateHost(parsedUrl.hostname)) {
      return new Response(JSON.stringify({ error: 'Only public HTTPS domains are permitted.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const findings: Array<{
      workspace_id: string;
      category: string;
      severity: 'High' | 'Medium' | 'Pass';
      title: string;
      affected_url: string;
      detail: string;
      remediation: string;
    }> = [];

    // 1. Check robots.txt
    try {
      const robotsRes = await fetch(`https://${parsedUrl.hostname}/robots.txt`, {
        signal: AbortSignal.timeout(4000),
      });
      const robotsTxt = robotsRes.ok ? await robotsRes.text() : '';
      const blocksAi = /Disallow:\s*\/\s*$/im.test(robotsTxt) && /OAI-SearchBot|PerplexityBot|GPTBot/i.test(robotsTxt);
      findings.push({
        workspace_id: workspace.id,
        category: 'Indexability',
        severity: blocksAi ? 'High' : 'Pass',
        title: blocksAi
          ? 'AI retrieval user-agents appear restricted in robots.txt'
          : 'robots.txt allows public retrieval paths',
        affected_url: '/robots.txt',
        detail: robotsRes.ok
          ? 'Checked robots.txt directives for public AI search crawlers.'
          : 'No robots.txt file blocked access (HTTP ' + robotsRes.status + ').',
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

    // 2. Inspect Homepage JSON-LD & Canonical metadata
    try {
      const htmlRes = await fetch(`https://${parsedUrl.hostname}/`, {
        signal: AbortSignal.timeout(5000),
      });
      const html = htmlRes.ok ? await htmlRes.text() : '';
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
        remediation: 'Add <link rel="canonical" href="https://' + parsedUrl.hostname + '/" />.',
      });
    } catch {
      // Ignore unreachable page gracefully
    }

    if (findings.length > 0) {
      await client.from('audit_findings').insert(findings);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        domain: parsedUrl.hostname,
        pageAllowance: workspace.audit_pages_limit,
        findingsCount: findings.length,
        findings,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected audit error.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
