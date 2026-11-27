import { useCallback, useEffect, useRef, useState } from 'react';
import {
  TrendingUp,
  Users,
  DollarSign,
  UserMinus,
  Megaphone,
  Layers,
  Sparkles,
  Lightbulb,
  Download,
  RefreshCw,
  Calendar,
  Plus,
  Trash2,
  AlertTriangle,
  Loader2,
  ShieldAlert,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  FileJson,
} from 'lucide-react';
import { callAdminConsole } from '../lib/supabaseApi';
import type {
  BusinessIntelligenceReport,
  DateRangePreset,
  ManagedUser,
} from '../types/admin';

interface OwnerBiSectionProps {
  users: ManagedUser[];
  onRefreshConsole: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

function fmtCurrency(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return 'Insufficient data';
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: val % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function fmtPct(val: number | null | undefined, suffix = '%'): string {
  if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
  return `${val}${suffix}`;
}

function DeltaBadge({ deltaPct }: { deltaPct: number | null }) {
  if (deltaPct === null) {
    return <span className="text-[10px] text-slate-500">No prior baseline</span>;
  }
  const positive = deltaPct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
        positive ? 'text-teal-400' : 'text-amber-300'
      }`}
    >
      {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {positive ? '+' : ''}
      {deltaPct}% vs prior
    </span>
  );
}

function BadgeKind({ kind }: { kind: 'ACTUAL' | 'ESTIMATE' | 'FORECAST' }) {
  const styles =
    kind === 'ACTUAL'
      ? 'bg-teal-950/60 text-teal-300 border-teal-700/50'
      : kind === 'FORECAST'
      ? 'bg-blue-950/60 text-blue-300 border-blue-700/50'
      : 'bg-amber-950/60 text-amber-300 border-amber-700/50';
  return (
    <span className={`px-1.5 py-0.5 text-[9px] font-bold tracking-wider rounded border ${styles}`}>
      {kind}
    </span>
  );
}

export function OwnerBiSection({
  users,
  onRefreshConsole,
  onError,
  onNotice,
}: OwnerBiSectionProps) {
  const [preset, setPreset] = useState<DateRangePreset>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const [report, setReport] = useState<BusinessIntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoverBucketIdx, setHoverBucketIdx] = useState<number | null>(null);

  // Campaign Spend Form state
  const [showCampaignForm, setShowCampaignForm] = useState(false);
  const [campChannel, setCampChannel] = useState('google');
  const [campName, setCampName] = useState('');
  const [campSpend, setCampSpend] = useState('');
  const [campStart, setCampStart] = useState(customStart);
  const [campEnd, setCampEnd] = useState(customEnd);
  const [campNotes, setCampNotes] = useState('');
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Lifecycle Event Recording Form state
  const [showEventForm, setShowEventForm] = useState(false);
  const [evtWorkspaceId, setEvtWorkspaceId] = useState('');
  const [evtType, setEvtType] = useState<
    'trial_started' | 'trial_converted' | 'renewed' | 'renewal_failed' | 'canceled'
  >('renewed');
  const [evtCancelReason, setEvtCancelReason] = useState('Too expensive');
  const [savingEvent, setSavingEvent] = useState(false);

  const customerWorkspaces = users.filter((u) => !u.isOwner && u.role === 'CUSTOMER');
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const inFlightBiRef = useRef(false);

  const fetchBiReport = useCallback(
    async (nextPreset: DateRangePreset, startStr?: string, endStr?: string) => {
      if (inFlightBiRef.current) return;
      inFlightBiRef.current = true;
      setLoading(true);
      onErrorRef.current('');
      try {
        const res = await callAdminConsole<{ report: BusinessIntelligenceReport }>('bi-report', {
          dateRangePreset: nextPreset,
          startDate: startStr,
          endDate: endStr,
        });
        if (!res.data?.report) {
          onErrorRef.current(res.error || 'Failed to compute Business Intelligence report.');
          return;
        }
        setReport(res.data.report);
      } catch {
        onErrorRef.current('Network error loading Business Intelligence report.');
      } finally {
        inFlightBiRef.current = false;
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchBiReport(preset, preset === 'custom' ? customStart : undefined, preset === 'custom' ? customEnd : undefined);
  }, [fetchBiReport, preset]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApplyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    setPreset('custom');
    void fetchBiReport('custom', customStart, customEnd);
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCampaign(true);
    onError('');
    try {
      const res = await callAdminConsole('create-campaign', {
        channel: campChannel.trim(),
        campaignName: campName.trim(),
        spendDollars: Number(campSpend),
        periodStart: campStart,
        periodEnd: campEnd,
        notes: campNotes.trim(),
      });
      if (res.error) {
        onError(res.error);
        return;
      }
      setCampName('');
      setCampSpend('');
      setCampNotes('');
      setShowCampaignForm(false);
      await fetchBiReport(preset, preset === 'custom' ? customStart : undefined, preset === 'custom' ? customEnd : undefined);
      onNotice('Campaign spend recorded cleanly in Supabase.');
    } catch {
      onError('Unable to save campaign spend.');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    onError('');
    const res = await callAdminConsole('delete-campaign', { id });
    if (res.error) {
      onError(res.error);
      return;
    }
    await fetchBiReport(preset, preset === 'custom' ? customStart : undefined, preset === 'custom' ? customEnd : undefined);
    onNotice('Campaign spend entry removed.');
  };

  const handleRecordEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evtWorkspaceId) return;
    setSavingEvent(true);
    onError('');
    try {
      const res = await callAdminConsole('record-subscription-event', {
        workspaceId: evtWorkspaceId,
        eventType: evtType,
        cancellationReason: evtType === 'canceled' ? evtCancelReason : undefined,
      });
      if (res.error) {
        onError(res.error);
        return;
      }
      setShowEventForm(false);
      await Promise.all([
        onRefreshConsole(),
        fetchBiReport(preset, preset === 'custom' ? customStart : undefined, preset === 'custom' ? customEnd : undefined),
      ]);
      onNotice(`Recorded "${evtType.replace(/_/g, ' ')}" subscription lifecycle event.`);
    } catch {
      onError('Unable to record subscription event.');
    } finally {
      setSavingEvent(false);
    }
  };

  const exportBiCsv = () => {
    if (!report) return;
    const rows: string[][] = [
      ['Section', 'Metric', 'Type', 'Value', 'Comparison / Formula'],
      ['Window', 'Range Start', 'ACTUAL', report.range.startIso, `${report.range.days} days`],
      ['Window', 'Range End', 'ACTUAL', report.range.endIso, ''],
      ['Customer Analytics', 'Total Customers', 'ACTUAL', String(report.customerAnalytics.totalCustomers), 'COUNT(profiles role=CUSTOMER)'],
      ['Customer Analytics', 'New Registrations', 'ACTUAL', String(report.customerAnalytics.newRegistrations.current), `Prior: ${report.customerAnalytics.newRegistrations.previous}`],
      ['Customer Analytics', 'Active Customers (30d)', 'ACTUAL', String(report.customerAnalytics.activeCustomers), 'Active status + activity <= 30d'],
      ['Customer Analytics', 'Inactive Customers', 'ACTUAL', String(report.customerAnalytics.inactiveCustomers), `${report.customerAnalytics.dormantCustomers} dormant / ${report.customerAnalytics.suspendedCustomers} suspended`],
      ['Customer Analytics', 'Customer Growth %', 'ACTUAL', fmtPct(report.customerAnalytics.customerGrowthPct), '(End - Start) / Start'],
      ['Customer Analytics', 'Acquisition Rate (/day)', 'ACTUAL', String(report.customerAnalytics.acquisitionPerDay), 'New Registrations / Range Days'],
      ['Churn Analytics', 'Customer Churn Rate %', 'ACTUAL', fmtPct(report.churnAnalytics.customerChurnRatePct), 'Churned / Active Baseline'],
      ['Churn Analytics', 'Subscription Cancellations', 'ACTUAL', String(report.churnAnalytics.subscriptionCancellations.current), `Prior: ${report.churnAnalytics.subscriptionCancellations.previous}`],
      ['Churn Analytics', 'Revenue Churn Rate %', 'ACTUAL', fmtPct(report.churnAnalytics.revenueChurnRatePct), '(Churned + Downgrade MRR) / Starting MRR'],
      ['Churn Analytics', 'Retention Rate %', 'ACTUAL', fmtPct(report.churnAnalytics.retentionRatePct), '100 - Customer Churn Rate'],
      ['Churn Analytics', 'Mean Observed Tenure (mo)', 'ACTUAL', report.churnAnalytics.observedMeanTenureMonths !== null ? String(report.churnAnalytics.observedMeanTenureMonths) : 'N/A', 'Observed customer age'],
      ['Churn Analytics', 'Estimated Lifespan (mo)', 'ESTIMATE', report.churnAnalytics.estimatedLifespanMonths !== null ? String(report.churnAnalytics.estimatedLifespanMonths) : 'Insufficient churn history', '1 / Monthly Churn Rate'],
      ['Churn Analytics', 'Customer LTV ($)', 'ESTIMATE', fmtCurrency(report.churnAnalytics.estimatedLtvDollars), 'Paid ARPU * Estimated Lifespan'],
      ['Revenue Analytics', 'MRR ($)', 'ACTUAL', fmtCurrency(report.revenueAnalytics.mrrDollars), 'SUM active customer monthly prices'],
      ['Revenue Analytics', 'ARR ($)', 'ACTUAL', fmtCurrency(report.revenueAnalytics.arrDollars), 'MRR * 12'],
      ['Revenue Analytics', 'ARPU Paid ($)', 'ACTUAL', fmtCurrency(report.revenueAnalytics.arpuPaidDollars), 'MRR / Paying Customers'],
      ['Revenue Analytics', 'Expansion MRR ($ Upgrades)', 'ACTUAL', fmtCurrency(report.revenueAnalytics.expansionMrrDollars), `${report.revenueAnalytics.upgradesCount} upgrades`],
      ['Revenue Analytics', 'Contraction MRR ($ Downgrades)', 'ACTUAL', fmtCurrency(report.revenueAnalytics.contractionMrrDollars), `${report.revenueAnalytics.downgradesCount} downgrades`],
      ['Revenue Analytics', 'Recognized Period Revenue ($)', 'ACTUAL', fmtCurrency(report.revenueAnalytics.recognizedRevenuePeriodDollars), 'Paid activations/renewals/upgrades in window'],
      ['Revenue Analytics', 'Projected MRR (3 Months)', 'FORECAST', fmtCurrency(report.revenueAnalytics.projectedMrr3MonthsDollars), 'Compounded observed monthly net growth'],
      ['Revenue Analytics', 'Projected ARR (12 Months)', 'FORECAST', fmtCurrency(report.revenueAnalytics.projectedArr12MonthsDollars), 'Compounded 12-month annualized run rate'],
      ['Marketing Performance', 'Website Traffic (Page Views)', 'ACTUAL', String(report.marketingPerformance.websiteTraffic.current), `Prior: ${report.marketingPerformance.websiteTraffic.previous}`],
      ['Marketing Performance', 'Lead Generation', 'ACTUAL', String(report.marketingPerformance.leadGeneration.current), `${report.marketingPerformance.auditLeads} audit / ${report.marketingPerformance.registerLeads} register`],
      ['Marketing Performance', 'Lead-to-Customer Conversion %', 'ACTUAL', fmtPct(report.marketingPerformance.leadToCustomerRatePct), 'New Customers / Total Leads'],
      ['Marketing Performance', 'Total Marketing Spend ($)', 'ACTUAL', fmtCurrency(report.marketingPerformance.totalSpendDollars), 'SUM marketing_campaigns spend'],
      ['Marketing Performance', 'Customer Acquisition Cost (CAC)', 'ACTUAL', fmtCurrency(report.marketingPerformance.cacDollars), 'Total Spend / New Customers'],
      ['Marketing Performance', 'Marketing ROI %', 'ACTUAL', fmtPct(report.marketingPerformance.marketingRoiPct), '(Attributed ARR - Spend) / Spend'],
      ['Subscription Analytics', 'Trial-to-Paid Conversion %', 'ACTUAL', fmtPct(report.subscriptionAnalytics.trialToPaidRatePct), `${report.subscriptionAnalytics.trialConversions} / ${report.subscriptionAnalytics.trialStarts}`],
      ['Subscription Analytics', 'Renewal Rate %', 'ACTUAL', fmtPct(report.subscriptionAnalytics.renewalRatePct), `${report.subscriptionAnalytics.renewalsSucceeded} succeeded / ${report.subscriptionAnalytics.failedRenewals} failed`],
    ];

    for (const hv of report.growthIntelligence.highValueCustomers) {
      rows.push([
        'High-Value Customer (Privacy Masked)',
        `${hv.company} (${hv.maskedContact})`,
        'ACTUAL',
        `$${hv.mrrDollars}/mo`,
        `Plan: ${hv.plan} | Tenure: ${hv.tenureMonths}mo | Realized: $${hv.realizedRevenueDollars}`,
      ]);
    }
    for (const rec of report.marketingStrategy.recommendations) {
      rows.push(['Strategy Recommendation', rec.title, rec.category, rec.priority, `${rec.evidence} -> ${rec.action}`]);
    }

    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aeobeacon-owner-bi-${report.range.preset}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotice('Exported privacy-safe Executive Business Intelligence CSV report.');
  };

  const exportBiJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aeobeacon-owner-bi-${report.range.preset}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    onNotice('Exported structured Business Intelligence JSON report.');
  };

  if (loading && !report) {
    return (
      <div className="py-16 flex items-center justify-center gap-3 text-sm text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
        <span>Computing OWNER SaaS Business Intelligence from Supabase...</span>
      </div>
    );
  }

  if (!report) return null;

  const {
    customerAnalytics: cust,
    churnAnalytics: churn,
    revenueAnalytics: rev,
    marketingPerformance: mkt,
    subscriptionAnalytics: sub,
    growthIntelligence: growth,
    marketingStrategy: strat,
  } = report;

  const maxMrrPoint = Math.max(10, ...growth.timeSeries.map((b) => b.mrrDollars));
  const maxGrowthEvent = Math.max(
    1,
    ...growth.timeSeries.map((b) => Math.max(b.registrations, b.cancellations, b.leads))
  );
  const hoveredBucket = hoverBucketIdx !== null ? growth.timeSeries[hoverBucketIdx] : null;

  return (
    <div className="space-y-6">
      {/* Header + Date Filter Controls + Export Controls */}
      <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                OWNER SaaS Business Intelligence &amp; Marketing Analytics
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-bold tracking-wider rounded border bg-teal-950/60 text-teal-300 border-teal-700/50">
                OWNER-ONLY
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Calculated directly from PostgreSQL <span className="font-mono text-slate-300">profiles</span>,{' '}
              <span className="font-mono text-slate-300">customers</span>,{' '}
              <span className="font-mono text-slate-300">subscription_events</span>,{' '}
              <span className="font-mono text-slate-300">marketing_campaigns</span>, and{' '}
              <span className="font-mono text-slate-300">analytics_events</span>. Actuals, estimates, and forecasts are explicitly separated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchBiReport(preset, preset === 'custom' ? customStart : undefined, preset === 'custom' ? customEnd : undefined)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#060B19] hover:bg-[#111A36] border border-slate-700 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={exportBiCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export BI CSV</span>
            </button>
            <button
              type="button"
              onClick={exportBiJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#060B19] hover:bg-[#111A36] border border-slate-700 rounded-lg cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-teal-400" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs text-slate-400 mr-1">
              <Calendar className="w-3.5 h-3.5 text-teal-400" />
              Window:
            </span>
            {(
              [
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
                { id: '90d', label: '90 Days' },
                { id: '12m', label: '12 Months' },
                { id: 'custom', label: 'Custom Range' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  preset === opt.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#060B19] text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === 'custom' ? (
            <form onSubmit={handleApplyCustomRange} className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Start date"
                className="px-2.5 py-1.5 bg-[#060B19] border border-slate-700 rounded-md text-white font-mono"
              />
              <span className="text-slate-500">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="End date"
                className="px-2.5 py-1.5 bg-[#060B19] border border-slate-700 rounded-md text-white font-mono"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white font-semibold rounded-md cursor-pointer"
              >
                Apply
              </button>
            </form>
          ) : (
            <div className="text-[11px] font-mono text-slate-400">
              {report.range.startIso.slice(0, 10)} → {report.range.endIso.slice(0, 10)} ({report.range.days}d · compared against prior {report.range.days}d)
            </div>
          )}
        </div>
      </div>

      {/* Section 1: Customer Analytics */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-400" />
            <h3 className="font-display text-base font-bold text-white">1. Customer Analytics</h3>
            <BadgeKind kind="ACTUAL" />
          </div>
          <span className="text-[11px] text-slate-400">Excludes OWNER/ADMIN staff accounts</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-1">
            <div className="text-[11px] text-slate-400">Total Customers</div>
            <div className="font-mono text-2xl font-bold text-white tabular-nums">{cust.totalCustomers}</div>
            <div className="text-[10px] text-slate-400">Cumulative CUSTOMER accounts</div>
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-1">
            <div className="text-[11px] text-slate-400">New Registrations</div>
            <div className="font-mono text-2xl font-bold text-white tabular-nums">{cust.newRegistrations.current}</div>
            <DeltaBadge deltaPct={cust.newRegistrations.deltaPct} />
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-1">
            <div className="text-[11px] text-slate-400">Active Customers</div>
            <div className="font-mono text-2xl font-bold text-teal-300 tabular-nums">{cust.activeCustomers}</div>
            <div className="text-[10px] text-slate-400">Active &amp; seen &le; 30d</div>
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-1">
            <div className="text-[11px] text-slate-400">Inactive Customers</div>
            <div className="font-mono text-2xl font-bold text-amber-300 tabular-nums">{cust.inactiveCustomers}</div>
            <div className="text-[10px] text-slate-400">
              {cust.dormantCustomers} dormant · {cust.suspendedCustomers} suspended
            </div>
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-1">
            <div className="text-[11px] text-slate-400">Customer Growth</div>
            <div className="font-mono text-2xl font-bold text-white tabular-nums">
              {cust.customerGrowthPct !== null ? `${cust.customerGrowthPct}%` : 'N/A'}
            </div>
            <div className="text-[10px] text-slate-400">(End − Start) / Start</div>
          </div>
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-1">
            <div className="text-[11px] text-slate-400">Acquisition Rate</div>
            <div className="font-mono text-2xl font-bold text-white tabular-nums">
              {cust.acquisitionPerDay}/day
            </div>
            <div className="text-[10px] text-slate-400">
              {cust.visitorToCustomerRatePct !== null
                ? `${cust.visitorToCustomerRatePct}% of visitors`
                : 'No visitor baseline'}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2 & Section 3 Grid: Revenue Analytics & Churn Analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Section 3: Revenue Analytics */}
        <section className="xl:col-span-7 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-teal-400" />
              <h3 className="font-display text-base font-bold text-white">3. Revenue Analytics</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <BadgeKind kind="ACTUAL" />
              <BadgeKind kind="FORECAST" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>MRR</span>
                <BadgeKind kind="ACTUAL" />
              </div>
              <div className="font-mono text-xl font-bold text-teal-300 tabular-nums">
                {fmtCurrency(rev.mrrDollars)}
              </div>
              <div className="text-[10px] text-slate-500">Active paid monthly subscriptions</div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>ARR</span>
                <BadgeKind kind="ACTUAL" />
              </div>
              <div className="font-mono text-xl font-bold text-white tabular-nums">
                {fmtCurrency(rev.arrDollars)}
              </div>
              <div className="text-[10px] text-slate-500">MRR &times; 12</div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>ARPU (Paid)</span>
                <BadgeKind kind="ACTUAL" />
              </div>
              <div className="font-mono text-xl font-bold text-white tabular-nums">
                {fmtCurrency(rev.arpuPaidDollars)}
              </div>
              <div className="text-[10px] text-slate-500">
                All-customer ARPU: {fmtCurrency(rev.arpuTotalDollars)}
              </div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Upgrades / Expansion</div>
              <div className="font-mono text-lg font-bold text-teal-300 tabular-nums">
                +{fmtCurrency(rev.expansionMrrDollars)}
              </div>
              <div className="text-[10px] text-slate-500">{rev.upgradesCount} plan upgrades</div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Downgrades / Churn MRR</div>
              <div className="font-mono text-lg font-bold text-amber-300 tabular-nums">
                -{fmtCurrency(rev.contractionMrrDollars + rev.churnedMrrDollars)}
              </div>
              <div className="text-[10px] text-slate-500">
                {rev.downgradesCount} downgrades · Net: {rev.netMrrMovementDollars >= 0 ? '+' : ''}
                {fmtCurrency(rev.netMrrMovementDollars)}
              </div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-blue-500/30 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Projected ARR (12m)</span>
                <BadgeKind kind="FORECAST" />
              </div>
              <div className="font-mono text-lg font-bold text-blue-300 tabular-nums">
                {fmtCurrency(rev.projectedArr12MonthsDollars)}
              </div>
              <div className="text-[10px] text-slate-400">
                3m MRR est: {fmtCurrency(rev.projectedMrr3MonthsDollars)}
                {rev.monthlyNetGrowthRatePct !== null ? ` (${rev.monthlyNetGrowthRatePct}%/mo)` : ''}
              </div>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 bg-[#060B19] border border-slate-800 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              Recognized Period Event Revenue (<span className="font-mono text-white">renewed + activated + trial_converted</span>):
            </span>
            <span className="font-mono font-bold text-white">{fmtCurrency(rev.recognizedRevenuePeriodDollars)}</span>
          </div>
        </section>

        {/* Section 2: Churn Analytics */}
        <section className="xl:col-span-5 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserMinus className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">2. Churn Analytics</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <BadgeKind kind="ACTUAL" />
              <BadgeKind kind="ESTIMATE" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Customer Churn Rate</div>
              <div className="font-mono text-xl font-bold text-white tabular-nums">
                {fmtPct(churn.customerChurnRatePct)}
              </div>
              <div className="text-[10px] text-slate-500">
                Retention: {fmtPct(churn.retentionRatePct)} · {churn.subscriptionCancellations.current} cancels
              </div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Revenue Churn Rate</div>
              <div className="font-mono text-xl font-bold text-white tabular-nums">
                {fmtPct(churn.revenueChurnRatePct)}
              </div>
              <div className="text-[10px] text-slate-500">(Churn + Contraction) / Start MRR</div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-amber-500/30 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Customer LTV</span>
                <BadgeKind kind="ESTIMATE" />
              </div>
              <div className="font-mono text-lg font-bold text-amber-300 tabular-nums">
                {fmtCurrency(churn.estimatedLtvDollars)}
              </div>
              <div className="text-[10px] text-slate-400">Formula: Paid ARPU &divide; Monthly Churn</div>
            </div>

            <div className="rounded-lg bg-[#060B19] border border-amber-500/30 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Avg Lifespan</span>
                <BadgeKind kind="ESTIMATE" />
              </div>
              <div className="font-mono text-lg font-bold text-white tabular-nums">
                {churn.estimatedLifespanMonths !== null
                  ? `${churn.estimatedLifespanMonths} mo`
                  : 'Insufficient churn'}
              </div>
              <div className="text-[10px] text-slate-400">
                Observed mean tenure: {churn.observedMeanTenureMonths !== null ? `${churn.observedMeanTenureMonths} mo` : 'N/A'}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">Cancellation &amp; Suspension Reasons</div>
            {churn.cancellationReasons.length > 0 ? (
              <div className="space-y-1.5">
                {churn.cancellationReasons.map((r) => (
                  <div key={r.reason} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-200">{r.reason}</span>
                      <span className="font-mono text-amber-300">
                        {r.count} ({r.sharePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#060B19] overflow-hidden">
                      <div style={{ width: `${r.sharePct}%` }} className="h-full bg-amber-400 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Zero cancellations recorded in this date window.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Section 4: Marketing Performance + Campaign Spend Tracker */}
      <section className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-blue-400" />
              <h3 className="font-display text-base font-bold text-white">4. Marketing Performance &amp; Channel ROI</h3>
              <BadgeKind kind="ACTUAL" />
            </div>
            <p className="text-xs text-slate-400">
              CAC = Total Recorded Spend &divide; New Customers. Marketing ROI = ((Attributed ARR &minus; Spend) &divide; Spend) &times; 100.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCampaignForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111A36] hover:bg-[#1A264B] border border-slate-700 rounded-lg cursor-pointer self-start"
          >
            <Plus className="w-3.5 h-3.5 text-teal-400" />
            <span>{showCampaignForm ? 'Close Spend Form' : 'Log Campaign Spend'}</span>
          </button>
        </div>

        {showCampaignForm && (
          <form
            onSubmit={handleCreateCampaign}
            className="rounded-xl bg-[#060B19] border border-blue-500/40 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Channel (matches UTM source)</label>
              <input
                type="text"
                required
                value={campChannel}
                onChange={(e) => setCampChannel(e.target.value)}
                placeholder="google"
                className="w-full px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Campaign Name</label>
              <input
                type="text"
                required
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="AI Search Q4"
                className="w-full px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Spend (USD $)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={campSpend}
                onChange={(e) => setCampSpend(e.target.value)}
                placeholder="500"
                className="w-full px-3 py-2 text-xs font-mono bg-[#0B1224] border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Period Start</label>
              <input
                type="date"
                required
                value={campStart}
                onChange={(e) => setCampStart(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B1224] border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Period End</label>
              <input
                type="date"
                required
                value={campEnd}
                onChange={(e) => setCampEnd(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B1224] border border-slate-700 rounded-lg text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingCampaign}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {savingCampaign ? 'Saving...' : 'Save Campaign Spend'}
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
            <div className="text-[11px] text-slate-400">Website Traffic</div>
            <div className="font-mono text-xl font-bold text-white tabular-nums">{mkt.websiteTraffic.current}</div>
            <DeltaBadge deltaPct={mkt.websiteTraffic.deltaPct} />
          </div>
          <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
            <div className="text-[11px] text-slate-400">Leads Generated</div>
            <div className="font-mono text-xl font-bold text-white tabular-nums">{mkt.leadGeneration.current}</div>
            <div className="text-[10px] text-slate-400">
              {mkt.auditLeads} audits · {mkt.registerLeads} signups
            </div>
          </div>
          <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
            <div className="text-[11px] text-slate-400">Lead-to-Customer</div>
            <div className="font-mono text-xl font-bold text-teal-300 tabular-nums">
              {fmtPct(mkt.leadToCustomerRatePct)}
            </div>
            <div className="text-[10px] text-slate-400">
              Visitor→Lead: {fmtPct(mkt.visitorToLeadRatePct)}
            </div>
          </div>
          <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
            <div className="text-[11px] text-slate-400">Recorded Spend</div>
            <div className="font-mono text-xl font-bold text-white tabular-nums">
              {fmtCurrency(mkt.totalSpendDollars)}
            </div>
            <div className="text-[10px] text-slate-400">{mkt.campaigns.length} active campaign(s)</div>
          </div>
          <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
            <div className="text-[11px] text-slate-400">Customer Acq. Cost (CAC)</div>
            <div className="font-mono text-lg font-bold text-white tabular-nums">
              {fmtCurrency(mkt.cacDollars)}
            </div>
            <div className="text-[10px] text-slate-400">Requires campaign spend</div>
          </div>
          <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
            <div className="text-[11px] text-slate-400">Marketing ROI</div>
            <div className="font-mono text-lg font-bold text-teal-300 tabular-nums">
              {fmtPct(mkt.marketingRoiPct)}
            </div>
            <div className="text-[10px] text-slate-400">Attributed ARR vs spend</div>
          </div>
        </div>

        {/* Channel Attribution Table */}
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left border-collapse min-w-[700px] text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#060B19] text-[11px] text-slate-400">
                <th className="py-2.5 px-4">Acquisition Channel</th>
                <th className="py-2.5 px-3">Visits</th>
                <th className="py-2.5 px-3">New Customers</th>
                <th className="py-2.5 px-3">Visitor→Cust %</th>
                <th className="py-2.5 px-3">Recorded Spend</th>
                <th className="py-2.5 px-3">Channel CAC</th>
                <th className="py-2.5 px-3">Attributed MRR</th>
                <th className="py-2.5 px-4 text-right">Channel ROI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {mkt.channels.length > 0 ? (
                mkt.channels.map((ch) => (
                  <tr key={ch.channel} className="hover:bg-[#0E1730]/50">
                    <td className="py-2.5 px-4 font-semibold text-white">{ch.channel}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{ch.visits}</td>
                    <td className="py-2.5 px-3 font-mono text-white">{ch.customersAcquired}</td>
                    <td className="py-2.5 px-3 font-mono text-teal-300">{fmtPct(ch.conversionPct)}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{fmtCurrency(ch.spendDollars)}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{fmtCurrency(ch.cacDollars)}</td>
                    <td className="py-2.5 px-3 font-mono text-teal-300">{fmtCurrency(ch.attributedMrrDollars)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-200">{fmtPct(ch.roiPct)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    No traffic or UTM attribution data recorded in this range yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {mkt.campaigns.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">Logged Spend Ledger in Range</div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {mkt.campaigns.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#060B19] border border-slate-800 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{c.campaignName}</div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {c.channel} · {fmtCurrency(c.spendDollars)} ({c.periodStart} → {c.periodEnd})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCampaign(c.id)}
                    aria-label={`Delete ${c.campaignName}`}
                    className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 5: Subscription Analytics */}
      <section className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-teal-400" />
            <h3 className="font-display text-base font-bold text-white">5. Subscription Lifecycle &amp; Plan Analytics</h3>
            <BadgeKind kind="ACTUAL" />
          </div>
          {customerWorkspaces.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!evtWorkspaceId && customerWorkspaces[0]) setEvtWorkspaceId(customerWorkspaces[0].id);
                setShowEventForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#111A36] hover:bg-[#1A264B] border border-slate-700 rounded-lg cursor-pointer self-start"
            >
              <Plus className="w-3.5 h-3.5 text-teal-400" />
              <span>{showEventForm ? 'Close Event Logger' : 'Record Lifecycle Event'}</span>
            </button>
          )}
        </div>

        {showEventForm && customerWorkspaces.length > 0 && (
          <form
            onSubmit={handleRecordEvent}
            className="rounded-xl bg-[#060B19] border border-blue-500/40 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Customer Workspace</label>
              <select
                value={evtWorkspaceId}
                onChange={(e) => setEvtWorkspaceId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white"
              >
                {customerWorkspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.company} ({w.plan})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Billing Event Type</label>
              <select
                value={evtType}
                onChange={(e) =>
                  setEvtType(
                    e.target.value as
                      | 'trial_started'
                      | 'trial_converted'
                      | 'renewed'
                      | 'renewal_failed'
                      | 'canceled'
                  )
                }
                className="w-full px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white"
              >
                <option value="trial_started">Trial Started</option>
                <option value="trial_converted">Trial Converted to Paid</option>
                <option value="renewed">Subscription Renewed</option>
                <option value="renewal_failed">Failed Renewal</option>
                <option value="canceled">Subscription Canceled</option>
              </select>
            </div>
            {evtType === 'canceled' && (
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">Cancellation Reason</label>
                <input
                  type="text"
                  value={evtCancelReason}
                  onChange={(e) => setEvtCancelReason(e.target.value)}
                  placeholder="Too expensive / Low ROI"
                  className="w-full px-3 py-2 text-xs bg-[#0B1224] border border-slate-700 rounded-lg text-white"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={savingEvent}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
            >
              {savingEvent ? 'Recording...' : 'Save Lifecycle Event'}
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Customers by Plan &amp; Popularity</span>
              <span>Most popular: <strong className="text-white">{sub.mostPopularPlan ?? 'N/A'}</strong></span>
            </div>
            {sub.planDistribution.map((p) => (
              <div key={p.plan} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-200 font-medium">{p.label}</span>
                  <span className="font-mono text-slate-300">
                    {p.count} ({p.sharePct}%) · {fmtCurrency(p.mrrDollars)} MRR
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#060B19] overflow-hidden">
                  <div
                    style={{ width: `${Math.max(p.count > 0 ? 6 : 0, p.sharePct)}%` }}
                    className={`h-full rounded-full ${
                      p.plan === 'agency'
                        ? 'bg-teal-400'
                        : p.plan === 'growth'
                        ? 'bg-blue-500'
                        : p.plan === 'enterprise'
                        ? 'bg-indigo-400'
                        : 'bg-slate-600'
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Trial-to-Paid Conversion</div>
              <div className="font-mono text-xl font-bold text-teal-300 tabular-nums">
                {fmtPct(sub.trialToPaidRatePct)}
              </div>
              <div className="text-[10px] text-slate-500">
                {sub.trialConversions} converted / {sub.trialStarts} trials started
              </div>
            </div>
            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Renewal Rate</div>
              <div className="font-mono text-xl font-bold text-white tabular-nums">
                {fmtPct(sub.renewalRatePct)}
              </div>
              <div className="text-[10px] text-slate-500">
                {sub.renewalsSucceeded} renewed · {sub.failedRenewals} failed
              </div>
            </div>
            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Failed Renewals</div>
              <div className="font-mono text-xl font-bold text-amber-300 tabular-nums">{sub.failedRenewals}</div>
              <div className="text-[10px] text-slate-500">Past-due risk queue</div>
            </div>
            <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3.5 space-y-1">
              <div className="text-[11px] text-slate-400">Subscription Upgrades</div>
              <div className="font-mono text-xl font-bold text-teal-300 tabular-nums">{sub.subscriptionUpgrades}</div>
              <div className="text-[10px] text-slate-500">{sub.payingCustomers} paying customers total</div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 6: Growth Intelligence (Charts + Forecasts + Risk + High-Value Cohorts) */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-400" />
            <h3 className="font-display text-base font-bold text-white">6. Growth Intelligence &amp; Forecasting</h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Dashed chart segments mark forecasted months; risk scores are deterministic heuristics.
          </span>
        </div>

        {/* Comparison & Trajectory Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Chart A: Actual MRR + Forecast Trajectory */}
          <div className="lg:col-span-7 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white">
                  MRR Trajectory &amp; 3-Month Revenue Forecast
                </h4>
                <p className="text-[11px] text-slate-400">
                  Solid bars = Actual MRR · Dashed slate/blue bars = Forecasted MRR
                </p>
              </div>
              {hoveredBucket && (
                <div className="text-[11px] font-mono bg-[#060B19] border border-slate-700 px-2.5 py-1 rounded text-teal-300">
                  {hoveredBucket.bucketLabel}: {fmtCurrency(hoveredBucket.mrrDollars)}
                </div>
              )}
            </div>

            <div className="h-44 flex items-end gap-2 pt-4 px-1">
              {growth.timeSeries.map((pt, idx) => {
                const heightPct = Math.max(6, Math.round((pt.mrrDollars / maxMrrPoint) * 100));
                return (
                  <div
                    key={`${pt.bucketLabel}-${idx}`}
                    onMouseEnter={() => setHoverBucketIdx(idx)}
                    onMouseLeave={() => setHoverBucketIdx(null)}
                    className="flex-1 flex flex-col items-center gap-1.5 min-w-0 group cursor-pointer"
                  >
                    <span className="text-[10px] font-mono text-slate-400 group-hover:text-white truncate">
                      {pt.mrrDollars > 0 ? `$${Math.round(pt.mrrDollars)}` : '$0'}
                    </span>
                    <div className="w-full h-28 flex items-end">
                      <div
                        style={{ height: `${pt.mrrDollars > 0 ? heightPct : 4}%` }}
                        className={`w-full rounded-t-md transition-all ${
                          pt.isForecast
                            ? 'bg-blue-500/30 border border-dashed border-blue-400'
                            : 'bg-gradient-to-t from-blue-600 to-teal-400'
                        }`}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 truncate w-full text-center">
                      {pt.bucketLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Chart B: Period-over-Period Comparison Chart */}
          <div className="lg:col-span-5 rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-white">
                Current vs Previous Equal Period
              </h4>
              <BadgeKind kind="ACTUAL" />
            </div>

            <div className="space-y-3.5">
              {growth.periodComparison.map((row) => {
                const scaleMax = Math.max(1, row.current, row.previous);
                const curPct = Math.round((row.current / scaleMax) * 100);
                const prevPct = Math.round((row.previous / scaleMax) * 100);
                return (
                  <div key={row.metric} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-200 font-medium">{row.metric}</span>
                      <span className="font-mono text-slate-300">
                        <strong className="text-teal-300">{row.current}</strong> vs {row.previous}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 rounded bg-[#060B19] overflow-hidden">
                        <div style={{ width: `${row.current > 0 ? Math.max(5, curPct) : 0}%` }} className="h-full bg-teal-400 rounded" />
                      </div>
                      <div className="h-1.5 rounded bg-[#060B19] overflow-hidden">
                        <div style={{ width: `${row.previous > 0 ? Math.max(5, prevPct) : 0}%` }} className="h-full bg-slate-600 rounded" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Registrations vs Cancellations Spark Bars */}
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="text-[11px] text-slate-400">
                Customer Signups (Teal) vs Cancellations (Amber)
              </div>
              <div className="h-14 flex items-end gap-1.5">
                {growth.timeSeries
                  .filter((b) => !b.isForecast)
                  .map((pt, idx) => (
                    <div key={idx} className="flex-1 flex items-end gap-0.5 h-full">
                      <div
                        style={{ height: `${pt.registrations > 0 ? Math.max(12, Math.round((pt.registrations / maxGrowthEvent) * 100)) : 4}%` }}
                        className="flex-1 bg-teal-400 rounded-t"
                        title={`${pt.bucketLabel}: ${pt.registrations} registrations`}
                      />
                      <div
                        style={{ height: `${pt.cancellations > 0 ? Math.max(12, Math.round((pt.cancellations / maxGrowthEvent) * 100)) : 4}%` }}
                        className="flex-1 bg-amber-400 rounded-t"
                        title={`${pt.bucketLabel}: ${pt.cancellations} cancellations`}
                      />
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>

        {/* High-Value Customers, Churn Predictions, Retention Opportunities */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* High-Value Customers */}
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-white">High-Value Customers</h4>
              <BadgeKind kind="ACTUAL" />
            </div>
            {growth.highValueCustomers.length > 0 ? (
              <div className="space-y-2">
                {growth.highValueCustomers.map((c, idx) => (
                  <div key={`${c.domain}-${idx}`} className="rounded-lg bg-[#060B19] border border-slate-800 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{c.company}</span>
                      <span className="font-mono text-teal-300 font-bold">{fmtCurrency(c.mrrDollars)}/mo</span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex justify-between gap-2">
                      <span className="font-mono truncate">{c.maskedContact}</span>
                      <span className="capitalize text-slate-300">{c.plan} · {c.tenureMonths}mo</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No active paying customers recorded yet.</p>
            )}
          </div>

          {/* Churn Predictions (Estimate) */}
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <span>Churn Risk Predictions</span>
              </h4>
              <BadgeKind kind="ESTIMATE" />
            </div>
            {growth.churnPredictions.length > 0 ? (
              <div className="space-y-2">
                {growth.churnPredictions.map((p, idx) => (
                  <div key={`${p.domain}-${idx}`} className="rounded-lg bg-[#060B19] border border-amber-800/40 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{p.company}</span>
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-950/60 text-amber-300 border border-amber-700/50">
                        {p.riskLevel} ({p.riskScore}/100)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">{p.signals.join(' · ')}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No active accounts currently exceed the churn risk threshold (&ge;40 pts).
              </p>
            )}
          </div>

          {/* Retention & Expansion Opportunities */}
          <div className="rounded-xl bg-[#0B1224] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-teal-400" />
                <span>Retention &amp; Upsell Queue</span>
              </h4>
              <BadgeKind kind="ESTIMATE" />
            </div>
            {growth.retentionOpportunities.length > 0 ? (
              <div className="space-y-2">
                {growth.retentionOpportunities.map((op, idx) => (
                  <div key={`${op.domain}-${idx}`} className="rounded-lg bg-[#060B19] border border-slate-800 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">{op.company}</span>
                      <span className="text-[10px] font-semibold text-teal-300">{op.opportunityType}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">{op.detail}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Retention &amp; upsell opportunities populate as customer audit activity and renewals occur.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Section 7: Actionable Marketing Strategy */}
      <section className="rounded-xl bg-[#0B1224] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-teal-400" />
            <h3 className="font-display text-base font-bold text-white">
              7. Marketing Strategy &amp; Actionable Recommendations
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Generated strictly from live database metrics above
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {strat.recommendations.map((rec) => (
            <div
              key={rec.id}
              className="rounded-xl bg-[#060B19] border border-slate-800 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded border bg-blue-950/60 text-blue-300 border-blue-700/50">
                  {rec.category}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                    rec.priority === 'High' ? 'text-amber-300' : 'text-teal-300'
                  }`}
                >
                  {rec.priority === 'High' ? (
                    <AlertTriangle className="w-3 h-3" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3" />
                  )}
                  {rec.priority} Priority
                </span>
              </div>
              <div className="text-sm font-semibold text-white">{rec.title}</div>
              <div className="text-xs text-slate-400">
                <strong className="text-slate-300">Observed Evidence:</strong> {rec.evidence}
              </div>
              <div className="text-xs text-teal-300">
                <strong>Recommended Action:</strong> {rec.action}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
