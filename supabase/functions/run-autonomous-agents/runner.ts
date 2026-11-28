import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { GoogleGenAI, Type } from 'npm:@google/genai';
import {
  analyzeExecutiveAgent,
  computeNextRunAt,
  type AgentActionItem,
  type AgentLiveSnapshot,
  type AgentRunStatus,
  type AutonomousAgentRecord,
} from './agents.ts';

function planDefaults(plan: 'starter' | 'growth' | 'agency' | 'enterprise') {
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

export async function loadAgentLiveSnapshot(
  adminClient: SupabaseClient
): Promise<AgentLiveSnapshot> {
  const [
    authListRes,
    profilesRes,
    subsRes,
    workspacesRes,
    findingsRes,
    promptsRes,
    snapshotsRes,
    tasksRes,
    leadsRes,
    eventsRes,
    settingsRes,
  ] = await Promise.all([
    adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({
      data: null,
      error: new Error('unavailable'),
    })),
    adminClient
      .from('profiles')
      .select('id, email, role, status, acquisition_source, last_active_at, created_at'),
    adminClient
      .from('user_subscriptions')
      .select(
        'user_id, plan, billing_cycle, subscription_status, paddle_subscription_id, current_period_end, updated_at'
      ),
    adminClient
      .from('workspaces')
      .select(
        'id, owner_id, company, domain, plan, status, prompts_per_week_limit, audit_pages_limit, llms_count, audit_runs_used_month, last_audit_at, created_at'
      ),
    adminClient
      .from('audit_findings')
      .select('id, workspace_id, category, severity, scanned_at')
      .limit(1000),
    adminClient
      .from('tracked_prompts')
      .select('id, workspace_id, intent_stage, schedule, is_active, created_at')
      .limit(2000),
    adminClient
      .from('ai_visibility_snapshots')
      .select('id, workspace_id, platform_id, visibility_pct, mention_count, created_at')
      .limit(2000),
    adminClient
      .from('optimization_tasks')
      .select('id, workspace_id, category, impact, stage, created_at')
      .limit(1000),
    adminClient
      .from('leads')
      .select('id, lead_type, domain, plan, source_section, created_at')
      .order('created_at', { ascending: false })
      .limit(500),
    adminClient
      .from('analytics_events')
      .select('id, user_id, event_name, section, label, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(500),
    adminClient
      .from('public_site_settings')
      .select('growth_annual_price, agency_annual_price')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  const authUsers =
    authListRes &&
    'data' in authListRes &&
    authListRes.data &&
    Array.isArray((authListRes.data as { users?: Array<{ email_confirmed_at?: string | null }> }).users)
      ? (authListRes.data as { users: Array<{ email_confirmed_at?: string | null }> }).users
      : null;

  return {
    authUserCount: authUsers ? authUsers.length : null,
    unverifiedAuthUsers: authUsers
      ? authUsers.filter((u) => !u.email_confirmed_at).length
      : null,
    profiles: (profilesRes.data ?? []) as AgentLiveSnapshot['profiles'],
    userSubscriptions: (subsRes.error ? [] : subsRes.data ?? []) as AgentLiveSnapshot['userSubscriptions'],
    workspaces: (workspacesRes.data ?? []) as AgentLiveSnapshot['workspaces'],
    auditFindings: (findingsRes.data ?? []) as AgentLiveSnapshot['auditFindings'],
    trackedPrompts: (promptsRes.data ?? []) as AgentLiveSnapshot['trackedPrompts'],
    visibilitySnapshots: (snapshotsRes.data ?? []) as AgentLiveSnapshot['visibilitySnapshots'],
    optimizationTasks: (tasksRes.data ?? []) as AgentLiveSnapshot['optimizationTasks'],
    leads: (leadsRes.data ?? []) as AgentLiveSnapshot['leads'],
    analyticsEvents: (eventsRes.data ?? []) as AgentLiveSnapshot['analyticsEvents'],
    siteSettings: settingsRes.data ?? null,
  };
}

async function synthesizeWithGeminiIfConfigured(params: {
  geminiApiKey: string;
  agent: AutonomousAgentRecord;
  metrics: Record<string, string | number | boolean | null>;
  deterministicSummary: string;
  deterministicActions: AgentActionItem[];
}): Promise<{
  findingsSummary: string;
  recommendations?: AgentActionItem[];
} | null> {
  if (!params.geminiApiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey: params.geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify({
        agentRole: params.agent.role_code,
        agentName: params.agent.name,
        permissionLevel: params.agent.permission_level,
        mandate: params.agent.responsibilities,
        assignedTasks: (params.agent.assigned_tasks ?? []).filter((t) => t.active),
        liveMetrics: params.metrics,
        deterministicSummary: params.deterministicSummary,
        actionsOrRecommendations: params.deterministicActions,
      }),
      config: {
        systemInstruction:
          'You are an executive operations analyst inside AEOBeacon. Write a concise 1-2 sentence executive briefing referencing both liveMetrics and any active assignedTasks, plus up to 3 concrete recommendations grounded strictly in the provided liveMetrics JSON. Never invent numbers, estimates, or fake events.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            findingsSummary: {
              type: Type.STRING,
              description: 'Concise 1-2 sentence factual executive summary referencing only provided liveMetrics.',
            },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      findingsSummary?: string;
      recommendations?: Array<{ title?: string; detail?: string }>;
    };
    if (typeof parsed.findingsSummary !== 'string' || !parsed.findingsSummary.trim()) {
      return null;
    }

    const synthesizedRecs: AgentActionItem[] | undefined =
      Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0
        ? parsed.recommendations
            .filter((r) => typeof r.title === 'string' && typeof r.detail === 'string')
            .slice(0, 3)
            .map((r) => ({
              kind: 'recommendation' as const,
              title: String(r.title).slice(0, 140),
              detail: String(r.detail).slice(0, 320),
            }))
        : undefined;

    return {
      findingsSummary: parsed.findingsSummary.trim().slice(0, 800),
      recommendations: synthesizedRecs,
    };
  } catch {
    return null;
  }
}

export async function runExecutiveAgentsServer(params: {
  adminClient: SupabaseClient;
  actorId?: string | null;
  actorEmail?: string | null;
  agentId?: string;
  dueOnly?: boolean;
  geminiApiKey?: string;
}) {
  const { adminClient, agentId, dueOnly } = params;
  const now = new Date();
  const nowIso = now.toISOString();

  let query = adminClient
    .from('autonomous_agents')
    .select('*')
    .order('created_at', { ascending: true });

  if (agentId) {
    query = query.eq('id', agentId);
  } else {
    query = query.eq('status', 'active');
  }

  const { data: agents, error: agentsErr } = await query;
  if (agentsErr) {
    throw new Error(agentsErr.message || 'Unable to load autonomous agents.');
  }

  const allSelected = (agents ?? []) as AutonomousAgentRecord[];
  const targetAgents = dueOnly && !agentId
    ? allSelected.filter((a) => !a.next_run_at || Date.parse(a.next_run_at) <= now.getTime())
    : allSelected;

  if (targetAgents.length === 0) {
    return { executedCount: 0, executed: 0, logs: [] };
  }

  const snapshot = await loadAgentLiveSnapshot(adminClient);
  const createdLogs = [];

  for (const agent of targetAgents) {
    try {
      const analysis = analyzeExecutiveAgent(agent, snapshot, now);
      let finalStatus: AgentRunStatus = analysis.run_status;
      const finalActions: AgentActionItem[] = [...analysis.recommended_or_taken_actions];

      // Enforce permission level >= 3 guardrails on real remediation mutations
      if (agent.permission_level >= 3) {
        if (analysis.remediationPlan.stalledWorkspaceIds.length > 0) {
          await adminClient
            .from('workspaces')
            .update({ last_audit_at: nowIso })
            .in('id', analysis.remediationPlan.stalledWorkspaceIds);
        }

        if (analysis.remediationPlan.promoteDetectedTaskIds.length > 0) {
          await adminClient
            .from('optimization_tasks')
            .update({ stage: 'Reviewed' })
            .in('id', analysis.remediationPlan.promoteDetectedTaskIds);
        }

        for (const syncItem of analysis.remediationPlan.subscriptionTierSyncs) {
          const defaults = planDefaults(syncItem.targetPlan);
          await adminClient
            .from('workspaces')
            .update({
              plan: syncItem.targetPlan,
              prompts_per_week_limit: defaults.promptsPerWeekLimit,
              audit_pages_limit: defaults.auditPagesLimit,
              llms_count: defaults.llmsCount,
            })
            .eq('id', syncItem.workspaceId);
          await adminClient
            .from('customers')
            .update({
              subscription_plan: syncItem.targetPlan,
              prompts_per_week_limit: defaults.promptsPerWeekLimit,
              audit_pages_limit: defaults.auditPagesLimit,
              llms_count: defaults.llmsCount,
            })
            .eq('profile_id', syncItem.ownerId);
        }

        if (
          analysis.remediationPlan.stalledWorkspaceIds.length > 0 ||
          analysis.remediationPlan.promoteDetectedTaskIds.length > 0 ||
          analysis.remediationPlan.subscriptionTierSyncs.length > 0
        ) {
          finalStatus = 'action_taken';
          await adminClient.from('admin_audit_logs').insert({
            actor_id: params.actorId ?? null,
            actor_email: params.actorEmail || `Agent:${agent.role_code}`,
            actor_role: 'SYSTEM',
            action: `${agent.role_code} L${agent.permission_level} autonomous remediation`,
            target: agent.name,
          });
        }
      }

      let finalSummary = analysis.findings_summary;
      const geminiOut = await synthesizeWithGeminiIfConfigured({
        geminiApiKey: (params.geminiApiKey || '').trim(),
        agent,
        metrics: analysis.metrics_analyzed,
        deterministicSummary: analysis.findings_summary,
        deterministicActions: finalActions,
      });

      if (geminiOut) {
        finalSummary = geminiOut.findingsSummary;
        if (geminiOut.recommendations && agent.permission_level < 3) {
          finalActions.splice(0, finalActions.length, ...geminiOut.recommendations);
        }
      }

      const { data: insertedLog, error: logErr } = await adminClient
        .from('agent_execution_logs')
        .insert({
          agent_id: agent.id,
          run_status: finalStatus,
          metrics_analyzed: analysis.metrics_analyzed,
          tasks_executed: analysis.tasks_executed,
          findings_summary: finalSummary,
          recommended_or_taken_actions: finalActions,
        })
        .select('*')
        .single();

      if (!logErr && insertedLog) {
        createdLogs.push(insertedLog);
      }

      await adminClient
        .from('autonomous_agents')
        .update({
          last_run_at: nowIso,
          next_run_at: computeNextRunAt(agent.schedule_interval, now),
        })
        .eq('id', agent.id);
    } catch (agentErr) {
      const errMsg =
        agentErr instanceof Error ? agentErr.message : 'Agent execution encountered an error.';
      const { data: errLog } = await adminClient
        .from('agent_execution_logs')
        .insert({
          agent_id: agent.id,
          run_status: 'error',
          metrics_analyzed: {},
          tasks_executed: [],
          findings_summary: errMsg,
          recommended_or_taken_actions: [],
        })
        .select('*')
        .single();
      if (errLog) createdLogs.push(errLog);
    }
  }

  return {
    executedCount: createdLogs.length,
    executed: createdLogs.length,
    logs: createdLogs,
  };
}
