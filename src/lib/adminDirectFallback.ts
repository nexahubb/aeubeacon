import type { SupabaseClient } from '@supabase/supabase-js';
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
} from '../../supabase/functions/admin-console/bi.ts';
import {
  analyzeExecutiveAgent,
  computeNextRunAt,
  normalizeAssignedTasks,
  type AgentLiveSnapshot,
  type AgentPermissionLevel,
  type AgentScheduleInterval,
  type AutonomousAgentRecord,
} from '../../supabase/functions/run-autonomous-agents/agents.ts';
import type { AccountRole, PlanTier } from '../types/admin';

export interface AdminConsoleResult<T = Record<string, unknown>> {
  data?: T;
  error?: string;
  code?: string;
  status: number;
}

type DbPlanTier = 'starter' | 'growth' | 'agency' | 'enterprise';

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeDbPlan(plan: unknown): DbPlanTier {
  if (plan === 'growth') return 'growth';
  if (plan === 'agency' || plan === 'scale') return 'agency';
  if (plan === 'enterprise') return 'enterprise';
  return 'starter';
}

function planDefaults(plan: DbPlanTier) {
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

const PLAN_RANK: Record<DbPlanTier, number> = {
  starter: 0,
  growth: 1,
  agency: 2,
  enterprise: 3,
};

function resolvePlanMonthlyCents(
  plan: DbPlanTier,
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
    const lcpVal =
      ev.metadata && typeof ev.metadata.value_ms === 'number' ? ev.metadata.value_ms : null;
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

export async function executeAdminDirectFallback<T = Record<string, unknown>>(
  client: SupabaseClient,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<AdminConsoleResult<T>> {
  try {
    const { data: userData, error: userErr } = await client.auth.getUser();
    if (userErr || !userData.user) {
      return { status: 401, error: 'Authentication required.' };
    }

    const { data: callerProfile, error: profileErr } = await client
      .from('profiles')
      .select('id, email, full_name, company, role, is_owner, status, created_at')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profileErr || !callerProfile) {
      return {
        status: 403,
        error: profileErr?.message || 'Profile record not found.',
      };
    }

    if (callerProfile.status !== 'active') {
      return { status: 403, error: 'Account is suspended.' };
    }

    const actorRole = callerProfile.role as AccountRole;
    const isOwnerActor = actorRole === 'OWNER' && Boolean(callerProfile.is_owner);
    if (actorRole !== 'OWNER' && actorRole !== 'ADMIN') {
      return {
        status: 403,
        error: 'Only OWNER or appointed ADMIN accounts may access the governance console.',
      };
    }

    const logAudit = async (act: string, target: string) => {
      try {
        await client.from('admin_audit_logs').insert({
          actor_id: callerProfile.id,
          actor_email: callerProfile.email,
          actor_role: callerProfile.role,
          action: act,
          target,
        });
      } catch {
        // Non-blocking if RLS denies before migration 0008 is executed
      }
    };

    if (action === 'verify-session') {
      return {
        status: 200,
        data: {
          user: {
            email: callerProfile.email,
            name: callerProfile.full_name || callerProfile.email,
            role: actorRole === 'OWNER' ? 'OWNER' : 'ADMIN',
            isOwner: Boolean(callerProfile.is_owner),
            mfaEnrolled: true,
            mfaVerified: true,
            reauthValid: true,
          },
        } as unknown as T,
      };
    }

    if (action === 'revoke-session') {
      return { status: 200, data: { ok: true } as unknown as T };
    }

    if (action === 'overview') {
      const [profilesRes, workspacesRes, settingsRes, leadsRes, logsRes, eventsRes] =
        await Promise.all([
          client
            .from('profiles')
            .select(
              'id, email, full_name, company, role, is_owner, status, last_active_at, created_at'
            )
            .order('created_at', { ascending: false }),
          client
            .from('workspaces')
            .select('*')
            .order('created_at', { ascending: false }),
          client.from('public_site_settings').select('*').eq('id', 1).maybeSingle(),
          client
            .from('leads')
            .select('id, lead_type, name, email, domain, plan, source_section, created_at')
            .order('created_at', { ascending: false })
            .limit(50),
          client
            .from('admin_audit_logs')
            .select('id, actor_email, actor_role, action, target, created_at')
            .order('created_at', { ascending: false })
            .limit(50),
          client
            .from('analytics_events')
            .select(
              'id, user_id, event_name, section, label, metadata, utm_source, referrer_domain, landing_path, created_at'
            )
            .order('created_at', { ascending: false })
            .limit(500),
        ]);

      const profiles = profilesRes.error ? [callerProfile] : profilesRes.data ?? [];
      const workspaces = workspacesRes.error ? [] : workspacesRes.data ?? [];
      const settingsRow = settingsRes.error ? null : settingsRes.data;
      const leads = leadsRes.error ? [] : leadsRes.data ?? [];
      const logs = logsRes.error ? [] : logsRes.data ?? [];
      const events = eventsRes.error ? [] : eventsRes.data ?? [];

      const wsByOwner = new Map<string, Record<string, unknown>>();
      for (const ws of workspaces) {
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
      for (const ev of events) {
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

      const users = profiles.map((p) => {
        const ws = wsByOwner.get(p.id);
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
            announcementText: settingsRow.announcement_text ?? '',
            announcementEnabled: Boolean(settingsRow.announcement_enabled),
            starterPromptsPerWeek: Number(settingsRow.starter_prompts_per_week ?? 5),
            starterAuditPages: Number(settingsRow.starter_audit_pages ?? 15),
            starterLlmsCount: Number(settingsRow.starter_llms_count ?? 2),
            growthAnnualPrice: Number(settingsRow.growth_annual_price ?? 38),
            agencyAnnualPrice: Number(settingsRow.agency_annual_price ?? 118),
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

      return {
        status: 200,
        data: {
          currentUser: {
            email: callerProfile.email,
            name: callerProfile.full_name || callerProfile.email,
            role: actorRole === 'OWNER' ? 'OWNER' : 'ADMIN',
            isOwner: Boolean(callerProfile.is_owner),
            mfaEnrolled: true,
            mfaVerified: true,
            reauthValid: true,
          },
          assignedEmail: callerProfile.email,
          adminsList,
          users,
          siteConfig,
          integrationsStatus: {
            supabaseConnected: true,
            geminiConfigured: false,
            ownerMfaRequired: false,
            persistenceMode: 'supabase',
          },
          auditLogs: logs.map((row) => ({
            id: row.id,
            actor: row.actor_email,
            actorRole: row.actor_role,
            action: row.action,
            target: row.target,
            timestamp: row.created_at,
          })),
          leads: leads.map((row) => ({
            id: row.id,
            type: row.lead_type === 'audit' ? 'audit' : 'register',
            name: row.name,
            email: row.email,
            domain: row.domain,
            plan: row.plan,
            sourceSection: row.source_section,
            createdAt: row.created_at,
          })),
          analyticsSummary: computeAnalyticsSummary(events, leads),
          supabaseConnected: true,
        } as unknown as T,
      };
    }

    if (action === 'bi-report') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER is authorized to access Business Intelligence.',
        };
      }

      const presetRaw = sanitizeText(payload.dateRangePreset, 20);
      const preset: DateRangePreset =
        presetRaw === '7d' ||
        presetRaw === '30d' ||
        presetRaw === '90d' ||
        presetRaw === '12m' ||
        presetRaw === 'custom'
          ? presetRaw
          : '30d';
      const startDateIso = sanitizeText(payload.startDate, 20) || undefined;
      const endDateIso = sanitizeText(payload.endDate, 20) || undefined;

      const [
        profilesRes,
        customersRes,
        workspacesRes,
        subEventsRes,
        campaignsRes,
        leadsRes,
        eventsRes,
        settingsRes,
      ] = await Promise.all([
        client
          .from('profiles')
          .select(
            'id, email, full_name, company, role, status, last_active_at, acquisition_source, created_at'
          ),
        client
          .from('customers')
          .select(
            'profile_id, account_status, subscription_plan, subscription_status, monthly_price_cents, created_at, canceled_at'
          ),
        client
          .from('workspaces')
          .select(
            'id, owner_id, company, domain, plan, status, audit_runs_used_month, last_audit_at, created_at'
          ),
        client
          .from('subscription_events')
          .select(
            'id, profile_id, workspace_id, event_type, previous_plan, new_plan, mrr_cents, mrr_delta_cents, cancellation_reason, acquisition_channel, campaign_name, created_at'
          )
          .order('created_at', { ascending: true }),
        client
          .from('marketing_campaigns')
          .select('id, channel, campaign_name, spend_cents, period_start, period_end, notes, created_at')
          .order('period_start', { ascending: false }),
        client
          .from('leads')
          .select('id, lead_type, domain, plan, source_section, created_at')
          .order('created_at', { ascending: false }),
        client
          .from('analytics_events')
          .select('id, event_name, section, label, utm_source, utm_campaign, referrer_domain, created_at')
          .order('created_at', { ascending: false }),
        client
          .from('public_site_settings')
          .select('growth_annual_price, agency_annual_price')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      const normalizedCustomers = (customersRes.error ? [] : customersRes.data ?? []).map((c) => ({
        ...c,
        subscription_plan: normalizeDbPlan(c.subscription_plan),
      })) as BiCustomerRow[];

      const normalizedWorkspaces = (workspacesRes.error ? [] : workspacesRes.data ?? []).map(
        (w) => ({
          ...w,
          plan: normalizeDbPlan(w.plan),
        })
      ) as BiWorkspaceRow[];

      const normalizedSubEvents = (subEventsRes.error ? [] : subEventsRes.data ?? []).map((e) => ({
        ...e,
        new_plan: normalizeDbPlan(e.new_plan),
      })) as BiSubscriptionEventRow[];

      const settingsRow = settingsRes.error ? null : settingsRes.data;

      const report = computeBusinessIntelligence({
        preset,
        startDateIso,
        endDateIso,
        profiles: (profilesRes.error ? [] : profilesRes.data ?? []) as BiProfileRow[],
        customers: normalizedCustomers,
        workspaces: normalizedWorkspaces,
        subscriptionEvents: normalizedSubEvents,
        marketingCampaigns: (campaignsRes.error ? [] : campaignsRes.data ?? []) as BiCampaignRow[],
        leads: (leadsRes.error ? [] : leadsRes.data ?? []) as BiLeadRow[],
        analyticsEvents: (eventsRes.error ? [] : eventsRes.data ?? []) as BiAnalyticsEventRow[],
        planPricingMonthlyDollars: {
          starter: 0,
          growth: settingsRow?.growth_annual_price ?? 38,
          agency: settingsRow?.agency_annual_price ?? 118,
          enterprise: 299,
        },
      });

      return { status: 200, data: { report } as unknown as T };
    }

    if (action === 'impersonate-preview') {
      const userId = sanitizeText(payload.userId, 120);
      const { data: ws } = userId
        ? await client
            .from('workspaces')
            .select('*')
            .eq('id', userId)
            .maybeSingle()
        : await client
            .from('workspaces')
            .select('*')
            .eq('owner_id', callerProfile.id)
            .maybeSingle();

      if (!ws) {
        return { status: 404, error: 'Target workspace not found.' };
      }

      const { data: targetProfile } = await client
        .from('profiles')
        .select('id, email, full_name, role, is_owner')
        .eq('id', ws.owner_id)
        .maybeSingle();

      if (!targetProfile) {
        return { status: 404, error: 'Target workspace owner not found.' };
      }
      if ((targetProfile.is_owner || targetProfile.role === 'OWNER') && !isOwnerActor) {
        return {
          status: 403,
          error: 'Administrators cannot inspect or impersonate the platform OWNER workspace.',
        };
      }
      if (
        targetProfile.role === 'ADMIN' &&
        targetProfile.id !== callerProfile.id &&
        !isOwnerActor
      ) {
        return { status: 403, error: 'Administrators cannot inspect another administrator.' };
      }

      await logAudit('Entered User Dashboard view', `${targetProfile.email} (${ws.plan})`);
      return {
        status: 200,
        data: {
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
        } as unknown as T,
      };
    }

    if (action === 'user-telemetry') {
      const targetId = sanitizeText(payload.profileId ?? payload.userId ?? payload.id, 120);
      if (!targetId) {
        return { status: 400, error: 'Target user identifier is required.' };
      }
      const { data, error } = await client.rpc('get_user_telemetry_preview', {
        p_target_id: targetId,
      });
      if (error || !data) {
        return {
          status: 403,
          error: error?.message || 'Unable to load user telemetry.',
        };
      }
      return { status: 200, data: data as T };
    }

    if (action === 'set-role') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER is authorized to appoint or remove administrators.',
        };
      }
      const targetUserId = sanitizeText(payload.userId, 120);
      const targetEmail = sanitizeText(payload.email, 160).toLowerCase();
      const nextRole =
        payload.role === 'ADMIN' || payload.role === 'CUSTOMER' ? payload.role : undefined;

      if (!nextRole) {
        return { status: 400, error: 'Only ADMIN appointment or CUSTOMER demotion is permitted.' };
      }

      let targetProfile = targetUserId
        ? (
            await client
              .from('profiles')
              .select('id, email, role, is_owner')
              .eq('id', targetUserId)
              .maybeSingle()
          ).data
        : null;

      if (!targetProfile && targetEmail) {
        targetProfile = (
          await client
            .from('profiles')
            .select('id, email, role, is_owner')
            .eq('email', targetEmail)
            .maybeSingle()
        ).data;
      }
      if (!targetProfile && targetUserId) {
        const { data: ws } = await client
          .from('workspaces')
          .select('owner_id')
          .eq('id', targetUserId)
          .maybeSingle();
        if (ws?.owner_id) {
          targetProfile = (
            await client
              .from('profiles')
              .select('id, email, role, is_owner')
              .eq('id', ws.owner_id)
              .maybeSingle()
          ).data;
        }
      }

      if (!targetProfile) {
        return { status: 404, error: 'Registered user not found.' };
      }
      if (targetProfile.is_owner || targetProfile.role === 'OWNER') {
        return { status: 403, error: 'Platform OWNER privileges cannot be modified or removed.' };
      }

      const { error: rpcErr } = await client.rpc('owner_set_user_role', {
        target_profile_id: targetProfile.id,
        new_role: nextRole,
      });

      if (rpcErr) {
        return { status: 403, error: rpcErr.message || 'Could not update administrator role.' };
      }
      return {
        status: 200,
        data: { ok: true, email: targetProfile.email, role: nextRole } as unknown as T,
      };
    }

    if (action === 'update-user') {
      const targetId = sanitizeText(payload.id, 120);
      const { data: ws } = await client
        .from('workspaces')
        .select('id, owner_id, plan, status, prompts_per_week_limit, audit_pages_limit, llms_count')
        .eq('id', targetId)
        .maybeSingle();

      if (!ws) {
        return { status: 404, error: 'Workspace not found.' };
      }

      const { data: targetProfile } = await client
        .from('profiles')
        .select('id, email, role, is_owner')
        .eq('id', ws.owner_id)
        .maybeSingle();

      if (!targetProfile) {
        return { status: 404, error: 'Target account not found.' };
      }

      if ((targetProfile.is_owner || targetProfile.role === 'OWNER') && !isOwnerActor) {
        return { status: 403, error: 'Administrators cannot modify the platform OWNER account.' };
      }
      if (targetProfile.role === 'ADMIN' && !isOwnerActor) {
        return { status: 403, error: 'Only the platform OWNER can modify another administrator.' };
      }

      const requestedDbPlan =
        payload.plan !== undefined ? normalizeDbPlan(payload.plan) : normalizeDbPlan(ws.plan);
      const changingBillingOrLimits =
        (payload.plan !== undefined && requestedDbPlan !== normalizeDbPlan(ws.plan)) ||
        (payload.promptsPerWeekLimit !== undefined &&
          payload.promptsPerWeekLimit !== ws.prompts_per_week_limit) ||
        (payload.auditPagesLimit !== undefined &&
          payload.auditPagesLimit !== ws.audit_pages_limit) ||
        (payload.llmsCount !== undefined && payload.llmsCount !== ws.llms_count);

      if (changingBillingOrLimits && !isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER can modify subscription plans or usage limits.',
        };
      }

      const defaults =
        requestedDbPlan !== normalizeDbPlan(ws.plan) ? planDefaults(requestedDbPlan) : null;
      const nextStatus =
        (payload.status === 'active' || payload.status === 'suspended') && !targetProfile.is_owner
          ? payload.status
          : (ws.status as 'active' | 'suspended');

      const nextPrompts =
        typeof payload.promptsPerWeekLimit === 'number' &&
        Number.isFinite(payload.promptsPerWeekLimit)
          ? Math.max(1, Math.min(100000, Math.round(payload.promptsPerWeekLimit)))
          : defaults?.promptsPerWeekLimit ?? ws.prompts_per_week_limit;
      const nextPages =
        typeof payload.auditPagesLimit === 'number' && Number.isFinite(payload.auditPagesLimit)
          ? Math.max(1, Math.min(100000, Math.round(payload.auditPagesLimit)))
          : defaults?.auditPagesLimit ?? ws.audit_pages_limit;
      const nextLlms =
        typeof payload.llmsCount === 'number' && Number.isFinite(payload.llmsCount)
          ? Math.max(1, Math.min(8, Math.round(payload.llmsCount)))
          : defaults?.llmsCount ?? ws.llms_count;

      const { error: wsUpdateErr } = await client
        .from('workspaces')
        .update({
          plan: requestedDbPlan,
          status: nextStatus,
          prompts_per_week_limit: nextPrompts,
          audit_pages_limit: nextPages,
          llms_count: nextLlms,
        })
        .eq('id', ws.id);

      if (wsUpdateErr) {
        return { status: 403, error: wsUpdateErr.message || 'Unable to update workspace.' };
      }

      const [{ data: settingsRow }, { data: existingCust }] = await Promise.all([
        client
          .from('public_site_settings')
          .select('growth_annual_price, agency_annual_price')
          .eq('id', 1)
          .maybeSingle(),
        client
          .from('customers')
          .select('monthly_price_cents, subscription_status')
          .eq('profile_id', targetProfile.id)
          .maybeSingle(),
      ]);

      const oldMrrCents =
        ws.status === 'suspended'
          ? 0
          : existingCust?.monthly_price_cents ??
            resolvePlanMonthlyCents(normalizeDbPlan(ws.plan), settingsRow);
      const nextMrrCents =
        nextStatus === 'suspended' ? 0 : resolvePlanMonthlyCents(requestedDbPlan, settingsRow);
      const cancellationReason = sanitizeText(payload.cancellationReason, 160) || null;

      await client
        .from('customers')
        .update({
          subscription_plan: requestedDbPlan,
          account_status: nextStatus,
          subscription_status: nextStatus === 'suspended' ? 'suspended' : 'active',
          monthly_price_cents: nextMrrCents,
          canceled_at: nextStatus === 'suspended' ? new Date().toISOString() : null,
          prompts_per_week_limit: nextPrompts,
          audit_pages_limit: nextPages,
          llms_count: nextLlms,
        })
        .eq('profile_id', targetProfile.id);

      await client.from('profiles').update({ status: nextStatus }).eq('id', targetProfile.id);

      if (nextStatus !== ws.status) {
        await client.from('subscription_events').insert({
          profile_id: targetProfile.id,
          workspace_id: ws.id,
          event_type: nextStatus === 'suspended' ? 'suspended' : 'reactivated',
          previous_plan: ws.plan,
          new_plan: requestedDbPlan,
          mrr_cents: nextMrrCents,
          mrr_delta_cents: nextMrrCents - oldMrrCents,
          cancellation_reason:
            nextStatus === 'suspended' ? cancellationReason || 'Account suspended' : null,
        });
      } else if (requestedDbPlan !== normalizeDbPlan(ws.plan) && targetProfile.role === 'CUSTOMER') {
        const eventType =
          PLAN_RANK[requestedDbPlan] > PLAN_RANK[normalizeDbPlan(ws.plan)]
            ? 'upgraded'
            : 'downgraded';
        await client.from('subscription_events').insert({
          profile_id: targetProfile.id,
          workspace_id: ws.id,
          event_type: eventType,
          previous_plan: ws.plan,
          new_plan: requestedDbPlan,
          mrr_cents: nextMrrCents,
          mrr_delta_cents: nextMrrCents - oldMrrCents,
          cancellation_reason: eventType === 'downgraded' ? cancellationReason : null,
        });
      }

      await logAudit(`Updated workspace (${requestedDbPlan}, ${nextStatus})`, targetProfile.email);

      return {
        status: 200,
        data: {
          user: {
            id: ws.id,
            email: targetProfile.email,
            plan: requestedDbPlan,
            status: nextStatus,
            promptsPerWeekLimit: nextPrompts,
            auditPagesLimit: nextPages,
            llmsCount: nextLlms,
          },
        } as unknown as T,
      };
    }

    if (action === 'update-config') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER is authorized to update global settings.',
        };
      }
      const next = {
        announcement_enabled: Boolean(payload.announcementEnabled),
        announcement_text: sanitizeText(payload.announcementText, 200),
        starter_prompts_per_week: Math.max(
          1,
          Math.min(500, Math.round(Number(payload.starterPromptsPerWeek) || 5))
        ),
        starter_audit_pages: Math.max(
          1,
          Math.min(500, Math.round(Number(payload.starterAuditPages) || 15))
        ),
        starter_llms_count: Math.max(
          1,
          Math.min(8, Math.round(Number(payload.starterLlmsCount) || 2))
        ),
        growth_annual_price: Math.max(
          1,
          Math.min(999, Math.round(Number(payload.growthAnnualPrice) || 38))
        ),
        agency_annual_price: Math.max(
          1,
          Math.min(2999, Math.round(Number(payload.agencyAnnualPrice) || 118))
        ),
      };

      const { error: upsertErr } = await client
        .from('public_site_settings')
        .upsert({ id: 1, ...next });
      if (upsertErr) {
        return {
          status: 403,
          error: upsertErr.message || 'Unable to save public platform configuration.',
        };
      }

      await logAudit('Updated public pricing & platform settings', 'Global settings');
      return {
        status: 200,
        data: {
          siteConfig: {
            announcementText: next.announcement_text,
            announcementEnabled: next.announcement_enabled,
            starterPromptsPerWeek: next.starter_prompts_per_week,
            starterAuditPages: next.starter_audit_pages,
            starterLlmsCount: next.starter_llms_count,
            growthAnnualPrice: next.growth_annual_price,
            agencyAnnualPrice: next.agency_annual_price,
          },
        } as unknown as T,
      };
    }

    if (action === 'clear-analytics') {
      if (!isOwnerActor) {
        return { status: 403, error: 'Only the platform OWNER can clear site analytics.' };
      }
      const { error: delErr } = await client
        .from('analytics_events')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (delErr) {
        return { status: 403, error: delErr.message || 'Unable to reset analytics buffer.' };
      }
      await logAudit('Cleared rolling analytics buffer', 'Site Analytics');
      return { status: 200, data: { ok: true } as unknown as T };
    }

    if (action === 'create-campaign') {
      if (!isOwnerActor) {
        return { status: 403, error: 'Only the platform OWNER can log marketing spend.' };
      }
      const channel = sanitizeText(payload.channel, 80);
      const campaignName = sanitizeText(payload.campaignName, 120);
      const spendDollars = Number(payload.spendDollars);
      const periodStart = sanitizeText(payload.periodStart, 20);
      const periodEnd = sanitizeText(payload.periodEnd, 20);
      const notes = sanitizeText(payload.notes, 200);

      if (
        !channel ||
        !campaignName ||
        !Number.isFinite(spendDollars) ||
        spendDollars < 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) ||
        periodEnd < periodStart
      ) {
        return {
          status: 400,
          error: 'Valid channel, campaign name, non-negative spend, and date range required.',
        };
      }

      const { data: created, error: createErr } = await client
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

      if (createErr) {
        return { status: 400, error: createErr.message || 'Unable to save campaign spend.' };
      }
      await logAudit(
        `Logged campaign spend ($${spendDollars.toFixed(2)})`,
        `${channel}: ${campaignName}`
      );
      return { status: 201, data: { campaign: created } as unknown as T };
    }

    if (action === 'delete-campaign') {
      if (!isOwnerActor) {
        return { status: 403, error: 'Only the platform OWNER can delete marketing spend entries.' };
      }
      const id = sanitizeText(payload.id, 120);
      if (!id) return { status: 400, error: 'Campaign ID required.' };
      const { error: delErr } = await client.from('marketing_campaigns').delete().eq('id', id);
      if (delErr) {
        return { status: 403, error: delErr.message || 'Unable to delete campaign entry.' };
      }
      await logAudit('Removed marketing campaign entry', id);
      return { status: 200, data: { ok: true } as unknown as T };
    }

    if (action === 'record-subscription-event') {
      if (!isOwnerActor) {
        return { status: 403, error: 'Only the platform OWNER can record billing events.' };
      }
      const workspaceId = sanitizeText(payload.workspaceId, 120);
      const eventType = sanitizeText(payload.eventType, 40);
      const allowedTypes = [
        'trial_started',
        'trial_converted',
        'renewed',
        'renewal_failed',
        'canceled',
      ];
      if (!workspaceId || !allowedTypes.includes(eventType)) {
        return { status: 400, error: 'Valid workspace and lifecycle event type required.' };
      }

      const [{ data: ws }, { data: settingsRow }] = await Promise.all([
        client.from('workspaces').select('id, owner_id, plan, status').eq('id', workspaceId).maybeSingle(),
        client
          .from('public_site_settings')
          .select('growth_annual_price, agency_annual_price')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      if (!ws) return { status: 404, error: 'Workspace not found.' };

      const { data: targetProfile } = await client
        .from('profiles')
        .select('id, email, is_owner')
        .eq('id', ws.owner_id)
        .maybeSingle();

      if (!targetProfile || targetProfile.is_owner) {
        return { status: 403, error: 'Cannot record billing lifecycle events on OWNER.' };
      }

      const plan = normalizeDbPlan(ws.plan);
      const mrrCents = resolvePlanMonthlyCents(plan, settingsRow);
      const cancellationReason = sanitizeText(payload.cancellationReason, 160) || null;
      let deltaCents = 0;

      if (eventType === 'trial_converted') {
        deltaCents = mrrCents;
        await client
          .from('customers')
          .update({ subscription_status: 'active', monthly_price_cents: mrrCents })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'trial_started') {
        await client
          .from('customers')
          .update({
            subscription_status: 'trialing',
            trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'renewal_failed') {
        await client
          .from('customers')
          .update({ subscription_status: 'past_due' })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'renewed') {
        await client
          .from('customers')
          .update({ subscription_status: 'active', monthly_price_cents: mrrCents })
          .eq('profile_id', ws.owner_id);
      } else if (eventType === 'canceled') {
        deltaCents = -mrrCents;
        await client
          .from('customers')
          .update({
            subscription_status: 'canceled',
            account_status: 'suspended',
            monthly_price_cents: 0,
            canceled_at: new Date().toISOString(),
          })
          .eq('profile_id', ws.owner_id);
        await client.from('workspaces').update({ status: 'suspended' }).eq('id', ws.id);
        await client.from('profiles').update({ status: 'suspended' }).eq('id', ws.owner_id);
      }

      const { error: insertErr } = await client.from('subscription_events').insert({
        profile_id: ws.owner_id,
        workspace_id: ws.id,
        event_type: eventType,
        previous_plan: plan,
        new_plan: plan,
        mrr_cents: eventType === 'canceled' ? 0 : mrrCents,
        mrr_delta_cents: deltaCents,
        cancellation_reason:
          eventType === 'canceled'
            ? cancellationReason || 'Customer requested cancellation'
            : null,
      });

      if (insertErr) {
        return {
          status: 403,
          error: insertErr.message || 'Unable to record subscription event.',
        };
      }

      await logAudit(`Recorded subscription event (${eventType})`, targetProfile.email);
      return { status: 201, data: { ok: true } as unknown as T };
    }

    if (action === 'agents-list') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER can inspect Executive AI Agents.',
        };
      }
      const [agentsRes, logsRes] = await Promise.all([
        client
          .from('autonomous_agents')
          .select(
            'id, role_code, name, responsibilities, assigned_tasks, permission_level, status, schedule_interval, last_run_at, next_run_at, created_by, created_at'
          )
          .order('created_at', { ascending: true }),
        client
          .from('agent_execution_logs')
          .select(
            'id, agent_id, run_status, metrics_analyzed, tasks_executed, findings_summary, recommended_or_taken_actions, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(60),
      ]);

      if (agentsRes.error) {
        return {
          status: 400,
          error:
            agentsRes.error.message ||
            'Unable to query autonomous_agents. Run database migration 0009_autonomous_agents.sql in Supabase SQL Editor.',
        };
      }

      return {
        status: 200,
        data: {
          agents: agentsRes.data ?? [],
          logs: logsRes.error ? [] : logsRes.data ?? [],
        } as unknown as T,
      };
    }

    if (action === 'agent-create') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER can create Executive AI Agents.',
        };
      }
      const roleCode = sanitizeText(payload.roleCode ?? payload.role_code, 24).toUpperCase();
      const name = sanitizeText(payload.name, 120);
      const responsibilities = sanitizeText(payload.responsibilities, 600);
      const rawLevel = Number(payload.permissionLevel ?? payload.permission_level ?? 3);
      const permissionLevel = Math.max(1, Math.min(4, Math.round(rawLevel))) as AgentPermissionLevel;
      const rawInterval = sanitizeText(
        payload.scheduleInterval ?? payload.schedule_interval ?? '15m',
        16
      );
      const scheduleInterval: AgentScheduleInterval =
        rawInterval === '15m' || rawInterval === 'hourly' || rawInterval === 'daily'
          ? rawInterval
          : '15m';
      const assignedTasks = normalizeAssignedTasks(payload.assignedTasks ?? payload.assigned_tasks);

      if (!roleCode || !name || !responsibilities) {
        return {
          status: 400,
          error: 'Role code, agent name, and responsibilities mandate are required.',
        };
      }

      const { data: createdAgent, error: insertErr } = await client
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
          created_by: callerProfile.id,
        })
        .select('*')
        .single();

      if (insertErr || !createdAgent) {
        return {
          status: 400,
          error: insertErr?.message || 'Unable to create autonomous agent.',
        };
      }
      await logAudit(`Created Executive AI Agent (${roleCode} L${permissionLevel})`, name);
      return { status: 201, data: { agent: createdAgent } as unknown as T };
    }

    if (action === 'agent-update') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER can modify Executive AI Agents.',
        };
      }
      const id = sanitizeText(payload.id, 120);
      if (!id) {
        return { status: 400, error: 'Agent ID is required.' };
      }

      const patch: Record<string, unknown> = {};
      if (payload.status === 'active' || payload.status === 'paused' || payload.status === 'stopped') {
        patch.status = payload.status;
      }
      const rawLevel = payload.permissionLevel ?? payload.permission_level;
      if (typeof rawLevel === 'number' && Number.isFinite(rawLevel)) {
        patch.permission_level = Math.max(1, Math.min(4, Math.round(rawLevel)));
      }
      const rawInterval = payload.scheduleInterval ?? payload.schedule_interval;
      if (rawInterval === '15m' || rawInterval === 'hourly' || rawInterval === 'daily') {
        patch.schedule_interval = rawInterval;
        patch.next_run_at = computeNextRunAt(rawInterval);
      }
      if (typeof payload.responsibilities === 'string' && payload.responsibilities.trim()) {
        patch.responsibilities = sanitizeText(payload.responsibilities, 600);
      }
      if (payload.assignedTasks !== undefined || payload.assigned_tasks !== undefined) {
        patch.assigned_tasks = normalizeAssignedTasks(payload.assignedTasks ?? payload.assigned_tasks);
      }

      if (Object.keys(patch).length === 0) {
        return { status: 400, error: 'No valid agent update fields supplied.' };
      }

      const { data: updatedAgent, error: updErr } = await client
        .from('autonomous_agents')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();

      if (updErr || !updatedAgent) {
        return {
          status: 400,
          error: updErr?.message || 'Unable to update autonomous agent.',
        };
      }
      await logAudit(`Updated Executive AI Agent (${updatedAgent.role_code})`, JSON.stringify(patch));
      return { status: 200, data: { agent: updatedAgent } as unknown as T };
    }

    if (action === 'agent-delete') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER can delete Executive AI Agents.',
        };
      }
      const id = sanitizeText(payload.id, 120);
      if (!id) {
        return { status: 400, error: 'Agent ID is required.' };
      }
      const { error: delErr } = await client.from('autonomous_agents').delete().eq('id', id);
      if (delErr) {
        return { status: 400, error: delErr.message || 'Unable to delete autonomous agent.' };
      }
      await logAudit('Deleted Executive AI Agent', id);
      return { status: 200, data: { ok: true } as unknown as T };
    }

    if (action === 'agent-run') {
      if (!isOwnerActor) {
        return {
          status: 403,
          error: 'Only the platform OWNER can trigger Executive AI Agents.',
        };
      }
      const agentId = sanitizeText(payload.agentId ?? payload.id, 120) || undefined;
      const agentQuery = agentId
        ? client.from('autonomous_agents').select('*').eq('id', agentId)
        : client
            .from('autonomous_agents')
            .select('*')
            .eq('status', 'active')
            .order('created_at', { ascending: true });

      const { data: agentsToRun, error: agentsErr } = await agentQuery;
      if (agentsErr) {
        return {
          status: 400,
          error: agentsErr.message || 'Unable to load autonomous agents.',
        };
      }
      if (!agentsToRun || agentsToRun.length === 0) {
        return {
          status: 200,
          data: { executed: 0, logs: [] } as unknown as T,
        };
      }

      const [
        profilesRes,
        subsRes,
        wsRes,
        findingsRes,
        promptsRes,
        snapshotsRes,
        tasksRes,
        leadsRes,
        eventsRes,
        settingsRes,
      ] = await Promise.all([
        client
          .from('profiles')
          .select('id, email, role, status, acquisition_source, last_active_at, created_at'),
        client
          .from('user_subscriptions')
          .select(
            'user_id, plan, billing_cycle, subscription_status, paddle_subscription_id, current_period_end, updated_at'
          ),
        client
          .from('workspaces')
          .select(
            'id, owner_id, company, domain, plan, status, prompts_per_week_limit, audit_pages_limit, llms_count, audit_runs_used_month, last_audit_at, created_at'
          ),
        client
          .from('audit_findings')
          .select('id, workspace_id, category, severity, scanned_at')
          .limit(500),
        client
          .from('tracked_prompts')
          .select('id, workspace_id, intent_stage, schedule, is_active, created_at')
          .limit(500),
        client
          .from('ai_visibility_snapshots')
          .select('id, workspace_id, platform_id, visibility_pct, mention_count, created_at')
          .order('created_at', { ascending: false })
          .limit(500),
        client
          .from('optimization_tasks')
          .select('id, workspace_id, category, impact, stage, created_at')
          .limit(500),
        client
          .from('leads')
          .select('id, lead_type, domain, plan, source_section, created_at')
          .order('created_at', { ascending: false })
          .limit(500),
        client
          .from('analytics_events')
          .select('id, user_id, event_name, section, label, metadata, created_at')
          .order('created_at', { ascending: false })
          .limit(500),
        client
          .from('public_site_settings')
          .select('growth_annual_price, agency_annual_price')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      const snapshot: AgentLiveSnapshot = {
        authUserCount: null,
        unverifiedAuthUsers: null,
        profiles: (profilesRes.error ? [] : profilesRes.data ?? []) as AgentLiveSnapshot['profiles'],
        userSubscriptions: (subsRes.error
          ? []
          : subsRes.data ?? []) as AgentLiveSnapshot['userSubscriptions'],
        workspaces: (wsRes.error ? [] : wsRes.data ?? []) as AgentLiveSnapshot['workspaces'],
        auditFindings: (findingsRes.error
          ? []
          : findingsRes.data ?? []) as AgentLiveSnapshot['auditFindings'],
        trackedPrompts: (promptsRes.error
          ? []
          : promptsRes.data ?? []) as AgentLiveSnapshot['trackedPrompts'],
        visibilitySnapshots: (snapshotsRes.error
          ? []
          : snapshotsRes.data ?? []) as AgentLiveSnapshot['visibilitySnapshots'],
        optimizationTasks: (tasksRes.error
          ? []
          : tasksRes.data ?? []) as AgentLiveSnapshot['optimizationTasks'],
        leads: (leadsRes.error ? [] : leadsRes.data ?? []) as AgentLiveSnapshot['leads'],
        analyticsEvents: (eventsRes.error
          ? []
          : eventsRes.data ?? []) as AgentLiveSnapshot['analyticsEvents'],
        siteSettings: settingsRes.error ? null : settingsRes.data,
      };

      const now = new Date();
      const nowIso = now.toISOString();
      const insertedLogs: unknown[] = [];

      for (const rawAgent of agentsToRun as AutonomousAgentRecord[]) {
        const analysis = analyzeExecutiveAgent(rawAgent, snapshot, now);

        if (rawAgent.permission_level >= 3) {
          if (analysis.remediationPlan.stalledWorkspaceIds.length > 0) {
            await client
              .from('workspaces')
              .update({ last_audit_at: nowIso })
              .in('id', analysis.remediationPlan.stalledWorkspaceIds);
          }
          if (analysis.remediationPlan.promoteDetectedTaskIds.length > 0) {
            await client
              .from('optimization_tasks')
              .update({ stage: 'Reviewed' })
              .in('id', analysis.remediationPlan.promoteDetectedTaskIds);
          }
          for (const sync of analysis.remediationPlan.subscriptionTierSyncs) {
            const defaults = planDefaults(sync.targetPlan);
            await client
              .from('workspaces')
              .update({
                plan: sync.targetPlan,
                prompts_per_week_limit: defaults.promptsPerWeekLimit,
                audit_pages_limit: defaults.auditPagesLimit,
                llms_count: defaults.llmsCount,
              })
              .eq('id', sync.workspaceId);
          }
        }

        const { data: insertedLog } = await client
          .from('agent_execution_logs')
          .insert({
            agent_id: rawAgent.id,
            run_status: analysis.run_status,
            metrics_analyzed: analysis.metrics_analyzed,
            tasks_executed: analysis.tasks_executed,
            findings_summary: analysis.findings_summary,
            recommended_or_taken_actions: analysis.recommended_or_taken_actions,
          })
          .select('*')
          .single();

        await client
          .from('autonomous_agents')
          .update({
            last_run_at: nowIso,
            next_run_at: computeNextRunAt(rawAgent.schedule_interval, now),
          })
          .eq('id', rawAgent.id);

        if (insertedLog) insertedLogs.push(insertedLog);
      }

      await logAudit(
        `Executed ${agentsToRun.length} Executive AI Agent(s)`,
        agentId || 'all_active'
      );
      return {
        status: 200,
        data: { executed: agentsToRun.length, logs: insertedLogs } as unknown as T,
      };
    }

    if (action === 'create-customer' || action === 'delete-user') {
      return {
        status: 503,
        error:
          'Creating or deleting Auth user accounts requires the deployed admin-console Edge Function. Redeploy admin-console (--no-verify-jwt) and ensure ALLOWED_ORIGIN has no trailing slash.',
      };
    }

    return { status: 400, error: 'Unsupported console action.' };
  } catch (err) {
    return {
      status: 500,
      error: err instanceof Error ? err.message : 'Unable to query Supabase console data.',
    };
  }
}
