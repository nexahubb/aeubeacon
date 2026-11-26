import { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Sliders,
  FileText,
  UserPlus,
  Trash2,
  ArrowRight,
  LogOut,
  Check,
  Loader2,
  ExternalLink,
  AlertTriangle,
  Activity,
  KeyRound,
  BarChart3,
  Download,
  RefreshCw,
  Database,
} from 'lucide-react';
import { subscribeToAdminRealtime } from '../lib/supabaseApi';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import type {
  AdminOverviewData,
  ManagedUser,
  PlanTier,
  SiteConfig,
} from '../types/admin';

interface AdminDashboardProps {
  token: string;
  onEnterUserDashboard: (user: ManagedUser) => void;
  onViewPublicSite: () => void;
  onLockSession: () => void;
  onConfigUpdated: (config: SiteConfig) => void;
  onSessionUpdated: (token: string, email: string) => void;
}

type AdminTab = 'users' | 'analytics' | 'config' | 'access' | 'leads' | 'audit';

function formatEventPlainEnglish(eventName: string, label: string): string {
  switch (eventName) {
    case 'page_view':
      return 'Visited landing page';
    case 'hero_cta_click':
      return `Clicked hero button${label ? ` (${label})` : ''}`;
    case 'section_conversion':
      return `Clicked button${label ? ` (${label})` : ''}`;
    case 'demo_video_play':
      return 'Started product walkthrough video';
    case 'demo_video_complete':
      return 'Finished watching full 90s product video';
    case 'interactive_demo_action':
      return `Explored live demo${label ? ` (${label.replace(/_/g, ' ')})` : ''}`;
    case 'pricing_interaction':
      return `Checked pricing${label ? ` (${label.replace(/_/g, ' ')})` : ''}`;
    case 'free_audit_start':
      return 'Started free website AEO audit';
    case 'free_audit_complete':
      return 'Viewed completed free audit snapshot';
    case 'registration_start':
      return `Opened signup form${label ? ` (${label})` : ''}`;
    case 'registration_complete':
      return `Completed signup${label ? ` (${label})` : ''}`;
    default:
      return eventName.replace(/_/g, ' ');
  }
}

interface EditableUserDraft {
  plan: PlanTier;
  status: 'active' | 'suspended';
  promptsPerWeekLimit: number;
  auditPagesLimit: number;
  llmsCount: number;
}

export function AdminDashboard({
  token,
  onEnterUserDashboard,
  onViewPublicSite,
  onLockSession,
  onConfigUpdated,
  onSessionUpdated,
}: AdminDashboardProps) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [feedback, setFeedback] = useState('');

  // Editable per-user drafts
  const [userDrafts, setUserDrafts] = useState<Record<string, EditableUserDraft>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [enteringUserId, setEnteringUserId] = useState<string | null>(null);

  // Create user form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newPlan, setNewPlan] = useState<PlanTier>('growth');
  const [creatingUser, setCreatingUser] = useState(false);

  // Platform config form
  const [configDraft, setConfigDraft] = useState<SiteConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Admin email management form
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [adminEmailAction, setAdminEmailAction] = useState<'add' | 'replace'>('add');
  const [adminPasscodeConfirm, setAdminPasscodeConfirm] = useState('');
  const [updatingAdminEmail, setUpdatingAdminEmail] = useState(false);

  const hydrateOverview = useCallback((overview: AdminOverviewData) => {
    setData(overview);
    setConfigDraft(overview.siteConfig);
    const drafts: Record<string, EditableUserDraft> = {};
    for (const u of overview.users) {
      drafts[u.id] = {
        plan: u.plan,
        status: u.status,
        promptsPerWeekLimit: u.promptsPerWeekLimit,
        auditPagesLimit: u.auditPagesLimit,
        llmsCount: u.llmsCount,
      };
    }
    setUserDrafts(drafts);
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLockSession();
        return;
      }
      const json = (await res.json()) as AdminOverviewData & { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to load admin overview.');
        return;
      }
      hydrateOverview(json);
    } catch {
      setErrorMsg('Unable to communicate with admin server.');
    } finally {
      setLoading(false);
    }
  }, [token, hydrateOverview, onLockSession]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (!data?.supabaseConnected || !isSupabaseConfigured()) return;
    const unsubscribe = subscribeToAdminRealtime(() => {
      void fetchOverview();
    });
    return unsubscribe;
  }, [data?.supabaseConnected, fetchOverview]);

  const handleClearAnalytics = async () => {
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/analytics/clear', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLockSession();
        return;
      }
      if (!res.ok) {
        setErrorMsg('Could not reset analytics counter.');
        return;
      }
      await fetchOverview();
      showNotice('Rolling analytics log cleared cleanly.');
    } catch {
      setErrorMsg('Network error resetting analytics.');
    }
  };

  const handleDownloadAnalyticsCsv = () => {
    const summary = data?.analyticsSummary;
    if (!summary) return;
    const rows = [
      ['Metric', 'Value'],
      ['Page Views', String(summary.pageViews)],
      ['CTA & Button Clicks', String(summary.ctaClicks)],
      ['Product Video Plays', String(summary.videoPlays)],
      ['Product Video Finishes', String(summary.videoCompletions)],
      ['Interactive Sandbox Clicks', String(summary.sandboxClicks)],
      ['Pricing Interactions', String(summary.pricingClicks)],
      ['Free Audits Started', String(summary.auditsStarted)],
      ['Free Audits Completed', String(summary.auditsCompleted)],
      ['Signups Started', String(summary.signupsStarted)],
      ['Signups Completed', String(summary.signupsCompleted)],
      ['Signup Conversion %', `${summary.signupConversionPct}%`],
      ['Average Load Speed (LCP ms)', summary.avgLoadSpeedMs !== null ? String(summary.avgLoadSpeedMs) : 'N/A'],
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aeobeacon-site-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showNotice('Downloaded plain-language Site Analytics CSV.');
  };

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 3500);
  };

  const handlePlanChangeInDraft = (userId: string, nextPlan: PlanTier) => {
    const defaults: Record<PlanTier, { prompts: number; pages: number; llms: number }> = {
      starter: { prompts: 5, pages: 15, llms: 2 },
      growth: { prompts: 1400, pages: 500, llms: 8 },
      agency: { prompts: 5250, pages: 2500, llms: 8 },
      enterprise: { prompts: 10000, pages: 25000, llms: 8 },
    };
    const preset = defaults[nextPlan];
    setUserDrafts((prev) => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        plan: nextPlan,
        promptsPerWeekLimit: preset.prompts,
        auditPagesLimit: preset.pages,
        llmsCount: preset.llms,
      },
    }));
  };

  const handleSaveUser = async (userId: string) => {
    const draft = userDrafts[userId];
    if (!draft) return;
    setSavingUserId(userId);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(draft),
      });
      if (res.status === 401) {
        onLockSession();
        return;
      }
      const json = (await res.json()) as { user?: ManagedUser; error?: string };
      if (!res.ok || !json.user) {
        setErrorMsg(json.error || 'Failed to save workspace changes.');
        return;
      }
      await fetchOverview();
      showNotice(`Updated ${json.user.email} (${json.user.plan}).`);
    } catch {
      setErrorMsg('Network error saving workspace updates.');
    } finally {
      setSavingUserId(null);
    }
  };

  const handleDeleteUser = async (user: ManagedUser) => {
    setErrorMsg('');
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLockSession();
        return;
      }
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || 'Unable to remove workspace.');
        return;
      }
      await fetchOverview();
      showNotice(`Removed workspace ${user.email}.`);
    } catch {
      setErrorMsg('Network error removing workspace.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setCreatingUser(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          company: newCompany,
          domain: newDomain,
          plan: newPlan,
        }),
      });
      if (res.status === 401) {
        onLockSession();
        return;
      }
      const json = (await res.json()) as { user?: ManagedUser; error?: string };
      if (!res.ok || !json.user) {
        setErrorMsg(json.error || 'Failed to create workspace.');
        return;
      }
      setNewName('');
      setNewEmail('');
      setNewCompany('');
      setNewDomain('');
      setNewPlan('growth');
      setShowCreateForm(false);
      await fetchOverview();
      showNotice(`Created ${json.user.plan} workspace for ${json.user.domain}.`);
    } catch {
      setErrorMsg('Network error creating workspace.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleEnterAsUser = async (userId: string) => {
    setEnteringUserId(userId);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId }),
      });
      if (res.status === 401) {
        onLockSession();
        return;
      }
      const json = (await res.json()) as { user?: ManagedUser; error?: string };
      if (!res.ok || !json.user) {
        setErrorMsg(json.error || 'Could not enter user workspace.');
        return;
      }
      onEnterUserDashboard(json.user);
    } catch {
      setErrorMsg('Network error switching into user workspace.');
    } finally {
      setEnteringUserId(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configDraft) return;
    setSavingConfig(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(configDraft),
      });
      if (res.status === 401) {
        onLockSession();
        return;
      }
      const json = (await res.json()) as { siteConfig?: SiteConfig; error?: string };
      if (!res.ok || !json.siteConfig) {
        setErrorMsg(json.error || 'Failed to update platform configuration.');
        return;
      }
      onConfigUpdated(json.siteConfig);
      await fetchOverview();
      showNotice('Platform configuration saved and synced across AEOBeacon.');
    } catch {
      setErrorMsg('Network error updating platform configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAdminEmailMutation = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setUpdatingAdminEmail(true);
    try {
      const res = await fetch('/api/admin/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: adminEmailAction,
          email: adminEmailInput.trim().toLowerCase(),
          currentPasscode: adminPasscodeConfirm,
        }),
      });
      if (res.status === 401 && !adminPasscodeConfirm) {
        onLockSession();
        return;
      }
      const json = (await res.json()) as {
        adminEmails?: string[];
        token?: string;
        activeEmail?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error || 'Could not update authorized admin email.');
        return;
      }
      setAdminEmailInput('');
      setAdminPasscodeConfirm('');
      if (json.token && json.activeEmail) {
        onSessionUpdated(json.token, json.activeEmail);
      }
      await fetchOverview();
      showNotice(
        adminEmailAction === 'replace'
          ? 'Primary administrator email replaced.'
          : 'Authorized administrator email added.'
      );
    } catch {
      setErrorMsg('Network error updating administrator emails.');
    } finally {
      setUpdatingAdminEmail(false);
    }
  };

  const handleRemoveSecondaryAdmin = async (targetEmail: string) => {
    if (!adminPasscodeConfirm) {
      setErrorMsg('Enter your administrator passcode below before removing an admin email.');
      return;
    }
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'remove',
          email: targetEmail,
          currentPasscode: adminPasscodeConfirm,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || 'Could not remove admin email.');
        return;
      }
      await fetchOverview();
      showNotice(`Removed ${targetEmail} from authorized admin list.`);
    } catch {
      setErrorMsg('Network error removing admin email.');
    }
  };

  const users = data?.users ?? [];
  const ownerAccount = users.find((u) => u.isOwner) ?? users[0];
  const paidAccounts = users.filter((u) => u.plan !== 'starter' && u.status === 'active').length;
  const totalWeeklyPrompts = users.reduce(
    (acc, u) => (u.status === 'active' ? acc + u.promptsPerWeekLimit : acc),
    0
  );

  return (
    <div className="min-h-screen bg-[#060B19] text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Console Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-800">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-teal-400">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Owner Master Control</span>
              {data && (
                <span className="font-mono text-slate-400 font-normal truncate">
                  ({data.assignedEmail})
                </span>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              AEOBeacon Administrator Console
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              Absolute platform authority: manage workspaces, tune Starter &amp; paid quotas, manage
              admin emails, review leads, and enter any account as a user.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {ownerAccount && (
              <button
                type="button"
                onClick={() => handleEnterAsUser(ownerAccount.id)}
                disabled={enteringUserId === ownerAccount.id}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Enter My User Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onViewPublicSite}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#0B1224] hover:bg-[#111A36] border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Public Site</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onLockSession}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-300 bg-[#0B1224] hover:bg-red-950/40 border border-slate-800 hover:border-red-800/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock Session</span>
            </button>
          </div>
        </div>

        {/* Feedback / Errors */}
        {feedback && (
          <div className="flex items-center gap-2 rounded-lg bg-teal-950/60 border border-teal-700/50 px-4 py-2.5 text-xs text-teal-200">
            <Check className="w-4 h-4 text-teal-400 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg bg-red-950/60 border border-red-700/50 px-4 py-2.5 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Managed Workspaces</div>
            <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
              {users.length}
            </div>
            <div className="text-[11px] text-teal-400 mt-0.5">Full owner override enabled</div>
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Active Paid Plans</div>
            <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
              {paidAccounts}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Growth, Agency &amp; Enterprise</div>
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Weekly Prompt Quota</div>
            <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
              {totalWeeklyPrompts.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Starter capped at {data?.siteConfig.starterPromptsPerWeek ?? 5}/wk (~2%)
            </div>
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Captured Site Leads</div>
            <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
              {data?.leads.length ?? 0}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Audits &amp; Starter signups</div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3 overflow-x-auto">
          {[
            { id: 'users' as const, label: 'Workspaces & Users', icon: Users },
            { id: 'analytics' as const, label: 'Site Analytics', icon: BarChart3 },
            { id: 'config' as const, label: 'Plans & Banner', icon: Sliders },
            { id: 'access' as const, label: 'Admin Emails', icon: KeyRound },
            { id: 'leads' as const, label: `Site Leads (${data?.leads.length ?? 0})`, icon: Activity },
            { id: 'audit' as const, label: 'Audit Log', icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#0B1224] text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-3 text-sm text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
            <span>Loading administrator console...</span>
          </div>
        ) : (
          <>
            {/* Tab 1: Users & Workspaces */}
            {activeTab === 'users' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Workspace &amp; Quota Control
                    </h2>
                    <p className="text-xs text-slate-400">
                      Override any account&apos;s plan tier, weekly prompt quota, audit page
                      allowance, or LLM coverage—or click &quot;Enter as User&quot; to inspect
                      their exact dashboard.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateForm((v) => !v)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#111A36] hover:bg-[#1A264B] border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-teal-400" />
                    <span>{showCreateForm ? 'Close Form' : 'Create Workspace'}</span>
                  </button>
                </div>

                {showCreateForm && (
                  <form
                    onSubmit={handleCreateUser}
                    className="rounded-xl bg-[#0B1224] border border-blue-500/40 p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
                  >
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Owner / Contact Name</label>
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Tariq Al-Mansoor"
                        className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Work Email</label>
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="tariq@noorpay.io"
                        className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Company</label>
                      <input
                        type="text"
                        value={newCompany}
                        onChange={(e) => setNewCompany(e.target.value)}
                        placeholder="NoorPay"
                        className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Tracked Domain</label>
                      <input
                        type="text"
                        required
                        value={newDomain}
                        onChange={(e) => setNewDomain(e.target.value)}
                        placeholder="noorpay.io"
                        className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Initial Plan</label>
                      <select
                        value={newPlan}
                        onChange={(e) => setNewPlan(e.target.value as PlanTier)}
                        className="w-full px-3 py-2 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                      >
                        <option value="starter">Starter (5/wk, 2 LLMs, 15p)</option>
                        <option value="growth">Growth (1,400/wk, 8 LLMs, 500p)</option>
                        <option value="agency">Scale &amp; Agency (5,250/wk, 2,500p)</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={creatingUser}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      {creatingUser ? 'Adding...' : 'Provision Account'}
                    </button>
                  </form>
                )}

                <div className="rounded-xl bg-[#0B1224] border border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[880px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                        <th className="py-3 px-4">Workspace &amp; User</th>
                        <th className="py-3 px-3">Plan Tier</th>
                        <th className="py-3 px-3">Prompts / Wk</th>
                        <th className="py-3 px-3">Audit Pages</th>
                        <th className="py-3 px-3">LLMs</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-4 text-right">Owner Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-xs">
                      {users.map((u) => {
                        const draft = userDrafts[u.id] ?? {
                          plan: u.plan,
                          status: u.status,
                          promptsPerWeekLimit: u.promptsPerWeekLimit,
                          auditPagesLimit: u.auditPagesLimit,
                          llmsCount: u.llmsCount,
                        };
                        const dirty =
                          draft.plan !== u.plan ||
                          draft.status !== u.status ||
                          draft.promptsPerWeekLimit !== u.promptsPerWeekLimit ||
                          draft.auditPagesLimit !== u.auditPagesLimit ||
                          draft.llmsCount !== u.llmsCount;

                        return (
                          <tr key={u.id} className="hover:bg-[#0E1730]/60 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-white">{u.company}</span>
                                {u.isOwner && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-600/20 text-blue-300 border border-blue-500/40 rounded">
                                    Owner
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {u.name} · <span className="font-mono text-slate-300">{u.email}</span>
                              </div>
                              <div className="text-[11px] font-mono text-teal-400 mt-0.5">
                                {u.domain}
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <select
                                aria-label={`Plan for ${u.email}`}
                                value={draft.plan}
                                onChange={(e) =>
                                  handlePlanChangeInDraft(u.id, e.target.value as PlanTier)
                                }
                                className="px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded-md text-white"
                              >
                                <option value="starter">Starter</option>
                                <option value="growth">Growth</option>
                                <option value="agency">Scale &amp; Agency</option>
                                <option value="enterprise">Enterprise</option>
                              </select>
                            </td>

                            <td className="py-3.5 px-3">
                              <input
                                type="number"
                                min={1}
                                max={100000}
                                aria-label={`Prompts per week for ${u.email}`}
                                value={draft.promptsPerWeekLimit}
                                onChange={(e) =>
                                  setUserDrafts((prev) => ({
                                    ...prev,
                                    [u.id]: {
                                      ...prev[u.id],
                                      promptsPerWeekLimit: Number(e.target.value) || 1,
                                    },
                                  }))
                                }
                                className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#060B19] border border-slate-700 rounded-md text-white"
                              />
                            </td>

                            <td className="py-3.5 px-3">
                              <input
                                type="number"
                                min={1}
                                max={100000}
                                aria-label={`Audit pages for ${u.email}`}
                                value={draft.auditPagesLimit}
                                onChange={(e) =>
                                  setUserDrafts((prev) => ({
                                    ...prev,
                                    [u.id]: {
                                      ...prev[u.id],
                                      auditPagesLimit: Number(e.target.value) || 1,
                                    },
                                  }))
                                }
                                className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#060B19] border border-slate-700 rounded-md text-white"
                              />
                            </td>

                            <td className="py-3.5 px-3">
                              <input
                                type="number"
                                min={1}
                                max={8}
                                aria-label={`LLM count for ${u.email}`}
                                value={draft.llmsCount}
                                onChange={(e) =>
                                  setUserDrafts((prev) => ({
                                    ...prev,
                                    [u.id]: {
                                      ...prev[u.id],
                                      llmsCount: Math.min(8, Math.max(1, Number(e.target.value) || 1)),
                                    },
                                  }))
                                }
                                className="w-16 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#060B19] border border-slate-700 rounded-md text-white"
                              />
                            </td>

                            <td className="py-3.5 px-3">
                              <select
                                aria-label={`Status for ${u.email}`}
                                disabled={Boolean(u.isOwner)}
                                value={draft.status}
                                onChange={(e) =>
                                  setUserDrafts((prev) => ({
                                    ...prev,
                                    [u.id]: {
                                      ...prev[u.id],
                                      status: e.target.value as 'active' | 'suspended',
                                    },
                                  }))
                                }
                                className="px-2.5 py-1.5 text-xs bg-[#060B19] border border-slate-700 rounded-md text-white disabled:opacity-60"
                              >
                                <option value="active">Active</option>
                                <option value="suspended">Suspended</option>
                              </select>
                            </td>

                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                {dirty && (
                                  <button
                                    type="button"
                                    onClick={() => handleSaveUser(u.id)}
                                    disabled={savingUserId === u.id}
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-md cursor-pointer whitespace-nowrap"
                                  >
                                    {savingUserId === u.id ? 'Saving...' : 'Save'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleEnterAsUser(u.id)}
                                  disabled={enteringUserId === u.id}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600/20 hover:bg-blue-600 text-blue-200 hover:text-white border border-blue-500/40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <span>
                                    {enteringUserId === u.id ? 'Opening...' : 'Enter as User'}
                                  </span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                                {!u.isOwner && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u)}
                                    aria-label={`Delete ${u.email}`}
                                    className="p-1.5 text-slate-400 hover:text-red-400 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 2: Automatic Plain-Language Site Analytics */}
            {activeTab === 'analytics' && data?.analyticsSummary && (
              <div className="space-y-6">
                {/* Header & Maintenance Strip */}
                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-white">
                        Automatic Website &amp; Funnel Analytics
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${
                          data.supabaseConnected
                            ? 'bg-teal-950/50 text-teal-300 border-teal-700/50'
                            : 'bg-blue-950/50 text-blue-300 border-blue-700/50'
                        }`}
                      >
                        <Database className="w-3 h-3" />
                        <span>
                          {data.supabaseConnected
                            ? 'Synced to Supabase PostgreSQL'
                            : 'Auto Local Store (Ready for Supabase)'}
                        </span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Every visit, button click, demo interaction, video play, free audit, and signup
                      is tracked automatically in plain English. Self-maintaining buffer keeps the
                      latest {data.analyticsSummary.storedEventsCap} actions with zero manual cleanup.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={fetchOverview}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#060B19] hover:bg-[#111A36] border border-slate-700 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadAnalyticsCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAnalytics}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-red-300 bg-[#060B19] border border-slate-700 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Reset Counters</span>
                    </button>
                  </div>
                </div>

                {/* Plain-Language KPI Cards */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
                    <div className="text-[11px] text-slate-400">Page Views</div>
                    <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                      {data.analyticsSummary.pageViews}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Landing visits</div>
                  </div>
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
                    <div className="text-[11px] text-slate-400">Button Clicks</div>
                    <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                      {data.analyticsSummary.ctaClicks}
                    </div>
                    <div className="text-[11px] text-teal-400 mt-0.5">Start Free &amp; CTAs</div>
                  </div>
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
                    <div className="text-[11px] text-slate-400">Product Video</div>
                    <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                      {data.analyticsSummary.videoPlays}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {data.analyticsSummary.videoCompletions} watched to end
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
                    <div className="text-[11px] text-slate-400">Live Demo Clicks</div>
                    <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                      {data.analyticsSummary.sandboxClicks + data.analyticsSummary.pricingClicks}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Sandbox &amp; Pricing</div>
                  </div>
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
                    <div className="text-[11px] text-slate-400">Free Audits</div>
                    <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                      {data.analyticsSummary.auditsCompleted}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {data.analyticsSummary.auditsStarted} started
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4">
                    <div className="text-[11px] text-slate-400">Completed Signups</div>
                    <div className="font-mono text-2xl font-bold text-teal-300 mt-1 tabular-nums">
                      {data.analyticsSummary.signupsCompleted}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {data.analyticsSummary.signupConversionPct}% conversion rate
                    </div>
                  </div>
                </div>

                {/* Funnel + Traffic Sources + Page Speed */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-white">
                        Simple Visitor Journey Funnel
                      </h3>
                      <span className="text-[11px] font-mono text-slate-400">
                        Speed:{' '}
                        {data.analyticsSummary.avgLoadSpeedMs !== null
                          ? `${data.analyticsSummary.avgLoadSpeedMs} ms`
                          : 'Measuring'}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {[
                        {
                          label: '1. Visited Landing Page',
                          val: data.analyticsSummary.pageViews,
                          color: 'bg-blue-500',
                        },
                        {
                          label: '2. Explored Demo, Video or Pricing',
                          val:
                            data.analyticsSummary.videoPlays +
                            data.analyticsSummary.sandboxClicks +
                            data.analyticsSummary.pricingClicks,
                          color: 'bg-indigo-500',
                        },
                        {
                          label: '3. Ran a Free Website Audit',
                          val: data.analyticsSummary.auditsCompleted,
                          color: 'bg-cyan-500',
                        },
                        {
                          label: '4. Opened Signup Form',
                          val: data.analyticsSummary.signupsStarted,
                          color: 'bg-teal-500',
                        },
                        {
                          label: '5. Completed Signup',
                          val: data.analyticsSummary.signupsCompleted,
                          color: 'bg-emerald-400',
                        },
                      ].map((step) => {
                        const maxVal = Math.max(1, data.analyticsSummary.pageViews);
                        const pct = Math.min(100, Math.round((step.val / maxVal) * 100));
                        return (
                          <div key={step.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-300">{step.label}</span>
                              <span className="font-mono font-semibold text-white tabular-nums">
                                {step.val}
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[#060B19] overflow-hidden">
                              <div
                                style={{ width: `${Math.max(step.val > 0 ? 8 : 0, pct)}%` }}
                                className={`h-full rounded-full ${step.color}`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="lg:col-span-4 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
                    <h3 className="font-display text-sm font-bold text-white">
                      Where Visitors Came From
                    </h3>
                    {data.analyticsSummary.topSources.length > 0 ? (
                      <div className="space-y-2.5">
                        {data.analyticsSummary.topSources.map((src) => (
                          <div
                            key={src.source}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[#060B19] border border-slate-800 px-3.5 py-2.5 text-xs"
                          >
                            <span className="text-slate-200 truncate">{src.source}</span>
                            <span className="font-mono text-teal-400 font-semibold tabular-nums">
                              {src.count} visits
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Visits with UTM campaign tags or referring websites appear here automatically.
                      </p>
                    )}
                  </div>

                  <div className="lg:col-span-3 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
                    <h3 className="font-display text-sm font-bold text-white">
                      Most Active Sections
                    </h3>
                    {data.analyticsSummary.topSections.length > 0 ? (
                      <div className="space-y-2.5">
                        {data.analyticsSummary.topSections.map((sec) => (
                          <div
                            key={sec.section}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[#060B19] border border-slate-800 px-3.5 py-2.5 text-xs"
                          >
                            <span className="text-slate-200 capitalize truncate">
                              {sec.section.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono text-blue-300 font-semibold tabular-nums">
                              {sec.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Section click activity populates automatically as visitors browse.
                      </p>
                    )}
                  </div>
                </div>

                {/* Live Recent Activity Feed */}
                <div className="rounded-xl bg-[#0B1224] border border-slate-800 overflow-x-auto">
                  <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-white">
                      Recent Visitor Activity (Plain English)
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      {data.analyticsSummary.totalInteractions} recent actions stored
                    </span>
                  </div>
                  {data.analyticsSummary.recentActivity.length > 0 ? (
                    <table className="w-full text-left border-collapse min-w-[620px]">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                          <th className="py-2.5 px-4">What Happened</th>
                          <th className="py-2.5 px-4">Section</th>
                          <th className="py-2.5 px-4">Traffic Source</th>
                          <th className="py-2.5 px-4">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 text-xs">
                        {data.analyticsSummary.recentActivity.map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2.5 px-4 text-white font-medium">
                              {formatEventPlainEnglish(ev.event, ev.label)}
                            </td>
                            <td className="py-2.5 px-4 text-slate-300 capitalize">
                              {ev.section.replace(/_/g, ' ')}
                            </td>
                            <td className="py-2.5 px-4 text-teal-300">{ev.source}</td>
                            <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {new Date(ev.timestamp).toLocaleTimeString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No recent interactions recorded yet. Open the public site or click any CTA to see live tracking appear here.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Platform Config */}
            {activeTab === 'config' && configDraft && (
              <form
                onSubmit={handleSaveConfig}
                className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 sm:p-6 space-y-6 max-w-3xl"
              >
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Global Plan Caps &amp; Announcement Banner
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Changes here update live pricing &amp; allowance displays across the public
                    landing page immediately.
                  </p>
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-800">
                  <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={configDraft.announcementEnabled}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, announcementEnabled: e.target.checked })
                      }
                      className="rounded border-slate-600 bg-[#060B19]"
                    />
                    <span>Show public announcement banner above landing navigation</span>
                  </label>
                  <input
                    type="text"
                    value={configDraft.announcementText}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, announcementText: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-300">Starter Prompts / Week</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={configDraft.starterPromptsPerWeek}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          starterPromptsPerWeek: Number(e.target.value) || 1,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-300">Starter Core LLMs</label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={configDraft.starterLlmsCount}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          starterLlmsCount: Math.min(8, Math.max(1, Number(e.target.value) || 1)),
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-300">Starter Audit Pages / Mo</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={configDraft.starterAuditPages}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          starterAuditPages: Number(e.target.value) || 1,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-300">Growth Annual Price ($/mo)</label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={configDraft.growthAnnualPrice}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          growthAnnualPrice: Number(e.target.value) || 1,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-300">
                      Scale &amp; Agency Annual Price ($/mo)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={2999}
                      value={configDraft.agencyAnnualPrice}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          agencyAnnualPrice: Number(e.target.value) || 1,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                  >
                    {savingConfig ? 'Saving Configuration...' : 'Save Global Configuration'}
                  </button>
                </div>
              </form>
            )}

            {/* Tab 3: Admin Email Access Control */}
            {activeTab === 'access' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 rounded-xl bg-[#0B1224] border border-slate-800 p-5 sm:p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Authorized Administrator Emails
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Only these addresses can sign in with the administrator passcode. Enter your
                      current passcode to remove secondary admins.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {(data?.adminEmails ?? []).map((adminMail, idx) => (
                      <div
                        key={adminMail}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#060B19] border border-slate-800 px-4 py-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-white break-all">{adminMail}</span>
                          {idx === 0 && (
                            <span className="ml-2 text-[11px] font-semibold text-teal-400">
                              Primary Owner
                            </span>
                          )}
                        </div>
                        {adminMail !== data?.assignedEmail && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSecondaryAdmin(adminMail)}
                            className="inline-flex items-center gap-1 text-red-300 hover:text-red-200 text-xs cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={handleAdminEmailMutation}
                  className="lg:col-span-6 rounded-xl bg-[#0B1224] border border-slate-800 p-5 sm:p-6 space-y-4"
                >
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Add or Replace Admin Email
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Passcode verification is required for every administrator email change.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-1 bg-[#060B19] border border-slate-800 rounded-lg text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setAdminEmailAction('add')}
                      className={`py-2 rounded-md cursor-pointer ${
                        adminEmailAction === 'add'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Add Authorized Email
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdminEmailAction('replace')}
                      className={`py-2 rounded-md cursor-pointer ${
                        adminEmailAction === 'replace'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Replace Primary Email
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-300">
                      {adminEmailAction === 'add'
                        ? 'Admin Email to Add'
                        : 'New Primary Admin Email'}
                    </label>
                    <input
                      type="email"
                      required
                      value={adminEmailInput}
                      onChange={(e) => setAdminEmailInput(e.target.value)}
                      placeholder="owner@yourcompany.com"
                      className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-300">Current Administrator Passcode</label>
                    <input
                      type="password"
                      required
                      value={adminPasscodeConfirm}
                      onChange={(e) => setAdminPasscodeConfirm(e.target.value)}
                      placeholder="Confirm current passcode"
                      className="w-full px-3.5 py-2.5 text-xs bg-[#060B19] border border-slate-700 rounded-lg text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={updatingAdminEmail}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                  >
                    {updatingAdminEmail
                      ? 'Verifying Passcode...'
                      : adminEmailAction === 'add'
                      ? 'Add Admin Email'
                      : 'Replace Primary Admin Email'}
                  </button>
                </form>
              </div>
            )}

            {/* Tab 4: Leads */}
            {activeTab === 'leads' && (
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 overflow-x-auto">
                {data && data.leads.length > 0 ? (
                  <table className="w-full text-left border-collapse min-w-[680px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Domain</th>
                        <th className="py-3 px-4">Contact</th>
                        <th className="py-3 px-4">Selected Plan</th>
                        <th className="py-3 px-4">Source</th>
                        <th className="py-3 px-4">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-xs">
                      {data.leads.map((lead) => (
                        <tr key={lead.id}>
                          <td className="py-3 px-4 font-semibold text-teal-300 uppercase text-[11px]">
                            {lead.type}
                          </td>
                          <td className="py-3 px-4 font-mono text-white">{lead.domain}</td>
                          <td className="py-3 px-4 text-slate-300">
                            {lead.name}
                            {lead.email ? ` (${lead.email})` : ''}
                          </td>
                          <td className="py-3 px-4 text-slate-300 capitalize">{lead.plan}</td>
                          <td className="py-3 px-4 text-slate-400">{lead.sourceSection}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                            {new Date(lead.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No free audits or workspace signups recorded yet. Submissions from the
                    onboarding modal appear here live.
                  </div>
                )}
              </div>
            )}

            {/* Tab 5: Security Audit Log */}
            {activeTab === 'audit' && (
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {(data?.auditLogs ?? []).map((log) => (
                      <tr key={log.id}>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-mono text-teal-300">{log.actor}</td>
                        <td className="py-3 px-4 text-white">{log.action}</td>
                        <td className="py-3 px-4 font-mono text-slate-300">{log.target}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
