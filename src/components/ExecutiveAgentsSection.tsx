import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Play,
  Pause,
  Square,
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
  Sliders,
} from 'lucide-react';
import { callAdminConsole, runAutonomousAgents } from '../lib/supabaseApi';
import type {
  AgentAssignedTask,
  AgentExecutionLog,
  AgentPermissionLevel,
  AgentRunStatus,
  AgentScheduleInterval,
  AgentStatus,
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
    title: 'Level 3 — Safe Auto-Remediation',
    guardrail: 'Retries stalled audits, triages High tasks, fixes errors & syncs paid tiers.',
  },
  4: {
    short: 'L4 · Autonomous Ops',
    title: 'Level 4 — Full Autonomous Ops',
    guardrail: 'Autonomous cross-table governance & remediation within SQL guardrails.',
  },
};

const TARGET_METRIC_OPTIONS = [
  {
    value: 'technicalMaintenance',
    label: 'All Technical Problems & Platform Maintenance (technicalMaintenance)',
  },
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

const STATUS_DISPLAY: Record<
  AgentStatus,
  { label: string; dotClass: string; textClass: string; borderClass: string }
> = {
  active: {
    label: 'Active',
    dotClass: 'bg-emerald-400',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/30',
  },
  paused: {
    label: 'Paused',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/30',
  },
  stopped: {
    label: 'Stopped',
    dotClass: 'bg-red-500',
    textClass: 'text-red-300',
    borderClass: 'border-red-500/30',
  },
};

function formatDateShort(iso: string | null): string {
  if (!iso) return 'Not yet run';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not yet run';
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

  // Clean modal for managing an official's tasks, mandate, cadence, and guardrails
  const [managingAgentId, setManagingAgentId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [responsibilitiesDraft, setResponsibilitiesDraft] = useState('');
  const [savingResponsibilities, setSavingResponsibilities] = useState(false);

  // Add task inside Manage Official modal
  const [taskTitle, setTaskTitle] = useState('');
  const [taskInstruction, setTaskInstruction] = useState('');
  const [taskTargetMetric, setTaskTargetMetric] = useState('technicalMaintenance');
  const [taskAutoFix, setTaskAutoFix] = useState(true);
  const [savingTask, setSavingTask] = useState(false);

  // Briefings filter state
  const [logRoleFilter, setLogRoleFilter] = useState<string>('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | AgentRunStatus>('all');

  // Create New Official modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [roleCode, setRoleCode] = useState('');
  const [agentName, setAgentName] = useState('');
  const [responsibilities, setResponsibilities] = useState('');
  const [permissionLevel, setPermissionLevel] = useState<AgentPermissionLevel>(3);
  const [scheduleInterval, setScheduleInterval] = useState<AgentScheduleInterval>('15m');
  const [initialTaskTitle, setInitialTaskTitle] = useState('');
  const [initialTaskInstruction, setInitialTaskInstruction] = useState('');
  const [initialTaskMetric, setInitialTaskMetric] = useState('technicalMaintenance');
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
        const msg = res.error || 'Unable to load executive officials.';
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
      onError('Unable to load Executive Officials from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadAgentsData();
  }, [loadAgentsData]);

  const managingAgent = agents.find((a) => a.id === managingAgentId) ?? null;

  const handleOpenManageModal = (agent: AutonomousAgent) => {
    setManagingAgentId(agent.id);
    setResponsibilitiesDraft(agent.responsibilities);
    setConfirmDeleteId(null);
    setTaskTitle('');
    setTaskInstruction('');
    setTaskTargetMetric(agent.role_code === 'CTO' ? 'technicalMaintenance' : 'activeWorkspaces');
    setTaskAutoFix(true);
  };

  const handleUpdateStatus = async (agent: AutonomousAgent, nextStatus: AgentStatus) => {
    if (agent.status === nextStatus) return;
    setUpdatingAgentId(agent.id);
    onError('');
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        status: nextStatus,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to update official status.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(`${agent.role_code} (${agent.name}) is now ${STATUS_DISPLAY[nextStatus].label}.`);
    } catch {
      onError('Network error updating official status.');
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
        onError(res.error || 'Failed to update permission level.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(`${agent.role_code} permission set to ${PERMISSION_META[nextLevel].short}.`);
    } catch {
      onError('Network error updating permission level.');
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
        onError(res.error || 'Failed to update run cadence.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(`${agent.role_code} cadence set to ${nextInterval}.`);
    } catch {
      onError('Network error updating cadence.');
    } finally {
      setUpdatingAgentId(null);
    }
  };

  const handleSaveResponsibilities = async (agent: AutonomousAgent) => {
    const clean = responsibilitiesDraft.trim();
    if (!clean) {
      onError('Enter responsibilities for this official.');
      return;
    }
    setSavingResponsibilities(true);
    onError('');
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        responsibilities: clean,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to save mandate.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      onNotice(`${agent.role_code} working mandate updated.`);
    } catch {
      onError('Network error saving mandate.');
    } finally {
      setSavingResponsibilities(false);
    }
  };

  const handleRunFleet = async () => {
    setRunningAll(true);
    onError('');
    try {
      // Ensure any active officials execute immediately and prepare fleet readiness
      const res = await runAutonomousAgents();
      if (res.error) {
        onError(res.error);
        return;
      }
      const executed = res.data?.executed ?? res.data?.executedCount ?? 0;
      await loadAgentsData();
      if (onRefreshConsole) {
        await onRefreshConsole();
      }
      onNotice(
        executed > 0
          ? `Operations running: executed ${executed} active official(s) on live workspace data. Active fleet is ready and waiting on schedule.`
          : 'No Active officials queued. Set at least one official to Active (green) to run operations.'
      );
    } catch {
      onError('Unable to run executive fleet.');
    } finally {
      setRunningAll(false);
    }
  };

  const handleRunSingleAgent = async (agent: AutonomousAgent) => {
    setRunningAgentId(agent.id);
    onError('');
    try {
      // If paused or stopped, automatically activate it so clicking Run always executes cleanly
      if (agent.status !== 'active') {
        const activateRes = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
          id: agent.id,
          status: 'active',
        });
        if (activateRes.data?.agent) {
          setAgents((prev) => prev.map((a) => (a.id === agent.id ? activateRes.data!.agent! : a)));
        }
      }

      const res = await runAutonomousAgents(agent.id);
      if (res.error) {
        onError(res.error);
        return;
      }
      await loadAgentsData();
      if (onRefreshConsole) {
        await onRefreshConsole();
      }
      onNotice(`${agent.role_code} (${agent.name}) completed run on live workspace data.`);
    } catch {
      onError(`Unable to execute ${agent.role_code}.`);
    } finally {
      setRunningAgentId(null);
    }
  };

  const handleAddTask = async (e: React.FormEvent, agent: AutonomousAgent) => {
    e.preventDefault();
    const cleanTitle = taskTitle.trim();
    if (!cleanTitle) {
      onError('Enter a clear task title.');
      return;
    }
    setSavingTask(true);
    onError('');
    const newTask: AgentAssignedTask = {
      id: `task-${Date.now().toString(36)}`,
      title: cleanTitle,
      instruction: taskInstruction.trim() || cleanTitle,
      target_metric: taskTargetMetric,
      auto_fix_enabled: taskAutoFix,
      active: true,
      created_at: new Date().toISOString(),
    };
    const nextTasks = [...(agent.assigned_tasks ?? []), newTask];
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        assignedTasks: nextTasks,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to add task.');
        return;
      }
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      setTaskTitle('');
      setTaskInstruction('');
      onNotice(`Assigned "${cleanTitle}" to ${agent.role_code}.`);
    } catch {
      onError('Network error saving task.');
    } finally {
      setSavingTask(false);
    }
  };

  const handleToggleTask = async (agent: AutonomousAgent, taskId: string) => {
    const nextTasks = (agent.assigned_tasks ?? []).map((t) =>
      t.id === taskId ? { ...t, active: !t.active } : t
    );
    setUpdatingAgentId(agent.id);
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        assignedTasks: nextTasks,
      });
      if (res.data?.agent) {
        setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
      }
    } catch {
      onError('Failed to update task state.');
    } finally {
      setUpdatingAgentId(null);
    }
  };

  const handleDeleteTask = async (agent: AutonomousAgent, taskId: string) => {
    const nextTasks = (agent.assigned_tasks ?? []).filter((t) => t.id !== taskId);
    setUpdatingAgentId(agent.id);
    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-update', {
        id: agent.id,
        assignedTasks: nextTasks,
      });
      if (res.data?.agent) {
        setAgents((prev) => prev.map((a) => (a.id === agent.id ? res.data!.agent! : a)));
        onNotice(`Removed task from ${agent.role_code}.`);
      }
    } catch {
      onError('Failed to remove task.');
    } finally {
      setUpdatingAgentId(null);
    }
  };

  const handleDeleteAgent = async (agent: AutonomousAgent) => {
    setDeletingId(agent.id);
    onError('');
    try {
      const res = await callAdminConsole<{ deleted?: boolean }>('agent-delete', {
        id: agent.id,
      });
      if (res.error) {
        onError(res.error);
        return;
      }
      setAgents((prev) => prev.filter((a) => a.id !== agent.id));
      setLogs((prev) => prev.filter((l) => l.agent_id !== agent.id));
      setConfirmDeleteId(null);
      setManagingAgentId(null);
      onNotice(`Removed ${agent.role_code} (${agent.name}).`);
    } catch {
      onError('Network error deleting official.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleCode.trim() || !agentName.trim() || !responsibilities.trim()) {
      onError('Role code, official name, and responsibilities are required.');
      return;
    }
    setCreating(true);
    onError('');
    const initialTasks: AgentAssignedTask[] = initialTaskTitle.trim()
      ? [
          {
            id: `task-${Date.now().toString(36)}`,
            title: initialTaskTitle.trim(),
            instruction: initialTaskInstruction.trim() || initialTaskTitle.trim(),
            target_metric: initialTaskMetric,
            auto_fix_enabled: initialTaskAutoFix,
            active: true,
            created_at: new Date().toISOString(),
          },
        ]
      : [];

    try {
      const res = await callAdminConsole<{ agent?: AutonomousAgent }>('agent-create', {
        roleCode: roleCode.trim().toUpperCase(),
        name: agentName.trim(),
        responsibilities: responsibilities.trim(),
        permissionLevel,
        scheduleInterval,
        assignedTasks: initialTasks,
      });
      if (res.error || !res.data?.agent) {
        onError(res.error || 'Failed to create executive official.');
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
      onNotice(`Appointed ${res.data.agent.role_code} (${res.data.agent.name}).`);
    } catch {
      onError('Network error creating official.');
    } finally {
      setCreating(false);
    }
  };

  const activeCount = agents.filter((a) => a.status === 'active').length;
  const pausedCount = agents.filter((a) => a.status === 'paused').length;
  const stoppedCount = agents.filter((a) => a.status === 'stopped').length;
  const totalAssignedTasks = agents.reduce(
    (sum, a) => sum + (a.assigned_tasks?.filter((t) => t.active).length ?? 0),
    0
  );
  const latestLogTime = logs[0]?.created_at ?? null;

  const agentsById = new Map(agents.map((a) => [a.id, a]));
  const filteredLogs = logs.filter((entry) => {
    const ownerAgent = agentsById.get(entry.agent_id);
    if (logRoleFilter !== 'ALL' && ownerAgent?.role_code !== logRoleFilter) {
      return false;
    }
    if (logStatusFilter !== 'all' && entry.run_status !== logStatusFilter) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Operations Header */}
      <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="w-4 h-4 text-teal-400" />
            <h2 className="font-display text-lg font-bold text-white">
              Executive Officials &amp; Operations
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border border-teal-500/30 bg-teal-950/40 text-teal-300">
              <Database className="w-3 h-3" />
              <span>Live Data Only</span>
            </span>
          </div>
          <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
            View each official&rsquo;s status, what they are doing now, and what is queued next. Click{' '}
            <strong className="text-white">Run</strong> to execute and keep the entire active operation
            ready on live Supabase metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunFleet}
            disabled={runningAll || loading || agents.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shadow-sm"
          >
            {runningAll ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{runningAll ? 'Running Fleet...' : 'Run'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#111A36] hover:bg-[#19264B] border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-teal-400" />
            <span>New Official</span>
          </button>

          <button
            type="button"
            onClick={() => void loadAgentsData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#060B19] hover:bg-[#111A36] border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {setupRequiredMsg && (
        <div className="rounded-xl bg-amber-950/40 border border-amber-600/50 p-4 flex items-start gap-3 text-xs text-amber-100">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-amber-200">Database Migration Needed</div>
            <p className="text-amber-100/90 leading-relaxed">
              Run <span className="font-mono text-white">0009_autonomous_agents.sql</span> and{' '}
              <span className="font-mono text-white">0010_workspace_execution_schema.sql</span> in your
              Supabase SQL Editor to initialize your Executive Officials and logs.
            </p>
          </div>
        </div>
      )}

      {/* Simple Fleet Status Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Active</span>
            </div>
            <div className="font-mono text-xl font-bold text-white mt-0.5 tabular-nums">
              {activeCount}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>Paused</span>
            </div>
            <div className="font-mono text-xl font-bold text-white mt-0.5 tabular-nums">
              {pausedCount}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              <span>Stopped</span>
            </div>
            <div className="font-mono text-xl font-bold text-white mt-0.5 tabular-nums">
              {stoppedCount}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5">
          <div className="text-[11px] text-slate-400">Active Tasks</div>
          <div className="font-mono text-xl font-bold text-teal-300 mt-0.5 tabular-nums">
            {totalAssignedTasks}
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-400">Last Fleet Run</div>
          <div className="text-xs font-mono font-semibold text-white mt-1.5 truncate">
            {formatDateShort(latestLogTime)}
          </div>
        </div>
      </div>

      {/* Compact, Uncluttered Official Summary Cards */}
      {loading && agents.length === 0 ? (
        <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-10 text-center text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-blue-400 mx-auto mb-2" />
          Loading Executive Officials...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {agents.map((agent) => {
            const latestLog = logs.find((l) => l.agent_id === agent.id) ?? null;
            const statusInfo = STATUS_DISPLAY[agent.status] ?? STATUS_DISPLAY.active;
            const activeTasks = (agent.assigned_tasks ?? []).filter((t) => t.active);
            const isBusy = updatingAgentId === agent.id || runningAgentId === agent.id;

            return (
              <div
                key={agent.id}
                className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors"
              >
                {/* Card Top: Role, Name, Colored Status Dot */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-blue-600/20 text-blue-300 border border-blue-500/30">
                          {agent.role_code}
                        </span>
                        <h3 className="font-display text-sm font-bold text-white truncate">
                          {agent.name}
                        </h3>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span className="font-mono text-teal-300">
                          {PERMISSION_META[agent.permission_level]?.short ?? `L${agent.permission_level}`}
                        </span>
                        <span>·</span>
                        <span>Runs every {agent.schedule_interval}</span>
                        <span>·</span>
                        <span>{activeTasks.length} active task(s)</span>
                      </div>
                    </div>

                    {/* Clear Status Dot Indicator */}
                    <div
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#060B19] border text-xs font-semibold shrink-0 ${statusInfo.borderClass} ${statusInfo.textClass}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-2.5 h-2.5 rounded-full ${statusInfo.dotClass}`}
                      />
                      <span>{statusInfo.label}</span>
                    </div>
                  </div>

                  {/* Easy-to-read Working Summary */}
                  <div className="grid grid-cols-1 gap-2.5">
                    <div className="rounded-lg bg-[#060B19] border border-slate-800/90 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-teal-300 uppercase tracking-wide">
                          Doing / Latest Result
                        </span>
                        <span className="font-mono text-slate-400">
                          {formatDateShort(agent.last_run_at)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">
                        {latestLog
                          ? latestLog.findings_summary
                          : agent.responsibilities}
                      </p>
                      {latestLog && (
                        <p className="text-[11px] text-slate-400">
                          Mandate: {agent.responsibilities}
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg bg-[#060B19] border border-slate-800/90 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-blue-300 uppercase tracking-wide">
                          Going To Do Next
                        </span>
                        <span className="font-mono text-slate-400">
                          {agent.status === 'active'
                            ? `Next: ${formatDateShort(agent.next_run_at)}`
                            : agent.status === 'paused'
                            ? 'Waiting (Paused)'
                            : 'Halted (Stopped)'}
                        </span>
                      </div>
                      {activeTasks.length > 0 ? (
                        <div className="text-xs text-slate-300 leading-relaxed">
                          {activeTasks.map((t) => t.title).join(' · ')}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">
                          No active tasks assigned — add tasks under Tasks &amp; Settings.
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Simple Bottom Controls: Run, Active/Pause/Stop Switcher, Tasks & Settings */}
                <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRunSingleAgent(agent)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {runningAgentId === agent.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>{runningAgentId === agent.id ? 'Running...' : 'Run'}</span>
                    </button>

                    <div className="inline-flex items-center bg-[#060B19] border border-slate-800 rounded-md p-0.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(agent, 'active')}
                        title="Set Active"
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                          agent.status === 'active'
                            ? 'bg-emerald-600/25 text-emerald-300'
                            : 'text-slate-400 hover:text-emerald-300'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>Active</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(agent, 'paused')}
                        title="Pause Official"
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                          agent.status === 'paused'
                            ? 'bg-amber-600/25 text-amber-300'
                            : 'text-slate-400 hover:text-amber-300'
                        }`}
                      >
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(agent, 'stopped')}
                        title="Stop Official"
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                          agent.status === 'stopped'
                            ? 'bg-red-600/25 text-red-300'
                            : 'text-slate-400 hover:text-red-300'
                        }`}
                      >
                        <Square className="w-2.5 h-2.5 fill-current" />
                        <span>Stop</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenManageModal(agent)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#060B19] hover:bg-[#111A36] border border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sliders className="w-3.5 h-3.5 text-teal-400" />
                    <span>Tasks &amp; Settings</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Operations Briefing Feed */}
      <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Recent Official Activity &amp; Audit Log
            </h3>
            <p className="text-xs text-slate-400">
              Verified outputs and remediation actions computed from live Supabase data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter logs by official"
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
              aria-label="Filter logs by status"
              value={logStatusFilter}
              onChange={(e) => setLogStatusFilter(e.target.value as 'all' | AgentRunStatus)}
              className="px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded-md text-slate-200"
            >
              <option value="all">All Statuses</option>
              <option value="action_taken">Action Taken</option>
              <option value="warning">Attention / Warning</option>
              <option value="success">Healthy</option>
              <option value="error">Error</option>
            </select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No execution records yet. Click <strong className="text-white">Run</strong> above to run active
            officials against your live database.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredLogs.slice(0, 12).map((entry) => {
              const ownerAgent = agentsById.get(entry.agent_id);
              const metricsEntries = Object.entries(entry.metrics_analyzed ?? {}).slice(0, 6);
              return (
                <div
                  key={entry.id}
                  className="rounded-lg bg-[#060B19] border border-slate-800/90 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-blue-300">
                        {ownerAgent?.role_code ?? 'OFFICIAL'}
                      </span>
                      <span className="text-slate-300 font-medium">
                        {ownerAgent?.name ?? 'Autonomous Official'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                          entry.run_status === 'action_taken'
                            ? 'bg-teal-500/20 text-teal-300'
                            : entry.run_status === 'warning'
                            ? 'bg-amber-500/20 text-amber-300'
                            : entry.run_status === 'error'
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {entry.run_status === 'action_taken'
                          ? 'Auto-Fixed'
                          : entry.run_status === 'warning'
                          ? 'Needs Attention'
                          : entry.run_status === 'error'
                          ? 'Error'
                          : 'Healthy'}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDateShort(entry.created_at)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed">{entry.findings_summary}</p>

                  {metricsEntries.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {metricsEntries.map(([k, v]) => (
                        <span
                          key={k}
                          className="px-2 py-1 rounded bg-[#0B1224] border border-slate-800 text-[11px] text-slate-300 font-mono"
                        >
                          {humanizeMetricKey(k)}: <strong className="text-white">{formatMetricValue(v)}</strong>
                        </span>
                      ))}
                    </div>
                  )}

                  {entry.tasks_executed && entry.tasks_executed.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {entry.tasks_executed.map((tr) => (
                        <span
                          key={tr.task_id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border ${
                            tr.status === 'auto_fixed'
                              ? 'bg-teal-950/40 border-teal-700/50 text-teal-200'
                              : tr.status === 'attention'
                              ? 'bg-amber-950/40 border-amber-700/50 text-amber-200'
                              : 'bg-slate-900 border-slate-800 text-slate-300'
                          }`}
                        >
                          {tr.status === 'passed' ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          ) : tr.status === 'auto_fixed' ? (
                            <CheckCircle2 className="w-3 h-3 text-teal-300" />
                          ) : (
                            <ShieldAlert className="w-3 h-3 text-amber-400" />
                          )}
                          <span>{tr.title}: {tr.observed_value}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Manage Official Tasks, Guardrails & Settings Modal */}
      {managingAgent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Manage ${managingAgent.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#0B1224] border border-slate-800 rounded-2xl shadow-2xl">
            <div className="sticky top-0 z-10 px-5 py-4 bg-[#0E1730] border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 text-xs font-mono font-bold rounded bg-blue-600/20 text-blue-300 border border-blue-500/30">
                  {managingAgent.role_code}
                </span>
                <h3 className="font-display text-base font-bold text-white truncate">
                  {managingAgent.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setManagingAgentId(null)}
                aria-label="Close modal"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-6">
              {/* Mandate & Cadence / Guardrails */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Permission Guardrail</label>
                  <select
                    value={managingAgent.permission_level}
                    onChange={(e) =>
                      void handlePermissionChange(
                        managingAgent,
                        Number(e.target.value) as AgentPermissionLevel
                      )
                    }
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    {([1, 2, 3, 4] as AgentPermissionLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {PERMISSION_META[lvl].title}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400">
                    {PERMISSION_META[managingAgent.permission_level]?.guardrail}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Run Cadence</label>
                  <select
                    value={managingAgent.schedule_interval}
                    onChange={(e) =>
                      void handleScheduleChange(
                        managingAgent,
                        e.target.value as AgentScheduleInterval
                      )
                    }
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value="15m">Every 15 Minutes (24/7)</option>
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily</option>
                  </select>
                  <p className="text-[11px] text-slate-400">
                    Next scheduled run: {formatDateShort(managingAgent.next_run_at)}
                  </p>
                </div>
              </div>

              {/* Editable Mandate */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300">Official Mandate</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={responsibilitiesDraft}
                    onChange={(e) => setResponsibilitiesDraft(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingResponsibilities}
                    onClick={() => void handleSaveResponsibilities(managingAgent)}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer shrink-0"
                  >
                    {savingResponsibilities ? 'Saving...' : 'Save Mandate'}
                  </button>
                </div>
              </div>

              {/* Assigned Tasks List */}
              <div className="space-y-3 border-t border-slate-800 pt-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <ListChecks className="w-4 h-4 text-teal-400" />
                    <span>Assigned Tasks ({managingAgent.assigned_tasks?.length ?? 0})</span>
                  </div>
                </div>

                {(managingAgent.assigned_tasks ?? []).length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#060B19] border border-slate-800 rounded-lg p-3">
                    No tasks assigned yet. Add a task below.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(managingAgent.assigned_tasks ?? []).map((task) => (
                      <div
                        key={task.id}
                        className="p-3 rounded-lg bg-[#060B19] border border-slate-800 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                task.active ? 'text-white' : 'text-slate-500 line-through'
                              }`}
                            >
                              {task.title}
                            </span>
                            <span className="font-mono text-[10px] text-teal-300 px-1.5 py-0.5 rounded bg-teal-950/50 border border-teal-800/50">
                              {task.target_metric}
                            </span>
                            {task.auto_fix_enabled && (
                              <span className="text-[10px] text-blue-300 font-medium">
                                Auto-Fix On
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            {task.instruction}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleTask(managingAgent, task.id)}
                            className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                              task.active
                                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-700/50'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            {task.active ? 'Active' : 'Off'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete task ${task.title}`}
                            onClick={() => void handleDeleteTask(managingAgent, task.id)}
                            className="p-1.5 text-slate-400 hover:text-red-400 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add New Task Form */}
                <form
                  onSubmit={(e) => void handleAddTask(e, managingAgent)}
                  className="rounded-xl bg-[#060B19] border border-slate-800 p-4 space-y-3"
                >
                  <div className="text-xs font-semibold text-white">Assign New Task</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="Task title (e.g., Fix stalled workspace scans)"
                      className="px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                    <select
                      value={taskTargetMetric}
                      onChange={(e) => setTaskTargetMetric(e.target.value)}
                      className="px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white"
                    >
                      {TARGET_METRIC_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={taskInstruction}
                    onChange={(e) => setTaskInstruction(e.target.value)}
                    placeholder="Instructions for how this official should evaluate or resolve the metric..."
                    className="w-full px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={taskAutoFix}
                        onChange={(e) => setTaskAutoFix(e.target.checked)}
                        className="rounded border-slate-600 bg-[#0B1224] text-blue-600"
                      />
                      <span>Allow safe auto-fix at L3/L4</span>
                    </label>
                    <button
                      type="submit"
                      disabled={savingTask}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{savingTask ? 'Adding...' : 'Add Task'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Remove Official */}
              <div className="border-t border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  Remove this executive official and its execution history.
                </span>
                {confirmDeleteId === managingAgent.id ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingId === managingAgent.id}
                      onClick={() => void handleDeleteAgent(managingAgent)}
                      className="px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-500 text-white rounded-md cursor-pointer"
                    >
                      {deletingId === managingAgent.id ? 'Removing...' : 'Confirm Remove'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(managingAgent.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-300 bg-red-950/30 hover:bg-red-950/60 border border-red-800/50 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Official</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hire / Appoint New Official Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Appoint New Executive Official"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg bg-[#0B1224] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0E1730] border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                Appoint New Executive Official
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateAgent(e)} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Role Code</label>
                  <input
                    type="text"
                    required
                    value={roleCode}
                    onChange={(e) => setRoleCode(e.target.value)}
                    placeholder="CSO"
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white uppercase"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-medium text-slate-300">Official Title</label>
                  <input
                    type="text"
                    required
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="Chief Security & Reliability Officer"
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Core Responsibilities</label>
                <textarea
                  rows={2}
                  required
                  value={responsibilities}
                  onChange={(e) => setResponsibilities(e.target.value)}
                  placeholder="Monitor platform health, errors, and customer readiness."
                  className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Permission Level</label>
                  <select
                    value={permissionLevel}
                    onChange={(e) =>
                      setPermissionLevel(Number(e.target.value) as AgentPermissionLevel)
                    }
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value={1}>L1 · Analyst</option>
                    <option value={2}>L2 · Advisor</option>
                    <option value={3}>L3 · Auto-Remediate</option>
                    <option value={4}>L4 · Autonomous Ops</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Cadence</label>
                  <select
                    value={scheduleInterval}
                    onChange={(e) => setScheduleInterval(e.target.value as AgentScheduleInterval)}
                    className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value="15m">Every 15 Minutes</option>
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3 space-y-2.5">
                <div className="text-xs font-semibold text-slate-300">
                  Initial Assigned Task (Optional)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={initialTaskTitle}
                    onChange={(e) => setInitialTaskTitle(e.target.value)}
                    placeholder="Task title"
                    className="px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                  <select
                    value={initialTaskMetric}
                    onChange={(e) => setInitialTaskMetric(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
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
                  value={initialTaskInstruction}
                  onChange={(e) => setInitialTaskInstruction(e.target.value)}
                  placeholder="Instruction detail"
                  className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={initialTaskAutoFix}
                    onChange={(e) => setInitialTaskAutoFix(e.target.checked)}
                    className="rounded border-slate-600 bg-[#060B19] text-blue-600"
                  />
                  <span>Enable safe auto-remediation</span>
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {creating ? 'Appointing...' : 'Appoint Official'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
