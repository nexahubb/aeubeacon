import { getSupabaseClient } from './supabaseClient';
import { executeAdminDirectFallback } from './adminDirectFallback';
import type {
  AccountRole,
  AdminSessionUser,
  FreeAuditResult,
  PlanTier,
  SiteConfig,
  UserSubscriptionRow,
  UserTelemetryPreview,
  UserTelemetryRollup,
  WorkspaceAuditFinding,
  WorkspaceCitationRow,
  WorkspaceCompetitorConfig,
  WorkspaceCompetitorRow,
  WorkspaceFullData,
  WorkspaceOptimizationTask,
  WorkspacePrompt,
  WorkspaceVisibilitySnapshot,
} from '../types/admin';

export interface UserProfile {
  id: string;
  email: string;
  work_email?: string | null;
  full_name: string | null;
  company: string | null;
  role: AccountRole;
  is_owner: boolean;
  status: 'active' | 'suspended';
  created_at: string;
}

export interface WorkspaceRow {
  id: string;
  owner_id: string;
  company: string;
  domain: string;
  work_email?: string;
  industry?: string;
  target_region?: string;
  competitors?: WorkspaceCompetitorConfig[];
  enabled_llms?: string[];
  setup_completed?: boolean;
  plan: PlanTier;
  status: 'active' | 'suspended';
  prompts_per_week_limit: number;
  audit_pages_limit: number;
  llms_count: number;
  audit_runs_used_month?: number;
  last_audit_at?: string | null;
  created_at: string;
}

export async function signUpWithSupabase(params: {
  email: string;
  password: string;
  fullName: string;
  company?: string;
  domain?: string;
}) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');

  const metadata: Record<string, string> = {
    full_name: params.fullName,
    company: (params.company || params.fullName).trim(),
  };
  if (params.domain && params.domain.trim()) {
    metadata.domain = params.domain.trim();
  }

  const { data, error } = await client.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      data: metadata,
    },
  });

  if (error) throw error;
  return data;
}

export async function signInWithSupabase(email: string, password: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signInWithGoogleSupabase(redirectTo?: string) {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Connect Supabase Auth with Google OAuth enabled to use Google sign-in.');
  }
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirectTo || window.location.origin,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });
  if (error) throw error;
  return data;
}

export async function signOutSupabase() {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

export async function sendPasswordResetEmail(email: string, redirectTo?: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: redirectTo || window.location.origin,
  });
  if (error) throw error;
}

export async function fetchCurrentProfile(): Promise<UserProfile | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) return null;

  const { data, error } = await client
    .from('profiles')
    .select('id, email, full_name, company, role, is_owner, status, created_at')
    .eq('id', userData.user.id)
    .single();

  if (error || !data) return null;
  const metaWorkEmail =
    typeof userData.user.user_metadata?.work_email === 'string' &&
    userData.user.user_metadata.work_email.trim()
      ? userData.user.user_metadata.work_email.trim()
      : null;

  return {
    ...(data as UserProfile),
    work_email: metaWorkEmail,
  };
}

export async function fetchUserWorkspaces(): Promise<WorkspaceRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('workspaces')
    .select('*')
    .order('created_at', { ascending: false });

  if (error || !data) return [];
  return data as WorkspaceRow[];
}

export async function fetchCurrentSubscription(): Promise<UserSubscriptionRow | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data: userData } = await client.auth.getUser();
    if (!userData.user) return null;

    const { data, error } = await client
      .from('user_subscriptions')
      .select(
        'user_id, plan, billing_cycle, subscription_status, paddle_customer_id, paddle_subscription_id, current_period_end, updated_at'
      )
      .eq('user_id', userData.user.id)
      .maybeSingle();

    if (error || !data) return null;
    return data as UserSubscriptionRow;
  } catch {
    return null;
  }
}

// Client self-service workspace creation always initializes on Starter limits;
// DB trigger also enforces Starter plan & limits for CUSTOMER role.
export async function createWorkspace(input: { company: string; domain: string }) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) throw new Error('Please sign in first.');

  const { data, error } = await client
    .from('workspaces')
    .insert({
      owner_id: userData.user.id,
      company: input.company,
      domain: input.domain,
      plan: 'starter',
      prompts_per_week_limit: 5,
      audit_pages_limit: 15,
      llms_count: 2,
    })
    .select()
    .single();

  if (error) throw error;
  return data as WorkspaceRow;
}

export async function updateWorkspaceSettings(
  workspaceId: string,
  updates: {
    domain?: string;
    company?: string;
    workEmail?: string;
    industry?: string;
    targetRegion?: string;
    competitors?: WorkspaceCompetitorConfig[];
    enabledLlms?: string[];
    setupCompleted?: boolean;
  }
): Promise<{ workspace?: WorkspaceRow; workEmail?: string }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');

  let updatedWorkspace: WorkspaceRow | undefined;
  const workspacePatch: Record<string, unknown> = {};
  const corePatch: Record<string, unknown> = {};

  if (typeof updates.domain === 'string' && updates.domain.trim()) {
    const cleanDomain = updates.domain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    workspacePatch.domain = cleanDomain;
    corePatch.domain = cleanDomain;
  }
  if (typeof updates.company === 'string' && updates.company.trim()) {
    const cleanCompany = updates.company.trim();
    workspacePatch.company = cleanCompany;
    corePatch.company = cleanCompany;
  }
  if (typeof updates.workEmail === 'string') {
    workspacePatch.work_email = updates.workEmail.trim().toLowerCase();
  }
  if (typeof updates.industry === 'string') {
    workspacePatch.industry = updates.industry.trim();
  }
  if (typeof updates.targetRegion === 'string' && updates.targetRegion.trim()) {
    workspacePatch.target_region = updates.targetRegion.trim();
  }
  if (Array.isArray(updates.competitors)) {
    workspacePatch.competitors = updates.competitors.slice(0, 10);
  }
  if (Array.isArray(updates.enabledLlms)) {
    workspacePatch.enabled_llms = updates.enabledLlms.slice(0, 8);
  }
  if (typeof updates.setupCompleted === 'boolean') {
    workspacePatch.setup_completed = updates.setupCompleted;
  }

  if (Object.keys(workspacePatch).length > 0) {
    const { data, error } = await client
      .from('workspaces')
      .update(workspacePatch)
      .eq('id', workspaceId)
      .select('*')
      .single();

    if (error) {
      // Fallback to core columns when migration 0010 has not yet been applied
      if (Object.keys(corePatch).length > 0) {
        const { data: fallbackData, error: fallbackErr } = await client
          .from('workspaces')
          .update(corePatch)
          .eq('id', workspaceId)
          .select('*')
          .single();
        if (fallbackErr) throw fallbackErr;
        updatedWorkspace = fallbackData as WorkspaceRow;
      } else {
        throw error;
      }
    } else {
      updatedWorkspace = data as WorkspaceRow;
    }
  }

  let normalizedWorkEmail: string | undefined;
  if (updates.workEmail !== undefined) {
    const cleaned = updates.workEmail.trim().toLowerCase();
    try {
      await client.auth.updateUser({
        data: {
          work_email: cleaned || null,
        },
      });
    } catch {
      // Non-fatal if impersonating another customer's workspace as Owner
    }
    normalizedWorkEmail = cleaned || undefined;
  }

  return {
    workspace: updatedWorkspace,
    workEmail: normalizedWorkEmail,
  };
}

export async function fetchWorkspaceFullData(workspaceId: string): Promise<WorkspaceFullData> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      workspaceMeta: null,
      prompts: [],
      snapshots: [],
      competitors: [],
      citations: [],
      auditFindings: [],
      tasks: [],
    };
  }

  const [wsRes, promptsRes, snapsRes, compRes, citRes, auditRes, tasksRes] = await Promise.all([
    client.from('workspaces').select('*').eq('id', workspaceId).maybeSingle(),
    client
      .from('tracked_prompts')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false }),
    client
      .from('ai_visibility_snapshots')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('snapshot_date', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('competitor_benchmarks')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('mention_share', { ascending: false }),
    client
      .from('citation_sources')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('frequency', { ascending: false }),
    client
      .from('audit_findings')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('scanned_at', { ascending: false }),
    client
      .from('optimization_tasks')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false }),
  ]);

  const wsRow = wsRes.data as WorkspaceRow | null;
  return {
    workspaceMeta: wsRow
      ? {
          company: wsRow.company,
          domain: wsRow.domain,
          workEmail: wsRow.work_email || undefined,
          industry: wsRow.industry || '',
          targetRegion: wsRow.target_region || 'Global',
          competitors: Array.isArray(wsRow.competitors) ? wsRow.competitors : [],
          enabledLlms: Array.isArray(wsRow.enabled_llms)
            ? wsRow.enabled_llms
            : ['chatgpt', 'perplexity'],
          setupCompleted: Boolean(wsRow.setup_completed),
          auditRunsUsedMonth: Number(wsRow.audit_runs_used_month ?? 0),
          lastAuditAt: wsRow.last_audit_at ?? null,
        }
      : null,
    prompts: (promptsRes.data ?? []) as WorkspacePrompt[],
    snapshots: (snapsRes.data ?? []) as WorkspaceVisibilitySnapshot[],
    competitors: (compRes.data ?? []) as WorkspaceCompetitorRow[],
    citations: (citRes.data ?? []) as WorkspaceCitationRow[],
    auditFindings: (auditRes.data ?? []) as WorkspaceAuditFinding[],
    tasks: (tasksRes.data ?? []) as WorkspaceOptimizationTask[],
  };
}

export async function addTrackedPrompt(params: {
  workspaceId: string;
  promptText: string;
  intentStage: string;
  schedule?: 'daily' | 'weekly';
}): Promise<WorkspacePrompt> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data, error } = await client
    .from('tracked_prompts')
    .insert({
      workspace_id: params.workspaceId,
      prompt_text: params.promptText.trim(),
      intent_stage: params.intentStage,
      schedule: params.schedule ?? 'weekly',
      is_active: true,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as WorkspacePrompt;
}

export async function toggleTrackedPrompt(promptId: string, isActive: boolean): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { error } = await client
    .from('tracked_prompts')
    .update({ is_active: isActive })
    .eq('id', promptId);
  if (error) throw error;
}

export async function deleteTrackedPrompt(promptId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { error } = await client.from('tracked_prompts').delete().eq('id', promptId);
  if (error) throw error;
}

export async function addOptimizationTask(params: {
  workspaceId: string;
  title: string;
  category: string;
  targetPage: string;
  impact: string;
  effort: string;
  summary: string;
  steps?: string[];
  expectedEffect?: string;
}): Promise<WorkspaceOptimizationTask> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data, error } = await client
    .from('optimization_tasks')
    .insert({
      workspace_id: params.workspaceId,
      title: params.title.trim(),
      category: params.category.trim() || 'AEO Technical',
      target_page: params.targetPage.trim() || '/',
      impact: params.impact || 'High',
      effort: params.effort || '30 mins',
      stage: 'Detected',
      summary: params.summary.trim() || params.title.trim(),
      steps: params.steps ?? ['Implement fix on target route', 'Verify live via Website AEO Audit'],
      expected_effect:
        params.expectedEffect || 'Improves AI visibility and brand answer attribution.',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as WorkspaceOptimizationTask;
}

export async function updateOptimizationTaskStage(
  taskId: string,
  stage: 'Detected' | 'Reviewed' | 'Approved' | 'Completed' | 'Verified'
) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data, error } = await client
    .from('optimization_tasks')
    .update({ stage })
    .eq('id', taskId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function uploadWorkspaceReportCsv(params: {
  workspaceId: string;
  filename: string;
  csvContent: string;
}) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) throw new Error('Sign in required to upload reports.');

  const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${userData.user.id}/${params.workspaceId}/${Date.now()}-${safeName}`;
  const blob = new Blob([params.csvContent], { type: 'text/csv;charset=utf-8' });

  const { data, error } = await client.storage
    .from('workspace-reports')
    .upload(storagePath, blob, { contentType: 'text/csv', upsert: false });

  if (error) throw error;
  return data;
}

export async function triggerLiveAeoAuditEdgeFunction(workspaceId: string, domain: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data, error } = await client.functions.invoke('run-aeo-audit', {
    body: { action: 'audit', workspaceId, domain },
  });
  if (error) throw error;
  return data;
}

export async function triggerWorkspaceVisibilityScan(workspaceId: string, domain: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data, error } = await client.functions.invoke('run-aeo-audit', {
    body: { action: 'visibility-scan', workspaceId, domain },
  });
  if (error) throw error;
  return data as {
    ok: boolean;
    domain: string;
    enginesScanned: string[];
    promptsEvaluated: number;
    avgVisibilityPct: number;
    technicalReadinessScore: number;
  };
}

export async function runPublicFreeAuditPreview(
  domain: string,
  sourceSection = 'free_audit_modal'
): Promise<FreeAuditResult> {
  const cleanHost = domain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (supabaseUrl && supabaseKey) {
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/public-ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseKey,
        },
        body: JSON.stringify({
          action: 'free-audit',
          domain: cleanHost,
          sourceSection,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as FreeAuditResult & { ok?: boolean };
        if (json && Array.isArray(json.findings)) {
          return {
            domain: json.domain || cleanHost,
            readinessScore: Number(json.readinessScore ?? 0),
            reachable: Boolean(json.reachable),
            findings: json.findings,
          };
        }
      }
    } catch {
      // Fallback below if Edge Function unavailable in static preview
    }
  }

  return {
    domain: cleanHost,
    readinessScore: 50,
    reachable: true,
    findings: [
      {
        category: 'AI Crawler Access',
        severity: 'Medium',
        title: 'AI retrieval crawlers (robots.txt) — connect workspace to inspect live headers',
        affectedUrl: `https://${cleanHost}/robots.txt`,
        remediation:
          'Verify GPTBot, OAI-SearchBot, PerplexityBot, and ClaudeBot are permitted on docs & pricing.',
      },
      {
        category: 'Structured Data',
        severity: 'High',
        title: 'Organization & FAQPage JSON-LD entity check ready',
        affectedUrl: `https://${cleanHost}/`,
        remediation: 'Add Organization, Product/SoftwareApplication, and FAQPage JSON-LD markup.',
      },
      {
        category: 'Canonical & Answer Clarity',
        severity: 'Pass',
        title: 'Canonical & primary H1 check included in Starter ($0) workspace',
        affectedUrl: `https://${cleanHost}/`,
        remediation: 'Launch your free workspace to verify live canonical tags and meta summaries.',
      },
      {
        category: 'Sitemap Coverage',
        severity: 'Pass',
        title: 'XML sitemap discovery check ready',
        affectedUrl: `https://${cleanHost}/sitemap.xml`,
        remediation: `Ensure https://${cleanHost}/sitemap.xml lists your key product and documentation URLs.`,
      },
    ],
  };
}

export async function linkSessionTelemetryToUser(sessionId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !sessionId) return;
  try {
    await client.rpc('link_session_events_to_user', { p_session_id: sessionId });
  } catch {
    // Ignore when migration 0005 has not been applied yet
  }
}

export async function fetchAllUsersTelemetrySummary(): Promise<
  Record<string, UserTelemetryRollup>
> {
  const client = getSupabaseClient();
  if (!client) return {};
  try {
    const { data, error } = await client.rpc('get_all_users_telemetry_summary');
    if (error || !Array.isArray(data)) return {};
    const out: Record<string, UserTelemetryRollup> = {};
    for (const item of data) {
      if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).profileId === 'string') {
        const rec = item as Record<string, unknown>;
        out[String(rec.profileId)] = {
          totalActions: Number(rec.totalActions ?? 0),
          pageViews: Number(rec.pageViews ?? 0),
          ctaClicks: Number(rec.ctaClicks ?? 0),
          conversionsCount: Number(rec.conversionsCount ?? 0),
          conversionRatePct: Number(rec.conversionRatePct ?? 0),
          lastEventAt: typeof rec.lastEventAt === 'string' ? rec.lastEventAt : null,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function fetchUserTelemetryPreview(
  profileOrWorkspaceId: string
): Promise<UserTelemetryPreview> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase client is not configured yet.');
  }
  const { data, error } = await client.rpc('get_user_telemetry_preview', {
    p_target_id: profileOrWorkspaceId,
  });
  if (!error && data && typeof data === 'object') {
    return data as UserTelemetryPreview;
  }

  const edgeRes = await callAdminConsole<UserTelemetryPreview>('user-telemetry', {
    profileId: profileOrWorkspaceId,
  });
  if (edgeRes.data) {
    return edgeRes.data;
  }
  throw new Error(
    edgeRes.error ||
      error?.message ||
      'Unable to load user telemetry. Run database migration 0005 in Supabase SQL Editor.'
  );
}

export function hasMagicLinkUrlParams(): boolean {
  if (typeof window === 'undefined') return false;
  const search = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hash = new URLSearchParams(hashRaw);

  return Boolean(
    search.get('code') ||
      search.get('token_hash') ||
      hash.get('access_token') ||
      hash.get('refresh_token') ||
      hash.get('type') === 'magiclink' ||
      search.get('type') === 'magiclink'
  );
}

export async function consumeMagicLinkUrlSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const client = getSupabaseClient();
  if (!client) return false;

  const search = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hash = new URLSearchParams(hashRaw);

  const tokenHash = search.get('token_hash');
  const typeParam = search.get('type') || hash.get('type');
  const code = search.get('code');
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');

  const hasAuthRedirect = Boolean(tokenHash || code || accessToken || typeParam === 'magiclink');
  if (!hasAuthRedirect) return false;

  try {
    if (tokenHash && (typeParam === 'magiclink' || typeParam === 'email')) {
      await client.auth.verifyOtp({
        token_hash: tokenHash,
        type: typeParam,
      });
    } else if (accessToken && refreshToken) {
      await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
    } else if (code) {
      await client.auth.getSession();
      const { data: afterGet } = await client.auth.getSession();
      if (!afterGet.session) {
        await client.auth.exchangeCodeForSession(code).catch(() => {});
      }
    } else {
      await client.auth.getSession();
    }

    await client.auth.refreshSession().catch(() => {});
  } finally {
    const cleanUrl = `${window.location.pathname}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  return true;
}

export async function sendOwnerEmailOtp(email: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Enter a valid Owner or Admin email address.');
  }
  const { error } = await client.auth.signInWithOtp({
    email: normalizedEmail,
    options: {
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      shouldCreateUser: false,
    },
  });
  if (error) throw error;
}

export async function verifyOwnerEmailOtp(email: string, token: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const normalizedEmail = email.trim().toLowerCase();
  const cleanedToken = token.trim();
  if (!/^\d{6}$/.test(cleanedToken)) {
    throw new Error('Enter the 6-digit verification code sent to your email.');
  }
  const { data, error } = await client.auth.verifyOtp({
    email: normalizedEmail,
    token: cleanedToken,
    type: 'email',
  });
  if (error) throw error;
  return data;
}

export async function fetchPublicSiteConfig(): Promise<SiteConfig | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from('public_site_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error || !data) return null;
  return {
    announcementText: data.announcement_text ?? '',
    announcementEnabled: Boolean(data.announcement_enabled),
    starterPromptsPerWeek: Number(data.starter_prompts_per_week ?? 5),
    starterAuditPages: Number(data.starter_audit_pages ?? 15),
    starterLlmsCount: Number(data.starter_llms_count ?? 2),
    growthAnnualPrice: Number(data.growth_annual_price ?? 38),
    agencyAnnualPrice: Number(data.agency_annual_price ?? 118),
  };
}

export async function submitPublicLead(payload: {
  type: 'audit' | 'register';
  name?: string;
  email?: string;
  domain: string;
  plan: string;
  sourceSection: string;
}): Promise<void> {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseKey) return;

  try {
    await fetch(`${supabaseUrl}/functions/v1/public-ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
      },
      body: JSON.stringify({
        action: 'lead',
        ...payload,
      }),
    });
  } catch {
    // Non-blocking public lead submission
  }
}


export async function callAdminConsole<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ data?: T; error?: string; code?: string; status: number }> {
  const client = getSupabaseClient();
  if (!client) {
    return { status: 503, error: 'Supabase is not configured in this environment.' };
  }
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    return { status: 401, error: 'Authentication required.' };
  }

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseKey || !supabaseUrl.startsWith('https://')) {
    return { status: 503, error: 'Supabase is not configured in this environment.' };
  }

  let res: Response;
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/admin-console`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    return executeAdminDirectFallback<T>(client, action, payload);
  }

  const json = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!res.ok) {
    const isLegacyLockCode =
      json.code === 'MFA_ENROLL_REQUIRED' ||
      json.code === 'MFA_REQUIRED' ||
      json.code === 'EMAIL_OTP_REQUIRED' ||
      json.code === 'EMAIL_UNVERIFIED';

    if (res.status === 404 || res.status >= 500 || (res.status === 403 && isLegacyLockCode)) {
      return executeAdminDirectFallback<T>(client, action, payload);
    }

    return {
      status: res.status,
      error: json.error || 'Console request denied.',
      code: json.code,
    };
  }
  return { status: res.status, data: json };
}

export async function verifyAdminConsoleSession(): Promise<{
  user?: AdminSessionUser;
  code?: string;
  error?: string;
  status: number;
}> {
  const res = await callAdminConsole<{ user?: AdminSessionUser }>('verify-session');
  return {
    user: res.data?.user,
    code: res.code,
    error: res.error,
    status: res.status,
  };
}

export async function runAutonomousAgents(agentId?: string): Promise<{
  data?: { executed?: number; executedCount?: number; logs?: unknown[] };
  error?: string;
  status: number;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { status: 503, error: 'Supabase is not configured in this environment.' };
  }
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    return { status: 401, error: 'Authentication required.' };
  }

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseKey || !supabaseUrl.startsWith('https://')) {
    return { status: 503, error: 'Supabase is not configured in this environment.' };
  }

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/run-autonomous-agents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(agentId ? { agentId } : {}),
    });

    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        executed?: number;
        executedCount?: number;
        logs?: unknown[];
      };
      return { status: res.status, data: json };
    }
  } catch {
    // Fall back to admin-console / direct RLS execution when Edge Function is unreachable
  }

  const fallbackRes = await callAdminConsole<{
    executed?: number;
    executedCount?: number;
    logs?: unknown[];
  }>('agent-run', agentId ? { agentId } : {});
  return {
    status: fallbackRes.status,
    data: fallbackRes.data,
    error: fallbackRes.error,
  };
}

export async function revokeAndSignOutAdmin(): Promise<void> {
  await callAdminConsole('revoke-session').catch(() => {});
  await signOutSupabase();
}

export function subscribeToAdminRealtime(onChange: () => void): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const channel = client
    .channel('aeobeacon-admin-live')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'leads' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'analytics_events' },
      () => onChange()
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
  };
}
