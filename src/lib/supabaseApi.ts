import { getSupabaseClient } from './supabaseClient';
import type { PlanTier } from '../types/admin';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  company: string | null;
  role: 'user' | 'admin';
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
  company: string;
  domain: string;
  plan: PlanTier;
}) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');

  const { data, error } = await client.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      data: {
        full_name: params.fullName,
        company: params.company,
        domain: params.domain,
        initial_plan: params.plan,
      },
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
    .select('id, email, full_name, company, role, created_at')
    .eq('id', userData.user.id)
    .single();

  if (error) return null;
  return data as UserProfile;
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

export async function createWorkspace(input: {
  company: string;
  domain: string;
  plan?: PlanTier;
}) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured yet.');
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) throw new Error('Please sign in first.');

  const plan = input.plan ?? 'starter';
  const limits =
    plan === 'starter'
      ? { prompts_per_week_limit: 5, audit_pages_limit: 15, llms_count: 2 }
      : plan === 'growth'
      ? { prompts_per_week_limit: 1400, audit_pages_limit: 500, llms_count: 8 }
      : { prompts_per_week_limit: 5250, audit_pages_limit: 2500, llms_count: 8 };

  const { data, error } = await client
    .from('workspaces')
    .insert({
      owner_id: userData.user.id,
      company: input.company,
      domain: input.domain,
      plan,
      ...limits,
    })
    .select()
    .single();

  if (error) throw error;
  return data as WorkspaceRow;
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
