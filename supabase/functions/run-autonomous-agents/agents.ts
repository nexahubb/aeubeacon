export type AgentPermissionLevel = 1 | 2 | 3 | 4;
export type AgentStatus = 'active' | 'paused' | 'stopped';
export type AgentScheduleInterval = '15m' | 'hourly' | 'daily';
export type AgentRunStatus = 'success' | 'warning' | 'action_taken' | 'error';

export interface AgentAssignedTask {
  id: string;
  title: string;
  instruction: string;
  target_metric: string;
  auto_fix_enabled: boolean;
  active: boolean;
  created_at: string;
}

export interface AgentExecutedTaskResult {
  task_id: string;
  title: string;
  target_metric: string;
  status: 'passed' | 'attention' | 'auto_fixed';
  observed_value: string;
  summary: string;
}

export interface AutonomousAgentRecord {
  id: string;
  role_code: string;
  name: string;
  responsibilities: string;
  assigned_tasks: AgentAssignedTask[];
  permission_level: AgentPermissionLevel;
  status: AgentStatus;
  schedule_interval: AgentScheduleInterval;
  last_run_at: string | null;
  next_run_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface AgentActionItem {
  kind: 'recommendation' | 'action_taken';
  title: string;
  detail: string;
  target?: string;
}

export interface AgentExecutionLogRecord {
  id: string;
  agent_id: string;
  run_status: AgentRunStatus;
  metrics_analyzed: Record<string, string | number | boolean | null>;
  tasks_executed: AgentExecutedTaskResult[];
  findings_summary: string;
  recommended_or_taken_actions: AgentActionItem[];
  created_at: string;
}

export interface AgentLiveSnapshot {
  authUserCount: number | null;
  unverifiedAuthUsers: number | null;
  profiles: Array<{
    id: string;
    email: string;
    role: 'OWNER' | 'ADMIN' | 'CUSTOMER';
    status: 'active' | 'suspended';
    acquisition_source: string | null;
    last_active_at: string | null;
    created_at: string;
  }>;
  userSubscriptions: Array<{
    user_id: string;
    plan: 'starter' | 'growth' | 'scale' | 'enterprise';
    billing_cycle: 'monthly' | 'annual' | null;
    subscription_status: string;
    paddle_subscription_id: string | null;
    current_period_end: string | null;
    updated_at: string;
  }>;
  workspaces: Array<{
    id: string;
    owner_id: string;
    company: string;
    domain: string;
    plan: 'starter' | 'growth' | 'agency' | 'enterprise';
    status: 'active' | 'suspended';
    prompts_per_week_limit: number;
    audit_pages_limit: number;
    llms_count: number;
    audit_runs_used_month: number;
    last_audit_at: string | null;
    created_at: string;
  }>;
  auditFindings: Array<{
    id: string;
    workspace_id: string;
    category: string;
    severity: 'High' | 'Medium' | 'Pass';
    scanned_at: string;
  }>;
  trackedPrompts: Array<{
    id: string;
    workspace_id: string;
    intent_stage: string;
    schedule: string;
    is_active: boolean;
    created_at: string;
  }>;
  visibilitySnapshots: Array<{
    id: string;
    workspace_id: string;
    platform_id: string;
    visibility_pct: number;
    mention_count: number;
    created_at: string;
  }>;
  optimizationTasks: Array<{
    id: string;
    workspace_id: string;
    category: string;
    impact: string;
    stage: 'Detected' | 'Reviewed' | 'Approved' | 'Completed' | 'Verified';
    created_at: string;
  }>;
  leads: Array<{
    id: string;
    lead_type: 'audit' | 'register';
    domain: string;
    plan: string;
    source_section: string;
    created_at: string;
  }>;
  analyticsEvents: Array<{
    id: string;
    user_id: string | null;
    event_name: string;
    section: string;
    label: string;
    metadata: Record<string, unknown> | null;
    created_at: string;
  }>;
  siteSettings: {
    growth_annual_price: number;
    agency_annual_price: number;
  } | null;
}

export interface AgentRemediationPlan {
  stalledWorkspaceIds: string[];
  promoteDetectedTaskIds: string[];
  subscriptionTierSyncs: Array<{
    workspaceId: string;
    ownerId: string;
    targetPlan: 'starter' | 'growth' | 'agency' | 'enterprise';
  }>;
}

export interface AgentAnalysisResult {
  run_status: AgentRunStatus;
  metrics_analyzed: Record<string, string | number | boolean | null>;
  tasks_executed: AgentExecutedTaskResult[];
  findings_summary: string;
  recommended_or_taken_actions: AgentActionItem[];
  remediationPlan: AgentRemediationPlan;
}

export const PERMISSION_LEVEL_META: Record<
  AgentPermissionLevel,
  { label: string; guardrail: string }
> = {
  1: {
    label: 'L1 · Analyst',
    guardrail: 'Read-only metrics & live SQL inspection. Zero mutations.',
  },
  2: {
    label: 'L2 · Advisor',
    guardrail: 'Read-only inspection plus prioritized Owner alerts & playbooks.',
  },
  3: {
    label: 'L3 · Auto-Remediate',
    guardrail: 'Safe automated retries, task queue triage, and tier quota syncs.',
  },
  4: {
    label: 'L4 · Autonomous Ops',
    guardrail: 'Full operational remediation & cross-table governance within guardrails.',
  },
};

export function normalizeAssignedTasks(raw: unknown): AgentAssignedTask[] {
  if (!Array.isArray(raw)) return [];
  const out: AgentAssignedTask[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = typeof rec.title === 'string' ? rec.title.replace(/[<>]/g, '').trim().slice(0, 120) : '';
    const instruction =
      typeof rec.instruction === 'string'
        ? rec.instruction.replace(/[<>]/g, '').trim().slice(0, 500)
        : '';
    if (!title || !instruction) continue;
    const targetMetric =
      typeof rec.target_metric === 'string' && rec.target_metric.trim()
        ? rec.target_metric.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64)
        : 'activeWorkspaces';
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 80)
        : `task-${out.length + 1}`;
    const createdAt =
      typeof rec.created_at === 'string' && rec.created_at.trim()
        ? rec.created_at.trim()
        : new Date().toISOString();
    out.push({
      id,
      title,
      instruction,
      target_metric: targetMetric,
      auto_fix_enabled: Boolean(rec.auto_fix_enabled),
      active: rec.active === undefined ? true : Boolean(rec.active),
      created_at: createdAt,
    });
  }
  return out.slice(0, 50);
}

export function computeNextRunAt(interval: AgentScheduleInterval, from: Date = new Date()): string {
  const msMap: Record<AgentScheduleInterval, number> = {
    '15m': 15 * 60 * 1000,
    hourly: 60 * 60 * 1000,
    daily: 24 * 60 * 60 * 1000,
  };
  return new Date(from.getTime() + (msMap[interval] ?? msMap['15m'])).toISOString();
}

function resolveMonthlySubRevenueDollars(
  plan: 'starter' | 'growth' | 'scale' | 'enterprise',
  billingCycle: 'monthly' | 'annual' | null,
  settings: { growth_annual_price: number; agency_annual_price: number } | null
): number {
  const growthAnnual = settings?.growth_annual_price ?? 38;
  const agencyAnnual = settings?.agency_annual_price ?? 118;
  if (plan === 'starter') return 0;
  if (plan === 'growth') return billingCycle === 'monthly' ? 49 : growthAnnual;
  if (plan === 'scale') return billingCycle === 'monthly' ? 149 : agencyAnnual;
  return 299;
}

function mapSubPlanToWorkspacePlan(
  plan: 'starter' | 'growth' | 'scale' | 'enterprise'
): 'starter' | 'growth' | 'agency' | 'enterprise' {
  if (plan === 'scale') return 'agency';
  return plan;
}

function evaluateAssignedTasks(params: {
  tasks: AgentAssignedTask[];
  permissionLevel: AgentPermissionLevel;
  snapshot: AgentLiveSnapshot;
  metricsAnalyzed: Record<string, string | number | boolean | null>;
  remediationPlan: AgentRemediationPlan;
  now: Date;
}): {
  executed: AgentExecutedTaskResult[];
  extraActions: AgentActionItem[];
  triggeredAutoFix: boolean;
  flaggedAttention: boolean;
} {
  const activeTasks = params.tasks.filter((t) => t.active);
  if (activeTasks.length === 0) {
    return {
      executed: [],
      extraActions: [],
      triggeredAutoFix: false,
      flaggedAttention: false,
    };
  }

  const days14Ms = params.now.getTime() - 14 * 24 * 60 * 60 * 1000;
  const promptsByWs = new Map<string, number>();
  for (const tp of params.snapshot.trackedPrompts) {
    if (tp.is_active) {
      promptsByWs.set(tp.workspace_id, (promptsByWs.get(tp.workspace_id) ?? 0) + 1);
    }
  }

  const stalledWs = params.snapshot.workspaces.filter((w) => {
    if (w.status !== 'active') return false;
    const promptCount = promptsByWs.get(w.id) ?? 0;
    const lastAuditMs = w.last_audit_at ? Date.parse(w.last_audit_at) : NaN;
    return (promptCount > 0 && w.audit_runs_used_month === 0) || (!Number.isNaN(lastAuditMs) && lastAuditMs < days14Ms);
  });

  const detectedTasks = params.snapshot.optimizationTasks.filter((t) => t.stage === 'Detected');
  const wsByOwner = new Map<string, (typeof params.snapshot.workspaces)[number]>();
  for (const ws of params.snapshot.workspaces) {
    if (!wsByOwner.has(ws.owner_id)) wsByOwner.set(ws.owner_id, ws);
  }
  const tierMismatches: Array<{
    workspaceId: string;
    ownerId: string;
    targetPlan: 'starter' | 'growth' | 'agency' | 'enterprise';
  }> = [];
  for (const sub of params.snapshot.userSubscriptions) {
    const ws = wsByOwner.get(sub.user_id);
    if (!ws) continue;
    const expected =
      sub.subscription_status === 'canceled' ? 'starter' : mapSubPlanToWorkspacePlan(sub.plan);
    if (ws.plan !== expected) {
      tierMismatches.push({ workspaceId: ws.id, ownerId: sub.user_id, targetPlan: expected });
    }
  }

  const pastDueCount = params.snapshot.userSubscriptions.filter(
    (s) => s.subscription_status === 'past_due'
  ).length;
  const highSeverityCount = params.snapshot.auditFindings.filter((f) => f.severity === 'High').length;
  const nearQuotaCount = params.snapshot.workspaces.filter((w) => {
    const used = promptsByWs.get(w.id) ?? 0;
    return w.status === 'active' && w.prompts_per_week_limit > 0 && used / w.prompts_per_week_limit >= 0.8;
  }).length;
  const unactivatedCount = params.snapshot.workspaces.filter(
    (w) => w.audit_runs_used_month === 0 && (promptsByWs.get(w.id) ?? 0) === 0
  ).length;
  const telemetryErrorEvents = params.snapshot.analyticsEvents.filter((ev) => {
    const lower = ev.event_name.toLowerCase();
    return lower.includes('error') || lower.includes('fail');
  }).length;
  const technicalMaintenanceCount =
    telemetryErrorEvents + stalledWs.length + highSeverityCount + detectedTasks.length;

  const executed: AgentExecutedTaskResult[] = [];
  const extraActions: AgentActionItem[] = [];
  let triggeredAutoFix = false;
  let flaggedAttention = false;

  for (const task of activeTasks) {
    const scope = task.target_metric || 'activeWorkspaces';
    const rawVal = params.metricsAnalyzed[scope];
    const observed =
      rawVal !== undefined && rawVal !== null
        ? String(rawVal)
        : scope === 'technicalMaintenance'
        ? String(technicalMaintenanceCount)
        : scope === 'stalledAudits'
        ? String(stalledWs.length)
        : scope === 'planEntitlementMismatches'
        ? String(tierMismatches.length)
        : scope === 'highSeverityFindings'
        ? String(highSeverityCount)
        : scope === 'pastDueSubscriptions'
        ? String(pastDueCount)
        : scope === 'nearQuotaWorkspaces'
        ? String(nearQuotaCount)
        : scope === 'unactivatedWorkspaces'
        ? String(unactivatedCount)
        : scope === 'tasksDetected'
        ? String(detectedTasks.length)
        : `${params.snapshot.workspaces.length} workspaces`;

    let status: AgentExecutedTaskResult['status'] = 'passed';
    let summary = `Verified live ${scope} (${observed}).`;

    const canAutoFix = task.auto_fix_enabled && params.permissionLevel >= 3;

    if (scope === 'technicalMaintenance') {
      const fixableCount = stalledWs.length + detectedTasks.length;
      if (fixableCount > 0 && canAutoFix) {
        for (const w of stalledWs) {
          if (!params.remediationPlan.stalledWorkspaceIds.includes(w.id)) {
            params.remediationPlan.stalledWorkspaceIds.push(w.id);
          }
        }
        for (const dt of detectedTasks.slice(0, 10)) {
          if (!params.remediationPlan.promoteDetectedTaskIds.includes(dt.id)) {
            params.remediationPlan.promoteDetectedTaskIds.push(dt.id);
          }
        }
        status = 'auto_fixed';
        triggeredAutoFix = true;
        summary = `Handled ${stalledWs.length} stalled audit(s), promoted ${Math.min(10, detectedTasks.length)} unresolved task(s), and audited ${telemetryErrorEvents} error event(s) / ${highSeverityCount} High finding(s).`;
      } else if (technicalMaintenanceCount > 0) {
        status = 'attention';
        flaggedAttention = true;
        summary = `Detected ${technicalMaintenanceCount} technical maintenance item(s): ${telemetryErrorEvents} error event(s), ${stalledWs.length} stalled audit(s), ${highSeverityCount} High finding(s).`;
      } else {
        summary = 'Platform maintenance clear: zero error events, stalled audits, or High technical blockers.';
      }
    } else if (scope === 'stalledAudits') {
      if (stalledWs.length > 0 && canAutoFix) {
        for (const w of stalledWs) {
          if (!params.remediationPlan.stalledWorkspaceIds.includes(w.id)) {
            params.remediationPlan.stalledWorkspaceIds.push(w.id);
          }
        }
        status = 'auto_fixed';
        triggeredAutoFix = true;
        summary = `Re-queued ${stalledWs.length} stalled audit job(s) automatically under L${params.permissionLevel} guardrails.`;
      } else if (stalledWs.length > 0) {
        status = 'attention';
        flaggedAttention = true;
        summary = `Detected ${stalledWs.length} stalled workspace audit(s) (auto-fix disabled or < L3).`;
      }
    } else if (scope === 'planEntitlementMismatches') {
      if (tierMismatches.length > 0 && canAutoFix) {
        for (const m of tierMismatches) {
          if (!params.remediationPlan.subscriptionTierSyncs.some((s) => s.workspaceId === m.workspaceId)) {
            params.remediationPlan.subscriptionTierSyncs.push(m);
          }
        }
        status = 'auto_fixed';
        triggeredAutoFix = true;
        summary = `Unlocked & aligned ${tierMismatches.length} workspace plan entitlement(s) with Paddle billing.`;
      } else if (tierMismatches.length > 0) {
        status = 'attention';
        flaggedAttention = true;
        summary = `Found ${tierMismatches.length} workspace tier mismatch(es) awaiting L3 sync.`;
      }
    } else if (scope === 'tasksDetected' || scope === 'highSeverityFindings') {
      if (detectedTasks.length > 0 && canAutoFix) {
        for (const dt of detectedTasks.slice(0, 10)) {
          if (!params.remediationPlan.promoteDetectedTaskIds.includes(dt.id)) {
            params.remediationPlan.promoteDetectedTaskIds.push(dt.id);
          }
        }
        status = 'auto_fixed';
        triggeredAutoFix = true;
        summary = `Promoted ${Math.min(10, detectedTasks.length)} Detected task(s) to Reviewed (${highSeverityCount} high-severity findings tracked).`;
      } else if (highSeverityCount > 0 || detectedTasks.length > 0) {
        status = 'attention';
        flaggedAttention = true;
        summary = `Tracking ${highSeverityCount} High-severity finding(s) and ${detectedTasks.length} Detected task(s).`;
      }
    } else if (scope === 'pastDueSubscriptions' && pastDueCount > 0) {
      status = 'attention';
      flaggedAttention = true;
      summary = `${pastDueCount} subscription(s) currently past_due in user_subscriptions.`;
    } else if (scope === 'unactivatedWorkspaces' && unactivatedCount > 0) {
      status = 'attention';
      flaggedAttention = true;
      summary = `${unactivatedCount} workspace(s) still at zero audits and zero prompts.`;
    } else if (scope === 'nearQuotaWorkspaces' && nearQuotaCount > 0) {
      status = 'attention';
      flaggedAttention = true;
      summary = `${nearQuotaCount} workspace(s) at >=80% weekly prompt cap.`;
    }

    if (status === 'auto_fixed') {
      extraActions.push({
        kind: 'action_taken',
        title: `[Task] ${task.title}`,
        detail: summary,
      });
    } else if (status === 'attention') {
      extraActions.push({
        kind: 'recommendation',
        title: `[Task] ${task.title}`,
        detail: summary,
      });
    }

    executed.push({
      task_id: task.id,
      title: task.title,
      target_metric: scope,
      status,
      observed_value: observed,
      summary,
    });
  }

  return { executed, extraActions, triggeredAutoFix, flaggedAttention };
}

export function analyzeExecutiveAgent(
  agent: Pick<
    AutonomousAgentRecord,
    'role_code' | 'name' | 'responsibilities' | 'permission_level'
  > & { assigned_tasks?: AgentAssignedTask[] },
  snapshot: AgentLiveSnapshot,
  now: Date = new Date()
): AgentAnalysisResult {
  const role = agent.role_code.trim().toUpperCase();
  const level = agent.permission_level;
  const assignedTasks = normalizeAssignedTasks(agent.assigned_tasks);
  const nowMs = now.getTime();
  const days7Ms = nowMs - 7 * 24 * 60 * 60 * 1000;
  const days14Ms = nowMs - 14 * 24 * 60 * 60 * 1000;
  const days30Ms = nowMs - 30 * 24 * 60 * 60 * 1000;

  const customerProfiles = snapshot.profiles.filter((p) => p.role === 'CUSTOMER');
  const activeWorkspaces = snapshot.workspaces.filter((w) => w.status === 'active');
  const suspendedWorkspaces = snapshot.workspaces.filter((w) => w.status === 'suspended');

  const remediationPlan: AgentRemediationPlan = {
    stalledWorkspaceIds: [],
    promoteDetectedTaskIds: [],
    subscriptionTierSyncs: [],
  };

  let baseResult: Omit<AgentAnalysisResult, 'tasks_executed'>;

  if (role === 'CTO') {
    const promptsByWs = new Map<string, number>();
    for (const tp of snapshot.trackedPrompts) {
      if (tp.is_active) {
        promptsByWs.set(tp.workspace_id, (promptsByWs.get(tp.workspace_id) ?? 0) + 1);
      }
    }

    const stalledWorkspaces = activeWorkspaces.filter((w) => {
      const promptCount = promptsByWs.get(w.id) ?? 0;
      const lastAuditMs = w.last_audit_at ? Date.parse(w.last_audit_at) : NaN;
      const isStaleAudit = !Number.isNaN(lastAuditMs) && lastAuditMs < days14Ms;
      return (promptCount > 0 && w.audit_runs_used_month === 0) || isStaleAudit;
    });

    const highFindings = snapshot.auditFindings.filter((f) => f.severity === 'High');
    const detectedHighTasks = snapshot.optimizationTasks.filter(
      (t) => t.stage === 'Detected' && t.impact === 'High'
    );

    const lcpValues: number[] = [];
    let telemetryErrorEvents = 0;
    for (const ev of snapshot.analyticsEvents) {
      if (ev.event_name === 'web_vital' && ev.label === 'LCP') {
        const val =
          ev.metadata && typeof ev.metadata.value_ms === 'number' ? ev.metadata.value_ms : null;
        if (val && val > 0) lcpValues.push(Math.round(val));
      }
      if (
        ev.event_name.toLowerCase().includes('error') ||
        ev.event_name.toLowerCase().includes('fail')
      ) {
        telemetryErrorEvents += 1;
      }
    }
    const avgLcpMs =
      lcpValues.length > 0
        ? Math.round(lcpValues.reduce((acc, n) => acc + n, 0) / lcpValues.length)
        : null;

    const technicalMaintenanceCount =
      telemetryErrorEvents + stalledWorkspaces.length + highFindings.length + detectedHighTasks.length;

    const actions: AgentActionItem[] = [];
    let runStatus: AgentRunStatus =
      stalledWorkspaces.length > 0 ||
      highFindings.length > 0 ||
      telemetryErrorEvents > 0 ||
      (avgLcpMs !== null && avgLcpMs > 3000)
        ? 'warning'
        : 'success';

    if (level >= 3 && (stalledWorkspaces.length > 0 || detectedHighTasks.length > 0)) {
      remediationPlan.stalledWorkspaceIds = stalledWorkspaces.map((w) => w.id);
      remediationPlan.promoteDetectedTaskIds = detectedHighTasks.slice(0, 10).map((t) => t.id);
      runStatus = 'action_taken';
      if (stalledWorkspaces.length > 0) {
        actions.push({
          kind: 'action_taken',
          title: `Re-queued ${stalledWorkspaces.length} stalled AEO workspace audit job(s)`,
          detail: `Refreshed audit queue timestamps on active workspaces with stale or unrun scans (${stalledWorkspaces.map((w) => w.domain).slice(0, 4).join(', ')}).`,
        });
      }
      if (detectedHighTasks.length > 0) {
        actions.push({
          kind: 'action_taken',
          title: `Triaged ${Math.min(10, detectedHighTasks.length)} high-impact Detected task(s) to Reviewed`,
          detail: 'Promoted unresolved high-impact audit findings so workspace owners see immediate fixes.',
        });
      }
    } else {
      if (stalledWorkspaces.length > 0) {
        actions.push({
          kind: 'recommendation',
          title: `Inspect ${stalledWorkspaces.length} stalled workspace audit queue(s)`,
          detail: `${stalledWorkspaces.map((w) => w.domain).slice(0, 4).join(', ')} have active tracking without recent AEO audit completions.`,
        });
      }
      if (highFindings.length > 0) {
        actions.push({
          kind: 'recommendation',
          title: `Address ${highFindings.length} High-severity crawler & JSON-LD finding(s)`,
          detail: 'High-severity audit blockers affect AI retrieval across ChatGPT, Claude, and Perplexity.',
        });
      }
    }

    if (telemetryErrorEvents > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Investigate ${telemetryErrorEvents} platform telemetry error/failure event(s)`,
        detail: 'CTO maintenance check flagged client or pipeline error telemetry for triage.',
      });
    }

    if (avgLcpMs !== null && avgLcpMs > 2500) {
      actions.push({
        kind: 'recommendation',
        title: `Monitor frontend LCP latency (${avgLcpMs}ms)`,
        detail: `Observed average Largest Contentful Paint across ${lcpValues.length} web_vital sample(s) exceeds 2500ms target.`,
      });
    }

    if (actions.length === 0) {
      actions.push({
        kind: 'recommendation',
        title: 'Technical maintenance & AEO audit pipeline nominal',
        detail: `${activeWorkspaces.length} active workspace(s), ${snapshot.auditFindings.length} logged finding(s), and ${telemetryErrorEvents} logged error event(s).`,
      });
    }

    baseResult = {
      run_status: runStatus,
      metrics_analyzed: {
        totalWorkspaces: snapshot.workspaces.length,
        activeWorkspaces: activeWorkspaces.length,
        stalledAudits: stalledWorkspaces.length,
        totalAuditFindings: snapshot.auditFindings.length,
        highSeverityFindings: highFindings.length,
        detectedHighTasks: detectedHighTasks.length,
        avgLcpMs,
        telemetryErrorEvents,
        technicalMaintenance: technicalMaintenanceCount,
      },
      findings_summary: `CTO ran maintenance check across ${snapshot.workspaces.length} workspace(s) (${activeWorkspaces.length} active, ${stalledWorkspaces.length} stalled), ${highFindings.length} high-severity AEO finding(s), ${telemetryErrorEvents} error event(s), and ${lcpValues.length} LCP sample(s)${avgLcpMs !== null ? ` (avg ${avgLcpMs}ms)` : ''}.`,
      recommended_or_taken_actions: actions,
      remediationPlan,
    };
  } else if (role === 'CFO') {
    const activeSubs = snapshot.userSubscriptions.filter(
      (s) =>
        s.plan !== 'starter' &&
        (s.subscription_status === 'active' || s.subscription_status === 'trialing')
    );
    const pastDueSubs = snapshot.userSubscriptions.filter(
      (s) => s.subscription_status === 'past_due'
    );
    const canceledSubs = snapshot.userSubscriptions.filter(
      (s) => s.subscription_status === 'canceled'
    );
    const growthActive = activeSubs.filter((s) => s.plan === 'growth').length;
    const scaleActive = activeSubs.filter((s) => s.plan === 'scale').length;
    const enterpriseActive = activeSubs.filter((s) => s.plan === 'enterprise').length;

    let mrrDollars = 0;
    for (const sub of activeSubs) {
      mrrDollars += resolveMonthlySubRevenueDollars(
        sub.plan,
        sub.billing_cycle,
        snapshot.siteSettings
      );
    }
    const arrDollars = Math.round(mrrDollars * 12 * 100) / 100;

    const wsByOwner = new Map<string, (typeof snapshot.workspaces)[number]>();
    for (const ws of snapshot.workspaces) {
      if (!wsByOwner.has(ws.owner_id)) wsByOwner.set(ws.owner_id, ws);
    }
    const mismatches: Array<{
      workspaceId: string;
      ownerId: string;
      targetPlan: 'starter' | 'growth' | 'agency' | 'enterprise';
      currentPlan: string;
      domain: string;
    }> = [];
    for (const sub of snapshot.userSubscriptions) {
      const ws = wsByOwner.get(sub.user_id);
      if (!ws) continue;
      const expectedWsPlan =
        sub.subscription_status === 'canceled' ? 'starter' : mapSubPlanToWorkspacePlan(sub.plan);
      if (ws.plan !== expectedWsPlan) {
        mismatches.push({
          workspaceId: ws.id,
          ownerId: sub.user_id,
          targetPlan: expectedWsPlan,
          currentPlan: ws.plan,
          domain: ws.domain,
        });
      }
    }

    const actions: AgentActionItem[] = [];
    let runStatus: AgentRunStatus =
      pastDueSubs.length > 0 || mismatches.length > 0 ? 'warning' : 'success';

    if (level >= 3 && mismatches.length > 0) {
      remediationPlan.subscriptionTierSyncs = mismatches.map((m) => ({
        workspaceId: m.workspaceId,
        ownerId: m.ownerId,
        targetPlan: m.targetPlan,
      }));
      runStatus = 'action_taken';
      actions.push({
        kind: 'action_taken',
        title: `Synced ${mismatches.length} workspace plan entitlement(s) with Paddle billing`,
        detail: `Aligned ${mismatches.map((m) => `${m.domain} (${m.currentPlan} -> ${m.targetPlan})`).slice(0, 4).join(', ')}.`,
      });
    } else if (mismatches.length > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Resolve ${mismatches.length} billing-to-workspace tier mismatch(es)`,
        detail: `${mismatches.map((m) => `${m.domain}: sub=${m.targetPlan} vs ws=${m.currentPlan}`).slice(0, 4).join(', ')}.`,
      });
    }

    if (pastDueSubs.length > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Recover ${pastDueSubs.length} past-due subscription(s)`,
        detail: 'Trigger dunning outreach to prevent involuntary MRR contraction.',
      });
    }

    if (actions.length === 0) {
      actions.push({
        kind: 'recommendation',
        title: 'Revenue ledger reconciled across Paddle subscriptions',
        detail: `${activeSubs.length} active paid subscription(s) contributing $${mrrDollars.toLocaleString()} MRR ($${arrDollars.toLocaleString()} ARR).`,
      });
    }

    baseResult = {
      run_status: runStatus,
      metrics_analyzed: {
        mrrDollars,
        arrDollars,
        activePaidSubscriptions: activeSubs.length,
        growthActive,
        scaleActive,
        enterpriseActive,
        pastDueSubscriptions: pastDueSubs.length,
        canceledSubscriptions: canceledSubs.length,
        planEntitlementMismatches: mismatches.length,
      },
      findings_summary: `CFO audited ${snapshot.userSubscriptions.length} subscription record(s): $${mrrDollars.toLocaleString()} MRR / $${arrDollars.toLocaleString()} ARR across ${activeSubs.length} active paid account(s) (${growthActive} Growth, ${scaleActive} Scale, ${enterpriseActive} Enterprise), ${pastDueSubs.length} past-due, ${canceledSubs.length} canceled.`,
      recommended_or_taken_actions: actions,
      remediationPlan,
    };
  } else if (role === 'CMO') {
    const signups7d = customerProfiles.filter((p) => Date.parse(p.created_at) >= days7Ms).length;
    const signups30d = customerProfiles.filter((p) => Date.parse(p.created_at) >= days30Ms).length;
    const activeSubUserIds = new Set(
      snapshot.userSubscriptions
        .filter((s) => s.plan !== 'starter' && s.subscription_status !== 'canceled')
        .map((s) => s.user_id)
    );
    const paidWorkspacesCount = Math.max(
      activeSubUserIds.size,
      snapshot.workspaces.filter((w) => w.plan !== 'starter' && w.status === 'active').length
    );
    const starterToPaidRatePct =
      customerProfiles.length > 0
        ? Math.round((paidWorkspacesCount / customerProfiles.length) * 1000) / 10
        : null;

    const promptsByWs = new Map<string, number>();
    for (const tp of snapshot.trackedPrompts) {
      promptsByWs.set(tp.workspace_id, (promptsByWs.get(tp.workspace_id) ?? 0) + 1);
    }
    const unactivatedWorkspaces = snapshot.workspaces.filter(
      (w) => w.audit_runs_used_month === 0 && (promptsByWs.get(w.id) ?? 0) === 0
    ).length;

    const pageViews = snapshot.analyticsEvents.filter((e) => e.event_name === 'page_view').length;
    const auditLeads = snapshot.leads.filter((l) => l.lead_type === 'audit').length;
    const registerLeads = snapshot.leads.filter((l) => l.lead_type === 'register').length;
    const pricingClicks = snapshot.analyticsEvents.filter(
      (e) => e.event_name === 'pricing_interaction'
    ).length;

    const actions: AgentActionItem[] = [];
    const runStatus: AgentRunStatus =
      unactivatedWorkspaces > 0 || (auditLeads > 0 && paidWorkspacesCount === 0)
        ? 'warning'
        : 'success';

    if (unactivatedWorkspaces > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Activate ${unactivatedWorkspaces} dormant signed-up workspace(s)`,
        detail: `${unactivatedWorkspaces} workspace(s) have zero audits run and zero prompts configured — prioritize first-audit activation prompts.`,
      });
    }
    if (auditLeads > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Convert ${auditLeads} captured Free Audit lead(s) to Starter/Growth`,
        detail: `${auditLeads} visitor domain audit lead(s) and ${pricingClicks} pricing interaction(s) recorded.`,
      });
    }
    if (actions.length === 0) {
      actions.push({
        kind: 'recommendation',
        title: 'Acquisition funnel telemetry ready for campaign attribution',
        detail: `${customerProfiles.length} customer signup(s), ${snapshot.leads.length} lead(s), and ${pageViews} page view(s) tracked.`,
      });
    }

    baseResult = {
      run_status: runStatus,
      metrics_analyzed: {
        totalCustomerSignups: customerProfiles.length,
        signupsLast7d: signups7d,
        signupsLast30d: signups30d,
        paidCustomers: paidWorkspacesCount,
        starterToPaidRatePct,
        unactivatedWorkspaces,
        auditLeads,
        registerLeads,
        pageViews,
      },
      findings_summary: `CMO tracked ${signups7d} signup(s) in 7d (${signups30d} in 30d), ${snapshot.leads.length} lead(s) (${auditLeads} audits), ${pageViews} page view(s), ${unactivatedWorkspaces} unactivated workspace(s), and ${starterToPaidRatePct !== null ? `${starterToPaidRatePct}%` : 'N/A'} Starter-to-Paid conversion.`,
      recommended_or_taken_actions: actions,
      remediationPlan,
    };
  } else if (role === 'CPO') {
    const engineCounts = new Map<string, number>();
    for (const snap of snapshot.visibilitySnapshots) {
      engineCounts.set(snap.platform_id, (engineCounts.get(snap.platform_id) ?? 0) + 1);
    }
    const sortedEngines = Array.from(engineCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topEngine = sortedEngines[0]?.[0] ?? 'none';

    const taskStageCounts = {
      Detected: 0,
      Reviewed: 0,
      Approved: 0,
      Completed: 0,
      Verified: 0,
    };
    for (const t of snapshot.optimizationTasks) {
      taskStageCounts[t.stage] = (taskStageCounts[t.stage] ?? 0) + 1;
    }

    const totalPrompts = snapshot.trackedPrompts.filter((p) => p.is_active).length;
    const totalQuota = snapshot.workspaces.reduce((acc, w) => acc + w.prompts_per_week_limit, 0);
    const totalAuditsRun = snapshot.workspaces.reduce((acc, w) => acc + w.audit_runs_used_month, 0);
    const reportExports = snapshot.analyticsEvents.filter(
      (e) => e.event_name === 'report_export'
    ).length;

    const actions: AgentActionItem[] = [];
    let runStatus: AgentRunStatus =
      taskStageCounts.Detected > taskStageCounts.Verified + taskStageCounts.Completed
        ? 'warning'
        : 'success';

    if (level >= 3 && taskStageCounts.Detected > 0) {
      const toPromote = snapshot.optimizationTasks
        .filter((t) => t.stage === 'Detected')
        .slice(0, 10)
        .map((t) => t.id);
      if (toPromote.length > 0) {
        remediationPlan.promoteDetectedTaskIds = toPromote;
        runStatus = 'action_taken';
        actions.push({
          kind: 'action_taken',
          title: `Advanced ${toPromote.length} stalled Detected task(s) into Reviewed stage`,
          detail: 'Reduced onboarding friction in the customer AEO Optimization workflow.',
        });
      }
    } else if (taskStageCounts.Detected > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Clear ${taskStageCounts.Detected} unreviewed optimization task(s)`,
        detail: `${taskStageCounts.Detected} task(s) remain in Detected state vs ${taskStageCounts.Verified} verified.`,
      });
    }

    if (snapshot.visibilitySnapshots.length === 0 || totalPrompts === 0) {
      actions.push({
        kind: 'recommendation',
        title: 'Drive initial AI engine snapshot & prompt tracking adoption',
        detail: `${totalPrompts} active tracked prompt(s) and ${snapshot.visibilitySnapshots.length} AI engine snapshot(s) across ${snapshot.workspaces.length} workspace(s).`,
      });
    } else {
      actions.push({
        kind: 'recommendation',
        title: `Double down on top AI engine workflow (${topEngine})`,
        detail: `Top tracked AI platform has ${sortedEngines[0]?.[1] ?? 0} snapshot(s); ${reportExports} CSV report export(s) recorded.`,
      });
    }

    baseResult = {
      run_status: runStatus,
      metrics_analyzed: {
        workspacesAnalyzed: snapshot.workspaces.length,
        activeTrackedPrompts: totalPrompts,
        combinedWeeklyPromptQuota: totalQuota,
        totalAuditsRunMonth: totalAuditsRun,
        aiSnapshotsRecorded: snapshot.visibilitySnapshots.length,
        topAiPlatform: topEngine,
        tasksDetected: taskStageCounts.Detected,
        tasksCompletedOrVerified: taskStageCounts.Completed + taskStageCounts.Verified,
        reportExports,
      },
      findings_summary: `CPO inspected ${snapshot.workspaces.length} workspace(s): ${totalPrompts} tracked prompt(s), ${totalAuditsRun} monthly audit run(s), ${snapshot.visibilitySnapshots.length} AI snapshot(s) (top engine: ${topEngine}), and ${taskStageCounts.Completed + taskStageCounts.Verified}/${snapshot.optimizationTasks.length} tasks completed or verified.`,
      recommended_or_taken_actions: actions,
      remediationPlan,
    };
  } else if (role === 'COO') {
    const promptsByWs = new Map<string, number>();
    for (const tp of snapshot.trackedPrompts) {
      if (tp.is_active) {
        promptsByWs.set(tp.workspace_id, (promptsByWs.get(tp.workspace_id) ?? 0) + 1);
      }
    }
    const nearQuotaWorkspaces = activeWorkspaces.filter((w) => {
      const used = promptsByWs.get(w.id) ?? 0;
      return w.prompts_per_week_limit > 0 && used / w.prompts_per_week_limit >= 0.8;
    });
    const enterpriseLeads = snapshot.leads.filter((l) =>
      l.plan.toLowerCase().includes('enterprise')
    );

    const actions: AgentActionItem[] = [];
    const runStatus: AgentRunStatus =
      suspendedWorkspaces.length > 0 ||
      enterpriseLeads.length > 0 ||
      (snapshot.unverifiedAuthUsers ?? 0) > 0
        ? 'warning'
        : 'success';

    if (enterpriseLeads.length > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Follow up on ${enterpriseLeads.length} Enterprise inquiry lead(s)`,
        detail: `Domains: ${enterpriseLeads.map((l) => l.domain).slice(0, 4).join(', ')}.`,
      });
    }
    if (nearQuotaWorkspaces.length > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Proactive quota expansion for ${nearQuotaWorkspaces.length} workspace(s) (>=80% prompt cap)`,
        detail: `${nearQuotaWorkspaces.map((w) => w.domain).slice(0, 4).join(', ')} are nearing weekly tracked prompt caps.`,
      });
    }
    if ((snapshot.unverifiedAuthUsers ?? 0) > 0) {
      actions.push({
        kind: 'recommendation',
        title: `Follow up with ${snapshot.unverifiedAuthUsers} unverified auth user(s)`,
        detail: 'Confirm deliverability of onboarding verification emails.',
      });
    }
    if (actions.length === 0) {
      actions.push({
        kind: 'recommendation',
        title: 'Workspace quota & account operations healthy',
        detail: `${activeWorkspaces.length} active workspace(s), ${suspendedWorkspaces.length} suspended, ${nearQuotaWorkspaces.length} near quota.`,
      });
    }

    baseResult = {
      run_status: runStatus,
      metrics_analyzed: {
        authUsersTotal: snapshot.authUserCount ?? snapshot.profiles.length,
        unverifiedAuthUsers: snapshot.unverifiedAuthUsers,
        activeWorkspaces: activeWorkspaces.length,
        suspendedWorkspaces: suspendedWorkspaces.length,
        nearQuotaWorkspaces: nearQuotaWorkspaces.length,
        enterpriseLeads: enterpriseLeads.length,
        totalLeads: snapshot.leads.length,
      },
      findings_summary: `COO monitored ${snapshot.workspaces.length} workspace(s) (${nearQuotaWorkspaces.length} near quota, ${suspendedWorkspaces.length} suspended), ${enterpriseLeads.length} enterprise lead(s), and ${snapshot.authUserCount ?? snapshot.profiles.length} total account(s)${snapshot.unverifiedAuthUsers !== null ? ` (${snapshot.unverifiedAuthUsers} unverified)` : ''}.`,
      recommended_or_taken_actions: actions,
      remediationPlan,
    };
  } else {
    // Custom specialist official created by the Owner via "+ Hire / Create New Official"
    const activePaidCount = snapshot.userSubscriptions.filter(
      (s) => s.plan !== 'starter' && s.subscription_status !== 'canceled'
    ).length;
    const highFindingsCount = snapshot.auditFindings.filter((f) => f.severity === 'High').length;

    baseResult = {
      run_status: highFindingsCount > 0 || suspendedWorkspaces.length > 0 ? 'warning' : 'success',
      metrics_analyzed: {
        roleCode: role,
        profilesCount: snapshot.profiles.length,
        activeWorkspaces: activeWorkspaces.length,
        activePaidSubscriptions: activePaidCount,
        auditFindingsCount: snapshot.auditFindings.length,
        highSeverityFindings: highFindingsCount,
        leadsCount: snapshot.leads.length,
        analyticsEventsCount: snapshot.analyticsEvents.length,
      },
      findings_summary: `${agent.name} (${role}) analyzed ${snapshot.profiles.length} profile(s), ${snapshot.workspaces.length} workspace(s), ${activePaidCount} paid subscription(s), ${snapshot.auditFindings.length} audit finding(s), and ${snapshot.leads.length} lead(s) under scope: "${agent.responsibilities.slice(0, 120)}".`,
      recommended_or_taken_actions: [
        {
          kind: 'recommendation',
          title: `Completed ${role} live Supabase audit`,
          detail: `Reviewed ${snapshot.workspaces.length} workspace(s) and ${snapshot.analyticsEvents.length} telemetry event(s) at Permission Level ${level}.`,
        },
      ],
      remediationPlan,
    };
  }

  const taskEval = evaluateAssignedTasks({
    tasks: assignedTasks,
    permissionLevel: level,
    snapshot,
    metricsAnalyzed: baseResult.metrics_analyzed,
    remediationPlan: baseResult.remediationPlan,
    now,
  });

  let finalRunStatus = baseResult.run_status;
  if (taskEval.triggeredAutoFix) {
    finalRunStatus = 'action_taken';
  } else if (taskEval.flaggedAttention && finalRunStatus === 'success') {
    finalRunStatus = 'warning';
  }

  const mergedActions = [...baseResult.recommended_or_taken_actions];
  for (const extra of taskEval.extraActions) {
    if (!mergedActions.some((existing) => existing.title === extra.title)) {
      mergedActions.push(extra);
    }
  }

  return {
    ...baseResult,
    run_status: finalRunStatus,
    tasks_executed: taskEval.executed,
    recommended_or_taken_actions: mergedActions,
  };
}
