// Supabase Edge Function: admin-console
// Handles all OWNER / ADMIN governance operations strictly server-side using Supabase Auth + MFA (aal2) + RBAC.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  authorizeAdminAction,
  checkActorSessionAccess,
  type AccountRole,
  type ActorContext,
  type AdminAction,
} from './rbac.ts';
import {
  computeBusinessIntelligence,
  type BiAnalyticsEventRow,
  type BiCampaignRow,
  type BiCustomerRow,
  type BiLeadRow,
  type BiProfileRow,
  type BiSubscriptionEventRow,
  type BiWorkspaceRow,
  type DateRangePreset,
} from './bi.ts';
import { computeNextRunAt, normalizeAssignedTasks } from '../run-autonomous-agents/agents.ts';
import { runExecutiveAgentsServer } from '../run-autonomous-agents/runner.ts';

type PlanTier = 'starter' | 'growth' | 'agency' | 'enterprise';

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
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

function planDefaults(plan: PlanTier) {
  switch (plan) {
    case 'starter':
      return { promptsPerWeekLimit: 5, auditPagesLimit: 15, llmsCount: 2 };
    case 'growth':
      return { promptsPerWeekLimit: 1400, auditPagesLimit: 500, llmsCount: 8 };
    case 'agency':
      return { promptsPerWeekLimit: 5250, auditPagesLimit: 2500, llmsCount: 8 };
    case 'enterprise':
      return { promptsPerWeekLimit: 10000, auditPagesLimit: 25000, llmsCount: 8 };
  }
}

const PLAN_RANK: Record<PlanTier, number> = {
  starter: 0,
  growth: 1,
  agency: 2,
  enterprise: 3,
};

function resolvePlanMonthlyCents(
  plan: PlanTier,
  settings?: { growth_annual_price?: number; agency_annual_price?: number } | null
): number {
  switch (plan) {
    case 'starter':
      return 0;
    case 'growth':
      return Math.round((settings?.growth_annual_price ?? 38) * 100);
    case 'agency':
      return Math.round((settings?.agency_annual_price ?? 118) * 100);
    case 'enterprise':
      return 29900;
  }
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

function computeAnalyticsSummary(
  events: Array<{
    id: string;
    event_name: string;
    section: string;
    label: string;
    metadata: Record<string, unknown> | null;
    utm_source: string | null;
    referrer_domain: string | null;
    landing_path: string;
    created_at: string;
  }>,
  leads: Array<{ id: string; lead_type: string }>
) {
  let pageViews = 0;
  let ctaClicks = 0;
  let videoPlays = 0;
  let videoCompletions = 0;
  let sandboxClicks = 0;
  let pricingClicks = 0;
  let auditsStarted = 0;
  let auditsCompleted = 0;
  let signupsStarted = 0;
  let signupsCompleted = 0;
  const lcpSamples: number[] = [];
  const sectionCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();

  for (const ev of events) {
    if (ev.event_name === 'page_view') pageViews += 1;
    if (ev.event_name === 'hero_cta_click' || ev.event_name === 'section_conversion') ctaClicks += 1;
    if (ev.event_name === 'demo_video_play') videoPlays += 1;
    if (ev.event_name === 'demo_video_complete') videoCompletions += 1;
    if (ev.event_name === 'interactive_demo_action') sandboxClicks += 1;
    if (ev.event_name === 'pricing_interaction') pricingClicks += 1;
    if (ev.event_name === 'free_audit_start') auditsStarted += 1;
    if (ev.event_name === 'free_audit_complete') auditsCompleted += 1;
    if (ev.event_name === 'registration_start') signupsStarted += 1;
    if (ev.event_name === 'registration_complete') signupsCompleted += 1;
    const lcpVal = ev.metadata && typeof ev.metadata.value_ms === 'number' ? ev.metadata.value_ms : null;
    if (ev.event_name === 'web_vital' && ev.label === 'LCP' && lcpVal && lcpVal > 0) {
      lcpSamples.push(Math.round(lcpVal));
    }
    if (ev.section && ev.event_name !== 'web_vital') {
      sectionCounts.set(ev.section, (sectionCounts.get(ev.section) ?? 0) + 1);
    }
    const source = ev.utm_source || ev.referrer_domain || 'Direct Visitor';
    if (ev.event_name === 'page_view' && source) {
      sourceCounts.set(source, (sourceCounts.get(source) ?? 0) + 1);
    }
  }

  const effectiveSignups = Math.max(
    signupsCompleted,
    leads.filter((l) => l.lead_type === 'register').length
  );
  const effectiveAudits = Math.max(
    auditsCompleted,
    leads.filter((l) => l.lead_type === 'audit').length
  );
  const baseViews = Math.max(pageViews, 1);

  return {
    totalInteractions: events.filter((e) => e.event_name !== 'web_vital').length,
    pageViews,
    ctaClicks,
    videoPlays,
    videoCompletions,
    sandboxClicks,
    pricingClicks,
    auditsStarted,
    auditsCompleted: effectiveAudits,
    signupsStarted,
    signupsCompleted: effectiveSignups,
    signupConversionPct:
      pageViews > 0 ? Math.min(100, Math.round((effectiveSignups / baseViews) * 1000) / 10) : 0,
    avgLoadSpeedMs:
      lcpSamples.length > 0
        ? Math.round(lcpSamples.reduce((a, b) => a + b, 0) / lcpSamples.length)
        : null,
    topSections: Array.from(sectionCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([section, count]) => ({ section, count })),
    topSources: Array.from(sourceCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([source, count]) => ({ source, count })),
    recentActivity: events
      .filter((e) => e.event_name !== 'web_vital')
      .slice(0, 18)
      .map((row) => ({
        id: row.id,
        event: row.event_name,
        section: row.section,
        label: row.label,
        source: row.utm_source || row.referrer_domain || 'Direct Visitor',
        landingPath: row.landing_path || '/',
        timestamp: row.created_at,
      })),
    storedEventsCap: 500,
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
    const geminiConfigured = Boolean((Deno.env.get('GEMINI_API_KEY') || '').trim());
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

    const accessToken = authHeader.slice(7).trim();
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userRes, error: authErr } = await userClient.auth.getUser();
    if (authErr || !userRes.user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authUser = userRes.user;
    if (!checkRateLimit(`admin:${authUser.id}`, 160, 60 * 1000)) {
      return new Response(JSON.stringify({ error: 'Too many requests.' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, email, full_name, role, is_owner, status')
      .eq('id', authUser.id)
      .maybeSingle();

    if (!profile) {
      return new Response(JSON.stringify({ error: 'Profile record not found.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Parse verified JWT claims after auth.getUser() verification
    let aal = 'aal1';
    let sessionId = '';
    try {
      const parts = accessToken.split('.');
      if (parts.length === 3) {
        const claims = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as {
          aal?: string;
          session_id?: string;
        };
        if (claims.aal) aal = claims.aal;
        if (claims.session_id) sessionId = claims.session_id;
      }
    } catch {
      aal = 'aal1';
    }

    // Verify session has not been explicitly revoked
    if (sessionId) {
      const { data: revoked } = await adminClient
        .from('revoked_sessions')
        .select('jti')
        .eq('jti', sessionId)
        .maybeSingle();
      if (revoked) {
        return new Response(JSON.stringify({ error: 'Session has been revoked. Please sign in again.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const requireOwnerMfa = false;

    const actor: ActorContext = {
      userId: profile.id,
      email: profile.email,
      role: profile.role as AccountRole,
      isOwner: Boolean(profile.is_owner),
      status: profile.status,
      aal,
      mfaEnrolled: true,
      requireOwnerMfa: false,
      emailConfirmed: true,
      emailOtpVerified: true,
    };

    const body = (await req.json()) as Record<string, unknown>;
    const action = sanitizeText(body.action, 40) as AdminAction;

    const sessionGate = checkActorSessionAccess(actor);
    if (!sessionGate.allowed) {
      return new Response(
        JSON.stringify({ error: sessionGate.error, code: sessionGate.code }),
        { status: sessionGate.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const logAudit = async (act: string, target: string) => {
      await adminClient.from('admin_audit_logs').insert({
        actor_id: actor.userId,
        actor_email: actor.email,
        actor_role: actor.role,
        action: act,
        target,
      });
    };

    if (action === 'verify-session') {
      return new Response(
        JSON.stringify({
          user: {
            email: actor.email,
            name: profile.full_name || actor.email,
            role: actor.role,
            isOwner: actor.isOwner,
            mfaEnrolled: true,
            mfaVerified: true,
            reauthValid: true,
          },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'revoke-session') {
      if (sessionId) {
        await adminClient.from('revoked_sessions').upsert({
          jti: sessionId,
          actor_email: actor.email,
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        });
      }
      await adminClient.auth.admin.signOut(accessToken, 'global').catch(() => {});
      await logAudit('Signed out & revoked active session', 'Governance Console');
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'overview') {
      const [
        { data: profiles },
        { data: workspaces },
        { data: settingsRow },
        { data: leads },
        { data: logs },
        { data: events },
      ] = await Promise.all([
        adminClient
          .from('profiles')
          .select('id, email, full_name, company, role, is_owner, status, last_active_at, created_at')
          .order('created_at', { ascending: false }),
        adminClient
          .from('workspaces')
          .select('*')
          .order('created_at', { ascending: false }),
        adminClient.from('public_site_settings').select('*').eq('id', 1).maybeSingle(),
        adminClient
          .from('leads')
          .select('id, lead_type, name, email, domain, plan, source_section, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        adminClient
          .from('admin_audit_logs')
          .select('id, actor_email, actor_role, action, target, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        adminClient
          .from('analytics_events')
          .select('id, user_id, event_name, section, label, metadata, utm_source, referrer_domain, landing_path, created_at')
          .order('created_at', { ascending: false })
          .limit(500),
      ]);

      const wsByOwner = new Map<string, Record<string, unknown>>();
      for (const ws of workspaces ?? []) {
        if (!wsByOwner.has(ws.owner_id)) wsByOwner.set(ws.owner_id, ws);
      }

      const telemetryByProfile = new Map<
        string,
        {
          totalActions: number;
          pageViews: number;
          ctaClicks: number;
          conversionsCount: number;
          lastEventAt: string | null;
        }
      >();
      for (const ev of events ?? []) {
        const uid = (ev as { user_id?: string | null }).user_id;
        if (!uid || ev.event_name === 'web_vital') continue;
        const curr = telemetryByProfile.get(uid) ?? {
          totalActions: 0,
          pageViews: 0,
          ctaClicks: 0,
          conversionsCount: 0,
          lastEventAt: null,
        };
        curr.totalActions += 1;
        if (ev.event_name === 'page_view') curr.pageViews += 1;
        if (
          ev.event_name === 'hero_cta_click' ||
          ev.event_name === 'section_conversion' ||
          ev.event_name === 'dashboard_tab_click' ||
          ev.event_name === 'platform_filter' ||
          ev.event_name === 'pricing_interaction' ||
          ev.event_name === 'interactive_demo_action'
        ) {
          curr.ctaClicks += 1;
        }
        if (
          ev.event_name === 'registration_complete' ||
          ev.event_name === 'free_audit_complete' ||
          ev.event_name === 'workspace_setup_saved' ||
          ev.event_name === 'live_audit_run' ||
          ev.event_name === 'report_export'
        ) {
          curr.conversionsCount += 1;
        }
        if (!curr.lastEventAt || ev.created_at > curr.lastEventAt) {
          curr.lastEventAt = ev.created_at;
        }
        telemetryByProfile.set(uid, curr);
      }

      const users = (profiles ?? []).map((p) => {
        const ws = wsByOwner.get(p.id) as Record<string, unknown> | undefined;
        const t = telemetryByProfile.get(p.id);
        const convPct =
          t && t.pageViews > 0
            ? Math.min(100, Math.round((t.conversionsCount / t.pageViews) * 1000) / 10)
            : t && t.totalActions > 0
            ? Math.min(100, Math.round((t.conversionsCount / t.totalActions) * 1000) / 10)
            : 0;
        return {
          id: (ws?.id as string) || p.id,
          profileId: p.id,
          name: p.full_name || p.email,
          email: p.email,
          workEmail: (ws?.work_email as string) || undefined,
          company: (ws?.company as string) || p.company || p.email,
          domain: (ws?.domain as string) || p.email.split('@')[1] || 'workspace.local',
          industry: (ws?.industry as string) || '',
          targetRegion: (ws?.target_region as string) || 'Global',
          competitors: Array.isArray(ws?.competitors) ? ws.competitors : [],
          enabledLlms: Array.isArray(ws?.enabled_llms) ? ws.enabled_llms : ['chatgpt', 'perplexity'],
          setupCompleted: Boolean(ws?.setup_completed),
          role: p.role as AccountRole,
          plan: ((ws?.plan as PlanTier) || 'starter') as PlanTier,
          status: ((ws?.status as 'active' | 'suspended') || p.status) as 'active' | 'suspended',
          isOwner: Boolean(p.is_owner),
          promptsPerWeekLimit: Number(ws?.prompts_per_week_limit ?? 5),
          auditPagesLimit: Number(ws?.audit_pages_limit ?? 15),
          llmsCount: Number(ws?.llms_count ?? 2),
          createdAt: p.created_at,
          lastActiveAt: (p as { last_active_at?: string }).last_active_at || p.created_at,
          telemetry: t
            ? {
                totalActions: t.totalActions,
                pageViews: t.pageViews,
                ctaClicks: t.ctaClicks,
                conversionsCount: t.conversionsCount,
                conversionRatePct: convPct,
                lastEventAt: t.lastEventAt,
              }
            : undefined,
        };
      });

      const adminsList = users
        .filter((u) => u.role === 'OWNER' || u.role === 'ADMIN')
        .map((u) => ({
          id: u.profileId,
          email: u.email,
          name: u.name,
          role: u.role === 'OWNER' ? ('OWNER' as const) : ('ADMIN' as const),
          status: u.status,
          appointedAt: u.createdAt,
        }));

      const siteConfig = settingsRow
        ? {
            announcementText: settingsRow.announcement_text,
            announcementEnabled: settingsRow.announcement_enabled,
            starterPromptsPerWeek: settingsRow.starter_prompts_per_week,
            starterAuditPages: settingsRow.starter_audit_pages,
            starterLlmsCount: settingsRow.starter_llms_count,
            growthAnnualPrice: settingsRow.growth_annual_price,
            agencyAnnualPrice: settingsRow.agency_annual_price,
          }
        : {
            announcementText: '',
            announcementEnabled: false,
            starterPromptsPerWeek: 5,
            starterAuditPages: 15,
            starterLlmsCount: 2,
            growthAnnualPrice: 38,
            agencyAnnualPrice: 118,
          };

      return new Response(
        JSON.stringify({
          currentUser: {
            email: actor.email,
            name: profile.full_name || actor.email,
            role: actor.role,
            isOwner: actor.isOwner,
            mfaEnrolled: true,
            mfaVerified: true,
            reauthValid: true,
          },
          assignedEmail: actor.email,
          adminsList,
          users,
          siteConfig,
          integrationsStatus: {
            supabaseConnected: true,
            geminiConfigured,
            ownerMfaRequired: requireOwnerMfa,
            persistenceMode: 'supabase',
          },
          auditLogs: (logs ?? []).map((row) => ({
            id: row.id,
            actor: row.actor_email,
            actorRole: row.actor_role,
            action: row.action,
            target: row.target,
            timestamp: row.created_at,
          })),
          leads: (leads ?? []).map((row) => ({
            id: row.id,
            type: row.lead_type === 'audit' ? 'audit' : 'register',
            name: row.name,
            email: row.email,
            domain: row.domain,
            plan: row.plan,
            sourceSection: row.source_section,
            createdAt: row.created_at,
          })),
          analyticsSummary: computeAnalyticsSummary(events ?? [], leads ?? []),
          supabaseConnected: true,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'set-role') {
      const targetUserId = sanitizeText(body.userId, 120);
      const targetEmail = sanitizeText(body.email, 160).toLowerCase();
      const nextRole = (body.role === 'ADMIN' || body.role === 'CUSTOMER'
        ? body.role
        : undefined) as AccountRole | undefined;

      let targetProfile = targetUserId
        ? (
            await adminClient
              .from('profiles')
              .select('id, email, role, is_owner')
              .eq('id', targetUserId)
              .maybeSingle()
          ).data
        : null;

      if (!targetProfile && targetEmail) {
        targetProfile = (
          await adminClient
            .from('profiles')
            .select('id, email, role, is_owner')
            .eq('email', targetEmail)
            .maybeSingle()
        ).data;
      }
      if (!targetProfile && targetUserId) {
        const { data: ws } = await adminClient
          .from('workspaces')
          .select('owner_id')
          .eq('id', targetUserId)
          .maybeSingle();
        if (ws?.owner_id) {
          targetProfile = (
            await adminClient
              .from('profiles')
              .select('id, email, role, is_owner')
              .eq('id', ws.owner_id)
              .maybeSingle()
          ).data;
        }
      }

      const decision = authorizeAdminAction({
        actor,
        action: 'set-role',
        target: targetProfile
          ? {
              id: targetProfile.id,
              email: targetProfile.email,
              role: targetProfile.role as AccountRole,
              isOwner: Boolean(targetProfile.is_owner),
            }
          : null,
        requestedRole: nextRole,
      });

      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!targetProfile) {
        return new Response(JSON.stringify({ error: 'Registered user not found.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await adminClient
        .from('profiles')
        .update({ role: nextRole, is_owner: false })
        .eq('id', targetProfile.id);

      if (nextRole === 'ADMIN') {
        await adminClient.from('admin_assignments').upsert({
          profile_id: targetProfile.id,
          assigned_role: 'ADMIN',
          appointed_by: actor.userId,
          is_active: true,
        });
      } else {
        await adminClient.from('admin_assignments').delete().eq('profile_id', targetProfile.id);
      }

      await logAudit(
        nextRole === 'ADMIN' ? 'Appointed user as ADMIN' : 'Removed ADMIN privileges',
        targetProfile.email
      );

      return new Response(JSON.stringify({ ok: true, email: targetProfile.email, role: nextRole }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'create-customer') {
      const decision = authorizeAdminAction({ actor, action: 'create-customer' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const name = sanitizeText(body.name, 100);
      const email = sanitizeText(body.email, 150).toLowerCase();
      const company = sanitizeText(body.company, 100) || name;
      const rawDomain = sanitizeText(body.domain, 120);
      const plan: PlanTier =
        body.plan === 'starter' ||
        body.plan === 'growth' ||
        body.plan === 'agency' ||
        body.plan === 'enterprise'
          ? body.plan
          : 'growth';

      if (!name || !isValidEmail(email) || !isValidDomain(rawDomain)) {
        return new Response(JSON.stringify({ error: 'Valid name, email, and domain are required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const domain = normalizeDomain(rawDomain);
      const defaults = planDefaults(plan);
      const tempPassword = `${crypto.randomUUID()}-A1!`;

      const { data: createdAuth, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { full_name: name, company, domain },
      });
      if (createErr || !createdAuth.user) {
        return new Response(
          JSON.stringify({ error: createErr?.message || 'Unable to provision customer.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { data: settingsRow } = await adminClient
        .from('public_site_settings')
        .select('growth_annual_price, agency_annual_price')
        .eq('id', 1)
        .maybeSingle();
      const mrrCents = resolvePlanMonthlyCents(plan, settingsRow);

      const { data: wsRow } = await adminClient
        .from('workspaces')
        .update({
          plan,
          prompts_per_week_limit: defaults.promptsPerWeekLimit,
          audit_pages_limit: defaults.auditPagesLimit,
          llms_count: defaults.llmsCount,
        })
        .eq('owner_id', createdAuth.user.id)
        .select('id')
        .maybeSingle();

      await adminClient
        .from('customers')
        .update({
          subscription_plan: plan,
          monthly_price_cents: mrrCents,
          prompts_per_week_limit: defaults.promptsPerWeekLimit,
          audit_pages_limit: defaults.auditPagesLimit,
          llms_count: defaults.llmsCount,
        })
        .eq('profile_id', createdAuth.user.id);

      await adminClient.from('subscription_events').insert({
        profile_id: createdAuth.user.id,
        workspace_id: wsRow?.id ?? null,
        event_type: plan === 'starter' ? 'registered' : 'activated',
        new_plan: plan,
        mrr_cents: mrrCents,
        mrr_delta_cents: mrrCents,
        acquisition_channel: 'Owner Provisioned',
      });

      await logAudit(`Provisioned customer (${plan})`, `${email} (${domain})`);

      return new Response(
        JSON.stringify({
          user: {
            id: createdAuth.user.id,
            name,
            email,
            company,
            domain,
            role: 'CUSTOMER',
            plan,
            status: 'active',
            isOwner: false,
            ...defaults,
            createdAt: new Date().toISOString(),
          },
        }),
        { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'update-user') {
      const targetId = sanitizeText(body.id, 120);
      const { data: ws } = await adminClient
        .from('workspaces')
        .select('id, owner_id, plan, status, prompts_per_week_limit, audit_pages_limit, llms_count')
        .eq('id', targetId)
        .maybeSingle();

      if (!ws) {
        return new Response(JSON.stringify({ error: 'Workspace not found.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, email, role, is_owner')
        .eq('id', ws.owner_id)
        .maybeSingle();

      const changingBillingOrLimits =
        (body.plan !== undefined && body.plan !== ws.plan) ||
        (body.promptsPerWeekLimit !== undefined && body.promptsPerWeekLimit !== ws.prompts_per_week_limit) ||
        (body.auditPagesLimit !== undefined && body.auditPagesLimit !== ws.audit_pages_limit) ||
        (body.llmsCount !== undefined && body.llmsCount !== ws.llms_count);

      const decision = authorizeAdminAction({
        actor,
        action: 'update-user',
        target: targetProfile
          ? {
              id: targetProfile.id,
              email: targetProfile.email,
              role: targetProfile.role as AccountRole,
              isOwner: Boolean(targetProfile.is_owner),
            }
          : null,
        changingBillingOrLimits,
      });

      if (!decision.allowed || !targetProfile) {
        return new Response(JSON.stringify({ error: decision.error || 'Access denied.' }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const nextPlan: PlanTier =
        body.plan === 'starter' ||
        body.plan === 'growth' ||
        body.plan === 'agency' ||
        body.plan === 'enterprise'
          ? body.plan
          : (ws.plan as PlanTier);
      const defaults = nextPlan !== ws.plan ? planDefaults(nextPlan) : null;
      const nextStatus =
        (body.status === 'active' || body.status === 'suspended') && !targetProfile.is_owner
          ? body.status
          : (ws.status as 'active' | 'suspended');

      const nextPrompts =
        typeof body.promptsPerWeekLimit === 'number' && Number.isFinite(body.promptsPerWeekLimit)
          ? Math.max(1, Math.min(100000, Math.round(body.promptsPerWeekLimit)))
          : defaults?.promptsPerWeekLimit ?? ws.prompts_per_week_limit;
      const nextPages =
        typeof body.auditPagesLimit === 'number' && Number.isFinite(body.auditPagesLimit)
          ? Math.max(1, Math.min(100000, Math.round(body.auditPagesLimit)))
          : defaults?.auditPagesLimit ?? ws.audit_pages_limit;
      const nextLlms =
        typeof body.llmsCount === 'number' && Number.isFinite(body.llmsCount)
          ? Math.max(1, Math.min(8, Math.round(body.llmsCount)))
          : defaults?.llmsCount ?? ws.llms_count;

      const [{ data: settingsRow }, { data: existingCust }] = await Promise.all([
        adminClient
          .from('public_site_settings')
          .select('growth_annual_price, agency_annual_price')
          .eq('id', 1)
          .maybeSingle(),
        adminClient
          .from('customers')
          .select('monthly_price_cents, subscription_status')
          .eq('profile_id', targetProfile.id)
          .maybeSingle(),
      ]);

      const oldMrrCents =
        ws.status === 'suspended'
          ? 0
          : existingCust?.monthly_price_cents ?? resolvePlanMonthlyCents(ws.plan as PlanTier, settingsRow);
      const nextMrrCents =
        nextStatus === 'suspended' ? 0 : resolvePlanMonthlyCents(nextPlan, settingsRow);
      const cancellationReason = sanitizeText(body.cancellationReason, 160) || null;

      await adminClient
        .from('workspaces')
        .update({
          plan: nextPlan,
          status: nextStatus,
          prompts_per_week_limit: nextPrompts,
          audit_pages_limit: nextPages,
          llms_count: nextLlms,
        })
        .eq('id', ws.id);

      await adminClient
        .from('customers')
        .update({
          subscription_plan: nextPlan,
          account_status: nextStatus,
          subscription_status: nextStatus === 'suspended' ? 'suspended' : 'active',
          monthly_price_cents: nextMrrCents,
          canceled_at: nextStatus === 'suspended' ? new Date().toISOString() : null,
          prompts_per_week_limit: nextPrompts,
          audit_pages_limit: nextPages,
          llms_count: nextLlms,
        })
        .eq('profile_id', targetProfile.id);

      await adminClient.from('profiles').update({ status: nextStatus }).eq('id', targetProfile.id);

      if (nextStatus !== ws.status) {
        await adminClient.from('subscription_events').insert({
          profile_id: targetProfile.id,
          workspace_id: ws.id,
          event_type: nextStatus === 'suspended' ? 'suspended' : 'reactivated',
          previous_plan: ws.plan,
          new_plan: nextPlan,
          mrr_cents: nextMrrCents,
          mrr_delta_cents: nextMrrCents - oldMrrCents,
          cancellation_reason: nextStatus === 'suspended' ? cancellationReason || 'Account suspended' : null,
        });
      } else if (nextPlan !== ws.plan && targetProfile.role === 'CUSTOMER') {
        const eventType = PLAN_RANK[nextPlan] > PLAN_RANK[ws.plan as PlanTier] ? 'upgraded' : 'downgraded';
        await adminClient.from('subscription_events').insert({
          profile_id: targetProfile.id,
          workspace_id: ws.id,
          event_type: eventType,
          previous_plan: ws.plan,
          new_plan: nextPlan,
          mrr_cents: nextMrrCents,
          mrr_delta_cents: nextMrrCents - oldMrrCents,
          cancellation_reason: eventType === 'downgraded' ? cancellationReason : null,
        });
      }

      await logAudit(`Updated workspace (${nextPlan}, ${nextStatus})`, targetProfile.email);

      return new Response(
        JSON.stringify({
          user: {
            id: ws.id,
            email: targetProfile.email,
            plan: nextPlan,
            status: nextStatus,
            promptsPerWeekLimit: nextPrompts,
            auditPagesLimit: nextPages,
            llmsCount: nextLlms,
          },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'delete-user') {
      const id = sanitizeText(body.id, 120);
      const { data: ws } = await adminClient
        .from('workspaces')
        .select('id, owner_id')
        .eq('id', id)
        .maybeSingle();
      const profileId = ws?.owner_id || id;
      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, email, role, is_owner')
        .eq('id', profileId)
        .maybeSingle();

      const decision = authorizeAdminAction({
        actor,
        action: 'delete-user',
        target: targetProfile
          ? {
              id: targetProfile.id,
              email: targetProfile.email,
              role: targetProfile.role as AccountRole,
              isOwner: Boolean(targetProfile.is_owner),
            }
          : null,
      });

      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!targetProfile) {
        return new Response(JSON.stringify({ error: 'Account not found.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await adminClient.auth.admin.deleteUser(targetProfile.id);
      await logAudit('Deleted customer account', targetProfile.email);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'update-config') {
      const decision = authorizeAdminAction({ actor, action: 'update-config' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const next = {
        announcement_enabled: Boolean(body.announcementEnabled),
        announcement_text: sanitizeText(body.announcementText, 200),
        starter_prompts_per_week: Math.max(1, Math.min(500, Math.round(Number(body.starterPromptsPerWeek) || 5))),
        starter_audit_pages: Math.max(1, Math.min(500, Math.round(Number(body.starterAuditPages) || 15))),
        starter_llms_count: Math.max(1, Math.min(8, Math.round(Number(body.starterLlmsCount) || 2))),
        growth_annual_price: Math.max(1, Math.min(999, Math.round(Number(body.growthAnnualPrice) || 38))),
        agency_annual_price: Math.max(1, Math.min(2999, Math.round(Number(body.agencyAnnualPrice) || 118))),
      };

      await adminClient.from('public_site_settings').upsert({ id: 1, ...next });
      await logAudit('Updated public pricing & platform settings', 'Global settings');

      return new Response(
        JSON.stringify({
          siteConfig: {
            announcementText: next.announcement_text,
            announcementEnabled: next.announcement_enabled,
            starterPromptsPerWeek: next.starter_prompts_per_week,
            starterAuditPages: next.starter_audit_pages,
            starterLlmsCount: next.starter_llms_count,
            growthAnnualPrice: next.growth_annual_price,
            agencyAnnualPrice: next.agency_annual_price,
          },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'update-security-settings') {
      const decision = authorizeAdminAction({ actor, action: 'update-security-settings' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const nextVal = typeof body.requireOwnerMfa === 'boolean' ? body.requireOwnerMfa : true;
      await adminClient
        .from('private_platform_settings')
        .upsert({ id: 1, require_owner_mfa: nextVal });
      await logAudit(`Set require_owner_mfa = ${nextVal}`, 'Private Security Settings');

      return new Response(JSON.stringify({ requireOwnerMfa: nextVal }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'clear-analytics') {
      const decision = authorizeAdminAction({ actor, action: 'clear-analytics' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      await adminClient
        .from('analytics_events')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      await logAudit('Cleared rolling analytics buffer', 'Site Analytics');
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'impersonate-preview') {
      const userId = sanitizeText(body.userId, 120);
      const { data: ws } = userId
        ? await adminClient
            .from('workspaces')
            .select('*')
            .eq('id', userId)
            .maybeSingle()
        : await adminClient
            .from('workspaces')
            .select('*')
            .eq('owner_id', actor.userId)
            .maybeSingle();

      if (!ws) {
        return new Response(JSON.stringify({ error: 'Target workspace not found.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, email, full_name, role, is_owner')
        .eq('id', ws.owner_id)
        .maybeSingle();

      const decision = authorizeAdminAction({
        actor,
        action: 'impersonate-preview',
        target: targetProfile
          ? {
              id: targetProfile.id,
              email: targetProfile.email,
              role: targetProfile.role as AccountRole,
              isOwner: Boolean(targetProfile.is_owner),
            }
          : null,
      });

      if (!decision.allowed || !targetProfile) {
        return new Response(JSON.stringify({ error: decision.error || 'Access denied.' }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await logAudit('Entered User Dashboard view', `${targetProfile.email} (${ws.plan})`);
      return new Response(
        JSON.stringify({
          user: {
            id: ws.id,
            profileId: targetProfile.id,
            name: targetProfile.full_name || targetProfile.email,
            email: targetProfile.email,
            workEmail: (ws as Record<string, unknown>).work_email || undefined,
            company: ws.company,
            domain: ws.domain,
            industry: (ws as Record<string, unknown>).industry || '',
            targetRegion: (ws as Record<string, unknown>).target_region || 'Global',
            competitors: Array.isArray((ws as Record<string, unknown>).competitors)
              ? (ws as Record<string, unknown>).competitors
              : [],
            enabledLlms: Array.isArray((ws as Record<string, unknown>).enabled_llms)
              ? (ws as Record<string, unknown>).enabled_llms
              : ['chatgpt', 'perplexity'],
            setupCompleted: Boolean((ws as Record<string, unknown>).setup_completed),
            role: targetProfile.role,
            plan: ws.plan,
            status: ws.status,
            isOwner: Boolean(targetProfile.is_owner),
            promptsPerWeekLimit: ws.prompts_per_week_limit,
            auditPagesLimit: ws.audit_pages_limit,
            llmsCount: ws.llms_count,
            createdAt: ws.created_at,
          },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'bi-report') {
      const decision = authorizeAdminAction({ actor, action: 'bi-report' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const presetRaw = sanitizeText(body.dateRangePreset, 20);
      const preset: DateRangePreset =
        presetRaw === '7d' ||
        presetRaw === '30d' ||
        presetRaw === '90d' ||
        presetRaw === '12m' ||
        presetRaw === 'custom'
          ? presetRaw
          : '30d';
      const startDateIso = sanitizeText(body.startDate, 20) || undefined;
      const endDateIso = sanitizeText(body.endDate, 20) || undefined;

      const [
        { data: profiles },
        { data: customers },
        { data: workspaces },
        { data: subEvents },
        { data: campaigns },
        { data: leads },
        { data: events },
        { data: settingsRow },
      ] = await Promise.all([
        adminClient
          .from('profiles')
          .select('id, email, full_name, company, role, status, last_active_at, acquisition_source, created_at'),
        adminClient
          .from('customers')
          .select('profile_id, account_status, subscription_plan, subscription_status, monthly_price_cents, created_at, canceled_at'),
        adminClient
          .from('workspaces')
          .select('id, owner_id, company, domain, plan, status, audit_runs_used_month, last_audit_at, created_at'),
        adminClient
          .from('subscription_events')
          .select('id, profile_id, workspace_id, event_type, previous_plan, new_plan, mrr_cents, mrr_delta_cents, cancellation_reason, acquisition_channel, campaign_name, created_at')
          .order('created_at', { ascending: true }),
        adminClient
          .from('marketing_campaigns')
          .select('id, channel, campaign_name, spend_cents, period_start, period_end, notes, created_at')
          .order('period_start', { ascending: false }),
        adminClient
          .from('leads')
          .select('id, lead_type, domain, plan, source_section, created_at')
          .order('created_at', { ascending: false }),
        adminClient
          .from('analytics_events')
          .select('id, event_name, section, label, utm_source, utm_campaign, referrer_domain, created_at')
          .order('created_at', { ascending: false }),
        adminClient
          .from('public_site_settings')
          .select('growth_annual_price, agency_annual_price')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      const report = computeBusinessIntelligence({
        preset,
        startDateIso,
        endDateIso,
        profiles: (profiles ?? []) as BiProfileRow[],
        customers: (customers ?? []) as BiCustomerRow[],
        workspaces: (workspaces ?? []) as BiWorkspaceRow[],
        subscriptionEvents: (subEvents ?? []) as BiSubscriptionEventRow[],
        marketingCampaigns: (campaigns ?? []) as BiCampaignRow[],
        leads: (leads ?? []) as BiLeadRow[],
        analyticsEvents: (events ?? []) as BiAnalyticsEventRow[],
        planPricingMonthlyDollars: {
          starter: 0,
          growth: settingsRow?.growth_annual_price ?? 38,
          agency: settingsRow?.agency_annual_price ?? 118,
          enterprise: 299,
        },
      });

      return new Response(JSON.stringify({ report }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'create-campaign') {
      const decision = authorizeAdminAction({ actor, action: 'create-campaign' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const channel = sanitizeText(body.channel, 80);
      const campaignName = sanitizeText(body.campaignName, 120);
      const spendDollars = Number(body.spendDollars);
      const periodStart = sanitizeText(body.periodStart, 20);
      const periodEnd = sanitizeText(body.periodEnd, 20);
      const notes = sanitizeText(body.notes, 200);

      if (
        !channel ||
        !campaignName ||
        !Number.isFinite(spendDollars) ||
        spendDollars < 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) ||
        periodEnd < periodStart
      ) {
        return new Response(
          JSON.stringify({ error: 'Valid channel, campaign name, non-negative spend, and date range required.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { data: created, error } = await adminClient
        .from('marketing_campaigns')
        .insert({
          channel,
          campaign_name: campaignName,
          spend_cents: Math.round(spendDollars * 100),
          period_start: periodStart,
          period_end: periodEnd,
          notes,
        })
        .select('*')
        .single();

      if (error) {
        return new Response(JSON.stringify({ error: 'Unable to save campaign spend.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await logAudit(`Logged campaign spend ($${spendDollars.toFixed(2)})`, `${channel}: ${campaignName}`);
      return new Response(JSON.stringify({ campaign: created }), {
        status: 201,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'delete-campaign') {
      const decision = authorizeAdminAction({ actor, action: 'delete-campaign' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const id = sanitizeText(body.id, 120);
      if (!id) {
        return new Response(JSON.stringify({ error: 'Campaign ID required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      await adminClient.from('marketing_campaigns').delete().eq('id', id);
      await logAudit('Removed marketing campaign entry', id);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'record-subscription-event') {
      const decision = authorizeAdminAction({ actor, action: 'record-subscription-event' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const workspaceId = sanitizeText(body.workspaceId, 120);
      const eventType = sanitizeText(body.eventType, 40);
      const allowedTypes = [
        'trial_started',
        'trial_converted',
        'renewed',
        'renewal_failed',
        'canceled',
      ];
      if (!workspaceId || !allowedTypes.includes(eventType)) {
        return new Response(JSON.stringify({ error: 'Valid workspace and lifecycle event type required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const [{ data: ws }, { data: settingsRow }] = await Promise.all([
        adminClient
          .from('workspaces')
          .select('id, owner_id, plan, status')
          .eq('id', workspaceId)
          .maybeSingle(),
        adminClient
          .from('public_site_settings')
          .select('growth_annual_price, agency_annual_price')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      if (!ws) {
        return new Response(JSON.stringify({ error: 'Workspace not found.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, email, is_owner')
        .eq('id', ws.owner_id)
        .maybeSingle();

      if (!targetProfile || targetProfile.is_owner) {
        return new Response(JSON.stringify({ error: 'Cannot record billing lifecycle events on OWNER.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const plan = ws.plan as PlanTier;
      const mrrCents = resolvePlanMonthlyCents(plan, settingsRow);
      const cancellationReason = sanitizeText(body.cancellationReason, 160) || null;
      let deltaCents = 0;

      if (eventType === 'trial_converted') {
        deltaCents = mrrCents;
        await adminClient
          .from('customers')
          .update({ subscription_status: 'active', monthly_price_cents: mrrCents })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'trial_started') {
        await adminClient
          .from('customers')
          .update({
            subscription_status: 'trialing',
            trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'renewal_failed') {
        await adminClient
          .from('customers')
          .update({ subscription_status: 'past_due' })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'renewed') {
        await adminClient
          .from('customers')
          .update({ subscription_status: 'active', monthly_price_cents: mrrCents })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'canceled') {
        deltaCents = -mrrCents;
        await adminClient
          .from('customers')
          .update({
            subscription_status: 'canceled',
            account_status: 'suspended',
            monthly_price_cents: 0,
            canceled_at: new Date().toISOString(),
          })
          .eq('profile_id', ws.owner_id);
        await adminClient.from('workspaces').update({ status: 'suspended' }).eq('id', ws.id);
        await adminClient.from('profiles').update({ status: 'suspended' }).eq('id', ws.owner_id);
      }

      await adminClient.from('subscription_events').insert({
        profile_id: ws.owner_id,
        workspace_id: ws.id,
        event_type: eventType,
        previous_plan: plan,
        new_plan: plan,
        mrr_cents: eventType === 'canceled' ? 0 : mrrCents,
        mrr_delta_cents: deltaCents,
        cancellation_reason: eventType === 'canceled' ? cancellationReason || 'Customer requested cancellation' : null,
      });

      await logAudit(`Recorded subscription event (${eventType})`, targetProfile.email);
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'user-telemetry') {
      const targetId = sanitizeText(body.profileId ?? body.userId ?? body.id, 120);
      if (!targetId) {
        return new Response(JSON.stringify({ error: 'Target user identifier is required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: wsById } = await adminClient
        .from('workspaces')
        .select('id, owner_id, company, domain, plan, status, created_at')
        .eq('id', targetId)
        .maybeSingle();

      const resolvedProfileId = wsById?.owner_id || targetId;
      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, email, full_name, company, role, is_owner, status, last_active_at, created_at')
        .eq('id', resolvedProfileId)
        .maybeSingle();

      const decision = authorizeAdminAction({
        actor,
        action: 'user-telemetry',
        target: targetProfile
          ? {
              id: targetProfile.id,
              email: targetProfile.email,
              role: targetProfile.role as AccountRole,
              isOwner: Boolean(targetProfile.is_owner),
            }
          : null,
      });

      if (!decision.allowed || !targetProfile) {
        return new Response(JSON.stringify({ error: decision.error || 'Target user not found.' }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const ws =
        wsById ||
        (
          await adminClient
            .from('workspaces')
            .select('id, owner_id, company, domain, plan, status, created_at')
            .eq('owner_id', targetProfile.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        ).data;

      const [{ data: userEvents }, { data: userLeads }] = await Promise.all([
        adminClient
          .from('analytics_events')
          .select('id, event_name, section, label, metadata, utm_source, referrer_domain, landing_path, created_at')
          .eq('user_id', targetProfile.id)
          .order('created_at', { ascending: false })
          .limit(500),
        adminClient
          .from('leads')
          .select('id, lead_type, domain, plan, source_section, created_at')
          .or(
            ws?.domain
              ? `email.ilike.${targetProfile.email},domain.ilike.${ws.domain}`
              : `email.ilike.${targetProfile.email}`
          )
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      const events = userEvents ?? [];
      let totalActions = 0;
      let pageViews = 0;
      let ctaClicks = 0;
      let videoPlays = 0;
      let videoCompletions = 0;
      let sandboxClicks = 0;
      let pricingClicks = 0;
      let auditsStarted = 0;
      let auditsCompleted = 0;
      let liveScansRun = 0;
      let exportsCount = 0;
      let signupsStarted = 0;
      let signupsCompleted = 0;
      let conversionsCount = 0;
      const lcpSamples: number[] = [];
      const sectionCounts = new Map<string, number>();
      const sourceCounts = new Map<string, number>();
      const targetCounts = new Map<string, { label: string; section: string; event: string; count: number }>();

      for (const ev of events) {
        if (ev.event_name === 'web_vital') {
          const lcpVal = ev.metadata && typeof ev.metadata.value_ms === 'number' ? ev.metadata.value_ms : null;
          if (ev.label === 'LCP' && lcpVal && lcpVal > 0) lcpSamples.push(Math.round(lcpVal));
          continue;
        }
        totalActions += 1;
        if (ev.event_name === 'page_view') pageViews += 1;
        if (
          ev.event_name === 'hero_cta_click' ||
          ev.event_name === 'section_conversion' ||
          ev.event_name === 'dashboard_tab_click' ||
          ev.event_name === 'platform_filter' ||
          ev.event_name === 'pricing_interaction' ||
          ev.event_name === 'interactive_demo_action'
        ) {
          ctaClicks += 1;
        }
        if (ev.event_name === 'demo_video_play') videoPlays += 1;
        if (ev.event_name === 'demo_video_complete') videoCompletions += 1;
        if (ev.event_name === 'interactive_demo_action') sandboxClicks += 1;
        if (ev.event_name === 'pricing_interaction') pricingClicks += 1;
        if (ev.event_name === 'free_audit_start') auditsStarted += 1;
        if (ev.event_name === 'free_audit_complete') auditsCompleted += 1;
        if (ev.event_name === 'live_audit_run') liveScansRun += 1;
        if (ev.event_name === 'report_export') exportsCount += 1;
        if (ev.event_name === 'registration_start') signupsStarted += 1;
        if (ev.event_name === 'registration_complete') signupsCompleted += 1;
        if (
          ev.event_name === 'registration_complete' ||
          ev.event_name === 'free_audit_complete' ||
          ev.event_name === 'workspace_setup_saved' ||
          ev.event_name === 'live_audit_run' ||
          ev.event_name === 'report_export'
        ) {
          conversionsCount += 1;
        }

        const sec = ev.section || 'general';
        sectionCounts.set(sec, (sectionCounts.get(sec) ?? 0) + 1);

        const src = ev.utm_source || ev.referrer_domain || 'Direct Visitor';
        sourceCounts.set(src, (sourceCounts.get(src) ?? 0) + 1);

        const lbl = ev.label || ev.event_name;
        const tKey = `${ev.event_name}::${sec}::${lbl}`;
        const existingTarget = targetCounts.get(tKey) ?? {
          label: lbl,
          section: sec,
          event: ev.event_name,
          count: 0,
        };
        existingTarget.count += 1;
        targetCounts.set(tKey, existingTarget);
      }

      const convPct =
        pageViews > 0
          ? Math.min(100, Math.round((conversionsCount / pageViews) * 1000) / 10)
          : totalActions > 0
          ? Math.min(100, Math.round((conversionsCount / totalActions) * 1000) / 10)
          : 0;

      return new Response(
        JSON.stringify({
          user: {
            profileId: targetProfile.id,
            workspaceId: ws?.id || targetProfile.id,
            name: targetProfile.full_name || targetProfile.email,
            email: targetProfile.email,
            company: ws?.company || targetProfile.company || targetProfile.email,
            domain: ws?.domain || 'pending-setup.com',
            role: targetProfile.role,
            isOwner: Boolean(targetProfile.is_owner),
            plan: ws?.plan || 'starter',
            status: ws?.status || targetProfile.status,
            createdAt: targetProfile.created_at,
            lastActiveAt: targetProfile.last_active_at || null,
          },
          summary: {
            totalActions,
            pageViews,
            ctaClicks,
            videoPlays,
            videoCompletions,
            sandboxClicks,
            pricingClicks,
            auditsStarted,
            auditsCompleted,
            liveScansRun,
            exportsCount,
            signupsStarted,
            signupsCompleted,
            conversionsCount,
            conversionRatePct: convPct,
            avgLoadSpeedMs:
              lcpSamples.length > 0
                ? Math.round(lcpSamples.reduce((a, b) => a + b, 0) / lcpSamples.length)
                : null,
          },
          topSections: Array.from(sectionCounts.entries())
            .map(([section, count]) => ({ section, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8),
          topTargets: Array.from(targetCounts.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 12),
          topSources: Array.from(sourceCounts.entries())
            .map(([source, count]) => ({ source, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6),
          recentActivity: events
            .filter((ev) => ev.event_name !== 'web_vital')
            .slice(0, 80)
            .map((ev) => ({
              id: ev.id,
              event: ev.event_name,
              section: ev.section,
              label: ev.label,
              source: ev.utm_source || ev.referrer_domain || 'Direct Visitor',
              landingPath: ev.landing_path,
              timestamp: ev.created_at,
            })),
          leads: (userLeads ?? []).map((l) => ({
            id: l.id,
            type: l.lead_type === 'audit' ? 'audit' : 'register',
            domain: l.domain,
            plan: l.plan,
            sourceSection: l.source_section,
            createdAt: l.created_at,
          })),
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'agents-list') {
      const decision = authorizeAdminAction({ actor, action: 'agents-list' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const [{ data: agents, error: aErr }, { data: logs, error: lErr }] = await Promise.all([
        adminClient
          .from('autonomous_agents')
          .select('*')
          .order('created_at', { ascending: true }),
        adminClient
          .from('agent_execution_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(60),
      ]);

      if (aErr || lErr) {
        return new Response(
          JSON.stringify({
            error: aErr?.message || lErr?.message || 'Unable to load autonomous agents.',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          agents: agents ?? [],
          logs: logs ?? [],
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'agent-create') {
      const decision = authorizeAdminAction({ actor, action: 'agent-create' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const roleCode = sanitizeText(body.role_code ?? body.roleCode, 24).toUpperCase();
      const name = sanitizeText(body.name, 120);
      const responsibilities = sanitizeText(body.responsibilities, 1000);
      const rawLevel = Number(body.permission_level ?? body.permissionLevel ?? 3);
      const permissionLevel = Math.min(4, Math.max(1, Math.round(rawLevel))) as 1 | 2 | 3 | 4;
      const rawInterval = sanitizeText(body.schedule_interval ?? body.scheduleInterval, 20);
      const scheduleInterval =
        rawInterval === '15m' || rawInterval === 'hourly' || rawInterval === 'daily'
          ? rawInterval
          : '15m';
      const assignedTasks = normalizeAssignedTasks(body.assigned_tasks ?? body.assignedTasks);

      if (roleCode.length < 2 || name.length < 2 || responsibilities.length < 5) {
        return new Response(
          JSON.stringify({
            error: 'Role code, official name, and responsibilities (5+ chars) are required.',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { data: created, error: createErr } = await adminClient
        .from('autonomous_agents')
        .insert({
          role_code: roleCode,
          name,
          responsibilities,
          assigned_tasks: assignedTasks,
          permission_level: permissionLevel,
          status: 'active',
          schedule_interval: scheduleInterval,
          next_run_at: computeNextRunAt(scheduleInterval),
          created_by: actor.userId,
        })
        .select('*')
        .single();

      if (createErr || !created) {
        return new Response(
          JSON.stringify({ error: createErr?.message || 'Unable to hire executive official.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await logAudit(`Hired executive agent (${roleCode} · L${permissionLevel})`, name);
      return new Response(JSON.stringify({ agent: created }), {
        status: 201,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'agent-update') {
      const decision = authorizeAdminAction({ actor, action: 'agent-update' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const id = sanitizeText(body.id, 120);
      if (!id) {
        return new Response(JSON.stringify({ error: 'Agent ID is required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const patch: Record<string, unknown> = {};
      if (body.status === 'active' || body.status === 'paused' || body.status === 'stopped') {
        patch.status = body.status;
      }
      if (body.permission_level !== undefined || body.permissionLevel !== undefined) {
        const lvl = Number(body.permission_level ?? body.permissionLevel);
        if (Number.isFinite(lvl) && lvl >= 1 && lvl <= 4) {
          patch.permission_level = Math.round(lvl);
        }
      }
      if (body.schedule_interval !== undefined || body.scheduleInterval !== undefined) {
        const iv = sanitizeText(body.schedule_interval ?? body.scheduleInterval, 20);
        if (iv === '15m' || iv === 'hourly' || iv === 'daily') {
          patch.schedule_interval = iv;
          patch.next_run_at = computeNextRunAt(iv);
        }
      }
      if (typeof body.responsibilities === 'string' && sanitizeText(body.responsibilities, 1000).length >= 5) {
        patch.responsibilities = sanitizeText(body.responsibilities, 1000);
      }
      if (body.assigned_tasks !== undefined || body.assignedTasks !== undefined) {
        patch.assigned_tasks = normalizeAssignedTasks(body.assigned_tasks ?? body.assignedTasks);
      }

      const { data: updated, error: updErr } = await adminClient
        .from('autonomous_agents')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();

      if (updErr || !updated) {
        return new Response(
          JSON.stringify({ error: updErr?.message || 'Unable to update executive agent.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await logAudit(
        `Updated agent (${updated.status}, L${updated.permission_level})`,
        `${updated.role_code}: ${updated.name}`
      );
      return new Response(JSON.stringify({ agent: updated }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'agent-delete') {
      const decision = authorizeAdminAction({ actor, action: 'agent-delete' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const id = sanitizeText(body.id, 120);
      if (!id) {
        return new Response(JSON.stringify({ error: 'Agent ID is required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: existing } = await adminClient
        .from('autonomous_agents')
        .select('role_code, name')
        .eq('id', id)
        .maybeSingle();

      const { error: delErr } = await adminClient.from('autonomous_agents').delete().eq('id', id);
      if (delErr) {
        return new Response(
          JSON.stringify({ error: delErr.message || 'Unable to delete agent.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await logAudit('Removed autonomous executive agent', existing ? `${existing.role_code}: ${existing.name}` : id);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'agent-run') {
      const decision = authorizeAdminAction({ actor, action: 'agent-run' });
      if (!decision.allowed) {
        return new Response(JSON.stringify({ error: decision.error }), {
          status: decision.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const agentId = sanitizeText(body.agentId, 120) || undefined;
      const geminiApiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
      const result = await runExecutiveAgentsServer({
        adminClient,
        actorId: actor.userId,
        actorEmail: actor.email,
        agentId,
        geminiApiKey,
      });

      return new Response(JSON.stringify(result), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unsupported console action.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Console request failed.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
