import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Link2,
  FileSearch,
  ListChecks,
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
} from 'lucide-react';
import {
  AUDIT_FINDINGS,
  CITATION_SOURCES,
  COMPETITOR_ROWS,
  OPTIMIZATION_TASKS,
  PLATFORM_METRICS,
  VISIBILITY_TREND_SERIES,
  type AIPlatformId,
  type ManagedUser,
} from '../types/admin';
import { trackEvent } from '../lib/analytics';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import {
  triggerLiveAeoAuditEdgeFunction,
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

type WorkspaceTab = 'overview' | 'competitors' | 'citations' | 'audit' | 'tasks';

const ALL_PLATFORM_IDS: Array<Exclude<AIPlatformId, 'all'>> = [
  'chatgpt',
  'perplexity',
  'claude',
  'gemini',
  'ai_overviews',
  'copilot',
  'grok',
  'deepseek',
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
    return new URL(withProto).hostname.toLowerCase();
  } catch {
    return '';
  }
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
  const [selectedPlatform, setSelectedPlatform] = useState<AIPlatformId>('all');
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>(['opt-1']);
  const [exportNotice, setExportNotice] = useState('');
  const [liveAuditRunning, setLiveAuditRunning] = useState(false);

  const needsDomainPrompt =
    !user.domain || PERSONAL_EMAIL_HOSTS.has(user.domain.trim().toLowerCase());
  const [settingsOpen, setSettingsOpen] = useState(needsDomainPrompt);
  const [domainDraft, setDomainDraft] = useState(needsDomainPrompt ? '' : user.domain);
  const [workEmailDraft, setWorkEmailDraft] = useState(user.workEmail ?? '');
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [liveFindings, setLiveFindings] = useState<
    Array<{
      category: string;
      severity: 'High' | 'Medium' | 'Pass';
      title: string;
      affected_url: string;
      remediation: string;
    }>
  >([]);

  useEffect(() => {
    const isFallbackHost =
      !user.domain || PERSONAL_EMAIL_HOSTS.has(user.domain.trim().toLowerCase());
    setDomainDraft(isFallbackHost ? '' : user.domain);
    setWorkEmailDraft(user.workEmail ?? '');
    if (isFallbackHost) {
      setSettingsOpen(true);
    }
  }, [user.id, user.domain, user.workEmail]);

  const effectiveWorkEmail = user.workEmail?.trim() || user.email;

  const isSuspended = user.status === 'suspended';
  const isStarter = user.plan === 'starter';
  const enabledPlatforms = ALL_PLATFORM_IDS.slice(0, Math.max(1, Math.min(8, user.llmsCount)));
  const competitorLocked = isStarter;
  const citationsLocked = isStarter;
  const exportsLocked = isStarter || isSuspended;

  const series = VISIBILITY_TREND_SERIES[selectedPlatform] ?? VISIBILITY_TREND_SERIES.all;
  const latestVis = series[series.length - 1];
  const competitors = COMPETITOR_ROWS[selectedPlatform] ?? COMPETITOR_ROWS.all;

  const handleExportSummary = async () => {
    if (exportsLocked) return;
    const csvRows = [
      ['Domain', 'Plan', 'Visibility %', 'Prompts/Wk', 'LLMs Tracked'],
      [
        user.domain,
        user.plan,
        String(latestVis),
        String(user.promptsPerWeekLimit),
        String(user.llmsCount),
      ],
    ];
    const csvContent = csvRows.map((r) => r.join(',')).join('\n');
    const filename = `${user.domain}-visibility-report.csv`;

    // Browser download
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    let storageSynced = false;
    if (isSupabaseConfigured() && !isAdminImpersonation) {
      try {
        await uploadWorkspaceReportCsv({
          workspaceId: user.id,
          filename,
          csvContent,
        });
        storageSynced = true;
      } catch {
        // Non-blocking fallback
      }
    }

    if (!isAdminImpersonation) {
      trackEvent('report_export', { section: 'workspace_header', label: user.domain });
    }
    setExportNotice(
      storageSynced
        ? `Exported ${filename} and archived copy to your private Supabase Storage bucket.`
        : `Downloaded ${filename} (${user.plan} workspace).`
    );
    window.setTimeout(() => setExportNotice(''), 4000);
  };

  const handleRunLiveAudit = async () => {
    if (isSuspended) {
      setExportNotice('Workspace is currently suspended. Contact the platform administrator.');
      return;
    }
    if (!isSupabaseConfigured() || isAdminImpersonation) {
      setExportNotice(
        `Sample crawl preview refreshed for ${user.domain}. Connect Supabase to inspect live HTTPS HTML/robots.txt checks.`
      );
      window.setTimeout(() => setExportNotice(''), 4000);
      return;
    }
    trackEvent('live_audit_run', { section: 'website_audit', label: user.domain });
    setLiveAuditRunning(true);
    try {
      const res = (await triggerLiveAeoAuditEdgeFunction(user.id, user.domain)) as {
        findings?: Array<{
          category: string;
          severity: 'High' | 'Medium' | 'Pass';
          title: string;
          affected_url: string;
          remediation: string;
        }>;
      };
      if (Array.isArray(res?.findings)) {
        setLiveFindings(res.findings);
        setExportNotice(`Completed live HTTPS AEO scan on ${user.domain}.`);
      }
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Unable to complete live audit scan.');
    } finally {
      setLiveAuditRunning(false);
    }
  };

  const handleSaveWorkspaceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    if (isSuspended) {
      setSettingsError('Workspace is currently suspended. Contact the platform administrator.');
      return;
    }

    const normalizedHost = normalizeDomainHost(domainDraft);
    if (!normalizedHost || !normalizedHost.includes('.') || normalizedHost.length < 4) {
      setSettingsError('Please enter a valid website domain (for example, yourcompany.com).');
      return;
    }

    const cleanedWorkEmail = workEmailDraft.trim().toLowerCase();
    if (cleanedWorkEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedWorkEmail)) {
      setSettingsError('Please enter a valid work email address, or leave blank to use your login email.');
      return;
    }

    setSettingsSaving(true);
    try {
      if (isSupabaseConfigured() && !isAdminImpersonation) {
        await updateWorkspaceSettings(user.id, {
          domain: normalizedHost,
          workEmail: cleanedWorkEmail,
        });
        trackEvent('workspace_setup_saved', {
          section: 'workspace_setup',
          label: normalizedHost,
        });
      }
      onUpdateWorkspace?.({
        ...user,
        domain: normalizedHost,
        workEmail: cleanedWorkEmail || undefined,
      });
      setSettingsOpen(false);
      setExportNotice(
        `Saved workspace domain (${normalizedHost}) · Work email: ${cleanedWorkEmail || user.email}`
      );
      window.setTimeout(() => setExportNotice(''), 4500);
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'Unable to save workspace settings right now.'
      );
    } finally {
      setSettingsSaving(false);
    }
  };

  const toggleTaskComplete = (taskId: string) => {
    if (!isAdminImpersonation) {
      trackEvent('optimization_task_toggled', { section: 'tasks', label: taskId });
    }
    setCompletedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const navItems = [
    { id: 'overview' as const, label: 'AI Visibility', icon: LayoutDashboard },
    {
      id: 'competitors' as const,
      label: 'Competitors',
      icon: Users,
      locked: competitorLocked,
    },
    {
      id: 'citations' as const,
      label: 'Citations',
      icon: Link2,
      locked: citationsLocked,
    },
    { id: 'audit' as const, label: 'Website Audit', icon: FileSearch },
    { id: 'tasks' as const, label: 'Tasks', icon: ListChecks },
  ];

  return (
    <div className="min-h-screen bg-[#060B19] text-slate-100 flex flex-col lg:flex-row">
      {/* Adaptive Workspace Sidebar (compact top strip on mobile/tablet, full sidebar on lg+) */}
      <aside className="lg:w-64 bg-[#0B1224] border-b lg:border-b-0 lg:border-r border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-4 lg:gap-6 shrink-0">
        <div className="space-y-4 lg:space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold text-white truncate">
                  {user.company}
                </span>
                <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded bg-blue-600/20 text-blue-300 border border-blue-500/40 shrink-0">
                  {user.plan === 'agency' ? 'scale' : user.plan}
                  {user.billingCycle ? ` · ${user.billingCycle}` : ''}
                </span>
              </div>
              <div className="text-xs font-mono text-teal-400 truncate">
                {needsDomainPrompt ? 'Website domain not set yet' : user.domain}
              </div>
              <div className="text-[11px] text-slate-400 truncate" title={`Work email: ${effectiveWorkEmail}`}>
                {effectiveWorkEmail}
              </div>
            </div>

            {isAdminImpersonation ? (
              <button
                type="button"
                onClick={onBackToAdmin}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-teal-300 bg-teal-950/40 border border-teal-700/50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            ) : onSignOutUser ? (
              <button
                type="button"
                onClick={onSignOutUser}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 bg-[#060B19] border border-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : null}
          </div>

          <nav
            aria-label="Workspace sections"
            className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (!isAdminImpersonation) {
                      trackEvent('dashboard_tab_click', { section: 'workspace_nav', label: item.id });
                    }
                  }}
                  className={`lg:w-full flex items-center justify-between gap-2 px-3 py-2 lg:py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#060B19] lg:bg-transparent text-slate-300 hover:bg-[#111A36] hover:text-white border border-slate-800 lg:border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.locked && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                </button>
              );
            })}
          </nav>

          {/* Plan Quota Summary (compact horizontal grid on mobile, card on desktop) */}
          <div className="rounded-xl bg-[#060B19] border border-slate-800 p-3 sm:p-3.5 grid grid-cols-3 lg:grid-cols-1 gap-2 text-[11px]">
            <div className="hidden lg:block font-semibold text-slate-300">Workspace Allowances</div>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between text-slate-400">
              <span>Prompts/wk</span>
              <span className="font-mono text-white tabular-nums">
                {user.promptsPerWeekLimit.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between text-slate-400">
              <span>LLMs</span>
              <span className="font-mono text-white tabular-nums">{user.llmsCount} / 8</span>
            </div>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between text-slate-400">
              <span>Audit pages</span>
              <span className="font-mono text-white tabular-nums">
                {user.auditPagesLimit.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        <div className="hidden lg:block space-y-2 pt-4 border-t border-slate-800">
          {isAdminImpersonation ? (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-teal-300 bg-teal-950/40 hover:bg-teal-950/70 border border-teal-700/50 rounded-lg transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Switch to Admin Dashboard</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onViewPublicSite}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#060B19] border border-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <span>Public Landing Page</span>
            <ExternalLink className="w-3 h-3" />
          </button>
          {!isAdminImpersonation && onSignOutUser && (
            <button
              type="button"
              onClick={onSignOutUser}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-950/40 bg-[#060B19] border border-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">
              Viewing User Workspace as {user.name} ({user.status}) · Contact: {effectiveWorkEmail}
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5 truncate">
              {needsDomainPrompt ? 'Complete Your Workspace Setup' : `${user.domain} — Answer Engine Visibility`}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSettingsError('');
                setSettingsOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 bg-[#0B1224] text-slate-200 hover:bg-[#111A36] cursor-pointer whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5 text-teal-400" />
              <span>{settingsOpen ? 'Hide Site Setup' : 'Domain & Work Email'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportSummary}
              disabled={exportsLocked}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 bg-[#0B1224] text-slate-200 hover:bg-[#111A36] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              {exportsLocked ? <Lock className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              <span>{exportsLocked ? 'Exports Locked (Starter)' : 'Export Report'}</span>
            </button>
            {isStarter && isAdminImpersonation && (
              <button
                type="button"
                onClick={onBackToAdmin}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer whitespace-nowrap"
              >
                <span>Upgrade Plan in Admin</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
            {isStarter && !isAdminImpersonation && onUpgradePlan && (
              <button
                type="button"
                onClick={onUpgradePlan}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer whitespace-nowrap"
              >
                <span>Upgrade Plan</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {settingsOpen && (
          <form
            onSubmit={handleSaveWorkspaceSettings}
            className="rounded-xl bg-[#0B1224] border border-blue-500/40 p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  {needsDomainPrompt ? 'Add Your Website Domain & Contact Email' : 'Workspace Domain & Work Email'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Enter the website domain you want AEOBeacon to monitor. Work email is optional—if left blank, we default to your login email ({user.email}).
                </p>
              </div>
              {!needsDomainPrompt && (
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="ws-domain-input" className="text-xs font-medium text-slate-300">
                  Website domain
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    id="ws-domain-input"
                    type="text"
                    required
                    value={domainDraft}
                    onChange={(e) => setDomainDraft(e.target.value)}
                    placeholder="yourcompany.com"
                    className="w-full pl-9 pr-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="ws-work-email-input" className="text-xs font-medium text-slate-300">
                  Work email <span className="text-slate-500 font-normal">(optional)</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    id="ws-work-email-input"
                    type="email"
                    value={workEmailDraft}
                    onChange={(e) => setWorkEmailDraft(e.target.value)}
                    placeholder={user.email}
                    className="w-full pl-9 pr-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Defaults to <span className="text-slate-300">{user.email}</span> if left blank.
                </p>
              </div>
            </div>

            {settingsError && <p className="text-xs text-red-400">{settingsError}</p>}

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="submit"
                disabled={settingsSaving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {settingsSaving ? 'Saving...' : 'Save Workspace Details'}
              </button>
            </div>
          </form>
        )}

        {isSuspended && (
          <div className="rounded-lg bg-red-950/60 border border-red-700/50 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
            <Lock className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              This workspace is currently <strong>suspended</strong>. Reports, exports, and live
              scans are disabled until reactivated by an administrator.
            </span>
          </div>
        )}

        {exportNotice && (
          <div className="rounded-lg bg-teal-950/60 border border-teal-700/50 px-4 py-2.5 text-xs text-teal-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
            <span>{exportNotice}</span>
          </div>
        )}

        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlatform('all');
                  if (!isAdminImpersonation) {
                    trackEvent('platform_filter', { section: 'workspace_overview', label: 'all' });
                  }
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedPlatform === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#0B1224] text-slate-300 border border-slate-800 hover:text-white'
                }`}
              >
                All Enabled ({enabledPlatforms.length})
              </button>
              {ALL_PLATFORM_IDS.map((pid) => {
                const metric = PLATFORM_METRICS[pid];
                const enabled = enabledPlatforms.includes(pid);
                return (
                  <button
                    key={pid}
                    type="button"
                    disabled={!enabled}
                    onClick={() => {
                      setSelectedPlatform(pid);
                      if (!isAdminImpersonation) {
                        trackEvent('platform_filter', { section: 'workspace_overview', label: pid });
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      !enabled
                        ? 'bg-[#080E1D] text-slate-500 border border-slate-800/60 cursor-not-allowed'
                        : selectedPlatform === pid
                        ? 'bg-blue-600 text-white cursor-pointer'
                        : 'bg-[#0B1224] text-slate-300 border border-slate-800 hover:text-white cursor-pointer'
                    }`}
                  >
                    <span>{metric.name}</span>
                    {!enabled && <Lock className="w-3 h-3 text-amber-400/80" />}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-5">
                <div className="text-xs text-slate-400">Overall Visibility Rate</div>
                <div className="font-mono text-2xl sm:text-3xl font-bold text-white mt-1 tabular-nums">
                  {latestVis}%
                </div>
                <div className="text-xs text-teal-400 mt-1">
                  Sample workspace baseline ({selectedPlatform === 'all' ? `${enabledPlatforms.length} LLMs` : PLATFORM_METRICS[selectedPlatform].name})
                </div>
              </div>
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-5">
                <div className="text-xs text-slate-400">Weekly Prompt Quota</div>
                <div className="font-mono text-2xl sm:text-3xl font-bold text-white mt-1 tabular-nums">
                  {user.promptsPerWeekLimit.toLocaleString()}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {isStarter ? 'Starter cap (~2% of Growth volume)' : 'Automated daily schedule active'}
                </div>
              </div>
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-5">
                <div className="text-xs text-slate-400">Audit Page Allowance</div>
                <div className="font-mono text-2xl sm:text-3xl font-bold text-white mt-1 tabular-nums">
                  {user.auditPagesLimit.toLocaleString()} pages
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {isStarter ? 'Summary snapshot only' : 'Full schema & crawler validation'}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-sm font-bold text-white">
                    8-Month Visibility Trend ({user.domain})
                  </h2>
                  <span className="font-mono text-[11px] text-teal-400 tabular-nums">
                    +{latestVis - series[0]} pts net
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">Illustrative Workspace Metrics</span>
              </div>
              <VisibilityTrendChart series={series} compact />
            </div>
          </div>
        )}

        {/* Competitors Tab */}
        {activeTab === 'competitors' && (
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-6 space-y-4">
            {competitorLocked ? (
              <div className="py-10 text-center space-y-3 max-w-md mx-auto">
                <Lock className="w-6 h-6 text-amber-300 mx-auto" />
                <h2 className="font-display text-lg font-bold text-white">
                  Competitor Benchmarks Locked on Starter
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Starter focuses on 5 weekly prompts across 2 core LLMs. Upgrade this workspace to
                  Growth or Scale to unlock head-to-head competitor share and alerts.
                </p>
                {!isAdminImpersonation && onUpgradePlan && (
                  <button
                    type="button"
                    onClick={onUpgradePlan}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer"
                  >
                    <span>View Paid Plans</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[520px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2.5 pr-4">Brand</th>
                      <th className="py-2.5 px-4">Mention Share</th>
                      <th className="py-2.5 px-4">Rec Share</th>
                      <th className="py-2.5 px-4">Avg Pos</th>
                      <th className="py-2.5 pl-4">Citations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {competitors.map((row) => (
                      <tr key={row.domain} className={row.isOwnBrand ? 'bg-blue-950/30' : ''}>
                        <td className="py-3 pr-4 font-semibold text-white">
                          {row.isOwnBrand ? user.company : row.brand}
                          <div className="text-[11px] font-mono text-slate-400 font-normal">
                            {row.isOwnBrand ? user.domain : row.domain}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">{row.mentionShare}%</td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          {row.recommendationShare}%
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">#{row.avgPosition}</td>
                        <td className="py-3 pl-4 font-mono tabular-nums">{row.citationCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Citations Tab */}
        {activeTab === 'citations' && (
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-6 space-y-4">
            {citationsLocked ? (
              <div className="py-10 text-center space-y-3 max-w-md mx-auto">
                <Lock className="w-6 h-6 text-amber-300 mx-auto" />
                <h2 className="font-display text-lg font-bold text-white">
                  Citation Source Mapping Locked on Starter
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Upgrade to Growth ($38/mo annual) to uncover third-party publications citing
                  competitors instead of {user.domain}.
                </p>
                {!isAdminImpersonation && onUpgradePlan && (
                  <button
                    type="button"
                    onClick={onUpgradePlan}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer"
                  >
                    <span>Upgrade with Paddle</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {CITATION_SOURCES.map((source) => (
                  <div
                    key={source.id}
                    className="rounded-lg bg-[#060B19] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-white">
                          {source.mentionsYourBrand ? user.domain : source.domain}
                        </span>
                        <span className="text-[11px] text-slate-400">{source.category}</span>
                      </div>
                      <p className="text-xs text-slate-300">{source.opportunityNote}</p>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                      <div className="font-mono text-sm font-bold text-teal-400 tabular-nums">
                        {source.frequency}x cited
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          source.mentionsYourBrand ? 'text-teal-300' : 'text-amber-300'
                        }`}
                      >
                        {source.mentionsYourBrand ? 'Includes Your Brand' : 'Missing Brand Gap'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Website AEO Audit Tab */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            <TrustIndicators
              variant="dark"
              technicalStatus="2 Priority Gaps"
              citationStatus="Schema Scan Active"
              reachStatus={`${user.llmsCount} LLMs Enabled`}
            />
            <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-sm font-bold text-white">
                  Crawl &amp; Structured Data Findings ({user.auditPagesLimit.toLocaleString()} page
                  allowance)
                </h2>
                <button
                  type="button"
                  onClick={handleRunLiveAudit}
                  disabled={liveAuditRunning}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${liveAuditRunning ? 'animate-spin' : ''}`} />
                  <span>{liveAuditRunning ? 'Scanning HTTPS...' : 'Run Live AEO Scan'}</span>
                </button>
              </div>
              <div className="space-y-3">
                {liveFindings.length > 0
                  ? liveFindings.map((finding, idx) => (
                      <div
                        key={`live-${idx}`}
                        className="rounded-lg bg-[#060B19] border border-teal-500/40 p-4 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">{finding.title}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              finding.severity === 'High'
                                ? 'text-red-400'
                                : finding.severity === 'Medium'
                                ? 'text-amber-300'
                                : 'text-teal-400'
                            }`}
                          >
                            {finding.severity} (Live Scan)
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 break-all">
                          {finding.affected_url}
                        </div>
                        <p className="text-xs text-slate-300">{finding.remediation}</p>
                      </div>
                    ))
                  : AUDIT_FINDINGS.slice(0, isStarter ? 2 : AUDIT_FINDINGS.length).map((finding) => (
                      <div
                        key={finding.id}
                        className="rounded-lg bg-[#060B19] border border-slate-800 p-4 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">{finding.title}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              finding.severity === 'High'
                                ? 'text-red-400'
                                : finding.severity === 'Medium'
                                ? 'text-amber-300'
                                : 'text-teal-400'
                            }`}
                          >
                            {finding.severity}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 break-all">
                          {finding.affectedUrl}
                        </div>
                        <p className="text-xs text-slate-300">{finding.remediation}</p>
                      </div>
                    ))}
              </div>
            </div>
          </div>
        )}

        {/* Optimization Tasks Tab */}
        {activeTab === 'tasks' && (
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-6 space-y-3">
            {OPTIMIZATION_TASKS.map((task) => {
              const done = completedTaskIds.includes(task.id);
              return (
                <div
                  key={task.id}
                  className="rounded-lg bg-[#060B19] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold text-white">{task.title}</div>
                    <p className="text-xs text-slate-400">{task.summary}</p>
                    <div className="text-[11px] font-mono text-teal-400 break-all">{task.targetPage}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleTaskComplete(task.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                      done
                        ? 'bg-teal-600/20 text-teal-300 border border-teal-600/40'
                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    {done ? 'Verified Complete' : 'Mark Complete'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
