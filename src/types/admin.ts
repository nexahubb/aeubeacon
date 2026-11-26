export type AccountRole = 'OWNER' | 'ADMIN' | 'CUSTOMER';

export type PlanTier = 'starter' | 'growth' | 'agency' | 'enterprise';

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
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
