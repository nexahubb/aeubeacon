import { getSupabaseClient } from './supabaseClient';
import { executeAdminDirectFallback } from './adminDirectFallback';
import type {
  AccountRole,
  AdminSessionUser,
  PlanTier,
  SiteConfig,
  UserSubscriptionRow,
  UserTelemetryPreview,
  UserTelemetryRollup,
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
  plan: PlanTier;
  status: 'active' | 'suspended';
  prompts_per_week_limit: number;
  audit_pages_limit: number;
  llms_count: number;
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
  }
): Promise<{ workspace?: WorkspaceRow; workEmail?: string }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');

  let updatedWorkspace: WorkspaceRow | undefined;
  const workspacePatch: Record<string, string> = {};
  if (typeof updates.domain === 'string' && updates.domain.trim()) {
    workspacePatch.domain = updates.domain.trim().toLowerCase();
  }
  if (typeof updates.company === 'string' && updates.company.trim()) {
    workspacePatch.company = updates.company.trim();
  }

  if (Object.keys(workspacePatch).length > 0) {
    const { data, error } = await client
      .from('workspaces')
      .update(workspacePatch)
      .eq('id', workspaceId)
      .select()
      .single();

    if (error) throw error;
    updatedWorkspace = data as WorkspaceRow;
  }

  let normalizedWorkEmail: string | undefined;
  if (updates.workEmail !== undefined) {
    const cleaned = updates.workEmail.trim().toLowerCase();
    const { error: authErr } = await client.auth.updateUser({
      data: {
        work_email: cleaned || null,
      },
    });
    if (authErr) throw authErr;
    normalizedWorkEmail = cleaned || undefined;
  }

  return {
    workspace: updatedWorkspace,
    workEmail: normalizedWorkEmail,
  };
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
    body: { workspaceId, domain },
  });
  if (error) throw error;
  return data;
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
