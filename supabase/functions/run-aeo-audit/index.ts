// Supabase Edge Function: run-aeo-audit
// Deploy via: supabase functions deploy run-aeo-audit

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MAX_RESPONSE_BYTES = 262_144; // 256 KB cap
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PLAN_MONTHLY_AUDIT_LIMITS: Record<string, number> = {
  starter: 2,
  growth: 40,
  agency: 200,
  enterprise: 1000,
};

function buildCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigin = (
    Deno.env.get('ALLOWED_ORIGIN') ||
    Deno.env.get('APP_URL') ||
    ''
  ).trim();
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const allowOrigin =
    configuredOrigin && reqOrigin === configuredOrigin
      ? reqOrigin
      : configuredOrigin || reqOrigin || 'https://localhost';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function isBlockedIpv4(ip: string): boolean {
  const match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return true;
  const nums = match.slice(1).map(Number);
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = nums;
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // RFC1918
    a === 127 || // Loopback
    (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64.0.0/10
    (a === 169 && b === 254) || // Link-local & cloud metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) || // RFC1918
    (a === 192 && b === 168) || // RFC1918
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) || // Benchmarking
    a >= 224 // Multicast & reserved
  );
}

function isBlockedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA fc00::/7
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // Link-local fe80::/10
  }
  if (lower.startsWith('ff')) return true; // Multicast
  if (lower.startsWith('::ffff:')) {
    const mappedV4 = lower.slice(7);
    return isBlockedIpv4(mappedV4);
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.arpa') ||
    !lower.includes('.')
  ) {
    return true;
  }
  // Reject raw IPv4 / IPv6 / decimal / hex IP literals outright
  if (/^\d+$/.test(lower) || /^0x[0-9a-f]+$/i.test(lower)) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(lower)) return true;
  if (lower.includes(':')) return true;
  return false;
}

async function resolveAndVerifyPublicDns(hostname: string): Promise<boolean> {
  let validCount = 0;

  try {
    const aRecords = await Deno.resolveDns(hostname, 'A');
    for (const ip of aRecords) {
      if (isBlockedIpv4(ip)) return false;
      validCount += 1;
    }
  } catch {
    // No A record or lookup skipped
  }

  try {
    const aaaaRecords = await Deno.resolveDns(hostname, 'AAAA');
    for (const ip of aaaaRecords) {
      if (isBlockedIpv6(ip)) return false;
      validCount += 1;
    }
  } catch {
    // No AAAA record or lookup skipped
  }

  return validCount > 0;
}

function isDomainAuthorizedForWorkspace(targetHost: string, workspaceDomain: string): boolean {
  const cleanTarget = targetHost.toLowerCase().replace(/^www\./, '');
  const cleanWs = workspaceDomain.toLowerCase().trim().replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
  if (!cleanWs) return false;
  return cleanTarget === cleanWs || cleanTarget.endsWith(`.${cleanWs}`);
}

async function readTextBounded(res: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let output = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      output += decoder.decode(value.slice(0, maxBytes - (total - value.byteLength)), { stream: false });
      await reader.cancel();
      break;
    }
    output += decoder.decode(value, { stream: true });
  }
  return output;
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

    if (!supabaseUrl || !supabaseAnonKey) {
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

    const normalizedInput = rawDomain.startsWith('http') ? rawDomain : `https://${rawDomain}`;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(normalizedInput);
    } catch {
      return new Response(JSON.stringify({ error: 'Malformed domain format.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.username ||
      parsedUrl.password ||
      (parsedUrl.port && parsedUrl.port !== '443') ||
      isBlockedHostname(parsedUrl.hostname)
    ) {
      return new Response(JSON.stringify({ error: 'Only public HTTPS domains on port 443 are permitted.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!isDomainAuthorizedForWorkspace(parsedUrl.hostname, workspace.domain)) {
      return new Response(
        JSON.stringify({
          error: 'Audits are restricted to the domain registered on this workspace.',
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const dnsSafe = await resolveAndVerifyPublicDns(parsedUrl.hostname);
    if (!dnsSafe) {
      return new Response(
        JSON.stringify({ error: 'Target hostname failed public network validation.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const targetHost = parsedUrl.hostname;
    const findings: Array<{
      workspace_id: string;
      category: string;
      severity: 'High' | 'Medium' | 'Pass';
      title: string;
      affected_url: string;
      detail: string;
      remediation: string;
    }> = [];

    // 1. Check robots.txt without following external redirects
    try {
      const robotsRes = await fetch(`https://${targetHost}/robots.txt`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(4000),
      });
      const robotsTxt = robotsRes.status === 200 ? await readTextBounded(robotsRes) : '';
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

    // 2. Inspect Homepage JSON-LD & Canonical metadata (redirect: manual prevents redirect SSRF)
    try {
      const htmlRes = await fetch(`https://${targetHost}/`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      const html = htmlRes.status >= 200 && htmlRes.status < 300 ? await readTextBounded(htmlRes) : '';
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
      // Unreachable target handled safely without leaking internal error details
    }

    const adminClient = supabaseSecretKey
      ? createClient(supabaseUrl, supabaseSecretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : userClient;

    if (findings.length > 0) {
      await adminClient.from('audit_findings').insert(findings);
    }

    await adminClient
      .from('workspaces')
      .update({
        audit_runs_used_month: usedThisMonth + 1,
        last_audit_at: new Date().toISOString(),
      })
      .eq('id', workspace.id);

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
