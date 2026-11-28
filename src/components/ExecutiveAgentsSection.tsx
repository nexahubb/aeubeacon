import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Play,
  Pause,
  Plus,
  RefreshCw,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Loader2,
  X,
  Database,
  ListChecks,
} from 'lucide-react';
import { callAdminConsole, runAutonomousAgents } from '../lib/supabaseApi';
import type {
  AgentAssignedTask,
  AgentExecutionLog,
  AgentPermissionLevel,
  AgentRunStatus,
  AgentScheduleInterval,
  AutonomousAgent,
} from '../types/admin';

interface ExecutiveAgentsSectionProps {
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
  onRefreshConsole?: () => Promise<void>;
}

const PERMISSION_META: Record<
  AgentPermissionLevel,
  { short: string; title: string; guardrail: string }
> = {
  1: {
    short: 'L1 · Analyst',
    title: 'Level 1 — Read-Only Analyst',
    guardrail: 'Queries live Supabase tables only. Zero mutations.',
  },
  2: {
    short: 'L2 · Advisor',
    title: 'Level 2 — Recommender & Alerting',
    guardrail: 'Analyzes live SQL metrics and posts prioritized Owner alerts.',
  },
  3: {
    short: 'L3 · Auto-Remediate',
    guardrail: 'Retries stalled audits, triages High tasks, syncs paid tiers.',
    title: 'Level 3 — Safe Auto-Remediation',
  },
  4: {
    short: 'L4 · Autonomous Ops',
    title: 'Level 4 — Full Autonomous Ops',
    guardrail: 'Autonomous cross-table governance & remediation within SQL guardrails.',
  },
};

const TARGET_METRIC_OPTIONS = [
  { value: 'stalledAudits', label: 'Stalled / Errored Audits (stalledAudits)' },
  { value: 'highSeverityFindings', label: 'High-Severity Schema Blockers (highSeverityFindings)' },
  { value: 'planEntitlementMismatches', label: 'Paddle Tier Sync Mismatches (planEntitlementMismatches)' },
  { value: 'pastDueSubscriptions', label: 'Past-Due Subscriptions (pastDueSubscriptions)' },
  { value: 'mrrDollars', label: 'Live MRR Dollars (mrrDollars)' },
  { value: 'unactivatedWorkspaces', label: 'Zero-Audit Workspaces (unactivatedWorkspaces)' },
  { value: 'starterToPaidRatePct', label: 'Starter-to-Paid Conversion % (starterToPaidRatePct)' },
  { value: 'aiSnapshotsRecorded', label: 'LLM Citation Snapshots (aiSnapshotsRecorded)' },
  { value: 'tasksDetected', label: 'Unreviewed Optimization Tasks (tasksDetected)' },
  { value: 'nearQuotaWorkspaces', label: 'Workspaces >=80% Prompt Cap (nearQuotaWorkspaces)' },
  { value: 'enterpriseLeads', label: 'Enterprise Inquiries (enterpriseLeads)' },
  { value: 'activeWorkspaces', label: 'Active Workspaces (activeWorkspaces)' },
];

function formatDateShort(iso: string | null): string {
  if (!iso) return 'Never run';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never run';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMetricValue(val: string | number | boolean | null): string {
  if (val === null || val === undefined) return 'N/A';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') return val.toLocaleString();
  return val;
}

function humanizeMetricKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ExecutiveAgentsSection({
  onError,
  onNotice,
  onRefreshConsole,
}: ExecutiveAgentsSectionProps) {
  const [agents, setAgents] = useState<AutonomousAgent[]>([]);
  const [logs, setLogs] = useState<AgentExecutionLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [setupRequiredMsg, setSetupRequiredMsg] = useState('');
  const [runningAll, setRunningAll] = useState(false);
  const [runningAgentId, setRunningAgentId] = useState<string | null>(null);
  const [updatingAgentId, setUpdatingAgentId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Per-agent inline "+ Add Task" drawer state
  const [addingTaskForAgentId, setAddingTaskForAgentId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskInstruction, setTaskInstruction] = useState('');
  const [taskTargetMetric, setTaskTargetMetric] = useState('stalledAudits');
  const [taskAutoFix, setTaskAutoFix] = useState(true);
  const [savingTaskForId, setSavingTaskForId] = useState<string | null>(null);

  // Briefings filter state
  const [logRoleFilter, setLogRoleFilter] = useState<string>('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | AgentRunStatus>('all');

  // Hire / Create New Official modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [roleCode, setRoleCode] = useState('');
  const [agentName, setAgentName] = useState('');
  const [responsibilities, setResponsibilities] = useState('');
  const [permissionLevel, setPermissionLevel] = useState<AgentPermissionLevel>(3);
  const [scheduleInterval, setScheduleInterval] = useState<AgentScheduleInterval>('15m');
  const [initialTaskTitle, setInitialTaskTitle] = useState('');
  const [initialTaskInstruction, setInitialTaskInstruction] = useState('');
  const [initialTaskMetric, setInitialTaskMetric] = useState('activeWorkspaces');
  const [initialTaskAutoFix, setInitialTaskAutoFix] = useState(true);
  const [creating, setCreating] = useState(false);

  const loadAgentsData = useCallback(async () => {
    setLoading(true);
    setSetupRequiredMsg('');
    try {
      const res = await callAdminConsole<{
        agents?: AutonomousAgent[];
        logs?: AgentExecutionLog[];
      }>('agents-list');
      if (res.error || !res.data) {
        const msg = res.error || 'Unable to load executive agents.';
        if (
          msg.toLowerCase().includes('autonomous_agents') ||
          msg.toLowerCase().includes('0009') ||
          msg.toLowerCase().includes('does not exist')
        ) {
          setSetupRequiredMsg(msg);
          setAgents([]);
          setLogs([]);
        } else {
          onError(msg);
        }
        return;
      }
      setAgents(res.data.agents ?? []);
      setLogs(res.data.logs ?? []);
    } catch {
      onError('Unable to load Executive AI Agents from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadAgentsData();
  }, [loadAgentsData]);

  const handleToggleStatus = async (agent: AutonomousAgent) => {
    const nextStatus = agent.status === 'active' ? 'paused' : 'active';
    setUpdatingAgentId(agent.id);
    onError('');
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        status: nextStatus,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to update agent status.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(
        `${agent.role_code} (${agent.name}) is now ${nextStatus === 'active' ? 'Active' : 'Paused'}.`
      );
    } catch {
      onError('Network error updating agent status.');
    } finally {
      setUpdatingAgentId(null);
    }
  };

  const handlePermissionChange = async (
    agent: AutonomousAgent,
    nextLevel: AgentPermissionLevel
  ) => {
    if (agent.permission_level === nextLevel) return;
    setUpdatingAgentId(agent.id);
    onError('');
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        permissionLevel: nextLevel,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to update agent permission level.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(`${agent.role_code} permission set to ${PERMISSION_META[nextLevel].short}.`);
    } catch {
      onError('Network error updating agent permission level.');
    } finally {
      setUpdatingAgentId(null);
    }
  };

  const handleScheduleChange = async (
    agent: AutonomousAgent,
    nextInterval: AgentScheduleInterval
  ) => {
    if (agent.schedule_interval === nextInterval) return;
    setUpdatingAgentId(agent.id);
    onError('');
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        scheduleInterval: nextInterval,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to update agent cadence.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(`${agent.role_code} cadence updated to ${nextInterval}.`);
    } catch {
      onError('Network error updating agent cadence.');
    } finally {
      setUpdatingAgentId(null);
    }
  };

  const persistAssignedTasks = async (
    agent: AutonomousAgent,
    nextTasks: AgentAssignedTask[],
    successMsg: string
  ) => {
    setSavingTaskForId(agent.id);
    onError('');
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        assignedTasks: nextTasks,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to update agent tasks.');
        return false;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(successMsg);
      return true;
    } catch {
      onError('Network error saving agent tasks.');
      return false;
    } finally {
      setSavingTaskForId(null);
    }
  };

  const handleAddTaskSubmit = async (e: React.FormEvent, agent: AutonomousAgent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !taskInstruction.trim()) return;
    const newTask: AgentAssignedTask = {
      id: `${agent.role_code.toLowerCase()}-${Date.now()}`,
      title: taskTitle.trim(),
      instruction: taskInstruction.trim(),
      target_metric: taskTargetMetric,
      auto_fix_enabled: taskAutoFix,
      active: true,
      created_at: new Date().toISOString(),
    };
    const nextTasks = [...(agent.assigned_tasks ?? []), newTask];
    const ok = await persistAssignedTasks(
      agent,
      nextTasks,
      `Assigned task "${newTask.title}" to ${agent.role_code}.`
    );
    if (ok) {
      setAddingTaskForAgentId(null);
      setTaskTitle('');
      setTaskInstruction('');
      setTaskTargetMetric('stalledAudits');
      setTaskAutoFix(true);
    }
  };

  const handleToggleTaskActive = async (agent: AutonomousAgent, taskId: string) => {
    const nextTasks = (agent.assigned_tasks ?? []).map((t) =>
      t.id === taskId ? { ...t, active: !t.active } : t
    );
    const target = nextTasks.find((t) => t.id === taskId);
    await persistAssignedTasks(
      agent,
      nextTasks,
      `${agent.role_code} task "${target?.title ?? taskId}" ${target?.active ? 'activated' : 'paused'}.`
    );
  };

  const handleDeleteTask = async (agent: AutonomousAgent, taskId: string) => {
    const target = (agent.assigned_tasks ?? []).find((t) => t.id === taskId);
    const nextTasks = (agent.assigned_tasks ?? []).filter((t) => t.id !== taskId);
    await persistAssignedTasks(
      agent,
      nextTasks,
      `Removed task "${target?.title ?? taskId}" from ${agent.role_code}.`
    );
  };

  const handleRunAgent = async (agent?: AutonomousAgent) => {
    onError('');
    if (agent) {
      setRunningAgentId(agent.id);
    } else {
      setRunningAll(true);
    }
    try {
      const res = await runAutonomousAgents(agent?.id);
      if (res.error) {
        onError(res.error);
        return;
      }
      await loadAgentsData();
      if (onRefreshConsole) {
        await onRefreshConsole();
      }
      const ranCount = res.data?.executed ?? res.data?.executedCount ?? 0;
      onNotice(
        agent
          ? `${agent.role_code} completed live Supabase analysis and recorded briefing.`
          : `Executed ${ranCount} active executive agent(s) on live Supabase data.`
      );
    } catch {
      onError('Network error executing autonomous agent cycle.');
    } finally {
      setRunningAgentId(null);
      setRunningAll(false);
    }
  };

  const handleDeleteAgent = async (agent: AutonomousAgent) => {
    setDeletingId(agent.id);
    onError('');
    try {
      const res = await callAdminConsole('agent-delete', { id: agent.id });
      if (res.error) {
        onError(res.error);
        return;
      }
      setConfirmDeleteId(null);
      setAgents((prev) => prev.filter((a) => a.id !== agent.id));
      setLogs((prev) => prev.filter((l) => l.agent_id !== agent.id));
      onNotice(`Removed Executive AI Agent ${agent.role_code} (${agent.name}).`);
    } catch {
      onError('Network error removing agent.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleCode.trim() || !agentName.trim() || !responsibilities.trim()) return;
    setCreating(true);
    onError('');

    const cleanCode = roleCode.trim().toUpperCase();
    const initialTasks: AgentAssignedTask[] =
      initialTaskTitle.trim() && initialTaskInstruction.trim()
        ? [
            {
              id: `${cleanCode.toLowerCase()}-${Date.now()}`,
              title: initialTaskTitle.trim(),
              instruction: initialTaskInstruction.trim(),
              target_metric: initialTaskMetric,
              auto_fix_enabled: initialTaskAutoFix,
              active: true,
              created_at: new Date().toISOString(),
            },
          ]
        : [];

    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-create', {
        roleCode: cleanCode,
        name: agentName.trim(),
        responsibilities: responsibilities.trim(),
        assignedTasks: initialTasks,
        permissionLevel,
        scheduleInterval,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to create Executive AI Official.');
        return;
      }
      setAgents((prev) => [...prev, res.data!.agent!]);
      setShowCreateModal(false);
      setRoleCode('');
      setAgentName('');
      setResponsibilities('');
      setPermissionLevel(3);
      setScheduleInterval('15m');
      setInitialTaskTitle('');
      setInitialTaskInstruction('');
      setInitialTaskMetric('activeWorkspaces');
      setInitialTaskAutoFix(true);
      onNotice(
        `Commissioned ${res.data.agent.role_code} (${res.data.agent.name}) at ${PERMISSION_META[res.data.agent.permission_level].short}.`
      );
    } catch {
      onError('Network error creating new Executive AI Official.');
    } finally {
      setCreating(false);
    }
  };

  const agentById = new Map<string, AutonomousAgent>();
  for (const ag of agents) {
    agentById.set(ag.id, ag);
  }

  const activeCount = agents.filter((a) => a.status === 'active').length;
  const activeTaskCount = agents.reduce(
    (sum, a) => sum + (a.assigned_tasks ?? []).filter((t) => t.active).length,
    0
  );
  const autoRemediationCount = agents.filter(
    (a) => a.permission_level >= 3 && a.status === 'active'
  ).length;
  const latestLogTime = logs.length > 0 ? formatDateShort(logs[0].created_at) : 'No runs yet';

  const filteredLogs = logs.filter((log) => {
    const ag = agentById.get(log.agent_id);
    if (logRoleFilter !== 'ALL' && ag?.role_code !== logRoleFilter) return false;
    if (logStatusFilter !== 'all' && log.run_status !== logStatusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-300">
            <Bot className="w-4 h-4 shrink-0" />
            <span>Autonomous 24/7 Executive AI Fleet · Strictly Live Supabase Data</span>
          </div>
          <h2 className="font-display text-xl font-bold text-white">
            Executive AI Command Center
          </h2>
          <p className="text-xs text-slate-400">
            Supervise executive officials, assign unlimited custom tasks, calibrate L1–L4 autonomy guardrails, and review live SLA remediation logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAgentsData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0B1224] hover:bg-[#111A36] border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRunAgent()}
            disabled={runningAll || activeCount === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-100 bg-teal-700 hover:bg-teal-600 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {runningAll ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{runningAll ? 'Running Active Fleet...' : `Run All Active (${activeCount})`}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Hire / Create New Official</span>
          </button>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Executive Officials</div>
          <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {agents.length}
          </div>
          <div className="text-[11px] text-teal-400 mt-0.5 tabular-nums">
            {activeCount} Active · {agents.length - activeCount} Paused
          </div>
        </div>
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Active Custom Tasks</div>
          <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {activeTaskCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {autoRemediationCount} official(s) at L3+ auto-fix
          </div>
        </div>
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Briefings Logged</div>
          <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {logs.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Live SQL &amp; SLA verification</div>
        </div>
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Latest Execution</div>
          <div className="font-mono text-base sm:text-lg font-bold text-white mt-1.5 tabular-nums truncate">
            {latestLogTime}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">24/7 pg_cron + on-demand</div>
        </div>
      </div>

      {/* Migration Notice State */}
      {setupRequiredMsg && (
        <div className="rounded-xl bg-[#0B1224] border border-amber-500/40 p-5 flex items-start gap-3">
          <Database className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-amber-200">
              Apply Database Migration 0009 to Initialize Executive Agents
            </div>
            <p className="text-slate-300 leading-relaxed">
              Run <span className="font-mono text-white">supabase/migrations/0009_autonomous_agents.sql</span> in your Supabase SQL Editor and deploy <span className="font-mono text-white">run-autonomous-agents</span> and <span className="font-mono text-white">admin-console</span> (<span className="font-mono">--no-verify-jwt</span>) to seed your 5 core CTO, CFO, CMO, CPO, and COO officials at Level 3 with 15-minute autonomous tasks.
            </p>
            <p className="font-mono text-[11px] text-amber-300/90 pt-1">{setupRequiredMsg}</p>
          </div>
        </div>
      )}

      {/* Agent Roster Grid */}
      {loading && agents.length === 0 ? (
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 py-14 flex items-center justify-center gap-3 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
          <span>Loading executive agents &amp; audit telemetry...</span>
        </div>
      ) : agents.length === 0 && !setupRequiredMsg ? (
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-8 text-center space-y-3">
          <div className="text-sm font-semibold text-white">No Executive AI Officials Configured</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Commission a new specialist official to continuously analyze live Supabase workspace, subscription, and visibility data.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Hire / Create New Official</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {agents.map((agent) => {
            const levelMeta = PERMISSION_META[agent.permission_level];
            const tasks = agent.assigned_tasks ?? [];
            const isAddingTask = addingTaskForAgentId === agent.id;
            const isBusy =
              runningAgentId === agent.id ||
              updatingAgentId === agent.id ||
              deletingId === agent.id ||
              savingTaskForId === agent.id;

            return (
              <div
                key={agent.id}
                className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  {/* Top Row: Role & Actions */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-teal-300">
                          {agent.role_code}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span
                          className={
                            agent.status === 'active'
                              ? 'text-teal-300 font-semibold'
                              : 'text-slate-400 font-semibold'
                          }
                        >
                          {agent.status === 'active' ? 'Active' : 'Paused'}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span
                          className={`font-mono tabular-nums ${
                            agent.permission_level >= 3 ? 'text-amber-300' : 'text-slate-400'
                          }`}
                        >
                          {levelMeta.short}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-white truncate">
                        {agent.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleStatus(agent)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          agent.status === 'active'
                            ? 'bg-[#060B19] text-amber-200 border-slate-700 hover:border-amber-500/60'
                            : 'bg-teal-950/60 text-teal-200 border-teal-700/50 hover:bg-teal-900/60'
                        }`}
                      >
                        {agent.status === 'active' ? (
                          <>
                            <Pause className="w-3 h-3" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" />
                            <span>Activate</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRunAgent(agent)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {runningAgentId === agent.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Play className="w-3 h-3" />
                        )}
                        <span>Run Now</span>
                      </button>
                    </div>
                  </div>

                  {/* Mandate */}
                  <p className="text-xs text-slate-300 leading-relaxed">{agent.responsibilities}</p>

                  {/* Permission Level Calibration */}
                  <div className="space-y-1.5 pt-3 border-t border-slate-800/80">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-300">Autonomy Guardrail</span>
                      <span className="text-slate-400">{levelMeta.title}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([1, 2, 3, 4] as AgentPermissionLevel[]).map((lvl) => {
                        const selected = agent.permission_level === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePermissionChange(agent, lvl)}
                            className={`py-1.5 px-2 text-[11px] font-mono font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                              selected
                                ? lvl >= 3
                                  ? 'bg-amber-600/20 text-amber-200 border-amber-500/60'
                                  : 'bg-blue-600 text-white border-blue-500'
                                : 'bg-[#060B19] text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
                            }`}
                          >
                            L{lvl}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-400">{levelMeta.guardrail}</p>
                  </div>

                  {/* Assigned Operational Tasks */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                        <ListChecks className="w-3.5 h-3.5 text-teal-400" />
                        <span>Assigned Tasks ({tasks.length})</span>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (isAddingTask) {
                            setAddingTaskForAgentId(null);
                          } else {
                            setAddingTaskForAgentId(agent.id);
                            setTaskTitle('');
                            setTaskInstruction('');
                            setTaskTargetMetric(
                              agent.role_code === 'CFO'
                                ? 'planEntitlementMismatches'
                                : agent.role_code === 'CTO'
                                ? 'stalledAudits'
                                : agent.role_code === 'CMO'
                                ? 'unactivatedWorkspaces'
                                : agent.role_code === 'CPO'
                                ? 'tasksDetected'
                                : 'nearQuotaWorkspaces'
                            );
                            setTaskAutoFix(true);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-teal-300 hover:text-teal-200 bg-[#060B19] border border-slate-700 hover:border-teal-500/50 rounded transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isAddingTask ? 'Close' : 'Add Task'}</span>
                      </button>
                    </div>

                    {tasks.length === 0 ? (
                      <div className="text-[11px] text-slate-500">
                        No custom tasks assigned yet. Add a task to direct live workspace checks.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-800/80">
                        {tasks.map((task) => (
                          <div
                            key={task.id}
                            className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={
                                    task.active
                                      ? 'font-semibold text-white'
                                      : 'font-semibold text-slate-500 line-through'
                                  }
                                >
                                  {task.title}
                                </span>
                                <span className="text-slate-600">·</span>
                                <span className="font-mono text-teal-400">
                                  {task.target_metric}
                                </span>
                                {task.auto_fix_enabled && (
                                  <>
                                    <span className="text-slate-600">·</span>
                                    <span className="font-mono text-amber-300">Auto-Fix</span>
                                  </>
                                )}
                              </div>
                              <p className="text-slate-400 leading-snug">{task.instruction}</p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 pt-0.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleTaskActive(agent, task.id)}
                                className={`px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                                  task.active
                                    ? 'bg-teal-950/50 text-teal-300 border-teal-700/50'
                                    : 'bg-[#060B19] text-slate-400 border-slate-700'
                                }`}
                              >
                                {task.active ? 'On' : 'Off'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete task ${task.title}`}
                                disabled={isBusy}
                                onClick={() => void handleDeleteTask(agent, task.id)}
                                className="p-1 text-slate-500 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Inline "+ Add Task" Form */}
                    {isAddingTask && (
                      <form
                        onSubmit={(e) => void handleAddTaskSubmit(e, agent)}
                        className="pt-2.5 border-t border-slate-800 space-y-2.5 text-xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            maxLength={100}
                            value={taskTitle}
                            onChange={(e) => setTaskTitle(e.target.value)}
                            placeholder="Task title (e.g., Retry stalled paid audits)"
                            className="w-full px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded text-white"
                          />
                          <select
                            aria-label="Target live metric scope"
                            value={taskTargetMetric}
                            onChange={(e) => setTaskTargetMetric(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded text-white"
                          >
                            {TARGET_METRIC_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <textarea
                          required
                          rows={2}
                          maxLength={300}
                          value={taskInstruction}
                          onChange={(e) => setTaskInstruction(e.target.value)}
                          placeholder="Goal & instruction grounded in real Supabase workspace tables..."
                          className="w-full px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded text-white resize-none"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={taskAutoFix}
                              onChange={(e) => setTaskAutoFix(e.target.checked)}
                              className="rounded border-slate-700 bg-[#060B19]"
                            />
                            <span>Enable auto-remediation (when Agent is L3+)</span>
                          </label>

                          <button
                            type="submit"
                            disabled={savingTaskForId === agent.id}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded cursor-pointer whitespace-nowrap"
                          >
                            {savingTaskForId === agent.id ? 'Saving...' : 'Save Task'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>

                {/* Footer Controls: Schedule & Inline-Confirmed Remove */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800 text-[11px]">
                  <div className="flex items-center gap-2 text-slate-400">
                    <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                    <select
                      aria-label={`Schedule cadence for ${agent.role_code}`}
                      disabled={isBusy}
                      value={agent.schedule_interval}
                      onChange={(e) =>
                        void handleScheduleChange(
                          agent,
                          e.target.value as AgentScheduleInterval
                        )
                      }
                      className="px-2 py-1 text-[11px] font-mono bg-[#060B19] border border-slate-800 rounded text-slate-200"
                    >
                      <option value="15m">Every 15m</option>
                      <option value="hourly">Hourly</option>
                      <option value="daily">Daily</option>
                    </select>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono tabular-nums">
                      Last: {formatDateShort(agent.last_run_at)}
                    </span>
                  </div>

                  {confirmDeleteId === agent.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === agent.id}
                        onClick={() => void handleDeleteAgent(agent)}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-red-600 hover:bg-red-500 text-white rounded cursor-pointer whitespace-nowrap"
                      >
                        {deletingId === agent.id ? 'Removing...' : 'Confirm Remove'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-[11px] text-slate-300 bg-[#060B19] border border-slate-800 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(agent.id)}
                      className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live 24/7 Autonomous Activity & Customer Value Feed */}
      <div className="rounded-xl bg-[#0B1224] border border-slate-800 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              Live 24/7 Autonomous Activity &amp; Customer Value Feed
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Immutable findings, live workspace counts, paid SLA verifications, and L3+ auto-remediations logged by your fleet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter briefings by executive role"
              value={logRoleFilter}
              onChange={(e) => setLogRoleFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded-md text-slate-200"
            >
              <option value="ALL">All Officials</option>
              {Array.from(new Set(agents.map((a) => a.role_code))).map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter briefings by run status"
              value={logStatusFilter}
              onChange={(e) => setLogStatusFilter(e.target.value as 'all' | AgentRunStatus)}
              className="px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded-md text-slate-200"
            >
              <option value="all">All Statuses</option>
              <option value="action_taken">Action Taken</option>
              <option value="warning">Warning / Attention</option>
              <option value="success">Nominal / Success</option>
              <option value="error">Error</option>
            </select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No briefings match this filter yet. Click{' '}
            <span className="text-white font-semibold">Run Now</span> on any Executive Agent to execute live SQL checks.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredLogs.map((log) => {
              const agent = agentById.get(log.agent_id);
              const metricsEntries = Object.entries(log.metrics_analyzed ?? {}).slice(0, 6);
              const tasksExecuted = Array.isArray(log.tasks_executed) ? log.tasks_executed : [];
              return (
                <div key={log.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-teal-300">
                        {agent?.role_code ?? 'AGENT'}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="font-semibold text-white">
                        {agent?.name ?? 'Autonomous Official'}
                      </span>
                      <span className="text-slate-600">·</span>
                      {log.run_status === 'action_taken' ? (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Action Taken</span>
                        </span>
                      ) : log.run_status === 'warning' ? (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Needs Attention</span>
                        </span>
                      ) : log.run_status === 'error' ? (
                        <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Execution Error</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-teal-300 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Nominal</span>
                        </span>
                      )}
                    </div>

                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatDateShort(log.created_at)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed">{log.findings_summary}</p>

                  {metricsEntries.length > 0 && (
                    <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                      {metricsEntries.map(([key, val]) => (
                        <div key={key}>
                          <span className="text-slate-500">{humanizeMetricKey(key)}:</span>{' '}
                          <span className="text-slate-200">{formatMetricValue(val)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {tasksExecuted.length > 0 && (
                    <div className="space-y-1 pt-1 text-[11px]">
                      {tasksExecuted.map((tr) => (
                        <div key={tr.task_id} className="flex flex-wrap items-center gap-2 text-slate-300">
                          <span
                            className={`font-mono font-semibold ${
                              tr.status === 'auto_fixed'
                                ? 'text-amber-300'
                                : tr.status === 'attention'
                                ? 'text-amber-300'
                                : 'text-teal-300'
                            }`}
                          >
                            {tr.status === 'auto_fixed'
                              ? '[TASK AUTO-FIXED]'
                              : tr.status === 'attention'
                              ? '[TASK ALERT]'
                              : '[TASK PASSED]'}
                          </span>
                          <span className="font-semibold text-white">{tr.title}</span>
                          <span className="text-slate-500 font-mono">
                            ({tr.target_metric}={tr.observed_value})
                          </span>
                          <span className="text-slate-400">— {tr.summary}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {Array.isArray(log.recommended_or_taken_actions) &&
                    log.recommended_or_taken_actions.length > 0 && (
                      <ul className="space-y-1.5 pt-1 text-xs">
                        {log.recommended_or_taken_actions.map((act, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-slate-300">
                            <span
                              className={`font-mono text-[11px] shrink-0 mt-0.5 ${
                                act.kind === 'action_taken' ? 'text-amber-300' : 'text-blue-400'
                              }`}
                            >
                              {act.kind === 'action_taken' ? '[EXECUTED]' : '[ADVISORY]'}
                            </span>
                            <span>
                              <strong className="text-white font-semibold">{act.title}</strong> —{' '}
                              {act.detail}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hire / Create New Official Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-official-heading"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#0B1224] border border-slate-800 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="create-official-heading"
                  className="font-display text-lg font-bold text-white"
                >
                  Hire / Create New Executive Official
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Spin up an autonomous specialist official anchored exclusively to live Supabase workspace and subscription tables.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAgent} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Role Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={16}
                    value={roleCode}
                    onChange={(e) => setRoleCode(e.target.value.toUpperCase())}
                    placeholder="CISO / SLA"
                    className="w-full px-3 py-2 font-mono text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Official Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="Paid Customer Value Auditor"
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Mandate &amp; Analytical Scope
                </label>
                <textarea
                  required
                  rows={2}
                  maxLength={500}
                  value={responsibilities}
                  onChange={(e) => setResponsibilities(e.target.value)}
                  placeholder="Verify paid customer SLA delivery, schema audit accuracy, and billing alignment."
                  className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Starting Permission Level
                  </label>
                  <select
                    value={permissionLevel}
                    onChange={(e) =>
                      setPermissionLevel(Number(e.target.value) as AgentPermissionLevel)
                    }
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value={1}>L1 · Analyst (Read-Only)</option>
                    <option value={2}>L2 · Advisor (Alerts &amp; Briefings)</option>
                    <option value={3}>L3 · Auto-Remediate (Safe Retries)</option>
                    <option value={4}>L4 · Autonomous Ops</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Run Cadence
                  </label>
                  <select
                    value={scheduleInterval}
                    onChange={(e) =>
                      setScheduleInterval(e.target.value as AgentScheduleInterval)
                    }
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value="15m">Every 15 Minutes (24/7)</option>
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily</option>
                  </select>
                </div>
              </div>

              {/* Optional Initial Task */}
              <div className="pt-3 border-t border-slate-800 space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-300">
                  Initial Assigned Task (Optional — more can be added anytime)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    maxLength={100}
                    value={initialTaskTitle}
                    onChange={(e) => setInitialTaskTitle(e.target.value)}
                    placeholder="Initial task title"
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                  <select
                    value={initialTaskMetric}
                    onChange={(e) => setInitialTaskMetric(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    {TARGET_METRIC_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  maxLength={300}
                  value={initialTaskInstruction}
                  onChange={(e) => setInitialTaskInstruction(e.target.value)}
                  placeholder="Instruction (e.g., Verify paid subscribers have live AEO audit scans)"
                  className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                />
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={initialTaskAutoFix}
                    onChange={(e) => setInitialTaskAutoFix(e.target.checked)}
                    className="rounded border-slate-700 bg-[#060B19]"
                  />
                  <span>Enable auto-remediation for this task when Level is L3+</span>
                </label>
              </div>

              <div className="text-[11px] text-slate-400">
                Guardrail: {PERMISSION_META[permissionLevel].guardrail}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-300 bg-[#060B19] border border-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {creating ? 'Commissioning...' : 'Create Official'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
