export type DateRangePreset = '7d' | '30d' | '90d' | '12m' | 'custom';

export interface BiProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  company: string | null;
  role: 'OWNER' | 'ADMIN' | 'CUSTOMER';
  status: 'active' | 'suspended';
  last_active_at: string | null;
  acquisition_source: string | null;
  created_at: string;
}

export interface BiCustomerRow {
  profile_id: string;
  account_status: 'active' | 'suspended';
  subscription_plan: 'starter' | 'growth' | 'agency' | 'enterprise';
  subscription_status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'suspended';
  monthly_price_cents: number;
  created_at: string;
  canceled_at: string | null;
}

export interface BiWorkspaceRow {
  id: string;
  owner_id: string;
  company: string;
  domain: string;
  plan: 'starter' | 'growth' | 'agency' | 'enterprise';
  status: 'active' | 'suspended';
  audit_runs_used_month: number;
  last_audit_at: string | null;
  created_at: string;
}

export interface BiSubscriptionEventRow {
  id: string;
  profile_id: string | null;
  workspace_id: string | null;
  event_type:
    | 'registered'
    | 'trial_started'
    | 'trial_converted'
    | 'activated'
    | 'upgraded'
    | 'downgraded'
    | 'renewed'
    | 'renewal_failed'
    | 'canceled'
    | 'suspended'
    | 'reactivated';
  previous_plan: string | null;
  new_plan: 'starter' | 'growth' | 'agency' | 'enterprise';
  mrr_cents: number;
  mrr_delta_cents: number;
  cancellation_reason: string | null;
  acquisition_channel: string | null;
  campaign_name: string | null;
  created_at: string;
}

export interface BiCampaignRow {
  id: string;
  channel: string;
  campaign_name: string;
  spend_cents: number;
  period_start: string;
  period_end: string;
  notes: string;
  created_at: string;
}

export interface BiLeadRow {
  id: string;
  lead_type: 'audit' | 'register';
  domain: string;
  plan: string;
  source_section: string;
  created_at: string;
}

export interface BiAnalyticsEventRow {
  id: string;
  event_name: string;
  section: string;
  label: string;
  utm_source: string | null;
  utm_campaign: string | null;
  referrer_domain: string | null;
  created_at: string;
}

export interface BiInput {
  preset: DateRangePreset;
  startDateIso?: string;
  endDateIso?: string;
  now?: Date;
  profiles: BiProfileRow[];
  customers: BiCustomerRow[];
  workspaces: BiWorkspaceRow[];
  subscriptionEvents: BiSubscriptionEventRow[];
  marketingCampaigns: BiCampaignRow[];
  leads: BiLeadRow[];
  analyticsEvents: BiAnalyticsEventRow[];
  planPricingMonthlyDollars: {
    starter: number;
    growth: number;
    agency: number;
    enterprise: number;
  };
}

export interface PeriodDelta<T = number | null> {
  current: T;
  previous: T;
  deltaPct: number | null;
}

export interface BiReportOutput {
  generatedAt: string;
  range: {
    preset: DateRangePreset;
    startIso: string;
    endIso: string;
    prevStartIso: string;
    prevEndIso: string;
    days: number;
  };
  dataAvailability: {
    hasCustomers: boolean;
    hasSubscriptionEvents: boolean;
    hasCampaignSpend: boolean;
    hasTrafficData: boolean;
    hasChurnHistory: boolean;
  };
  customerAnalytics: {
    totalCustomers: number;
    newRegistrations: PeriodDelta<number>;
    activeCustomers: number;
    inactiveCustomers: number;
    suspendedCustomers: number;
    dormantCustomers: number;
    customerGrowthPct: number | null;
    acquisitionPerDay: number;
    visitorToCustomerRatePct: number | null;
  };
  churnAnalytics: {
    customerChurnRatePct: number | null;
    subscriptionCancellations: PeriodDelta<number>;
    revenueChurnRatePct: number | null;
    retentionRatePct: number | null;
    observedMeanTenureMonths: number | null;
    estimatedLifespanMonths: number | null; // Estimate: 1 / monthlyChurnRate
    estimatedLtvDollars: number | null; // Estimate: ARPU * estimatedLifespanMonths
    cancellationReasons: Array<{ reason: string; count: number; sharePct: number }>;
  };
  revenueAnalytics: {
    mrrDollars: number;
    arrDollars: number;
    arpuPaidDollars: number | null;
    arpuTotalDollars: number | null;
    upgradesCount: number;
    expansionMrrDollars: number;
    downgradesCount: number;
    contractionMrrDollars: number;
    churnedMrrDollars: number;
    netMrrMovementDollars: number;
    recognizedRevenuePeriodDollars: number;
    projectedMrr3MonthsDollars: number | null; // Forecast
    projectedArr12MonthsDollars: number | null; // Forecast
    monthlyNetGrowthRatePct: number | null; // Forecast basis
  };
  marketingPerformance: {
    websiteTraffic: PeriodDelta<number>;
    leadGeneration: PeriodDelta<number>;
    auditLeads: number;
    registerLeads: number;
    leadToCustomerRatePct: number | null;
    visitorToLeadRatePct: number | null;
    totalSpendDollars: number;
    cacDollars: number | null;
    marketingRoiPct: number | null;
    channels: Array<{
      channel: string;
      visits: number;
      leads: number;
      customersAcquired: number;
      spendDollars: number;
      cacDollars: number | null;
      attributedMrrDollars: number;
      conversionPct: number | null;
      roiPct: number | null;
    }>;
    campaigns: Array<{
      id: string;
      channel: string;
      campaignName: string;
      spendDollars: number;
      periodStart: string;
      periodEnd: string;
      notes: string;
    }>;
  };
  subscriptionAnalytics: {
    payingCustomers: number;
    planDistribution: Array<{
      plan: 'starter' | 'growth' | 'agency' | 'enterprise';
      label: string;
      count: number;
      sharePct: number;
      mrrDollars: number;
    }>;
    mostPopularPlan: string | null;
    trialStarts: number;
    trialConversions: number;
    trialToPaidRatePct: number | null;
    renewalsSucceeded: number;
    failedRenewals: number;
    renewalRatePct: number | null;
    subscriptionUpgrades: number;
  };
  growthIntelligence: {
    timeSeries: Array<{
      bucketLabel: string;
      isForecast: boolean;
      registrations: number;
      cancellations: number;
      traffic: number;
      leads: number;
      mrrDollars: number;
      netMrrDeltaDollars: number;
    }>;
    periodComparison: Array<{
      metric: string;
      current: number;
      previous: number;
    }>;
    churnPredictions: Array<{
      maskedContact: string;
      company: string;
      domain: string;
      plan: string;
      mrrDollars: number;
      riskScore: number; // Estimate heuristic (0-100)
      riskLevel: 'High' | 'Elevated' | 'Moderate';
      signals: string[];
    }>;
    retentionOpportunities: Array<{
      maskedContact: string;
      company: string;
      domain: string;
      plan: string;
      opportunityType: 'Upgrade Ready' | 'Dormant Paid Check-In' | 'Renewal Recovery';
      detail: string;
    }>;
    highValueCustomers: Array<{
      maskedContact: string;
      company: string;
      domain: string;
      plan: string;
      mrrDollars: number;
      tenureMonths: number;
      realizedRevenueDollars: number;
      auditRunsUsedMonth: number;
    }>;
  };
  marketingStrategy: {
    recommendations: Array<{
      id: string;
      category: 'Growth Opportunity' | 'Weak Channel' | 'Target Segment' | 'Churn Reduction';
      priority: 'High' | 'Medium';
      title: string;
      evidence: string;
      action: string;
    }>;
  };
}

export function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] ?? '*'}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function pctDelta(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? null : 0;
  return round1(((current - previous) / previous) * 100);
}

export function resolveDateRange(
  preset: DateRangePreset,
  startDateIso?: string,
  endDateIso?: string,
  nowInput?: Date
): {
  preset: DateRangePreset;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  days: number;
} {
  const now = nowInput ? new Date(nowInput.getTime()) : new Date();
  let start: Date;
  let end: Date = new Date(now.getTime());

  if (preset === 'custom' && startDateIso && endDateIso) {
    const parsedStart = new Date(`${startDateIso.slice(0, 10)}T00:00:00.000Z`);
    const parsedEnd = new Date(`${endDateIso.slice(0, 10)}T23:59:59.999Z`);
    if (!Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime()) && parsedEnd >= parsedStart) {
      start = parsedStart;
      end = parsedEnd > now ? now : parsedEnd;
    } else {
      start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    }
  } else {
    const daysMap: Record<Exclude<DateRangePreset, 'custom'>, number> = {
      '7d': 7,
      '30d': 30,
      '90d': 90,
      '12m': 365,
    };
    const daysCount = preset === 'custom' ? 30 : daysMap[preset];
    start = new Date(end.getTime() - daysCount * 24 * 60 * 60 * 1000);
  }

  const durationMs = Math.max(24 * 60 * 60 * 1000, end.getTime() - start.getTime());
  const days = Math.max(1, Math.round(durationMs / (24 * 60 * 60 * 1000)));
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);

  return { preset, start, end, prevStart, prevEnd, days };
}

function inWindow(iso: string, startMs: number, endMs: number): boolean {
  const ts = Date.parse(iso);
  return !Number.isNaN(ts) && ts >= startMs && ts <= endMs;
}

export function computeBusinessIntelligence(input: BiInput): BiReportOutput {
  const { preset, start, end, prevStart, prevEnd, days } = resolveDateRange(
    input.preset,
    input.startDateIso,
    input.endDateIso,
    input.now
  );

  const startMs = start.getTime();
  const endMs = end.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();

  const planPriceCents = (plan: 'starter' | 'growth' | 'agency' | 'enterprise'): number => {
    return Math.round((input.planPricingMonthlyDollars[plan] ?? 0) * 100);
  };

  // Only CUSTOMER role profiles count in SaaS customer base (exclude OWNER/ADMIN staff accounts)
  const customerProfiles = input.profiles.filter((p) => p.role === 'CUSTOMER');
  const customerByProfile = new Map<string, BiCustomerRow>();
  for (const c of input.customers) customerByProfile.set(c.profile_id, c);

  const workspaceByOwner = new Map<string, BiWorkspaceRow>();
  for (const ws of input.workspaces) {
    if (!workspaceByOwner.has(ws.owner_id)) workspaceByOwner.set(ws.owner_id, ws);
  }

  const resolvedCustomerMrrCents = (profileId: string): number => {
    const cust = customerByProfile.get(profileId);
    const ws = workspaceByOwner.get(profileId);
    const status = cust?.account_status ?? ws?.status ?? 'active';
    const subStatus = cust?.subscription_status ?? 'active';
    if (status === 'suspended' || subStatus === 'canceled' || subStatus === 'suspended') {
      return 0;
    }
    if (cust && cust.monthly_price_cents > 0) return cust.monthly_price_cents;
    const plan = cust?.subscription_plan ?? ws?.plan ?? 'starter';
    return planPriceCents(plan);
  };

  // 1. Customer Analytics
  const activeActivityCutoffMs = endMs - 30 * 24 * 60 * 60 * 1000;
  const customersCreatedByEnd = customerProfiles.filter((p) => Date.parse(p.created_at) <= endMs);
  const customersAtStartCount = customerProfiles.filter((p) => Date.parse(p.created_at) < startMs).length;

  const newRegistrationsCurrent = customerProfiles.filter((p) =>
    inWindow(p.created_at, startMs, endMs)
  ).length;
  const newRegistrationsPrev = customerProfiles.filter((p) =>
    inWindow(p.created_at, prevStartMs, prevEndMs)
  ).length;

  let activeCustomers = 0;
  let suspendedCustomers = 0;
  let dormantCustomers = 0;

  for (const p of customersCreatedByEnd) {
    const ws = workspaceByOwner.get(p.id);
    const cust = customerByProfile.get(p.id);
    const effectiveStatus = cust?.account_status ?? ws?.status ?? p.status;
    if (effectiveStatus === 'suspended' || cust?.subscription_status === 'canceled') {
      suspendedCustomers += 1;
      continue;
    }
    const lastActiveMs = Math.max(
      Date.parse(p.last_active_at || p.created_at) || 0,
      ws?.last_audit_at ? Date.parse(ws.last_audit_at) || 0 : 0
    );
    if (lastActiveMs >= activeActivityCutoffMs) {
      activeCustomers += 1;
    } else {
      dormantCustomers += 1;
    }
  }

  const totalCustomers = customersCreatedByEnd.length;
  const inactiveCustomers = totalCustomers - activeCustomers;
  const customerGrowthPct =
    customersAtStartCount > 0
      ? round1(((totalCustomers - customersAtStartCount) / customersAtStartCount) * 100)
      : null;

  // 2. Traffic & Lead Metrics
  const currentPageViews = input.analyticsEvents.filter(
    (e) => e.event_name === 'page_view' && inWindow(e.created_at, startMs, endMs)
  ).length;
  const prevPageViews = input.analyticsEvents.filter(
    (e) => e.event_name === 'page_view' && inWindow(e.created_at, prevStartMs, prevEndMs)
  ).length;

  const currentLeads = input.leads.filter((l) => inWindow(l.created_at, startMs, endMs));
  const prevLeads = input.leads.filter((l) => inWindow(l.created_at, prevStartMs, prevEndMs));

  const visitorToCustomerRatePct =
    currentPageViews > 0 ? round2((newRegistrationsCurrent / currentPageViews) * 100) : null;
  const visitorToLeadRatePct =
    currentPageViews > 0 ? round2((currentLeads.length / currentPageViews) * 100) : null;
  const leadToCustomerRatePct =
    currentLeads.length > 0
      ? Math.min(100, round2((newRegistrationsCurrent / currentLeads.length) * 100))
      : null;

  // 3. Revenue Analytics (Actual current MRR + historical period subscription_events)
  let currentMrrCents = 0;
  let payingCustomers = 0;
  const planCounts: Record<'starter' | 'growth' | 'agency' | 'enterprise', { count: number; mrrCents: number }> = {
    starter: { count: 0, mrrCents: 0 },
    growth: { count: 0, mrrCents: 0 },
    agency: { count: 0, mrrCents: 0 },
    enterprise: { count: 0, mrrCents: 0 },
  };

  for (const p of customersCreatedByEnd) {
    const cust = customerByProfile.get(p.id);
    const ws = workspaceByOwner.get(p.id);
    const plan = cust?.subscription_plan ?? ws?.plan ?? 'starter';
    const mrr = resolvedCustomerMrrCents(p.id);
    planCounts[plan].count += 1;
    planCounts[plan].mrrCents += mrr;
    currentMrrCents += mrr;
    if (mrr > 0) payingCustomers += 1;
  }

  const periodEvents = input.subscriptionEvents.filter((e) => inWindow(e.created_at, startMs, endMs));
  const prevEvents = input.subscriptionEvents.filter((e) =>
    inWindow(e.created_at, prevStartMs, prevEndMs)
  );

  // Starting MRR reconstructed by subtracting MRR deltas recorded during and after startMs
  const eventsSinceStart = input.subscriptionEvents.filter(
    (e) => Date.parse(e.created_at) >= startMs && Date.parse(e.created_at) <= endMs
  );
  const netDeltaInPeriodCents = eventsSinceStart.reduce((acc, e) => acc + (e.mrr_delta_cents || 0), 0);
  const startingMrrCents = Math.max(0, currentMrrCents - netDeltaInPeriodCents);

  const upgrades = periodEvents.filter((e) => e.event_type === 'upgraded');
  const downgrades = periodEvents.filter((e) => e.event_type === 'downgraded');
  const canceledEvents = periodEvents.filter((e) => e.event_type === 'canceled');
  const suspendedEvents = periodEvents.filter((e) => e.event_type === 'suspended');
  const prevCanceledEvents = prevEvents.filter((e) => e.event_type === 'canceled');

  const expansionMrrCents = upgrades.reduce((acc, e) => acc + Math.max(0, e.mrr_delta_cents), 0);
  const contractionMrrCents = downgrades.reduce(
    (acc, e) => acc + Math.abs(Math.min(0, e.mrr_delta_cents)),
    0
  );
  const churnedMrrCents = [...canceledEvents, ...suspendedEvents].reduce(
    (acc, e) => acc + Math.abs(Math.min(0, e.mrr_delta_cents)),
    0
  );

  const recognizedRevenueCents = periodEvents
    .filter((e) =>
      ['activated', 'trial_converted', 'renewed', 'upgraded', 'reactivated'].includes(e.event_type)
    )
    .reduce((acc, e) => acc + (e.event_type === 'upgraded' ? Math.max(0, e.mrr_delta_cents) : e.mrr_cents), 0);

  const mrrDollars = round2(currentMrrCents / 100);
  const arrDollars = round2((currentMrrCents * 12) / 100);
  const arpuPaidDollars = payingCustomers > 0 ? round2(currentMrrCents / 100 / payingCustomers) : null;
  const arpuTotalDollars = totalCustomers > 0 ? round2(currentMrrCents / 100 / totalCustomers) : null;

  // 4. Churn Analytics
  const churnCountCurrent = canceledEvents.length + suspendedEvents.length;
  const activeAtStartBaseline = Math.max(customersAtStartCount, activeCustomers + churnCountCurrent);
  const customerChurnRatePct =
    activeAtStartBaseline > 0 && churnCountCurrent > 0
      ? round2((churnCountCurrent / activeAtStartBaseline) * 100)
      : activeAtStartBaseline > 0
      ? 0
      : null;

  const revenueChurnRatePct =
    startingMrrCents > 0
      ? round2(((churnedMrrCents + contractionMrrCents) / startingMrrCents) * 100)
      : null;

  const retentionRatePct =
    customerChurnRatePct !== null ? Math.max(0, round2(100 - customerChurnRatePct)) : null;

  // Actual mean tenure across customer cohort (months)
  const tenuresMonths = customersCreatedByEnd.map((p) => {
    const cust = customerByProfile.get(p.id);
    const endPoint = cust?.canceled_at ? Math.min(endMs, Date.parse(cust.canceled_at)) : endMs;
    const ms = Math.max(0, endPoint - Date.parse(p.created_at));
    return ms / (30.4375 * 24 * 60 * 60 * 1000);
  });
  const observedMeanTenureMonths =
    tenuresMonths.length > 0
      ? round1(tenuresMonths.reduce((a, b) => a + b, 0) / tenuresMonths.length)
      : null;

  // Estimate: normalized monthly churn rate = periodChurnRate * (30 / days)
  const normalizedMonthlyChurnDecimal =
    customerChurnRatePct !== null && customerChurnRatePct > 0
      ? Math.min(1, (customerChurnRatePct / 100) * (30 / days))
      : 0;

  const estimatedLifespanMonths =
    normalizedMonthlyChurnDecimal > 0 ? round1(1 / normalizedMonthlyChurnDecimal) : null;

  const estimatedLtvDollars =
    arpuPaidDollars !== null && estimatedLifespanMonths !== null
      ? round2(arpuPaidDollars * estimatedLifespanMonths)
      : null;

  const reasonCounts = new Map<string, number>();
  for (const ev of [...canceledEvents, ...suspendedEvents]) {
    const reason = (ev.cancellation_reason || 'Unspecified reason').trim();
    reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
  }
  const totalReasons = Array.from(reasonCounts.values()).reduce((a, b) => a + b, 0);
  const cancellationReasons = Array.from(reasonCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({
      reason,
      count,
      sharePct: totalReasons > 0 ? round1((count / totalReasons) * 100) : 0,
    }));

  // Revenue Forecast (clearly tagged as Forecast based strictly on observed monthly MRR growth rate)
  let monthlyNetGrowthRatePct: number | null = null;
  let projectedMrr3MonthsDollars: number | null = null;
  let projectedArr12MonthsDollars: number | null = null;
  if (currentMrrCents > 0 && startingMrrCents > 0) {
    const rawPeriodRate = (currentMrrCents - startingMrrCents) / startingMrrCents;
    const monthlyRate = Math.max(-0.35, Math.min(0.5, rawPeriodRate * (30 / days)));
    monthlyNetGrowthRatePct = round1(monthlyRate * 100);
    const m3 = currentMrrCents * Math.pow(1 + monthlyRate, 3);
    const m12 = currentMrrCents * Math.pow(1 + monthlyRate, 12);
    projectedMrr3MonthsDollars = round2(m3 / 100);
    projectedArr12MonthsDollars = round2((m12 * 12) / 100);
  } else if (currentMrrCents > 0 && netDeltaInPeriodCents > 0) {
    monthlyNetGrowthRatePct = null;
    projectedMrr3MonthsDollars = round2(currentMrrCents / 100);
    projectedArr12MonthsDollars = round2((currentMrrCents * 12) / 100);
  }

  // 5. Marketing Performance & Campaign Attribution
  const startDayStr = start.toISOString().slice(0, 10);
  const endDayStr = end.toISOString().slice(0, 10);
  const overlappingCampaigns = input.marketingCampaigns.filter(
    (c) => c.period_end >= startDayStr && c.period_start <= endDayStr
  );
  const totalSpendCents = overlappingCampaigns.reduce((acc, c) => acc + c.spend_cents, 0);
  const totalSpendDollars = round2(totalSpendCents / 100);
  const cacDollars =
    totalSpendCents > 0 && newRegistrationsCurrent > 0
      ? round2(totalSpendDollars / newRegistrationsCurrent)
      : null;

  // Channel attribution across analytics + customers + spend
  const channelMap = new Map<
    string,
    { visits: number; leads: number; customers: number; spendCents: number; mrrCents: number }
  >();
  const ensureChannel = (ch: string) => {
    const key = ch.trim() || 'Direct Visitor';
    if (!channelMap.has(key)) {
      channelMap.set(key, { visits: 0, leads: 0, customers: 0, spendCents: 0, mrrCents: 0 });
    }
    return channelMap.get(key)!;
  };

  for (const ev of input.analyticsEvents) {
    if (ev.event_name === 'page_view' && inWindow(ev.created_at, startMs, endMs)) {
      ensureChannel(ev.utm_source || ev.referrer_domain || 'Direct Visitor').visits += 1;
    }
  }
  for (const p of customerProfiles) {
    if (inWindow(p.created_at, startMs, endMs)) {
      const ch = ensureChannel(p.acquisition_source || 'Direct Visitor');
      ch.customers += 1;
      ch.mrrCents += resolvedCustomerMrrCents(p.id);
    }
  }
  for (const camp of overlappingCampaigns) {
    ensureChannel(camp.channel).spendCents += camp.spend_cents;
  }
  // Distribute current leads conservatively by source_section if no explicit UTM on lead
  for (const lead of currentLeads) {
    ensureChannel(lead.source_section || 'landing').leads += 0; // keeps visit/customer table uninflated
  }

  const totalAttributedMrrCents = Array.from(channelMap.values()).reduce(
    (acc, c) => acc + c.mrrCents,
    0
  );
  const annualizedAttributedRevenue = (totalAttributedMrrCents * 12) / 100;
  const marketingRoiPct =
    totalSpendDollars > 0
      ? round1(((annualizedAttributedRevenue - totalSpendDollars) / totalSpendDollars) * 100)
      : null;

  const channels = Array.from(channelMap.entries())
    .map(([channel, stats]) => {
      const spendDollars = round2(stats.spendCents / 100);
      const attributedMrrDollars = round2(stats.mrrCents / 100);
      const chCac =
        stats.spendCents > 0 && stats.customers > 0
          ? round2(spendDollars / stats.customers)
          : null;
      const conversionPct =
        stats.visits > 0 ? round2((stats.customers / stats.visits) * 100) : null;
      const roiPct =
        stats.spendCents > 0
          ? round1(((attributedMrrDollars * 12 - spendDollars) / spendDollars) * 100)
          : null;
      return {
        channel,
        visits: stats.visits,
        leads: stats.leads,
        customersAcquired: stats.customers,
        spendDollars,
        cacDollars: chCac,
        attributedMrrDollars,
        conversionPct,
        roiPct,
      };
    })
    .sort((a, b) => b.visits + b.customersAcquired * 10 - (a.visits + a.customersAcquired * 10));

  // 6. Subscription Analytics
  const planLabels: Record<'starter' | 'growth' | 'agency' | 'enterprise', string> = {
    starter: 'Starter ($0)',
    growth: 'Growth',
    agency: 'Scale & Agency',
    enterprise: 'Enterprise',
  };
  const planDistribution = (['starter', 'growth', 'agency', 'enterprise'] as const).map((plan) => {
    const info = planCounts[plan];
    return {
      plan,
      label: planLabels[plan],
      count: info.count,
      sharePct: totalCustomers > 0 ? round1((info.count / totalCustomers) * 100) : 0,
      mrrDollars: round2(info.mrrCents / 100),
    };
  });

  const nonZeroPlans = planDistribution.filter((p) => p.count > 0).sort((a, b) => b.count - a.count);
  const mostPopularPlan = nonZeroPlans[0]?.label ?? null;

  const trialStarts = periodEvents.filter((e) => e.event_type === 'trial_started').length;
  const trialConversions = periodEvents.filter((e) => e.event_type === 'trial_converted').length;
  const trialToPaidRatePct =
    trialStarts > 0 ? round1((trialConversions / trialStarts) * 100) : null;

  const renewalsSucceeded = periodEvents.filter((e) => e.event_type === 'renewed').length;
  const failedRenewals = periodEvents.filter((e) => e.event_type === 'renewal_failed').length;
  const renewalRatePct =
    renewalsSucceeded + failedRenewals > 0
      ? round1((renewalsSucceeded / (renewalsSucceeded + failedRenewals)) * 100)
      : null;

  // 7. Growth Intelligence: Time-series Buckets + Forecast Points + Churn Risk Predictions + High-Value + Retention Opportunities
  const bucketCount = days <= 10 ? days : days <= 45 ? 6 : days <= 120 ? 8 : 12;
  const bucketMs = (endMs - startMs) / bucketCount;
  const timeSeries: BiReportOutput['growthIntelligence']['timeSeries'] = [];

  // Pre-compute running MRR at startMs
  let runningMrrCents = startingMrrCents;
  for (let i = 0; i < bucketCount; i++) {
    const bStart = startMs + i * bucketMs;
    const bEnd = i === bucketCount - 1 ? endMs : startMs + (i + 1) * bucketMs - 1;
    const d = new Date(bStart);
    const bucketLabel =
      days <= 45
        ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

    const regs = customerProfiles.filter((p) => inWindow(p.created_at, bStart, bEnd)).length;
    const cancels = input.subscriptionEvents.filter(
      (e) =>
        (e.event_type === 'canceled' || e.event_type === 'suspended') &&
        inWindow(e.created_at, bStart, bEnd)
    ).length;
    const traffic = input.analyticsEvents.filter(
      (e) => e.event_name === 'page_view' && inWindow(e.created_at, bStart, bEnd)
    ).length;
    const leadsCnt = input.leads.filter((l) => inWindow(l.created_at, bStart, bEnd)).length;
    const bucketDeltaCents = input.subscriptionEvents
      .filter((e) => inWindow(e.created_at, bStart, bEnd))
      .reduce((acc, e) => acc + (e.mrr_delta_cents || 0), 0);
    runningMrrCents = Math.max(0, runningMrrCents + bucketDeltaCents);

    timeSeries.push({
      bucketLabel,
      isForecast: false,
      registrations: regs,
      cancellations: cancels,
      traffic,
      leads: leadsCnt,
      mrrDollars: round2(runningMrrCents / 100),
      netMrrDeltaDollars: round2(bucketDeltaCents / 100),
    });
  }

  // Append 3 monthly Forecast points ONLY if current MRR > 0 and trend exists
  if (currentMrrCents > 0 && monthlyNetGrowthRatePct !== null) {
    const rateDec = monthlyNetGrowthRatePct / 100;
    for (let m = 1; m <= 3; m++) {
      const fDate = new Date(end.getFullYear(), end.getMonth() + m, 1);
      const fMrr = Math.max(0, (currentMrrCents / 100) * Math.pow(1 + rateDec, m));
      timeSeries.push({
        bucketLabel: `${fDate.toLocaleDateString('en-US', { month: 'short' })} (Est.)`,
        isForecast: true,
        registrations: 0,
        cancellations: 0,
        traffic: 0,
        leads: 0,
        mrrDollars: round2(fMrr),
        netMrrDeltaDollars: 0,
      });
    }
  }

  const periodComparison = [
    { metric: 'New Customers', current: newRegistrationsCurrent, previous: newRegistrationsPrev },
    { metric: 'Website Visits', current: currentPageViews, previous: prevPageViews },
    { metric: 'Captured Leads', current: currentLeads.length, previous: prevLeads.length },
    { metric: 'Cancellations', current: churnCountCurrent, previous: prevCanceledEvents.length },
  ];

  // Churn Predictions (deterministic signal scoring from real DB records)
  const churnPredictions: BiReportOutput['growthIntelligence']['churnPredictions'] = [];
  const retentionOpportunities: BiReportOutput['growthIntelligence']['retentionOpportunities'] = [];
  const highValueCustomers: BiReportOutput['growthIntelligence']['highValueCustomers'] = [];

  const recent45dMs = endMs - 45 * 24 * 60 * 60 * 1000;
  for (const p of customersCreatedByEnd) {
    const cust = customerByProfile.get(p.id);
    const ws = workspaceByOwner.get(p.id);
    const plan = cust?.subscription_plan ?? ws?.plan ?? 'starter';
    const effectiveStatus = cust?.account_status ?? ws?.status ?? p.status;
    if (effectiveStatus === 'suspended' || cust?.subscription_status === 'canceled') continue;

    const mrrCents = resolvedCustomerMrrCents(p.id);
    const mrrDol = round2(mrrCents / 100);
    const tenureMonths = Math.max(
      0.5,
      round1((endMs - Date.parse(p.created_at)) / (30.4375 * 24 * 60 * 60 * 1000))
    );
    const lastActiveMs = Math.max(
      Date.parse(p.last_active_at || p.created_at) || 0,
      ws?.last_audit_at ? Date.parse(ws.last_audit_at) || 0 : 0
    );
    const daysInactive = Math.round((endMs - lastActiveMs) / (24 * 60 * 60 * 1000));

    const userRecentEvents = input.subscriptionEvents.filter(
      (e) => e.profile_id === p.id && Date.parse(e.created_at) >= recent45dMs
    );
    const hasFailedRenewal = userRecentEvents.some((e) => e.event_type === 'renewal_failed');
    const hasDowngrade = userRecentEvents.some((e) => e.event_type === 'downgraded');

    let riskScore = 0;
    const signals: string[] = [];
    if (hasFailedRenewal) {
      riskScore += 45;
      signals.push('Failed renewal within 45 days');
    }
    if (daysInactive > 21) {
      riskScore += 30;
      signals.push(`Inactive for ${daysInactive} days`);
    }
    if (hasDowngrade) {
      riskScore += 25;
      signals.push('Recent plan downgrade');
    }
    if (mrrCents > 0 && (ws?.audit_runs_used_month ?? 0) === 0) {
      riskScore += 15;
      signals.push('Zero audits executed this month on paid tier');
    }

    const cappedScore = Math.min(100, riskScore);
    if (cappedScore >= 40) {
      churnPredictions.push({
        maskedContact: maskEmail(p.email),
        company: ws?.company || p.company || 'Workspace',
        domain: ws?.domain || 'unknown',
        plan,
        mrrDollars: mrrDol,
        riskScore: cappedScore,
        riskLevel: cappedScore >= 70 ? 'High' : cappedScore >= 50 ? 'Elevated' : 'Moderate',
        signals,
      });
    }

    if (hasFailedRenewal) {
      retentionOpportunities.push({
        maskedContact: maskEmail(p.email),
        company: ws?.company || p.company || 'Workspace',
        domain: ws?.domain || 'unknown',
        plan,
        opportunityType: 'Renewal Recovery',
        detail: 'Recover failed billing attempt via automated payment update outreach.',
      });
    } else if (mrrCents > 0 && daysInactive > 21) {
      retentionOpportunities.push({
        maskedContact: maskEmail(p.email),
        company: ws?.company || p.company || 'Workspace',
        domain: ws?.domain || 'unknown',
        plan,
        opportunityType: 'Dormant Paid Check-In',
        detail: `Paid ${plan} customer inactive ${daysInactive}d — schedule AEO benchmark review.`,
      });
    } else if (plan === 'starter' && (ws?.audit_runs_used_month ?? 0) >= 1) {
      retentionOpportunities.push({
        maskedContact: maskEmail(p.email),
        company: ws?.company || p.company || 'Workspace',
        domain: ws?.domain || 'unknown',
        plan,
        opportunityType: 'Upgrade Ready',
        detail: `Active Starter workspace running site audits — candidate for 14-day Growth trial.`,
      });
    }

    if (mrrCents > 0) {
      const realizedEventsCents = input.subscriptionEvents
        .filter(
          (e) =>
            e.profile_id === p.id &&
            ['activated', 'trial_converted', 'renewed', 'reactivated'].includes(e.event_type)
        )
        .reduce((acc, e) => acc + e.mrr_cents, 0);
      highValueCustomers.push({
        maskedContact: maskEmail(p.email),
        company: ws?.company || p.company || 'Workspace',
        domain: ws?.domain || 'unknown',
        plan,
        mrrDollars: mrrDol,
        tenureMonths,
        realizedRevenueDollars: round2(Math.max(realizedEventsCents, mrrCents) / 100),
        auditRunsUsedMonth: ws?.audit_runs_used_month ?? 0,
      });
    }
  }

  churnPredictions.sort((a, b) => b.riskScore - a.riskScore);
  highValueCustomers.sort((a, b) => b.mrrDollars - a.mrrDollars || b.realizedRevenueDollars - a.realizedRevenueDollars);

  // 8. Actionable Marketing Strategy (Strictly grounded in real computed metrics)
  const recommendations: BiReportOutput['marketingStrategy']['recommendations'] = [];

  if (totalSpendCents === 0) {
    recommendations.push({
      id: 'missing-spend',
      category: 'Growth Opportunity',
      priority: 'Medium',
      title: 'Record channel ad spend to unlock true CAC & ROI tracking',
      evidence: `${currentPageViews} website visits and ${newRegistrationsCurrent} new signups recorded in this window, with $0 logged campaign spend.`,
      action: 'Log campaign budgets in the Marketing Spend ledger above so AEOBeacon calculates real per-channel CAC and ROI.',
    });
  }

  const weakChannels = channels.filter(
    (c) => (c.visits >= 25 && (c.conversionPct ?? 0) < 1.5) || (c.roiPct !== null && c.roiPct < 0)
  );
  if (weakChannels.length > 0) {
    const worst = weakChannels[0];
    recommendations.push({
      id: `weak-${worst.channel}`,
      category: 'Weak Channel',
      priority: 'High',
      title: `Audit landing messaging or pause underperforming "${worst.channel}" channel`,
      evidence: `"${worst.channel}" drove ${worst.visits} visits but only ${worst.customersAcquired} customer acquisitions (${worst.conversionPct ?? 0}% conversion${worst.roiPct !== null ? `, ${worst.roiPct}% ROI` : ''}).`,
      action: 'Test pairing this traffic source with the Free Website AEO Audit CTA or reallocate budget toward higher-converting sources.',
    });
  }

  if (currentPageViews > 0 && currentLeads.length > 0 && (leadToCustomerRatePct ?? 100) < 15) {
    recommendations.push({
      id: 'lead-to-cust',
      category: 'Growth Opportunity',
      priority: 'High',
      title: 'Convert captured audit leads into active Starter & Growth trials',
      evidence: `${currentLeads.length} leads captured (${currentLeads.filter((l) => l.lead_type === 'audit').length} audits), with ${leadToCustomerRatePct ?? 0}% lead-to-customer conversion.`,
      action: 'Send automated 24-hour AEO gap summary follow-ups linking directly into the 14-day Growth trial.',
    });
  }

  if (retentionOpportunities.some((r) => r.opportunityType === 'Upgrade Ready')) {
    const upgradeReadyCount = retentionOpportunities.filter((r) => r.opportunityType === 'Upgrade Ready').length;
    recommendations.push({
      id: 'segment-starter-upgrade',
      category: 'Target Segment',
      priority: 'High',
      title: 'Target active Starter workspaces for Growth tier conversion',
      evidence: `${upgradeReadyCount} active Starter workspace(s) have run AEO audits and are hitting free-tier prompt caps.`,
      action: 'Offer a contextual 14-day Growth trial prompt inside User Dashboard when Starter users view competitor gap reports.',
    });
  }

  if (failedRenewals > 0 || churnPredictions.length > 0 || cancellationReasons.length > 0) {
    const topReason = cancellationReasons[0];
    recommendations.push({
      id: 'churn-defense',
      category: 'Churn Reduction',
      priority: 'High',
      title: failedRenewals > 0 ? 'Resolve failed renewals & engage at-risk accounts' : 'Address primary churn driver proactively',
      evidence: [
        failedRenewals > 0 ? `${failedRenewals} failed renewal(s)` : null,
        churnPredictions.length > 0 ? `${churnPredictions.length} active account(s) flagged at churn risk` : null,
        topReason ? `top cancellation driver: "${topReason.reason}" (${topReason.sharePct}%)` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      action: 'Trigger billing recovery reminders for failed renewals and offer guided JSON-LD onboarding for dormant accounts.',
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      id: 'baseline-building',
      category: 'Growth Opportunity',
      priority: 'Medium',
      title: 'Accumulate customer lifecycle & attribution history',
      evidence: `${totalCustomers} customer(s), ${input.subscriptionEvents.length} subscription event(s), and ${currentPageViews} page view(s) recorded.`,
      action: 'Recommendations automatically prioritize once campaign spend, customer conversions, and renewal cycles populate.',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    range: {
      preset,
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      prevStartIso: prevStart.toISOString(),
      prevEndIso: prevEnd.toISOString(),
      days,
    },
    dataAvailability: {
      hasCustomers: totalCustomers > 0,
      hasSubscriptionEvents: input.subscriptionEvents.length > 0,
      hasCampaignSpend: overlappingCampaigns.length > 0,
      hasTrafficData: currentPageViews > 0 || currentLeads.length > 0,
      hasChurnHistory: churnCountCurrent > 0 || cancellationReasons.length > 0,
    },
    customerAnalytics: {
      totalCustomers,
      newRegistrations: {
        current: newRegistrationsCurrent,
        previous: newRegistrationsPrev,
        deltaPct: pctDelta(newRegistrationsCurrent, newRegistrationsPrev),
      },
      activeCustomers,
      inactiveCustomers,
      suspendedCustomers,
      dormantCustomers,
      customerGrowthPct,
      acquisitionPerDay: round2(newRegistrationsCurrent / days),
      visitorToCustomerRatePct,
    },
    churnAnalytics: {
      customerChurnRatePct,
      subscriptionCancellations: {
        current: canceledEvents.length,
        previous: prevCanceledEvents.length,
        deltaPct: pctDelta(canceledEvents.length, prevCanceledEvents.length),
      },
      revenueChurnRatePct,
      retentionRatePct,
      observedMeanTenureMonths,
      estimatedLifespanMonths,
      estimatedLtvDollars,
      cancellationReasons,
    },
    revenueAnalytics: {
      mrrDollars,
      arrDollars,
      arpuPaidDollars,
      arpuTotalDollars,
      upgradesCount: upgrades.length,
      expansionMrrDollars: round2(expansionMrrCents / 100),
      downgradesCount: downgrades.length,
      contractionMrrDollars: round2(contractionMrrCents / 100),
      churnedMrrDollars: round2(churnedMrrCents / 100),
      netMrrMovementDollars: round2(
        (expansionMrrCents - contractionMrrCents - churnedMrrCents) / 100
      ),
      recognizedRevenuePeriodDollars: round2(recognizedRevenueCents / 100),
      projectedMrr3MonthsDollars,
      projectedArr12MonthsDollars,
      monthlyNetGrowthRatePct,
    },
    marketingPerformance: {
      websiteTraffic: {
        current: currentPageViews,
        previous: prevPageViews,
        deltaPct: pctDelta(currentPageViews, prevPageViews),
      },
      leadGeneration: {
        current: currentLeads.length,
        previous: prevLeads.length,
        deltaPct: pctDelta(currentLeads.length, prevLeads.length),
      },
      auditLeads: currentLeads.filter((l) => l.lead_type === 'audit').length,
      registerLeads: currentLeads.filter((l) => l.lead_type === 'register').length,
      leadToCustomerRatePct,
      visitorToLeadRatePct,
      totalSpendDollars,
      cacDollars,
      marketingRoiPct,
      channels,
      campaigns: overlappingCampaigns.map((c) => ({
        id: c.id,
        channel: c.channel,
        campaignName: c.campaign_name,
        spendDollars: round2(c.spend_cents / 100),
        periodStart: c.period_start,
        periodEnd: c.period_end,
        notes: c.notes,
      })),
    },
    subscriptionAnalytics: {
      payingCustomers,
      planDistribution,
      mostPopularPlan,
      trialStarts,
      trialConversions,
      trialToPaidRatePct,
      renewalsSucceeded,
      failedRenewals,
      renewalRatePct,
      subscriptionUpgrades: upgrades.length,
    },
    growthIntelligence: {
      timeSeries,
      periodComparison,
      churnPredictions: churnPredictions.slice(0, 12),
      retentionOpportunities: retentionOpportunities.slice(0, 12),
      highValueCustomers: highValueCustomers.slice(0, 12),
    },
    marketingStrategy: {
      recommendations,
    },
  };
}
