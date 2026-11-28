import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  MessageSquareText,
  Users,
  Link2,
  FileSearch,
  ListChecks,
  FileBarChart2,
  ShieldCheck,
  Lock,
  ArrowUpRight,
  Download,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  LogOut,
  Globe,
  Mail,
  Settings2,
  Plus,
  Trash2,
  Play,
  Loader2,
  Sparkles,
  AlertTriangle,
  Menu,
  X,
} from 'lucide-react';
import type {
  ManagedUser,
  WorkspaceCompetitorConfig,
  WorkspaceFullData,
  WorkspaceOptimizationTask,
  WorkspacePrompt,
} from '../types/admin';
import { trackEvent } from '../lib/analytics';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import {
  addOptimizationTask,
  addTrackedPrompt,
  deleteTrackedPrompt,
  fetchWorkspaceFullData,
  toggleTrackedPrompt,
  triggerLiveAeoAuditEdgeFunction,
  triggerWorkspaceVisibilityScan,
  updateOptimizationTaskStage,
  updateWorkspaceSettings,
  uploadWorkspaceReportCsv,
} from '../lib/supabaseApi';
import { TrustIndicators } from './TrustIndicators';
import { VisibilityTrendChart } from './VisibilityTrendChart';

interface UserDashboardProps {
  user: ManagedUser;
  isAdminImpersonation?: boolean;
  onBackToAdmin: () => void;
  onViewPublicSite: () => void;
  onSignOutUser?: () => void;
  onUpdateWorkspace?: (nextUser: ManagedUser) => void;
  onUpgradePlan?: () => void;
}

type WorkspaceTab =
  | 'overview'
  | 'prompts'
  | 'competitors'
  | 'citations'
  | 'audit'
  | 'tasks'
  | 'reports';

const ENGINE_CATALOG = [
  { id: 'chatgpt', name: 'ChatGPT', provider: 'OpenAI' },
  { id: 'perplexity', name: 'Perplexity', provider: 'Perplexity AI' },
  { id: 'claude', name: 'Claude', provider: 'Anthropic' },
  { id: 'gemini', name: 'Gemini', provider: 'Google' },
  { id: 'ai_overviews', name: 'AI Overviews', provider: 'Google Search' },
  { id: 'copilot', name: 'Copilot', provider: 'Microsoft' },
  { id: 'grok', name: 'Grok', provider: 'xAI' },
  { id: 'deepseek', name: 'DeepSeek', provider: 'DeepSeek' },
] as const;

const TASK_STAGES: Array<WorkspaceOptimizationTask['stage']> = [
  'Detected',
  'Reviewed',
  'Approved',
  'Completed',
  'Verified',
];

const PERSONAL_EMAIL_HOSTS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'pending-setup.com',
]);

function normalizeDomainHost(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const host = new URL(withProto).hostname.toLowerCase();
    return host.includes('.') ? host : '';
  } catch {
    return '';
  }
}

function formatShortTimestamp(iso: string | null | undefined): string {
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

export function UserDashboard({
  user,
  isAdminImpersonation = true,
  onBackToAdmin,
  onViewPublicSite,
  onSignOutUser,
  onUpdateWorkspace,
  onUpgradePlan,
}: UserDashboardProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedEngine, setSelectedEngine] = useState<string>('all');

  const [workspaceData, setWorkspaceData] = useState<WorkspaceFullData>({
    workspaceMeta: null,
    prompts: [],
    snapshots: [],
    competitors: [],
    citations: [],
    auditFindings: [],
    tasks: [],
  });
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [bannerNotice, setBannerNotice] = useState('');
  const [bannerError, setBannerError] = useState('');

  // Action states
  const [scanRunning, setScanRunning] = useState(false);
  const [auditRunning, setAuditRunning] = useState(false);
  const [exportingReport, setExportingReport] = useState(false);

  // Setup & Workspace Configuration Drafts
  const hasRealDomain = Boolean(
    user.domain && !PERSONAL_EMAIL_HOSTS.has(user.domain.trim().toLowerCase())
  );
  const [setupOpen, setSetupOpen] = useState(!user.setupCompleted || !hasRealDomain);
  const [companyDraft, setCompanyDraft] = useState(user.company || '');
  const [domainDraft, setDomainDraft] = useState(hasRealDomain ? user.domain : '');
  const [workEmailDraft, setWorkEmailDraft] = useState(user.workEmail ?? '');
  const [industryDraft, setIndustryDraft] = useState(user.industry ?? '');
  const [regionDraft, setRegionDraft] = useState(user.targetRegion || 'Global');
  const [competitorsDraft, setCompetitorsDraft] = useState<WorkspaceCompetitorConfig[]>(
    user.competitors ?? []
  );
  const [newCompName, setNewCompName] = useState('');
  const [newCompDomain, setNewCompDomain] = useState('');
  const [enabledLlmsDraft, setEnabledLlmsDraft] = useState<string[]>(
    user.enabledLlms && user.enabledLlms.length > 0
      ? user.enabledLlms
      : user.llmsCount >= 8
      ? ENGINE_CATALOG.map((e) => e.id)
      : ['chatgpt', 'perplexity']
  );
  const [savingSetup, setSavingSetup] = useState(false);

  // Tracked Prompts Form State
  const [newPromptText, setNewPromptText] = useState('');
  const [newPromptIntent, setNewPromptIntent] = useState('Commercial');
  const [newPromptSchedule, setNewPromptSchedule] = useState<'daily' | 'weekly'>('weekly');
  const [addingPrompt, setAddingPrompt] = useState(false);
  const [updatingPromptId, setUpdatingPromptId] = useState<string | null>(null);

  // Citations & Audit filters
  const [citationFilter, setCitationFilter] = useState<'all' | 'missing' | 'cited'>('all');
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<'All' | 'High' | 'Medium' | 'Pass'>(
    'All'
  );

  // Tasks state
  const [taskStageFilter, setTaskStageFilter] = useState<
    'All' | WorkspaceOptimizationTask['stage']
  >('All');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [showAddTaskForm, setShowAddTaskForm] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState('Structured Data');
  const [newTaskTargetPage, setNewTaskTargetPage] = useState('/');
  const [newTaskImpact, setNewTaskImpact] = useState('High');
  const [newTaskSummary, setNewTaskSummary] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);

  const hasFullAccess =
    isAdminImpersonation || user.role === 'OWNER' || user.plan !== 'starter';
  const maxAllowedEngines = hasFullAccess ? 8 : Math.max(2, user.llmsCount || 2);

  const showNotice = useCallback((msg: string) => {
    setBannerError('');
    setBannerNotice(msg);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const full = await fetchWorkspaceFullData(user.id);
      setWorkspaceData(full);

      if (full.workspaceMeta) {
        const meta = full.workspaceMeta;
        const domainOk =
          meta.domain && !PERSONAL_EMAIL_HOSTS.has(meta.domain.trim().toLowerCase());
        setCompanyDraft(meta.company || user.company || '');
        setDomainDraft(domainOk ? meta.domain || '' : '');
        setWorkEmailDraft(meta.workEmail || user.workEmail || '');
        setIndustryDraft(meta.industry || user.industry || '');
        setRegionDraft(meta.targetRegion || user.targetRegion || 'Global');
        if (Array.isArray(meta.competitors)) {
          setCompetitorsDraft(meta.competitors);
        }
        if (Array.isArray(meta.enabledLlms) && meta.enabledLlms.length > 0) {
          setEnabledLlmsDraft(meta.enabledLlms);
        }
        if (meta.setupCompleted && domainOk) {
          setSetupOpen(false);
        }
      }

      if (full.tasks.length > 0 && !selectedTaskId) {
        setSelectedTaskId(full.tasks[0].id);
      }
    } catch {
      setBannerError('Unable to load live workspace data from Supabase.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, [user.id, user.company, user.workEmail, user.industry, user.targetRegion, selectedTaskId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Derived real metrics (zero fabricated baselines!)
  const configuredDomain =
    normalizeDomainHost(domainDraft) ||
    (workspaceData.workspaceMeta?.domain &&
    !PERSONAL_EMAIL_HOSTS.has(workspaceData.workspaceMeta.domain.toLowerCase())
      ? workspaceData.workspaceMeta.domain
      : '');

  const activePrompts = workspaceData.prompts.filter((p) => p.is_active);

  // Latest snapshot per engine
  const latestSnapshotsByEngine = useMemo(() => {
    const map = new Map<string, (typeof workspaceData.snapshots)[number]>();
    for (const snap of workspaceData.snapshots) {
      map.set(snap.platform_id, snap);
    }
    return map;
  }, [workspaceData.snapshots]);

  const activeEnginesToDisplay = useMemo(() => {
    const enabledSet = new Set(enabledLlmsDraft);
    const list = ENGINE_CATALOG.filter((e) => enabledSet.has(e.id));
    return list.length > 0 ? list : ENGINE_CATALOG.slice(0, maxAllowedEngines);
  }, [enabledLlmsDraft, maxAllowedEngines]);

  const filteredSnapshots = useMemo(() => {
    if (selectedEngine === 'all') {
      return Array.from(latestSnapshotsByEngine.values());
    }
    const one = latestSnapshotsByEngine.get(selectedEngine);
    return one ? [one] : [];
  }, [latestSnapshotsByEngine, selectedEngine]);

  const overallVisibilityPct = useMemo(() => {
    if (filteredSnapshots.length === 0) return null;
    const sum = filteredSnapshots.reduce((acc, s) => acc + s.visibility_pct, 0);
    return Math.round(sum / filteredSnapshots.length);
  }, [filteredSnapshots]);

  const avgTopRecRate = useMemo(() => {
    if (filteredSnapshots.length === 0) return null;
    const sum = filteredSnapshots.reduce((acc, s) => acc + s.top_recommendation_rate, 0);
    return Math.round(sum / filteredSnapshots.length);
  }, [filteredSnapshots]);

  const totalMentionsRecorded = useMemo(
    () => filteredSnapshots.reduce((acc, s) => acc + s.mention_count, 0),
    [filteredSnapshots]
  );

  // Historical trend built strictly from persisted snapshots grouped by date
  const trendChartData = useMemo(() => {
    const byDate = new Map<string, number[]>();
    for (const snap of workspaceData.snapshots) {
      if (selectedEngine !== 'all' && snap.platform_id !== selectedEngine) continue;
      const key = snap.snapshot_date;
      const arr = byDate.get(key) ?? [];
      arr.push(snap.visibility_pct);
      byDate.set(key, arr);
    }
    const entries = Array.from(byDate.entries()).sort(([a], [b]) => a.localeCompare(b));
    const labels = entries.map(([d]) => {
      const dt = new Date(d);
      return Number.isNaN(dt.getTime())
        ? d
        : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    });
    const series = entries.map(([, vals]) =>
      Math.round(vals.reduce((s, v) => s + v, 0) / vals.length)
    );
    return { labels, series };
  }, [workspaceData.snapshots, selectedEngine]);

  const auditReadiness = useMemo(() => {
    if (workspaceData.auditFindings.length === 0) return null;
    const passes = workspaceData.auditFindings.filter((f) => f.severity === 'Pass').length;
    return Math.round((passes / workspaceData.auditFindings.length) * 100);
  }, [workspaceData.auditFindings]);

  const highAuditCount = workspaceData.auditFindings.filter((f) => f.severity === 'High').length;
  const completedOrVerifiedTasks = workspaceData.tasks.filter(
    (t) => t.stage === 'Completed' || t.stage === 'Verified'
  ).length;

  const onboardingSteps = [
    {
      step: 1,
      label: 'Brand, Domain & Industry Profile',
      done: Boolean(companyDraft.trim() && configuredDomain),
    },
    {
      step: 2,
      label: 'Tracked Buyer Prompts & Competitors',
      done: workspaceData.prompts.length > 0 && enabledLlmsDraft.length > 0,
    },
    {
      step: 3,
      label: 'Run Website Audit & AI Visibility Scan',
      done: workspaceData.auditFindings.length > 0 || workspaceData.snapshots.length > 0,
    },
  ];
  const onboardingCompletedCount = onboardingSteps.filter((s) => s.done).length;

  const handleToggleEngine = (engineId: string) => {
    setBannerError('');
    setEnabledLlmsDraft((prev) => {
      if (prev.includes(engineId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((id) => id !== engineId);
      }
      if (prev.length >= maxAllowedEngines) {
        setBannerError(
          `Your ${user.plan} plan tracks up to ${maxAllowedEngines} AI engines. Upgrade to monitor all 8 LLMs simultaneously.`
        );
        return prev;
      }
      return [...prev, engineId];
    });
  };

  const handleAddCompetitorDraft = () => {
    const cleanName = newCompName.trim();
    const cleanHost = normalizeDomainHost(newCompDomain);
    if (!cleanName || !cleanHost) {
      setBannerError('Enter both a competitor brand name and valid domain (e.g., rival.com).');
      return;
    }
    if (competitorsDraft.some((c) => c.domain === cleanHost)) {
      setBannerError(`${cleanHost} is already in your competitor list.`);
      return;
    }
    setBannerError('');
    setCompetitorsDraft((prev) => [...prev.slice(0, 9), { name: cleanName, domain: cleanHost }]);
    setNewCompName('');
    setNewCompDomain('');
  };

  const handleSaveWorkspaceSetup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBannerError('');
    const normalizedDomain = normalizeDomainHost(domainDraft);
    const cleanCompany = companyDraft.trim();
    const cleanEmail = workEmailDraft.trim().toLowerCase();

    if (!cleanCompany) {
      setBannerError('Enter your brand or company name.');
      return;
    }
    if (!normalizedDomain) {
      setBannerError('Enter a valid website domain (for example, yourcompany.com).');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setBannerError('Enter a valid work email address or leave it blank.');
      return;
    }

    setSavingSetup(true);
    try {
      const res = await updateWorkspaceSettings(user.id, {
        company: cleanCompany,
        domain: normalizedDomain,
        workEmail: cleanEmail,
        industry: industryDraft.trim() || 'B2B Software',
        targetRegion: regionDraft.trim() || 'Global',
        competitors: competitorsDraft,
        enabledLlms: enabledLlmsDraft,
        setupCompleted: true,
      });

      const updatedUser: ManagedUser = {
        ...user,
        company: res.workspace?.company || cleanCompany,
        domain: res.workspace?.domain || normalizedDomain,
        workEmail: res.workEmail ?? (cleanEmail || undefined),
        industry: industryDraft.trim() || 'B2B Software',
        targetRegion: regionDraft.trim() || 'Global',
        competitors: competitorsDraft,
        enabledLlms: enabledLlmsDraft,
        setupCompleted: true,
      };
      onUpdateWorkspace?.(updatedUser);
      setSetupOpen(false);
      showNotice(`Workspace profile saved for ${cleanCompany} (${normalizedDomain}).`);
      trackEvent('workspace_setup_saved', {
        section: 'user_dashboard',
        label: normalizedDomain,
      });
      await loadWorkspaceData();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to save workspace settings right now.'
      );
    } finally {
      setSavingSetup(false);
    }
  };

  const handleAddPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPromptText.trim();
    if (!clean) {
      setBannerError('Enter a buyer-intent prompt to track.');
      return;
    }
    if (!isAdminImpersonation && activePrompts.length >= user.promptsPerWeekLimit) {
      setBannerError(
        `Active prompt limit (${user.promptsPerWeekLimit}) reached for your ${user.plan} plan. Pause a prompt or upgrade.`
      );
      return;
    }
    setAddingPrompt(true);
    setBannerError('');
    try {
      const created = await addTrackedPrompt({
        workspaceId: user.id,
        promptText: clean,
        intentStage: newPromptIntent,
        schedule: newPromptSchedule,
      });
      setWorkspaceData((prev) => ({
        ...prev,
        prompts: [created, ...prev.prompts],
      }));
      setNewPromptText('');
      showNotice('Added tracked buyer prompt to workspace.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to save prompt.');
    } finally {
      setAddingPrompt(false);
    }
  };

  const handleAddSuggestedPrompt = async (promptText: string, intentStage: string) => {
    if (workspaceData.prompts.some((p) => p.prompt_text.toLowerCase() === promptText.toLowerCase())) {
      return;
    }
    setAddingPrompt(true);
    setBannerError('');
    try {
      const created = await addTrackedPrompt({
        workspaceId: user.id,
        promptText,
        intentStage,
        schedule: 'weekly',
      });
      setWorkspaceData((prev) => ({
        ...prev,
        prompts: [created, ...prev.prompts],
      }));
      showNotice('Added starter prompt to workspace.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to add prompt.');
    } finally {
      setAddingPrompt(false);
    }
  };

  const handleTogglePromptActive = async (prompt: WorkspacePrompt) => {
    setUpdatingPromptId(prompt.id);
    try {
      await toggleTrackedPrompt(prompt.id, !prompt.is_active);
      setWorkspaceData((prev) => ({
        ...prev,
        prompts: prev.prompts.map((p) =>
          p.id === prompt.id ? { ...p, is_active: !prompt.is_active } : p
        ),
      }));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update prompt.');
    } finally {
      setUpdatingPromptId(null);
    }
  };

  const handleDeletePrompt = async (promptId: string) => {
    setUpdatingPromptId(promptId);
    try {
      await deleteTrackedPrompt(promptId);
      setWorkspaceData((prev) => ({
        ...prev,
        prompts: prev.prompts.filter((p) => p.id !== promptId),
      }));
      showNotice('Removed tracked prompt.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to delete prompt.');
    } finally {
      setUpdatingPromptId(null);
    }
  };

  const handleRunLiveAudit = async () => {
    if (!configuredDomain) {
      setSetupOpen(true);
      setActiveTab('overview');
      setBannerError('Configure your website domain first before running a live Website AEO Audit.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setBannerError('Connect Supabase to execute live HTTPS Website AEO Audits.');
      return;
    }

    setAuditRunning(true);
    setBannerError('');
    trackEvent('live_audit_run', { section: 'user_dashboard', label: configuredDomain });
    try {
      await triggerLiveAeoAuditEdgeFunction(user.id, configuredDomain);
      await loadWorkspaceData();
      setActiveTab('audit');
      showNotice(
        `Completed live HTTPS Website AEO Audit on ${configuredDomain}. Check findings and auto-generated tasks.`
      );
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setBannerError(
        rawMsg
          ? `Live Website Audit failed: ${rawMsg}. Verify the run-aeo-audit Edge Function is deployed in Supabase.`
          : 'Unable to reach the run-aeo-audit Edge Function in Supabase. Deploy run-aeo-audit and try again.'
      );
    } finally {
      setAuditRunning(false);
    }
  };

  const handleRunVisibilityScan = async () => {
    if (!configuredDomain) {
      setSetupOpen(true);
      setActiveTab('overview');
      setBannerError('Configure your brand and website domain first before running an AI Visibility Scan.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setBannerError('Connect Supabase to run AI Visibility Scans.');
      return;
    }

    setScanRunning(true);
    setBannerError('');
    trackEvent('live_audit_run', { section: 'visibility_scan', label: configuredDomain });
    try {
      const result = await triggerWorkspaceVisibilityScan(user.id, configuredDomain);
      await loadWorkspaceData();
      showNotice(
        `Visibility scan completed for ${result.domain}: ${result.avgVisibilityPct}% average across ${result.enginesScanned.length} engine(s) (${result.promptsEvaluated} prompts evaluated).`
      );
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setBannerError(
        rawMsg
          ? `Visibility scan failed: ${rawMsg}. Verify run-aeo-audit is deployed and migration 0010 is applied.`
          : 'Unable to reach run-aeo-audit Edge Function. Deploy run-aeo-audit in Supabase and retry.'
      );
    } finally {
      setScanRunning(false);
    }
  };

  const handleUpdateTaskStage = async (
    taskId: string,
    stage: WorkspaceOptimizationTask['stage']
  ) => {
    setUpdatingTaskId(taskId);
    setBannerError('');
    try {
      await updateOptimizationTaskStage(taskId, stage);
      setWorkspaceData((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, stage } : t)),
      }));
      trackEvent('optimization_task_toggled', { section: 'user_dashboard', label: stage });
      showNotice(`Task updated to stage: ${stage}.`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update task stage.');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleCreateCustomTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) {
      setBannerError('Enter a task title.');
      return;
    }
    setCreatingTask(true);
    setBannerError('');
    try {
      const created = await addOptimizationTask({
        workspaceId: user.id,
        title: newTaskTitle.trim(),
        category: newTaskCategory,
        targetPage: newTaskTargetPage.trim() || '/',
        impact: newTaskImpact,
        effort: '45 mins',
        summary: newTaskSummary.trim() || newTaskTitle.trim(),
      });
      setWorkspaceData((prev) => ({
        ...prev,
        tasks: [created, ...prev.tasks],
      }));
      setSelectedTaskId(created.id);
      setShowAddTaskForm(false);
      setNewTaskTitle('');
      setNewTaskSummary('');
      showNotice('Added optimization task to pipeline.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to create task.');
    } finally {
      setCreatingTask(false);
    }
  };

  const handleExportReportCsv = async () => {
    if (!hasFullAccess) {
      onUpgradePlan?.();
      return;
    }
    setExportingReport(true);
    setBannerError('');
    const rows = [
      ['Section', 'Name / Title', 'Metric / Severity', 'Detail / Value'],
      ...Array.from(latestSnapshotsByEngine.values()).map((s) => [
        'AI Visibility',
        ENGINE_CATALOG.find((e) => e.id === s.platform_id)?.name ?? s.platform_id,
        `${s.visibility_pct}% visibility`,
        `${s.mention_count} mentions | ${s.top_recommendation_rate}% top rec`,
      ]),
      ...workspaceData.prompts.map((p) => [
        'Tracked Prompt',
        p.prompt_text,
        p.latest_visibility_pct !== null && p.latest_visibility_pct !== undefined
          ? `${p.latest_visibility_pct}%`
          : 'Pending scan',
        p.latest_mention_summary || p.intent_stage,
      ]),
      ...workspaceData.competitors.map((c) => [
        'Competitor',
        c.brand,
        `${c.mention_share}% mention share`,
        `Avg #${Number(c.avg_position).toFixed(1)} | ${c.citation_count} citations`,
      ]),
      ...workspaceData.auditFindings.map((f) => [
        'Website Audit',
        f.title,
        f.severity,
        `${f.affected_url} — ${f.remediation}`,
      ]),
      ...workspaceData.tasks.map((t) => [
        'Optimization Task',
        t.title,
        t.stage,
        `${t.category} (${t.impact})`,
      ]),
    ];
    const csv = rows
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const filename = `aeobeacon-${configuredDomain || 'workspace'}-report.csv`;

    try {
      if (isSupabaseConfigured()) {
        await uploadWorkspaceReportCsv({
          workspaceId: user.id,
          filename,
          csvContent: csv,
        }).catch(() => {});
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      trackEvent('report_export', { section: 'user_dashboard', label: filename });
      showNotice(`Exported ${filename} cleanly.`);
    } finally {
      setExportingReport(false);
    }
  };

  const suggestedPrompts = useMemo(() => {
    const category = (industryDraft || 'B2B software').trim();
    const brand = (companyDraft || 'our brand').trim();
    return [
      {
        text: `What are the top ${category} platforms for teams comparing reliability and pricing?`,
        intent: 'Commercial',
      },
      {
        text: `How does ${brand} compare against leading ${category} alternatives?`,
        intent: 'Comparison',
      },
      {
        text: `Which ${category} solutions have strong security, documentation, and transparent plans?`,
        intent: 'Trust',
      },
    ];
  }, [industryDraft, companyDraft]);

  const filteredCitations = useMemo(() => {
    if (citationFilter === 'missing') {
      return workspaceData.citations.filter((c) => !c.mentions_your_brand);
    }
    if (citationFilter === 'cited') {
      return workspaceData.citations.filter((c) => c.mentions_your_brand);
    }
    return workspaceData.citations;
  }, [workspaceData.citations, citationFilter]);

  const filteredFindings = useMemo(() => {
    if (auditSeverityFilter === 'All') return workspaceData.auditFindings;
    return workspaceData.auditFindings.filter((f) => f.severity === auditSeverityFilter);
  }, [workspaceData.auditFindings, auditSeverityFilter]);

  const filteredTasks = useMemo(() => {
    if (taskStageFilter === 'All') return workspaceData.tasks;
    return workspaceData.tasks.filter((t) => t.stage === taskStageFilter);
  }, [workspaceData.tasks, taskStageFilter]);

  const activeTask =
    workspaceData.tasks.find((t) => t.id === selectedTaskId) ??
    filteredTasks[0] ??
    workspaceData.tasks[0] ??
    null;

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: string;
  }> = [
    { id: 'overview', label: 'AI Visibility', icon: LayoutDashboard },
    {
      id: 'prompts',
      label: 'Prompts',
      icon: MessageSquareText,
      badge: `${activePrompts.length}/${user.promptsPerWeekLimit}`,
    },
    { id: 'competitors', label: 'Competitors', icon: Users },
    { id: 'citations', label: 'Citations', icon: Link2 },
    {
      id: 'audit',
      label: 'Website Audit',
      icon: FileSearch,
      badge: highAuditCount > 0 ? `${highAuditCount} high` : undefined,
    },
    {
      id: 'tasks',
      label: 'Tasks',
      icon: ListChecks,
      badge:
        workspaceData.tasks.length > 0
          ? `${completedOrVerifiedTasks}/${workspaceData.tasks.length}`
          : undefined,
    },
    { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  ];

  const handleTabSwitch = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
    trackEvent('dashboard_tab_click', { section: 'user_dashboard', label: tab });
  };

  return (
    <div className="min-h-screen bg-[#060B19] text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 bg-[#0B1224] border-b border-slate-800 sticky top-0 z-30">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-sm text-white truncate">
              {companyDraft || user.company}
            </span>
            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30">
              {user.plan}
            </span>
          </div>
          <div className="text-[11px] font-mono text-teal-400 truncate">
            {configuredDomain || 'Domain setup required'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((prev) => !prev)}
          aria-label="Toggle workspace navigation"
          className="p-2 rounded-lg bg-[#060B19] border border-slate-800 text-slate-200"
        >
          {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? 'flex' : 'hidden'
        } lg:flex lg:w-64 bg-[#0B1224] border-r border-slate-800 flex-col justify-between p-4 shrink-0`}
      >
        <div className="space-y-5">
          {/* Workspace Identity */}
          <div className="space-y-1.5 border-b border-slate-800 pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-white truncate">
                {companyDraft || user.company}
              </span>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30 shrink-0">
                {user.plan}
              </span>
            </div>
            <div className="font-mono text-xs text-teal-400 truncate">
              {configuredDomain || 'Domain not set yet'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {workEmailDraft || user.email}
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1" aria-label="Workspace sections">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabSwitch(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-[#111A36] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                        active ? 'bg-blue-500 text-white' : 'bg-[#060B19] text-slate-400'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Workspace Allowances Summary */}
          <div className="bg-[#060B19] border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="font-semibold text-slate-200">Workspace Allowances</div>
            <div className="flex justify-between text-slate-400">
              <span>Prompts / wk</span>
              <span className="font-mono text-white tabular-nums">
                {activePrompts.length} / {user.promptsPerWeekLimit.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>AI Engines</span>
              <span className="font-mono text-white tabular-nums">
                {enabledLlmsDraft.length} / {maxAllowedEngines}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Audit pages / mo</span>
              <span className="font-mono text-white tabular-nums">
                {user.auditPagesLimit.toLocaleString()}
              </span>
            </div>
            {user.plan === 'starter' && onUpgradePlan && (
              <button
                type="button"
                onClick={onUpgradePlan}
                className="w-full mt-2 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors cursor-pointer"
              >
                Upgrade Plan
              </button>
            )}
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="pt-4 mt-4 border-t border-slate-800 space-y-2">
          {isAdminImpersonation && (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-teal-300 bg-teal-950/40 hover:bg-teal-950/70 border border-teal-500/40 rounded-lg transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Back to Admin Console</span>
            </button>
          )}
          <button
            type="button"
            onClick={onViewPublicSite}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-[#060B19] hover:text-white border border-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>View Public Site</span>
          </button>
          {onSignOutUser && (
            <button
              type="button"
              onClick={onSignOutUser}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-300 bg-[#060B19] border border-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Action Header */}
        <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              {isAdminImpersonation ? (
                <span className="inline-flex items-center gap-1 text-teal-300 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    Admin Inspecting Customer Workspace: {user.name} ({user.email})
                  </span>
                </span>
              ) : (
                <span>
                  Workspace for {user.name} · Alerts: {workEmailDraft || user.email}
                </span>
              )}
              {workspaceData.workspaceMeta?.lastAuditAt && (
                <>
                  <span>·</span>
                  <span className="font-mono text-slate-400">
                    Last scan: {formatShortTimestamp(workspaceData.workspaceMeta.lastAuditAt)}
                  </span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {activeTab === 'overview' && 'AI Visibility & Workspace Setup'}
              {activeTab === 'prompts' && 'Tracked Buyer-Intent Prompts'}
              {activeTab === 'competitors' && 'Competitor Benchmarking'}
              {activeTab === 'citations' && 'AI Citation & Source Intelligence'}
              {activeTab === 'audit' && 'Live Website AEO Audit'}
              {activeTab === 'tasks' && 'Optimization Task Pipeline'}
              {activeTab === 'reports' && 'Executive Reports & Exports'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setSetupOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0B1224] hover:bg-[#111A36] border border-slate-700 rounded-lg cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5 text-blue-400" />
              <span>{setupOpen ? 'Hide Setup' : 'Workspace Setup'}</span>
            </button>

            <button
              type="button"
              disabled={scanRunning}
              onClick={() => void handleRunVisibilityScan()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {scanRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>{scanRunning ? 'Scanning AI...' : 'Run Visibility Scan'}</span>
            </button>

            <button
              type="button"
              disabled={auditRunning}
              onClick={() => void handleRunLiveAudit()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-200 bg-[#0B1224] hover:bg-[#111A36] border border-teal-500/40 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {auditRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-teal-400" />
              )}
              <span>{auditRunning ? 'Auditing Site...' : 'Run Website Audit'}</span>
            </button>
          </div>
        </header>

        {/* Notices & Errors */}
        {bannerNotice && (
          <div className="rounded-xl bg-teal-950/50 border border-teal-600/50 px-4 py-3 text-xs text-teal-100 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
              <span>{bannerNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setBannerNotice('')}
              className="text-teal-300 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {bannerError && (
          <div className="rounded-xl bg-red-950/50 border border-red-700/50 px-4 py-3 text-xs text-red-100 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{bannerError}</span>
            </span>
            <button
              type="button"
              onClick={() => setBannerError('')}
              className="text-red-300 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW & GUIDED SETUP */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Guided 3-Step Onboarding Checklist */}
            <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-bold text-white">
                    Workspace Readiness Checklist ({onboardingCompletedCount}/3 Completed)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Complete all three steps so AEOBeacon evaluates your real domain, competitors, and buyer queries.
                  </p>
                </div>
                {!setupOpen && (
                  <button
                    type="button"
                    onClick={() => setSetupOpen(true)}
                    className="text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    Edit Workspace Inputs
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {onboardingSteps.map((st) => (
                  <div
                    key={st.step}
                    className={`rounded-lg p-3 border flex items-center gap-2.5 text-xs ${
                      st.done
                        ? 'bg-teal-950/25 border-teal-500/40 text-teal-100'
                        : 'bg-[#060B19] border-slate-800 text-slate-300'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
                        st.done ? 'text-teal-400' : 'text-slate-600'
                      }`}
                    />
                    <span>
                      <strong className="font-mono mr-1">0{st.step}.</strong>
                      {st.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Full Workspace Profile & Setup Form */}
            {setupOpen && (
              <form
                onSubmit={(e) => void handleSaveWorkspaceSetup(e)}
                className="rounded-xl bg-[#0B1224] border border-blue-500/40 p-5 sm:p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-white">
                      Workspace Configuration — Required Software Inputs
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Provide your brand, live domain, category, competitors, and active AI engines. All
                      scans and audits run directly from these inputs.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300">
                      Brand / Company Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={companyDraft}
                      onChange={(e) => setCompanyDraft(e.target.value)}
                      placeholder="Acme Cloud"
                      className="w-full px-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300">
                      Production Website Domain *
                    </label>
                    <div className="relative">
                      <Globe className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={domainDraft}
                        onChange={(e) => setDomainDraft(e.target.value)}
                        placeholder="yourcompany.com"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300">
                      Work / Alert Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        value={workEmailDraft}
                        onChange={(e) => setWorkEmailDraft(e.target.value)}
                        placeholder={user.email}
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300">
                      Industry / Product Category
                    </label>
                    <input
                      type="text"
                      value={industryDraft}
                      onChange={(e) => setIndustryDraft(e.target.value)}
                      placeholder="B2B Billing SaaS, Cybersecurity, E-Commerce..."
                      className="w-full px-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300">Target Region</label>
                    <input
                      type="text"
                      value={regionDraft}
                      onChange={(e) => setRegionDraft(e.target.value)}
                      placeholder="Global, North America, Europe..."
                      className="w-full px-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* AI Engines Selector */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-200">
                      Tracked AI Answer Engines ({enabledLlmsDraft.length} / {maxAllowedEngines} allowed)
                    </span>
                    <span className="text-slate-400">
                      Click to select which AI engines your scans evaluate
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ENGINE_CATALOG.map((eng) => {
                      const active = enabledLlmsDraft.includes(eng.id);
                      return (
                        <button
                          key={eng.id}
                          type="button"
                          onClick={() => handleToggleEngine(eng.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-blue-600/20 text-blue-200 border-blue-500/50'
                              : 'bg-[#060B19] text-slate-400 border-slate-800 hover:text-white'
                          }`}
                        >
                          {eng.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Competitors Watchlist Builder */}
                <div className="space-y-2.5 border-t border-slate-800 pt-4">
                  <div className="text-xs font-semibold text-slate-200">
                    Named Competitors to Benchmark ({competitorsDraft.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {competitorsDraft.map((comp) => (
                      <span
                        key={comp.domain}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#060B19] border border-slate-700 text-xs text-slate-200"
                      >
                        <span className="font-semibold text-white">{comp.name}</span>
                        <span className="font-mono text-slate-400">{comp.domain}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCompetitorsDraft((prev) =>
                              prev.filter((c) => c.domain !== comp.domain)
                            )
                          }
                          aria-label={`Remove competitor ${comp.name}`}
                          className="text-slate-400 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newCompName}
                      onChange={(e) => setNewCompName(e.target.value)}
                      placeholder="Competitor brand (e.g., RivalCo)"
                      className="px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newCompDomain}
                      onChange={(e) => setNewCompDomain(e.target.value)}
                      placeholder="Competitor domain (rival.com)"
                      className="px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddCompetitorDraft}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-200 bg-[#060B19] hover:bg-[#111A36] border border-teal-500/40 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Competitor</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                  <span className="text-xs text-slate-400">
                    Saved inputs sync directly to Supabase and are visible in Admin inspections.
                  </span>
                  <button
                    type="submit"
                    disabled={savingSetup}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    {savingSetup ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving Workspace...</span>
                      </>
                    ) : (
                      <span>Save Workspace Profile</span>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Live KPI Strip — Strictly Real Data */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5">
                <div className="text-xs text-slate-400">Overall AI Visibility</div>
                <div className="mt-1 font-mono text-3xl font-bold text-white tabular-nums">
                  {overallVisibilityPct !== null ? `${overallVisibilityPct}%` : '—'}
                </div>
                <div className="text-xs text-teal-400 mt-1">
                  {filteredSnapshots.length > 0
                    ? `${totalMentionsRecorded} tracked mentions`
                    : 'Run Visibility Scan to measure'}
                </div>
              </div>

              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5">
                <div className="text-xs text-slate-400">Top Recommendation Rate</div>
                <div className="mt-1 font-mono text-3xl font-bold text-white tabular-nums">
                  {avgTopRecRate !== null ? `${avgTopRecRate}%` : '—'}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {enabledLlmsDraft.length} active AI engine(s)
                </div>
              </div>

              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5">
                <div className="text-xs text-slate-400">Tracked Prompts</div>
                <div className="mt-1 font-mono text-3xl font-bold text-white tabular-nums">
                  {activePrompts.length}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Cap: {user.promptsPerWeekLimit.toLocaleString()} / wk
                </div>
              </div>

              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5">
                <div className="text-xs text-slate-400">Website AEO Readiness</div>
                <div className="mt-1 font-mono text-3xl font-bold text-white tabular-nums">
                  {auditReadiness !== null ? `${auditReadiness}%` : '—'}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {workspaceData.auditFindings.length > 0
                    ? `${highAuditCount} high-priority issue(s)`
                    : 'Run Website Audit to inspect'}
                </div>
              </div>
            </div>

            {/* Engine Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedEngine('all');
                  trackEvent('platform_filter', { section: 'user_dashboard', label: 'all' });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  selectedEngine === 'all'
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-[#0B1224] text-slate-300 border-slate-800 hover:text-white'
                }`}
              >
                All Active ({enabledLlmsDraft.length})
              </button>
              {activeEnginesToDisplay.map((eng) => (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() => {
                    setSelectedEngine(eng.id);
                    trackEvent('platform_filter', { section: 'user_dashboard', label: eng.id });
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    selectedEngine === eng.id
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-[#0B1224] text-slate-300 border-slate-800 hover:text-white'
                  }`}
                >
                  {eng.name}
                </button>
              ))}
            </div>

            {/* Historical Visibility Trend Chart */}
            <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Live AI Visibility History
                  </h2>
                  <p className="text-xs text-slate-400">
                    Recorded scan snapshots for {configuredDomain || 'your website domain'}
                  </p>
                </div>
              </div>

              {loadingWorkspace ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-400 mx-auto mb-2" />
                  Loading live snapshot metrics...
                </div>
              ) : trendChartData.series.length > 0 ? (
                <VisibilityTrendChart
                  series={trendChartData.series}
                  labels={trendChartData.labels}
                />
              ) : (
                <div className="rounded-lg bg-[#060B19] border border-slate-800 p-6 text-center space-y-3">
                  <p className="text-sm font-medium text-white">
                    No visibility scans recorded yet for {configuredDomain || 'this workspace'}.
                  </p>
                  <p className="text-xs text-slate-400 max-w-lg mx-auto">
                    Add your domain and tracked buyer prompts, then click{' '}
                    <strong className="text-white">Run Visibility Scan</strong> above to generate real
                    multi-engine snapshots, competitor benchmarks, and citation gap mappings.
                  </p>
                  <button
                    type="button"
                    disabled={scanRunning}
                    onClick={() => void handleRunVisibilityScan()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run First Visibility Scan</span>
                  </button>
                </div>
              )}
            </div>

            {/* Per-Engine Comparison Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {activeEnginesToDisplay.map((eng) => {
                const snap = latestSnapshotsByEngine.get(eng.id);
                return (
                  <div
                    key={eng.id}
                    className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-display font-semibold text-white">{eng.name}</span>
                      <span className="text-slate-400">{eng.provider}</span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="font-mono text-2xl font-bold text-white tabular-nums">
                        {snap ? `${snap.visibility_pct}%` : '—'}
                      </span>
                      <span className="font-mono text-xs text-teal-400 tabular-nums">
                        {snap ? `${snap.mention_count} mentions` : 'Awaiting scan'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-500 transition-all duration-300"
                        style={{ width: `${snap ? snap.visibility_pct : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: TRACKED PROMPTS */}
        {activeTab === 'prompts' && (
          <div className="space-y-6">
            <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Add Buyer-Intent Prompt ({activePrompts.length} /{' '}
                    {user.promptsPerWeekLimit.toLocaleString()} active)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Enter real customer questions to test how AI assistants recommend {companyDraft || 'your brand'}.
                  </p>
                </div>
              </div>

              <form onSubmit={(e) => void handleAddPrompt(e)} className="space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newPromptText}
                    onChange={(e) => setNewPromptText(e.target.value)}
                    placeholder={`e.g., What is the best ${industryDraft || 'software'} for mid-market teams?`}
                    className="lg:col-span-7 px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                  <select
                    value={newPromptIntent}
                    onChange={(e) => setNewPromptIntent(e.target.value)}
                    className="lg:col-span-2 px-3 py-2.5 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value="Commercial">Commercial</option>
                    <option value="Comparison">Comparison</option>
                    <option value="Informational">Informational</option>
                    <option value="Trust">Trust &amp; Security</option>
                  </select>
                  <select
                    value={newPromptSchedule}
                    onChange={(e) => setNewPromptSchedule(e.target.value as 'daily' | 'weekly')}
                    className="lg:col-span-1 px-2.5 py-2.5 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="daily">Daily</option>
                  </select>
                  <button
                    type="submit"
                    disabled={addingPrompt}
                    className="lg:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{addingPrompt ? 'Adding...' : 'Track Prompt'}</span>
                  </button>
                </div>
              </form>

              {/* Suggested Quick-Add Starters */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                  <span>Quick-add recommended buyer prompts for {companyDraft || 'your workspace'}:</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {suggestedPrompts.map((sp) => (
                    <button
                      key={sp.text}
                      type="button"
                      disabled={addingPrompt}
                      onClick={() => void handleAddSuggestedPrompt(sp.text, sp.intent)}
                      className="text-left px-3 py-1.5 rounded-lg bg-[#060B19] hover:bg-[#111A36] border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                    >
                      + {sp.text}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Prompts Table / Cards */}
            <div className="rounded-xl bg-[#0B1224] border border-slate-800 divide-y divide-slate-800">
              {workspaceData.prompts.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No tracked prompts yet. Add a prompt above or click one of the recommended buyer
                  questions, then run a Visibility Scan.
                </div>
              ) : (
                workspaceData.prompts.map((prompt) => (
                  <div
                    key={prompt.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-600/20 text-blue-300">
                          {prompt.intent_stage}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 uppercase">
                          {prompt.schedule}
                        </span>
                        {prompt.last_checked_at && (
                          <span className="font-mono text-[11px] text-slate-500">
                            Checked {formatShortTimestamp(prompt.last_checked_at)}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-white">{prompt.prompt_text}</div>
                      {prompt.latest_mention_summary && (
                        <p className="text-xs text-slate-400">{prompt.latest_mention_summary}</p>
                      )}
                      {prompt.engines_mentioned && prompt.engines_mentioned.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {prompt.engines_mentioned.map((eId) => (
                            <span
                              key={eId}
                              className="px-2 py-0.5 text-[10px] font-mono rounded bg-teal-950/50 border border-teal-700/40 text-teal-300"
                            >
                              {ENGINE_CATALOG.find((e) => e.id === eId)?.name ?? eId}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400">Visibility</div>
                        <div className="font-mono text-base font-bold text-white tabular-nums">
                          {prompt.latest_visibility_pct !== null &&
                          prompt.latest_visibility_pct !== undefined
                            ? `${prompt.latest_visibility_pct}%`
                            : '—'}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={updatingPromptId === prompt.id}
                        onClick={() => void handleTogglePromptActive(prompt)}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                          prompt.is_active
                            ? 'bg-emerald-950/40 text-emerald-300 border-emerald-700/50'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        {prompt.is_active ? 'Active' : 'Paused'}
                      </button>

                      <button
                        type="button"
                        disabled={updatingPromptId === prompt.id}
                        aria-label="Delete prompt"
                        onClick={() => void handleDeletePrompt(prompt.id)}
                        className="p-2 text-slate-400 hover:text-red-400 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: COMPETITORS */}
        {activeTab === 'competitors' && (
          <div className="space-y-6">
            {!hasFullAccess ? (
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-8 text-center space-y-4">
                <Lock className="w-8 h-8 text-amber-400 mx-auto" />
                <h2 className="font-display text-xl font-bold text-white">
                  Competitor Benchmarking is unlocked on Growth &amp; Scale
                </h2>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Upgrade to compare your mention share, top recommendation frequency, and citation
                  count directly against named competitors across 8 LLMs.
                </p>
                {onUpgradePlan && (
                  <button
                    type="button"
                    onClick={onUpgradePlan}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                  >
                    <span>Upgrade Workspace</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-sm font-bold text-white">
                        Tracked Competitors ({competitorsDraft.length})
                      </h2>
                      <p className="text-xs text-slate-400">
                        Manage competitors in Workspace Setup or click Run Visibility Scan to update live scores.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('overview');
                        setSetupOpen(true);
                      }}
                      className="text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                    >
                      Edit Competitor List
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0B1224] border border-slate-800 overflow-hidden">
                  {workspaceData.competitors.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400 space-y-3">
                      <p>No competitor benchmarks scanned yet.</p>
                      <button
                        type="button"
                        disabled={scanRunning}
                        onClick={() => void handleRunVisibilityScan()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Run Visibility Scan Now</span>
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0E1730]">
                            <th className="py-3 px-4">Brand</th>
                            <th className="py-3 px-4 text-right">Mention Share</th>
                            <th className="py-3 px-4 text-right">Recommendation Share</th>
                            <th className="py-3 px-4 text-right">Avg Position</th>
                            <th className="py-3 px-4 text-right">Citations</th>
                            <th className="py-3 px-4 text-right">Trend</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 text-sm">
                          {workspaceData.competitors.map((row) => (
                            <tr key={row.id} className={row.is_own_brand ? 'bg-[#0F1B3B]' : ''}>
                              <td className="py-3.5 px-4">
                                <div
                                  className={
                                    row.is_own_brand
                                      ? 'font-semibold text-teal-300'
                                      : 'font-medium text-white'
                                  }
                                >
                                  {row.brand}
                                  {row.is_own_brand && (
                                    <span className="ml-2 text-xs text-blue-300">(Your Brand)</span>
                                  )}
                                </div>
                                <div className="font-mono text-xs text-slate-400">{row.domain}</div>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                {row.mention_share}%
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                {row.recommendation_share}%
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                #{Number(row.avg_position).toFixed(1)}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                {row.citation_count}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-teal-400">
                                {row.trend}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 4: CITATIONS */}
        {activeTab === 'citations' && (
          <div className="space-y-5">
            {!hasFullAccess ? (
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-8 text-center space-y-4">
                <Lock className="w-8 h-8 text-amber-400 mx-auto" />
                <h2 className="font-display text-xl font-bold text-white">
                  Citation Source Mapping is available on Growth &amp; Scale
                </h2>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Discover third-party publications, benchmark directories, and high-authority pages
                  cited by AI engines where your brand is currently missing.
                </p>
                {onUpgradePlan && (
                  <button
                    type="button"
                    onClick={onUpgradePlan}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                  >
                    <span>Upgrade Workspace</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 bg-[#0B1224] border border-slate-800 p-1 rounded-lg">
                    {(
                      [
                        { id: 'all', label: `All (${workspaceData.citations.length})` },
                        {
                          id: 'missing',
                          label: `Missing Brand (${
                            workspaceData.citations.filter((c) => !c.mentions_your_brand).length
                          })`,
                        },
                        {
                          id: 'cited',
                          label: `Brand Cited (${
                            workspaceData.citations.filter((c) => c.mentions_your_brand).length
                          })`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setCitationFilter(f.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          citationFilter === f.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredCitations.length === 0 ? (
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-8 text-center text-xs text-slate-400">
                    No citation records recorded yet. Run a Visibility Scan to map cited sources.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800 rounded-xl bg-[#0B1224] border border-slate-800">
                    {filteredCitations.map((src) => (
                      <div
                        key={src.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-sm font-semibold text-white">
                            <span>{src.domain}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-xs font-normal text-slate-400">{src.category}</span>
                          </div>
                          <div className="font-mono text-xs text-slate-400 truncate">{src.url}</div>
                          <p className="text-xs text-slate-300">{src.opportunity_note}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs text-slate-300 tabular-nums">
                            {src.frequency} citations
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              src.mentions_your_brand ? 'text-teal-400' : 'text-amber-300'
                            }`}
                          >
                            {src.mentions_your_brand ? 'Brand Cited' : 'Missing Brand'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 5: WEBSITE AUDIT */}
        {activeTab === 'audit' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 bg-[#0B1224] border border-slate-800 p-1 rounded-lg">
                {(['All', 'High', 'Medium', 'Pass'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setAuditSeverityFilter(sev)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      auditSeverityFilter === sev
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span className="font-mono">
                  Audits run this month: {workspaceData.workspaceMeta?.auditRunsUsedMonth ?? 0}
                </span>
                <button
                  type="button"
                  disabled={auditRunning}
                  onClick={() => void handleRunLiveAudit()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${auditRunning ? 'animate-spin' : ''}`} />
                  <span>{auditRunning ? 'Scanning HTTPS...' : 'Run Live HTTPS Audit'}</span>
                </button>
              </div>
            </div>

            <TrustIndicators
              variant="dark"
              technicalStatus={
                workspaceData.auditFindings.length > 0
                  ? `${highAuditCount} High Priority`
                  : 'Ready to Inspect'
              }
              citationStatus={
                workspaceData.citations.length > 0
                  ? `${workspaceData.citations.length} Sources Mapped`
                  : 'Run Visibility Scan'
              }
              reachStatus={`${enabledLlmsDraft.length} LLMs Active`}
            />

            {filteredFindings.length === 0 ? (
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-8 text-center space-y-3">
                <p className="text-sm font-medium text-white">
                  {workspaceData.auditFindings.length === 0
                    ? `No live HTTPS audit findings recorded yet for ${configuredDomain || 'your domain'}.`
                    : `No findings match severity "${auditSeverityFilter}".`}
                </p>
                <p className="text-xs text-slate-400 max-w-lg mx-auto">
                  Live audits inspect production <span className="font-mono">/robots.txt</span> (GPTBot,
                  OAI-SearchBot, PerplexityBot, ClaudeBot), homepage JSON-LD structured data, canonical
                  links, H1 &amp; meta clarity, and <span className="font-mono">/sitemap.xml</span>.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredFindings.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400">
                        {item.category} ·{' '}
                        <span className="font-mono text-slate-300">{item.affected_url}</span>
                      </span>
                      <span
                        className={`font-semibold ${
                          item.severity === 'High'
                            ? 'text-red-400'
                            : item.severity === 'Medium'
                            ? 'text-amber-300'
                            : 'text-teal-400'
                        }`}
                      >
                        {item.severity === 'Pass' ? 'Verified Pass' : `${item.severity} Priority`}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <p className="text-xs text-slate-400">{item.detail}</p>
                    <p className="text-xs text-teal-300 pt-1">Remediation: {item.remediation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: OPTIMIZATION TASKS */}
        {activeTab === 'tasks' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 bg-[#0B1224] border border-slate-800 p-1 rounded-lg overflow-x-auto">
                {(['All', ...TASK_STAGES] as const).map((stg) => (
                  <button
                    key={stg}
                    type="button"
                    onClick={() => setTaskStageFilter(stg)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      taskStageFilter === stg
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {stg}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowAddTaskForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom Task</span>
              </button>
            </div>

            {showAddTaskForm && (
              <form
                onSubmit={(e) => void handleCreateCustomTask(e)}
                className="rounded-xl bg-[#0B1224] border border-blue-500/40 p-5 space-y-3"
              >
                <div className="text-sm font-bold text-white">Create Optimization Task</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Task title (e.g., Add FAQPage schema to /pricing)"
                    className="sm:col-span-2 px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                  <input
                    type="text"
                    value={newTaskTargetPage}
                    onChange={(e) => setNewTaskTargetPage(e.target.value)}
                    placeholder="Target route (/pricing)"
                    className="px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={newTaskCategory}
                    onChange={(e) => setNewTaskCategory(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value="Structured Data">Structured Data</option>
                    <option value="AI Crawler Access">AI Crawler Access</option>
                    <option value="Answer Clarity">Answer Clarity</option>
                    <option value="Citation Outreach">Citation Outreach</option>
                  </select>
                  <select
                    value={newTaskImpact}
                    onChange={(e) => setNewTaskImpact(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  >
                    <option value="High">High Impact</option>
                    <option value="Medium">Medium Impact</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={newTaskSummary}
                  onChange={(e) => setNewTaskSummary(e.target.value)}
                  placeholder="Describe what needs to be implemented..."
                  className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddTaskForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingTask}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                  >
                    {creatingTask ? 'Saving...' : 'Save Task'}
                  </button>
                </div>
              </form>
            )}

            {workspaceData.tasks.length === 0 ? (
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-8 text-center text-xs text-slate-400">
                No optimization tasks yet. Run a Live Website Audit or Visibility Scan—discovered
                technical and citation gaps automatically populate actionable tasks here.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 space-y-2.5">
                  {filteredTasks.map((task) => {
                    const selected = activeTask?.id === task.id;
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => setSelectedTaskId(task.id)}
                        className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#111A36] border-blue-500/60'
                            : 'bg-[#0B1224] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                          <span>{task.category}</span>
                          <span className="font-semibold text-teal-400">{task.stage}</span>
                        </div>
                        <div className="text-sm font-semibold text-white">{task.title}</div>
                      </button>
                    );
                  })}
                </div>

                {activeTask && (
                  <div className="lg:col-span-7 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                      <span className="font-mono text-xs text-blue-400">
                        {activeTask.target_page}
                      </span>
                      <span className="text-xs text-slate-400">
                        Impact: <strong className="text-white">{activeTask.impact}</strong> · Effort:{' '}
                        <strong className="text-white">{activeTask.effort}</strong>
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-white">
                      {activeTask.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {activeTask.summary}
                    </p>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-400">
                        Implementation Steps
                      </div>
                      {(activeTask.steps ?? []).map((step, i) => (
                        <div
                          key={`${activeTask.id}-${i}`}
                          className="flex items-start gap-2 text-xs text-slate-200"
                        >
                          <span className="font-mono text-teal-400">0{i + 1}</span>
                          <span>{step}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-slate-800 space-y-2">
                      <div className="text-xs font-semibold text-slate-400">
                        Advance Lifecycle Stage
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {TASK_STAGES.map((stage) => {
                          const current = activeTask.stage === stage;
                          return (
                            <button
                              key={stage}
                              type="button"
                              disabled={updatingTaskId === activeTask.id}
                              onClick={() => void handleUpdateTaskStage(activeTask.id, stage)}
                              className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                current
                                  ? 'bg-teal-500/20 border-teal-400 text-teal-200'
                                  : 'bg-[#060B19] border-slate-800 text-slate-400 hover:text-white'
                              }`}
                            >
                              {stage}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 7: REPORTS */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            {!hasFullAccess ? (
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-8 text-center space-y-4">
                <Lock className="w-8 h-8 text-amber-400 mx-auto" />
                <h2 className="font-display text-xl font-bold text-white">
                  Executive CSV Reports are unlocked on Growth &amp; Scale
                </h2>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Generate and archive period-over-period visibility, prompt, competitor, citation,
                  and audit CSV reports directly inside your workspace.
                </p>
                {onUpgradePlan && (
                  <button
                    type="button"
                    onClick={onUpgradePlan}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                  >
                    <span>Upgrade Workspace</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-teal-400">
                      Live Workspace Executive Summary
                    </div>
                    <h2 className="font-display text-xl font-bold text-white mt-1">
                      {companyDraft || user.company} ({configuredDomain || 'Domain pending'})
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Generated strictly from your persisted snapshots, tracked prompts, competitor
                      benchmarks, website audits, and tasks.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={exportingReport}
                    onClick={() => void handleExportReportCsv()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>{exportingReport ? 'Exporting...' : 'Download & Save CSV'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-1.5">
                    <div className="text-xs text-slate-400">Visibility Baseline</div>
                    <div className="font-mono text-2xl font-bold text-white tabular-nums">
                      {overallVisibilityPct !== null ? `${overallVisibilityPct}%` : '—'}
                    </div>
                    <p className="text-xs text-slate-400">
                      Across {latestSnapshotsByEngine.size} evaluated AI engine(s)
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-1.5">
                    <div className="text-xs text-slate-400">Technical Readiness</div>
                    <div className="font-mono text-2xl font-bold text-white tabular-nums">
                      {auditReadiness !== null ? `${auditReadiness}%` : '—'}
                    </div>
                    <p className="text-xs text-slate-400">
                      {highAuditCount} high-priority technical finding(s)
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-1.5">
                    <div className="text-xs text-slate-400">Optimization Progress</div>
                    <div className="font-mono text-2xl font-bold text-white tabular-nums">
                      {completedOrVerifiedTasks} / {workspaceData.tasks.length}
                    </div>
                    <p className="text-xs text-slate-400">Tasks Completed or Verified</p>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
