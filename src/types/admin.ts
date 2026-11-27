export type AccountRole = 'OWNER' | 'ADMIN' | 'CUSTOMER';

export type PlanTier = 'starter' | 'growth' | 'agency' | 'enterprise';

export interface UserTelemetryRollup {
  totalActions: number;
  pageViews: number;
  ctaClicks: number;
  conversionsCount: number;
  conversionRatePct: number;
  lastEventAt: string | null;
}

export interface UserTelemetryPreview {
  user: {
    profileId: string;
    workspaceId: string;
    name: string;
    email: string;
    company: string;
    domain: string;
    role: AccountRole;
    isOwner: boolean;
    plan: PlanTier;
    status: 'active' | 'suspended';
    createdAt: string;
    lastActiveAt: string | null;
  };
  summary: {
    totalActions: number;
    pageViews: number;
    ctaClicks: number;
    videoPlays: number;
    videoCompletions: number;
    sandboxClicks: number;
    pricingClicks: number;
    auditsStarted: number;
    auditsCompleted: number;
    liveScansRun: number;
    exportsCount: number;
    signupsStarted: number;
    signupsCompleted: number;
    conversionsCount: number;
    conversionRatePct: number;
    avgLoadSpeedMs: number | null;
  };
  topSections: Array<{ section: string; count: number }>;
  topTargets: Array<{ label: string; section: string; event: string; count: number }>;
  topSources: Array<{ source: string; count: number }>;
  recentActivity: AnalyticsEventRecord[];
  leads: Array<{
    id: string;
    type: 'register' | 'audit';
    domain: string;
    plan: string;
    sourceSection: string;
    createdAt: string;
  }>;
}

export interface ManagedUser {
  id: string;
  profileId?: string;
  name: string;
  email: string;
  workEmail?: string;
  company: string;
  domain: string;
  role: AccountRole;
  plan: PlanTier;
  status: 'active' | 'suspended';
  isOwner: boolean;
  promptsPerWeekLimit: number;
  auditPagesLimit: number;
  llmsCount: number;
  createdAt: string;
  lastActiveAt?: string;
  telemetry?: UserTelemetryRollup;
}

export interface AdminAssignmentSummary {
  id: string;
  email: string;
  name: string;
  role: 'OWNER' | 'ADMIN';
  status: 'active' | 'suspended';
  appointedAt: string;
}

export interface SiteConfig {
  announcementText: string;
  announcementEnabled: boolean;
  starterPromptsPerWeek: number;
  starterAuditPages: number;
  starterLlmsCount: number;
  growthAnnualPrice: number;
  agencyAnnualPrice: number;
}

export interface IntegrationsStatus {
  supabaseConnected: boolean;
  geminiConfigured: boolean;
  ownerMfaRequired: boolean;
  persistenceMode: 'supabase' | 'memory-preview';
}

export interface AdminAuditLog {
  id: string;
  actor: string;
  actorRole?: AccountRole | 'SYSTEM';
  action: string;
  target: string;
  timestamp: string;
}

export interface LeadRecord {
  id: string;
  type: 'register' | 'audit';
  name: string;
  email: string;
  domain: string;
  plan: string;
  sourceSection: string;
  createdAt: string;
}

export interface AnalyticsEventRecord {
  id: string;
  event: string;
  section: string;
  label: string;
  source: string;
  landingPath: string;
  lcpMs?: number | null;
  timestamp: string;
}

export interface AnalyticsSummary {
  totalInteractions: number;
  pageViews: number;
  ctaClicks: number;
  videoPlays: number;
  videoCompletions: number;
  sandboxClicks: number;
  pricingClicks: number;
  auditsStarted: number;
  auditsCompleted: number;
  signupsStarted: number;
  signupsCompleted: number;
  signupConversionPct: number;
  avgLoadSpeedMs: number | null;
  topSections: Array<{ section: string; count: number }>;
  topSources: Array<{ source: string; count: number }>;
  recentActivity: AnalyticsEventRecord[];
  storedEventsCap: number;
}

export interface AdminSessionUser {
  email: string;
  name: string;
  role: 'OWNER' | 'ADMIN';
  isOwner: boolean;
  mfaEnrolled: boolean;
  mfaVerified: boolean;
  reauthValid: boolean;
}

export interface AdminOverviewData {
  currentUser: AdminSessionUser;
  assignedEmail: string;
  adminsList: AdminAssignmentSummary[];
  users: ManagedUser[];
  siteConfig: SiteConfig;
  integrationsStatus: IntegrationsStatus;
  auditLogs: AdminAuditLog[];
  leads: LeadRecord[];
  analyticsSummary: AnalyticsSummary;
  supabaseConnected: boolean;
}

export interface AdminAuthStatus {
  hasAssignedOwner: boolean;
  mode: 'env' | 'claimed' | 'unclaimed';
  allowPreviewBootstrap: boolean;
  supabaseAuthEnabled: boolean;
}

export type DateRangePreset = '7d' | '30d' | '90d' | '12m' | 'custom';

export interface BiPeriodDelta {
  current: number;
  previous: number;
  deltaPct: number | null;
}

export interface BusinessIntelligenceReport {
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
    newRegistrations: BiPeriodDelta;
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
    subscriptionCancellations: BiPeriodDelta;
    revenueChurnRatePct: number | null;
    retentionRatePct: number | null;
    observedMeanTenureMonths: number | null;
    estimatedLifespanMonths: number | null;
    estimatedLtvDollars: number | null;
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
    projectedMrr3MonthsDollars: number | null;
    projectedArr12MonthsDollars: number | null;
    monthlyNetGrowthRatePct: number | null;
  };
  marketingPerformance: {
    websiteTraffic: BiPeriodDelta;
    leadGeneration: BiPeriodDelta;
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
      plan: PlanTier;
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
      riskScore: number;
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
