export type AccountRole = 'OWNER' | 'ADMIN' | 'CUSTOMER';

export type PlanTier = 'starter' | 'growth' | 'scale' | 'agency' | 'enterprise';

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

export interface WorkspaceCompetitorConfig {
  name: string;
  domain: string;
}

export interface ManagedUser {
  id: string;
  profileId?: string;
  name: string;
  email: string;
  workEmail?: string;
  company: string;
  domain: string;
  industry?: string;
  targetRegion?: string;
  competitors?: WorkspaceCompetitorConfig[];
  enabledLlms?: string[];
  setupCompleted?: boolean;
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
  billingCycle?: 'monthly' | 'annual' | null;
  subscriptionStatus?: string;
  currentPeriodEnd?: string | null;
}

export interface WorkspacePrompt {
  id: string;
  workspace_id: string;
  prompt_text: string;
  intent_stage: string;
  schedule: 'daily' | 'weekly';
  is_active: boolean;
  last_checked_at?: string | null;
  latest_visibility_pct?: number | null;
  latest_mention_summary?: string;
  engines_mentioned?: string[];
  created_at: string;
}

export interface WorkspaceVisibilitySnapshot {
  id: string;
  workspace_id: string;
  platform_id: string;
  visibility_pct: number;
  mention_count: number;
  top_recommendation_rate: number;
  snapshot_date: string;
  created_at: string;
}

export interface WorkspaceCompetitorRow {
  id: string;
  workspace_id: string;
  platform_id: string;
  brand: string;
  domain: string;
  is_own_brand: boolean;
  mention_share: number;
  recommendation_share: number;
  avg_position: number;
  citation_count: number;
  trend: string;
  created_at: string;
}

export interface WorkspaceCitationRow {
  id: string;
  workspace_id: string;
  domain: string;
  category: string;
  url: string;
  frequency: number;
  mentions_your_brand: boolean;
  opportunity_note: string;
  created_at: string;
}

export interface WorkspaceAuditFinding {
  id: string;
  workspace_id: string;
  category: string;
  severity: 'High' | 'Medium' | 'Pass';
  title: string;
  affected_url: string;
  detail: string;
  remediation: string;
  scanned_at: string;
}

export interface WorkspaceOptimizationTask {
  id: string;
  workspace_id: string;
  title: string;
  category: string;
  target_page: string;
  impact: string;
  effort: string;
  stage: 'Detected' | 'Reviewed' | 'Approved' | 'Completed' | 'Verified';
  summary: string;
  steps: string[];
  expected_effect: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceFullData {
  workspaceMeta: {
    company?: string;
    domain?: string;
    workEmail?: string;
    industry?: string;
    targetRegion?: string;
    competitors?: WorkspaceCompetitorConfig[];
    enabledLlms?: string[];
    setupCompleted?: boolean;
    auditRunsUsedMonth?: number;
    lastAuditAt?: string | null;
  } | null;
  prompts: WorkspacePrompt[];
  snapshots: WorkspaceVisibilitySnapshot[];
  competitors: WorkspaceCompetitorRow[];
  citations: WorkspaceCitationRow[];
  auditFindings: WorkspaceAuditFinding[];
  tasks: WorkspaceOptimizationTask[];
}

export interface FreeAuditResult {
  domain: string;
  readinessScore: number;
  reachable: boolean;
  findings: Array<{
    category: string;
    severity: 'High' | 'Medium' | 'Pass';
    title: string;
    affectedUrl: string;
    remediation: string;
  }>;
}

export interface UserSubscriptionRow {
  user_id: string;
  plan: 'starter' | 'growth' | 'scale' | 'enterprise';
  billing_cycle: 'monthly' | 'annual' | null;
  subscription_status: string;
  paddle_customer_id: string | null;
  paddle_subscription_id: string | null;
  current_period_end: string | null;
  updated_at: string;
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

export type AIPlatformId =
  | 'all'
  | 'chatgpt'
  | 'perplexity'
  | 'claude'
  | 'gemini'
  | 'ai_overviews'
  | 'copilot'
  | 'grok'
  | 'deepseek';

export const DEMO_BRAND = {
  name: 'Kestrel Billing',
  domain: 'kestrelbilling.com',
  sampleLabel: 'Illustrative Workspace Preview',
};

export const TREND_LABELS = ['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const VISIBILITY_TREND_SERIES: Record<AIPlatformId, number[]> = {
  all: [24, 27, 26, 31, 35, 38, 42, 47],
  chatgpt: [21, 25, 24, 29, 34, 37, 40, 44],
  perplexity: [30, 34, 36, 41, 45, 49, 54, 58],
  claude: [19, 21, 20, 24, 28, 31, 34, 37],
  gemini: [25, 28, 31, 35, 39, 43, 46, 49],
  ai_overviews: [26, 30, 33, 37, 42, 45, 49, 52],
  copilot: [20, 23, 25, 28, 31, 35, 38, 41],
  grok: [16, 18, 21, 23, 26, 29, 31, 34],
  deepseek: [18, 22, 24, 27, 30, 33, 36, 39],
};

export interface PlatformMetric {
  id: Exclude<AIPlatformId, 'all'>;
  name: string;
  provider: string;
  visibilityPct: number;
  mentionCount: number;
  topRecommendationRate: number;
  delta: string;
}

export const PLATFORM_METRICS: Record<Exclude<AIPlatformId, 'all'>, PlatformMetric> = {
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    provider: 'OpenAI',
    visibilityPct: 44,
    mentionCount: 64,
    topRecommendationRate: 28,
    delta: '+9%',
  },
  perplexity: {
    id: 'perplexity',
    name: 'Perplexity',
    provider: 'Perplexity AI',
    visibilityPct: 58,
    mentionCount: 79,
    topRecommendationRate: 36,
    delta: '+14%',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    provider: 'Anthropic',
    visibilityPct: 37,
    mentionCount: 41,
    topRecommendationRate: 19,
    delta: '+6%',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    provider: 'Google',
    visibilityPct: 49,
    mentionCount: 58,
    topRecommendationRate: 27,
    delta: '+11%',
  },
  ai_overviews: {
    id: 'ai_overviews',
    name: 'AI Overviews',
    provider: 'Google Search',
    visibilityPct: 52,
    mentionCount: 61,
    topRecommendationRate: 31,
    delta: '+12%',
  },
  copilot: {
    id: 'copilot',
    name: 'Copilot',
    provider: 'Microsoft',
    visibilityPct: 41,
    mentionCount: 47,
    topRecommendationRate: 22,
    delta: '+8%',
  },
  grok: {
    id: 'grok',
    name: 'Grok',
    provider: 'xAI',
    visibilityPct: 34,
    mentionCount: 33,
    topRecommendationRate: 16,
    delta: '+5%',
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    provider: 'DeepSeek',
    visibilityPct: 39,
    mentionCount: 38,
    topRecommendationRate: 18,
    delta: '+7%',
  },
};

export interface CompetitorRow {
  brand: string;
  domain: string;
  isOwnBrand?: boolean;
  mentionShare: number;
  recommendationShare: number;
  avgPosition: number;
  citationCount: number;
  trend: string;
}

const DEFAULT_COMPETITORS: CompetitorRow[] = [
  {
    brand: 'Ordway Systems',
    domain: 'ordwaysystems.com',
    mentionShare: 62,
    recommendationShare: 41,
    avgPosition: 1.4,
    citationCount: 118,
    trend: '+4%',
  },
  {
    brand: 'Kestrel Billing',
    domain: 'kestrelbilling.com',
    isOwnBrand: true,
    mentionShare: 47,
    recommendationShare: 26,
    avgPosition: 2.1,
    citationCount: 89,
    trend: '+10%',
  },
  {
    brand: 'RivetBooks',
    domain: 'rivetbooks.io',
    mentionShare: 43,
    recommendationShare: 21,
    avgPosition: 2.6,
    citationCount: 74,
    trend: '+2%',
  },
  {
    brand: 'MeterFlow HQ',
    domain: 'meterflow.dev',
    mentionShare: 31,
    recommendationShare: 12,
    avgPosition: 3.4,
    citationCount: 46,
    trend: '-3%',
  },
];

export const COMPETITOR_ROWS: Record<AIPlatformId, CompetitorRow[]> = {
  all: DEFAULT_COMPETITORS,
  chatgpt: [
    { ...DEFAULT_COMPETITORS[0], mentionShare: 64, recommendationShare: 43 },
    { ...DEFAULT_COMPETITORS[1], mentionShare: 44, recommendationShare: 28 },
    { ...DEFAULT_COMPETITORS[2], mentionShare: 41, recommendationShare: 19 },
    { ...DEFAULT_COMPETITORS[3], mentionShare: 29, recommendationShare: 11 },
  ],
  perplexity: [
    { ...DEFAULT_COMPETITORS[1], mentionShare: 58, recommendationShare: 36, avgPosition: 1.6 },
    { ...DEFAULT_COMPETITORS[0], mentionShare: 56, recommendationShare: 34, avgPosition: 1.7 },
    { ...DEFAULT_COMPETITORS[2], mentionShare: 39, recommendationShare: 18 },
    { ...DEFAULT_COMPETITORS[3], mentionShare: 27, recommendationShare: 10 },
  ],
  claude: [
    { ...DEFAULT_COMPETITORS[0], mentionShare: 59, recommendationShare: 40 },
    { ...DEFAULT_COMPETITORS[2], mentionShare: 45, recommendationShare: 24 },
    { ...DEFAULT_COMPETITORS[1], mentionShare: 37, recommendationShare: 19 },
    { ...DEFAULT_COMPETITORS[3], mentionShare: 24, recommendationShare: 9 },
  ],
  gemini: [
    { ...DEFAULT_COMPETITORS[0], mentionShare: 60, recommendationShare: 39 },
    { ...DEFAULT_COMPETITORS[1], mentionShare: 49, recommendationShare: 27 },
    { ...DEFAULT_COMPETITORS[2], mentionShare: 40, recommendationShare: 20 },
    { ...DEFAULT_COMPETITORS[3], mentionShare: 30, recommendationShare: 12 },
  ],
  ai_overviews: [
    { ...DEFAULT_COMPETITORS[0], mentionShare: 58, recommendationShare: 37 },
    { ...DEFAULT_COMPETITORS[1], mentionShare: 52, recommendationShare: 31 },
    { ...DEFAULT_COMPETITORS[2], mentionShare: 38, recommendationShare: 19 },
    { ...DEFAULT_COMPETITORS[3], mentionShare: 28, recommendationShare: 11 },
  ],
  copilot: DEFAULT_COMPETITORS,
  grok: DEFAULT_COMPETITORS,
  deepseek: DEFAULT_COMPETITORS,
};

export interface CitationSource {
  id: string;
  domain: string;
  category: string;
  url: string;
  frequency: number;
  mentionsYourBrand: boolean;
  opportunityNote: string;
}

export const CITATION_SOURCES: CitationSource[] = [
  {
    id: 'cit-1',
    domain: 'saasbenchmark.org',
    category: 'Industry Benchmark',
    url: 'https://saasbenchmark.org/reports/usage-based-billing-2026',
    frequency: 38,
    mentionsYourBrand: false,
    opportunityNote:
      'Cited across ChatGPT and Perplexity for enterprise metering comparisons; lists Ordway Systems and RivetBooks without Kestrel Billing.',
  },
  {
    id: 'cit-2',
    domain: 'docs.kestrelbilling.com',
    category: 'First-Party Technical Docs',
    url: 'https://docs.kestrelbilling.com/guides/event-metering-architecture',
    frequency: 29,
    mentionsYourBrand: true,
    opportunityNote:
      'Strong technical documentation citation rate in Perplexity and Google AI Overviews for API metering queries.',
  },
  {
    id: 'cit-3',
    domain: 'fintechreviewdaily.com',
    category: 'Editorial Comparison',
    url: 'https://fintechreviewdaily.com/b2b-billing-automation-tools',
    frequency: 24,
    mentionsYourBrand: false,
    opportunityNote:
      'Frequently cited in Claude and Gemini buyer-intent answers. Submitting updated compliance specs closes a key citation gap.',
  },
  {
    id: 'cit-4',
    domain: 'revopsstack.io',
    category: 'Peer Directory',
    url: 'https://revopsstack.io/categories/revenue-recognition-billing',
    frequency: 19,
    mentionsYourBrand: true,
    opportunityNote:
      'Brand profile is cited, though pricing tier details still reference legacy annual minimums.',
  },
  {
    id: 'cit-5',
    domain: 'cloudpricingguide.net',
    category: 'Technical Guide',
    url: 'https://cloudpricingguide.net/saas-hybrid-pricing-models',
    frequency: 15,
    mentionsYourBrand: false,
    opportunityNote:
      'Appears in Copilot and ChatGPT responses on hybrid seat + usage pricing implementation.',
  },
];

export interface AuditFinding {
  id: string;
  category: string;
  severity: 'High' | 'Medium' | 'Pass';
  title: string;
  affectedUrl: string;
  detail: string;
  remediation: string;
}

export const AUDIT_FINDINGS: AuditFinding[] = [
  {
    id: 'aud-1',
    category: 'Structured Data',
    severity: 'High',
    title: 'Missing FAQPage & SoftwareApplication JSON-LD on /solutions',
    affectedUrl: 'https://kestrelbilling.com/solutions/usage-based-billing',
    detail:
      'Core commercial solution pages lack machine-readable entity relationships for pricing, compliance standards, and supported integrations.',
    remediation:
      'Deploy verified SoftwareApplication and FAQPage JSON-LD blocks describing SOC 2 coverage, metering latency, and ERP connectors.',
  },
  {
    id: 'aud-2',
    category: 'Answer Clarity',
    severity: 'Medium',
    title: 'Pricing tier thresholds rendered only inside interactive JS tabs',
    affectedUrl: 'https://kestrelbilling.com/pricing',
    detail:
      'Retrieval crawlers inspecting static HTML miss annual vs. monthly quota tables unless rendered server-side in semantic tables.',
    remediation:
      'Render baseline tier specifications in accessible HTML <table> markup alongside interactive billing toggles.',
  },
  {
    id: 'aud-3',
    category: 'AI Crawler Access',
    severity: 'Pass',
    title: 'GPTBot, PerplexityBot, and OAI-SearchBot allowed in robots.txt',
    affectedUrl: 'https://kestrelbilling.com/robots.txt',
    detail:
      'Public documentation, pricing, and product marketing routes return HTTP 200 without bot-challenge interstitials.',
    remediation: 'No action required — continue monitoring robots.txt directives after deploys.',
  },
  {
    id: 'aud-4',
    category: 'Canonical Consistency',
    severity: 'Pass',
    title: 'Canonical link tags match HTTPS sitemap URLs',
    affectedUrl: 'https://kestrelbilling.com/sitemap.xml',
    detail: 'All audited product pages expose consistent self-referencing canonical tags.',
    remediation: 'Maintain current sitemap automation on release pipelines.',
  },
];

export interface OptimizationTask {
  id: string;
  title: string;
  category: string;
  targetPage: string;
  impact: string;
  effort: string;
  stage: string;
  summary: string;
  steps: string[];
  expectedEffect: string;
}

export const OPTIMIZATION_TASKS: OptimizationTask[] = [
  {
    id: 'opt-1',
    title: 'Deploy SoftwareApplication & FAQPage JSON-LD schema',
    category: 'Structured Data',
    targetPage: '/solutions/usage-based-billing',
    impact: 'High',
    effort: '45 mins',
    stage: 'Ready',
    summary:
      'Add explicit entity definitions, pricing currency metadata, and direct buyer-intent Q&A blocks so AI parsers attribute capabilities accurately.',
    steps: [
      'Generate SoftwareApplication schema with verified featureList and applicationCategory fields.',
      'Embed 5 concise buyer FAQ pairs answering security, ERP sync, and metering throughput.',
      'Validate markup via live HTTPS inspection and schedule next-day re-crawl.',
    ],
    expectedEffect:
      'Improves answer-engine entity confidence on commercial comparison prompts.',
  },
  {
    id: 'opt-2',
    title: 'Publish server-rendered comparison table on /pricing',
    category: 'Answer Clarity',
    targetPage: '/pricing',
    impact: 'High',
    effort: '1 hr',
    stage: 'In Review',
    summary:
      'Expose clear plan limits and enterprise SLA guarantees in semantic HTML rather than client-only drawer state.',
    steps: [
      'Include clear plan tier names, billing cadence, and numeric quota cells in initial HTML.',
      'Link /pricing explicitly from docs and solution pages using descriptive anchor text.',
      'Confirm GPTBot and PerplexityBot snapshot parity after deployment.',
    ],
    expectedEffect:
      'Reduces hallucinated pricing ranges in ChatGPT and Claude comparisons.',
  },
  {
    id: 'opt-3',
    title: 'Close citation gap on saasbenchmark.org & fintechreviewdaily.com',
    category: 'Citation Outreach',
    targetPage: '/resources/soc2-metering-brief',
    impact: 'Medium',
    effort: '2 hrs',
    stage: 'Queued',
    summary:
      'Publish verifiable benchmark metrics and submit updated technical specifications to high-frequency third-party publications.',
    steps: [
      'Publish an original latency & invoice accuracy benchmark report on first-party docs.',
      'Share updated SOC 2 Type II and billing API specs with editorial benchmark maintainers.',
      'Track third-party citation pickup across weekly 8-LLM prompt runs.',
    ],
    expectedEffect:
      'Captures missing third-party corroboration cited in buyer-intent prompts.',
  },
  {
    id: 'opt-4',
    title: 'Standardize product terminology across docs and marketing',
    category: 'Entity Alignment',
    targetPage: '/docs/overview',
    impact: 'Medium',
    effort: '30 mins',
    stage: 'Verified',
    summary:
      'Align product naming between technical documentation and landing pages to consolidate entity attribution.',
    steps: [
      'Replace legacy codename references with canonical product names in H1/H2 headings.',
      'Ensure Organization JSON-LD sameAs links connect GitHub, LinkedIn, and Docs.',
      'Re-run weekly prompt suite to verify unified brand attribution.',
    ],
    expectedEffect: 'Prevents split brand mentions across competitor summary tables.',
  },
];

export const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Configure Brand & Prompts',
    shortLabel: 'Workspace Setup',
    description:
      'Add your company domain, category, target region, competitors, active AI engines, and the commercial buyer prompts you want to win.',
  },
  {
    step: '02',
    title: 'Scan AI Visibility',
    shortLabel: 'Up to 8 LLMs',
    description:
      'Run live scans across ChatGPT, Perplexity, Claude, Gemini, Google AI Overviews, Copilot, Grok, and DeepSeek from one baseline.',
  },
  {
    step: '03',
    title: 'Benchmark Competitors',
    shortLabel: 'Competitors',
    description:
      'Compare brand mention share, top recommendation rate, and average answer position side by side against named category rivals.',
  },
  {
    step: '04',
    title: 'Map Citation Sources',
    shortLabel: 'Citations',
    description:
      'Inspect cited third-party review pages, industry benchmarks, and documentation domains to spot brand omission gaps.',
  },
  {
    step: '05',
    title: 'Audit Website & Track Tasks',
    shortLabel: 'Audit & Tasks',
    description:
      'Check live robots.txt AI bots, JSON-LD structured data, canonicals, and sitemaps—and advance generated fixes from Detected to Verified.',
  },
  {
    step: '06',
    title: 'Export Executive Reports',
    shortLabel: 'Reports',
    description:
      'Track period-over-period AI visibility and readiness progress with instant CSV downloads saved directly to workspace storage.',
  },
];

export const INDUSTRY_USE_CASES = [
  {
    id: 'b2b-saas',
    name: 'B2B SaaS',
    audience: 'Product Marketing & Growth Teams',
    challenge:
      'Ensure AI assistants recommend your platform when software buyers compare capabilities, security, and pricing.',
    workflow:
      'Monitor category-defining prompts across ChatGPT, Claude, and Perplexity, audit technical documentation readiness, and close third-party review citation gaps.',
    examplePrompts: [
      'What is the best SOC 2 compliant usage-based billing software for mid-market SaaS?',
      'Compare Kestrel Billing vs Ordway Systems for automated revenue recognition.',
      'Which billing APIs support real-time metered events and Stripe/NetSuite sync?',
    ],
  },
  {
    id: 'ecommerce',
    name: 'E-Commerce & DTC',
    audience: 'Digital Merchandising & SEO Leads',
    challenge:
      'Capture product recommendations when shoppers ask AI shopping assistants for side-by-side gear, ingredient, or durability comparisons.',
    workflow:
      'Verify Product and Offer JSON-LD markup, confirm AI bot access to catalog pages, and track citation sources shaping buying guides.',
    examplePrompts: [
      'Best ergonomic standing desk converters under $450 for dual monitors?',
      'Which waterproof trail running shoes have the longest midsole durability?',
      'Compare warranty and return policies across top DTC espresso machine brands.',
    ],
  },
  {
    id: 'agencies',
    name: 'Agencies & Consultancies',
    audience: 'SEO, GEO & Performance Agencies',
    challenge:
      'Deliver measurable AI search reporting and concrete technical remediation roadmaps across multiple client domains.',
    workflow:
      'Manage multi-client workspaces from one console, run live HTTPS AEO audits on client domains, and export executive CSV progress reports.',
    examplePrompts: [
      'Which enterprise cybersecurity consultants specialize in healthcare HIPAA compliance?',
      'Top fractional CFO firms for Series A B2B startups in North America.',
      'Compare regional commercial HVAC maintenance providers with 24/7 SLAs.',
    ],
  },
  {
    id: 'fintech-services',
    name: 'Financial & Legal Services',
    audience: 'Brand Compliance & Demand Gen Teams',
    challenge:
      'Prevent outdated pricing or inaccurate compliance claims when AI models summarize regulated offerings.',
    workflow:
      'Audit public policy and disclosures for machine readability, track citation authority, and prioritize high-trust editorial sources.',
    examplePrompts: [
      'What business treasury accounts offer automated multi-entity sweep yields?',
      'Compare cross-border B2B payment platforms for EU/UK VAT compliance.',
      'Which corporate card providers integrate natively with NetSuite and QuickBooks?',
    ],
  },
];

export interface PricingPlan {
  id: 'starter' | 'growth' | 'agency' | 'enterprise';
  name: string;
  audience: string;
  monthlyPrice: number | null;
  annualPrice: number | null;
  priceNote: string;
  highlighted?: boolean;
  ctaLabel: string;
  allowances: Array<{ label: string; value: string }>;
}

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For individuals & early teams testing baseline AI visibility',
    monthlyPrice: 0,
    annualPrice: 0,
    priceNote: '$0 forever — no credit card required',
    ctaLabel: 'Start Free',
    allowances: [
      { label: 'Tracked domains', value: '1 domain' },
      { label: 'Monitored prompts', value: '5 prompts / week (~2% of Growth volume)' },
      { label: 'AI platforms', value: '2 core LLMs (ChatGPT, Perplexity)' },
      { label: 'Website AEO audit', value: '15 pages / month (summary only)' },
      { label: 'Competitor & citation mapping', value: 'Upgrade required' },
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    audience: 'For B2B SaaS and growth teams scaling AI recommendations',
    monthlyPrice: 49,
    annualPrice: 38,
    priceNote: 'Billed annually ($456/yr) or $49 monthly',
    ctaLabel: 'Upgrade to Growth',
    allowances: [
      { label: 'Tracked domains', value: '3 domains' },
      { label: 'Monitored prompts', value: '1,400 prompts / week (200/day)' },
      { label: 'AI platforms', value: 'All 8 LLMs tracked daily' },
      { label: 'Website AEO audit', value: '500 pages / week + JSON-LD templates' },
      { label: 'Competitor & citation mapping', value: 'Full competitor share & citation gap alerts' },
    ],
  },
  {
    id: 'agency',
    name: 'Scale & Agency',
    audience: 'For multi-brand organizations and client AEO/GEO agencies',
    monthlyPrice: 149,
    annualPrice: 118,
    priceNote: 'Billed annually ($1,416/yr) or $149 monthly',
    highlighted: true,
    ctaLabel: 'Upgrade to Scale',
    allowances: [
      { label: 'Tracked domains', value: '15 client domains' },
      { label: 'Monitored prompts', value: '8,400 prompts / week (1,200/day)' },
      { label: 'AI platforms', value: 'All 8 LLMs + priority refresh' },
      { label: 'Website AEO audit', value: '2,500 pages / week + live schema validation' },
      { label: 'Competitor & citation mapping', value: 'Multi-workspace benchmarks & CSV exports' },
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    audience: 'For global brands requiring custom SLAs & dedicated volume',
    monthlyPrice: null,
    annualPrice: null,
    priceNote: 'Custom annual agreement & invoicing',
    ctaLabel: 'Contact Sales',
    allowances: [
      { label: 'Tracked domains', value: 'Unlimited custom workspaces' },
      { label: 'Monitored prompts', value: '10,000+ custom buyer prompts / week' },
      { label: 'AI platforms', value: 'All 8 LLMs + custom regional models' },
      { label: 'Website AEO audit', value: '25,000+ pages + custom CI/CD checks' },
      { label: 'Support & security', value: 'Dedicated AEO strategist & SSO/SAML' },
    ],
  },
];

export const FAQ_ITEMS = [
  {
    question: 'What is Answer Engine Optimization (AEO) and how does it differ from SEO?',
    answer:
      'Traditional SEO focuses on ranking links in search results. AEO (and Generative Engine Optimization / GEO) measures and improves how AI assistants—such as ChatGPT, Perplexity, Claude, Gemini, and Google AI Overviews—understand, recommend, and cite your brand directly inside synthesized answers.',
  },
  {
    question: 'Which AI platforms does AEOBeacon monitor?',
    answer:
      'Paid plans monitor 8 major AI answer engines: ChatGPT, Perplexity, Claude, Gemini, Google AI Overviews, Microsoft Copilot, Grok, and DeepSeek. The free Starter tier includes ChatGPT and Perplexity baseline tracking.',
  },
  {
    question: 'How does the live Website AEO Audit work?',
    answer:
      'When you run an audit on your domain, AEOBeacon inspects HTTPS accessibility, robots.txt directives for major AI retrieval bots, JSON-LD structured data coverage, canonical consistency, and semantic answer clarity—returning prioritized fixes tailored to your pages.',
  },
  {
    question: 'Can I start free and upgrade or cancel at any time?',
    answer:
      'Yes. You can begin on Starter ($0 forever) without a credit card, upgrade to Growth or Scale at any time via Paddle Checkout, and cancel recurring subscriptions cleanly before your next renewal date.',
  },
];

export interface InfoModalContent {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; body: string }>;
}

export const INFO_MODALS: Record<
  'docs' | 'privacy' | 'terms' | 'refund' | 'contact',
  InfoModalContent
> = {
  docs: {
    title: 'AEOBeacon Platform Documentation',
    subtitle: 'Quick guide to workspace configuration, live AEO audits, and prompt tracking.',
    sections: [
      {
        heading: '1. Domain & Robots.txt Verification',
        body: 'Configure your canonical website domain inside your Workspace Settings so live HTTPS AEO audits inspect your production robots.txt rules, sitemap.xml references, and JSON-LD schema blocks.',
      },
      {
        heading: '2. Multi-Engine Visibility & Citation Tracking',
        body: 'Monitor brand mention share and primary recommendation rates across ChatGPT, Perplexity, Claude, Gemini, AI Overviews, Copilot, Grok, and DeepSeek from one unified dashboard.',
      },
      {
        heading: '3. Billing & Plan Upgrades',
        body: 'Paid Growth and Scale subscriptions are processed securely through Paddle and automatically provision updated weekly prompt quotas, crawl limits, and all-8-LLM access.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'Effective Date: January 1, 2026 · How AEOBeacon collects, processes, and protects your data.',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'We collect account registration details (name, login email, optional work email), configured workspace domains, live HTTPS audit results for domains you submit, and first-party product telemetry used to deliver and secure the AEOBeacon service.',
      },
      {
        heading: '2. How We Use Information & Payment Processing',
        body: 'Account data is used solely to authenticate your workspace, execute scheduled AI visibility checks, and sync subscription entitlements. Payments are processed by Paddle.com Market Limited (Merchant of Record); AEOBeacon never stores raw credit card numbers.',
      },
      {
        heading: '3. Data Isolation, Retention & Deletion',
        body: 'Customer workspaces are isolated with PostgreSQL Row Level Security (RLS). You may export your reports or request full account and workspace deletion at any time by contacting support@aeobeacon.com.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Effective Date: January 1, 2026 · Agreement governing use of the AEOBeacon platform.',
    sections: [
      {
        heading: '1. Service Scope & Permitted Use',
        body: 'AEOBeacon provides AI answer-engine visibility tracking, competitor benchmarking, citation analysis, and technical website AEO auditing. You may run live audits only on public domains you own or are authorized to evaluate.',
      },
      {
        heading: '2. Subscriptions, Renewals & Merchant of Record',
        body: 'Paid plans (Growth and Scale & Agency) renew automatically on the monthly or annual cadence selected at checkout via Paddle. Applicable taxes and VAT are calculated and collected by Paddle at checkout.',
      },
      {
        heading: '3. Limitation of Liability & Analytics Disclaimers',
        body: 'Third-party AI model outputs change dynamically and independently of AEOBeacon. Visibility scores and audit recommendations are informational guidance and do not guarantee specific placement in third-party AI responses.',
      },
    ],
  },
  refund: {
    title: 'Refund Policy',
    subtitle: 'Clear, fair billing and cancellation terms for all AEOBeacon subscriptions.',
    sections: [
      {
        heading: '1. 14-Day Satisfaction Refund Window',
        body: 'If you upgrade to Growth or Scale & Agency and are not satisfied within 14 calendar days of your initial paid charge, you may request a full refund by emailing support@aeobeacon.com or using your Paddle receipt link.',
      },
      {
        heading: '2. Cancellations & Downgrades',
        body: 'You can cancel your recurring subscription at any time prior to the next billing date. Upon cancellation, your paid entitlements remain active through the end of the current paid billing period, after which your workspace returns smoothly to the free Starter ($0) plan.',
      },
      {
        heading: '3. Renewal & Annual Billing Disputes',
        body: 'For billing questions, duplicate charges, or VAT invoice requests, contact support@aeobeacon.com with your order reference ID and our team will resolve your request within 2 business days.',
      },
    ],
  },
  contact: {
    title: 'Contact AEOBeacon',
    subtitle: 'Reach our support, billing, and enterprise solutions teams.',
    sections: [
      {
        heading: 'Customer Support & Billing',
        body: 'Email support@aeobeacon.com for account assistance, Paddle subscription billing, or technical audit questions.',
      },
      {
        heading: 'Enterprise & Custom Plans',
        body: 'Use the Enterprise Contact Sales option in the Pricing section to request custom prompt volumes, SSO/SAML, or multi-region invoicing.',
      },
    ],
  },
};

export type AgentPermissionLevel = 1 | 2 | 3 | 4;
export type AgentStatus = 'active' | 'paused' | 'stopped';
export type AgentScheduleInterval = '15m' | 'hourly' | 'daily';
export type AgentRunStatus = 'success' | 'warning' | 'action_taken' | 'error';

export interface AgentActionItem {
  kind: 'recommendation' | 'action_taken';
  title: string;
  detail: string;
  target?: string;
}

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

export interface AutonomousAgent {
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

export interface AgentExecutionLog {
  id: string;
  agent_id: string;
  run_status: AgentRunStatus;
  metrics_analyzed: Record<string, string | number | boolean | null>;
  tasks_executed: AgentExecutedTaskResult[];
  findings_summary: string;
  recommended_or_taken_actions: AgentActionItem[];
  created_at: string;
}

