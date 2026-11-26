export type PlanTier = 'starter' | 'growth' | 'agency' | 'enterprise';

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  company: string;
  domain: string;
  plan: PlanTier;
  status: 'active' | 'suspended';
  isOwner?: boolean;
  promptsPerWeekLimit: number;
  auditPagesLimit: number;
  llmsCount: number;
  createdAt: string;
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

export interface AdminAuditLog {
  id: string;
  actor: string;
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

export interface AdminOverviewData {
  assignedEmail: string;
  adminEmails: string[];
  users: ManagedUser[];
  siteConfig: SiteConfig;
  auditLogs: AdminAuditLog[];
  leads: LeadRecord[];
  analyticsSummary: AnalyticsSummary;
  supabaseConnected: boolean;
}

export interface AdminAuthStatus {
  hasAssignedEmails: boolean;
  mode: 'env' | 'claimed' | 'unclaimed';
}
