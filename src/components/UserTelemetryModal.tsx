import { useState } from 'react';
import {
  X,
  MousePointerClick,
  Eye,
  TrendingUp,
  Activity,
  Clock,
  Globe,
  UserCheck,
  UserMinus,
  Trash2,
  ArrowRight,
  Loader2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import type { ManagedUser, UserTelemetryPreview } from '../types/admin';

interface UserTelemetryModalProps {
  isOpen: boolean;
  loading: boolean;
  errorMsg: string;
  preview: UserTelemetryPreview | null;
  targetUser: ManagedUser | null;
  isOwner: boolean;
  onClose: () => void;
  onToggleAdminRole?: (target: {
    id: string;
    email: string;
    nextRole: 'ADMIN' | 'CUSTOMER';
  }) => Promise<void> | void;
  onEnterWorkspace?: (workspaceId: string) => void;
  onRemoveUser?: (user: ManagedUser) => Promise<void> | void;
}

function formatTelemetryEventPlain(eventName: string, label: string): string {
  switch (eventName) {
    case 'page_view':
      return 'Visited public landing page';
    case 'hero_cta_click':
      return `Clicked hero button${label ? ` (${label})` : ''}`;
    case 'section_conversion':
      return `Clicked CTA button${label ? ` (${label})` : ''}`;
    case 'demo_video_play':
      return 'Started product walkthrough video';
    case 'demo_video_complete':
      return 'Watched product video to completion';
    case 'interactive_demo_action':
      return `Clicked interactive demo${label ? ` (${label.replace(/_/g, ' ')})` : ''}`;
    case 'pricing_interaction':
      return `Clicked pricing control${label ? ` (${label.replace(/_/g, ' ')})` : ''}`;
    case 'free_audit_start':
      return 'Started free website audit';
    case 'free_audit_complete':
      return 'Completed free website audit';
    case 'registration_start':
      return `Opened signup modal${label ? ` (${label})` : ''}`;
    case 'registration_complete':
      return `Completed account signup${label ? ` (${label})` : ''}`;
    case 'user_signed_in':
      return `Signed in (${label || 'email'})`;
    case 'dashboard_tab_click':
      return `Opened dashboard tab (${label || 'overview'})`;
    case 'platform_filter':
      return `Filtered AI engine (${label || 'all'})`;
    case 'live_audit_run':
      return `Ran live HTTPS AEO scan${label ? ` (${label})` : ''}`;
    case 'report_export':
      return `Exported workspace report${label ? ` (${label})` : ''}`;
    case 'workspace_setup_saved':
      return `Saved workspace domain${label ? ` (${label})` : ''}`;
    case 'optimization_task_toggled':
      return `Updated optimization task${label ? ` (${label})` : ''}`;
    default:
      return eventName.replace(/_/g, ' ');
  }
}

export function UserTelemetryModal({
  isOpen,
  loading,
  errorMsg,
  preview,
  targetUser,
  isOwner,
  onClose,
  onToggleAdminRole,
  onEnterWorkspace,
  onRemoveUser,
}: UserTelemetryModalProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  if (!isOpen) return null;

  const user = preview?.user;
  const summary = preview?.summary;
  const effectiveProfileId = user?.profileId || targetUser?.profileId || targetUser?.id || '';
  const effectiveWorkspaceId = user?.workspaceId || targetUser?.id || '';
  const effectiveRole = user?.role || targetUser?.role || 'CUSTOMER';
  const effectiveIsOwner = user?.isOwner ?? targetUser?.isOwner ?? false;
  const effectiveEmail = user?.email || targetUser?.email || '';
  const effectiveName = user?.name || targetUser?.name || '';

  const handleToggleAdmin = async () => {
    if (!onToggleAdminRole || !effectiveProfileId || effectiveIsOwner) return;
    setActionBusy(true);
    try {
      await onToggleAdminRole({
        id: effectiveProfileId,
        email: effectiveEmail,
        nextRole: effectiveRole === 'ADMIN' ? 'CUSTOMER' : 'ADMIN',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!onRemoveUser || !targetUser || effectiveIsOwner) return;
    setActionBusy(true);
    try {
      await onRemoveUser(targetUser);
      setConfirmRemove(false);
      onClose();
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-telemetry-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-[#060B19] border border-slate-800 rounded-2xl shadow-2xl flex flex-col">
        {/* Top Sticky Header */}
        <div className="sticky top-0 z-10 bg-[#0B1224] border-b border-slate-800 px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                Individual User Telemetry Preview
              </span>
              <span
                className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                  effectiveRole === 'OWNER' || effectiveIsOwner
                    ? 'bg-teal-500/15 text-teal-300 border-teal-500/40'
                    : effectiveRole === 'ADMIN'
                    ? 'bg-blue-600/20 text-blue-300 border-blue-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {effectiveIsOwner ? 'OWNER' : effectiveRole}
              </span>
              <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded bg-[#060B19] text-slate-300 border border-slate-700">
                {user?.plan || targetUser?.plan || 'starter'}
              </span>
            </div>

            <h2
              id="user-telemetry-modal-title"
              className="font-display text-lg sm:text-xl font-bold text-white truncate"
            >
              {effectiveName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span className="font-mono text-slate-200">{effectiveEmail}</span>
              <span className="inline-flex items-center gap-1 font-mono text-teal-400">
                <Globe className="w-3.5 h-3.5" />
                {user?.domain || targetUser?.domain || 'pending-setup.com'}
              </span>
              {user?.createdAt && (
                <span>Joined {new Date(user.createdAt).toLocaleDateString()}</span>
              )}
              {user?.lastActiveAt && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Last seen {new Date(user.lastActiveAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isOwner && !effectiveIsOwner && onToggleAdminRole && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleToggleAdmin}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer disabled:opacity-60 ${
                  effectiveRole === 'ADMIN'
                    ? 'bg-amber-950/40 text-amber-200 border-amber-700/50 hover:bg-amber-900/50'
                    : 'bg-[#060B19] text-slate-200 border-slate-700 hover:border-blue-500/60'
                }`}
              >
                {effectiveRole === 'ADMIN' ? (
                  <>
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>Remove Admin</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5 text-teal-400" />
                    <span>Make Admin</span>
                  </>
                )}
              </button>
            )}

            {effectiveWorkspaceId && onEnterWorkspace && (!effectiveIsOwner || isOwner) && (
              <button
                type="button"
                onClick={() => onEnterWorkspace(effectiveWorkspaceId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600/20 hover:bg-blue-600 text-blue-200 hover:text-white border border-blue-500/40 rounded-lg cursor-pointer"
              >
                <span>Open Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            {isOwner && !effectiveIsOwner && targetUser && onRemoveUser && (
              confirmRemove ? (
                <div className="inline-flex items-center gap-1.5 bg-red-950/60 border border-red-700/60 rounded-lg px-2 py-1">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleConfirmDelete}
                    className="px-2 py-0.5 text-[11px] font-semibold bg-red-600 hover:bg-red-500 text-white rounded cursor-pointer"
                  >
                    Confirm Remove
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setConfirmRemove(false)}
                    className="px-2 py-0.5 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRemove(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-300 bg-[#060B19] hover:bg-red-950/50 border border-slate-700 hover:border-red-700/60 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove User</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close user telemetry preview"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-6">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
              <span>Loading individual user telemetry &amp; click history...</span>
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl bg-red-950/40 border border-red-800/60 p-4 flex items-start gap-2.5 text-xs text-red-200">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          ) : preview && summary ? (
            <>
              {/* 6 Key Stats */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Total Actions</span>
                    <Activity className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                    {summary.totalActions}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">All recorded events</div>
                </div>

                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Page Views</span>
                    <Eye className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                    {summary.pageViews}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Sessions linked</div>
                </div>

                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Where Clicked</span>
                    <MousePointerClick className="w-3.5 h-3.5 text-teal-400" />
                  </div>
                  <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                    {summary.ctaClicks}
                  </div>
                  <div className="text-[11px] text-teal-400 mt-0.5">Buttons &amp; tabs</div>
                </div>

                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Conversion Rate</span>
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <div className="font-mono text-2xl font-bold text-teal-300 mt-1 tabular-nums">
                    {summary.conversionRatePct}%
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {summary.conversionsCount} key conversion{summary.conversionsCount === 1 ? '' : 's'}
                  </div>
                </div>

                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Audits &amp; Scans</span>
                    <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <div className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                    {summary.auditsCompleted + summary.liveScansRun}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {summary.exportsCount} export{summary.exportsCount === 1 ? '' : 's'}
                  </div>
                </div>

                <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Avg Load Speed</span>
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="font-mono text-xl font-bold text-white mt-1.5 tabular-nums">
                    {summary.avgLoadSpeedMs !== null ? `${summary.avgLoadSpeedMs} ms` : '—'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Observed LCP</div>
                </div>
              </div>

              {/* Where They Clicked + Top Sections & Sources */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 rounded-xl bg-[#0B1224] border border-slate-800 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-white">
                      Where This User Clicked (Top Targets)
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      {preview.topTargets.length} distinct targets
                    </span>
                  </div>
                  {preview.topTargets.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                            <th className="py-2.5 px-4">Clicked Button / Target</th>
                            <th className="py-2.5 px-3">Section</th>
                            <th className="py-2.5 px-3">Event</th>
                            <th className="py-2.5 px-4 text-right">Clicks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {preview.topTargets.map((item, idx) => (
                            <tr key={`${item.event}-${item.section}-${item.label}-${idx}`}>
                              <td className="py-2.5 px-4 font-medium text-white">
                                {item.label.replace(/_/g, ' ')}
                              </td>
                              <td className="py-2.5 px-3 text-slate-300 capitalize">
                                {item.section.replace(/_/g, ' ')}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                                {item.event}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono font-bold text-teal-300 tabular-nums">
                                {item.count}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No recorded clicks for this user yet. Activity appears live as they browse or
                      interact with their workspace.
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 space-y-5">
                  {/* Most Visited Sections */}
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-3">
                    <h3 className="font-display text-sm font-bold text-white">
                      Sections Visited
                    </h3>
                    {preview.topSections.length > 0 ? (
                      <div className="space-y-2">
                        {preview.topSections.map((sec) => (
                          <div
                            key={sec.section}
                            className="flex items-center justify-between rounded-lg bg-[#060B19] border border-slate-800 px-3 py-2 text-xs"
                          >
                            <span className="text-slate-200 capitalize">
                              {sec.section.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono font-semibold text-blue-300 tabular-nums">
                              {sec.count} actions
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No section interactions recorded yet.</p>
                    )}
                  </div>

                  {/* Attribution Sources & Linked Leads */}
                  <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-3">
                    <h3 className="font-display text-sm font-bold text-white">
                      Acquisition &amp; Lead Conversions
                    </h3>
                    {preview.topSources.length > 0 && (
                      <div className="space-y-1.5">
                        {preview.topSources.map((src) => (
                          <div
                            key={src.source}
                            className="flex items-center justify-between rounded-lg bg-[#060B19] border border-slate-800 px-3 py-2 text-xs"
                          >
                            <span className="text-slate-300 truncate">{src.source}</span>
                            <span className="font-mono text-teal-400 tabular-nums">
                              {src.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {preview.leads.length > 0 ? (
                      <div className="pt-2 border-t border-slate-800 space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-400">
                          Matched Form / Audit Submissions
                        </div>
                        {preview.leads.map((lead) => (
                          <div
                            key={lead.id}
                            className="flex items-center justify-between text-xs bg-[#060B19] border border-slate-800 rounded-lg px-3 py-2"
                          >
                            <span className="text-white uppercase font-semibold text-[11px]">
                              {lead.type} · <span className="font-mono lowercase text-teal-300">{lead.domain}</span>
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(lead.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      preview.topSources.length === 0 && (
                        <p className="text-xs text-slate-400">No attribution sources recorded yet.</p>
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Chronological User Activity Log */}
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-white">
                    Individual Activity Timeline
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Showing latest {preview.recentActivity.length} actions
                  </span>
                </div>
                {preview.recentActivity.length > 0 ? (
                  <div className="overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="w-full text-left border-collapse min-w-[640px] text-xs">
                      <thead className="sticky top-0 bg-[#0E1730]">
                        <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                          <th className="py-2.5 px-4">What Happened</th>
                          <th className="py-2.5 px-3">Section</th>
                          <th className="py-2.5 px-3">Path</th>
                          <th className="py-2.5 px-3">Source</th>
                          <th className="py-2.5 px-4 text-right">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {preview.recentActivity.map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2.5 px-4 text-white font-medium">
                              {formatTelemetryEventPlain(ev.event, ev.label)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-300 capitalize">
                              {ev.section.replace(/_/g, ' ')}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                              {ev.landingPath || '/'}
                            </td>
                            <td className="py-2.5 px-3 text-teal-300">{ev.source}</td>
                            <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {new Date(ev.timestamp).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No individual timeline events recorded yet for this account.
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
