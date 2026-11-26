import 'dotenv/config';
import crypto from 'crypto';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const ANALYTICS_CAP = 500;
const SESSION_COOKIE_NAME = 'aeobeacon_session';
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const REAUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes for sensitive actions

type AccountRole = 'OWNER' | 'ADMIN' | 'CUSTOMER';
type PlanTier = 'starter' | 'growth' | 'agency' | 'enterprise';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function isValidDomain(raw: string): boolean {
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
    cleaned
  );
}

function normalizeDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].slice(0, 140);
}

const RAW_ENV_ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
const ENV_ADMIN_EMAIL = isValidEmail(RAW_ENV_ADMIN_EMAIL) ? RAW_ENV_ADMIN_EMAIL : '';
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_SECRET_KEY = (
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ''
).trim();
const GEMINI_CONFIGURED = Boolean((process.env.GEMINI_API_KEY || '').trim());
const APP_URL = (process.env.APP_URL || '').trim();

const supabaseAdmin: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_SECRET_KEY && SUPABASE_URL.startsWith('https://')
    ? createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface AdminCredential {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface ManagedUser {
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

interface SiteConfig {
  announcementText: string;
  announcementEnabled: boolean;
  starterPromptsPerWeek: number;
  starterAuditPages: number;
  starterLlmsCount: number;
  growthAnnualPrice: number;
  agencyAnnualPrice: number;
}

interface PrivatePlatformSettings {
  requireOwnerMfa: boolean;
  maintenanceMode: boolean;
  integrationFlags: {
    geminiEnabled: boolean;
    supabaseRealtime: boolean;
  };
}

interface AdminAuditLog {
  id: string;
  actor: string;
  actorRole: AccountRole | 'SYSTEM';
  action: string;
  target: string;
  timestamp: string;
}

interface LeadRecord {
  id: string;
  type: 'register' | 'audit';
  name: string;
  email: string;
  domain: string;
  plan: string;
  sourceSection: string;
  createdAt: string;
}

interface AnalyticsEventRecord {
  id: string;
  event: string;
  section: string;
  label: string;
  source: string;
  landingPath: string;
  lcpMs?: number | null;
  timestamp: string;
}

interface EphemeralPreviewStore {
  adminCredential: AdminCredential | null;
  ownerEmail: string;
  users: ManagedUser[];
  siteConfig: SiteConfig;
  privateSettings: PrivatePlatformSettings;
  auditLogs: AdminAuditLog[];
  leads: LeadRecord[];
  analyticsEvents: AnalyticsEventRecord[];
}

// Ephemeral in-memory preview store used ONLY when Supabase is not yet connected.
// Never reads or writes local JSON files on disk.
const previewStore: EphemeralPreviewStore = {
  adminCredential: null,
  ownerEmail: ENV_ADMIN_EMAIL,
  users: [
    {
      id: 'usr-owner',
      name: 'Platform Owner',
      email: ENV_ADMIN_EMAIL || 'owner@kestrelbilling.com',
      company: 'AEOBeacon Operations',
      domain: 'kestrelbilling.com',
      role: 'OWNER',
      plan: 'enterprise',
      status: 'active',
      isOwner: true,
      promptsPerWeekLimit: 10000,
      auditPagesLimit: 25000,
      llmsCount: 8,
      createdAt: '2026-10-01T09:00:00.000Z',
    },
    {
      id: 'usr-amara',
      name: 'Amara Okafor',
      email: 'amara@zuridigital.co',
      company: 'Zuri Digital',
      domain: 'zuridigital.co',
      role: 'ADMIN',
      plan: 'agency',
      status: 'active',
      isOwner: false,
      promptsPerWeekLimit: 5250,
      auditPagesLimit: 2500,
      llmsCount: 8,
      createdAt: '2026-11-02T14:05:00.000Z',
    },
    {
      id: 'usr-kenji',
      name: 'Kenji Takahashi',
      email: 'kenji@kurodacloud.jp',
      company: 'Kuroda Cloud',
      domain: 'kurodacloud.jp',
      role: 'CUSTOMER',
      plan: 'growth',
      status: 'active',
      isOwner: false,
      promptsPerWeekLimit: 1400,
      auditPagesLimit: 500,
      llmsCount: 8,
      createdAt: '2026-10-14T11:20:00.000Z',
    },
    {
      id: 'usr-sofia',
      name: 'Sofia Mendez',
      email: 'sofia@casasolana.es',
      company: 'CasaSolana',
      domain: 'casasolana.es',
      role: 'CUSTOMER',
      plan: 'starter',
      status: 'active',
      isOwner: false,
      promptsPerWeekLimit: 5,
      auditPagesLimit: 15,
      llmsCount: 2,
      createdAt: '2026-11-18T16:40:00.000Z',
    },
  ],
  siteConfig: {
    announcementText: 'Annual plans now include 21% savings across Growth and Scale & Agency.',
    announcementEnabled: false,
    starterPromptsPerWeek: 5,
    starterAuditPages: 15,
    starterLlmsCount: 2,
    growthAnnualPrice: 38,
    agencyAnnualPrice: 118,
  },
  privateSettings: {
    requireOwnerMfa: true,
    maintenanceMode: false,
    integrationFlags: {
      geminiEnabled: GEMINI_CONFIGURED,
      supabaseRealtime: Boolean(supabaseAdmin),
    },
  },
  auditLogs: [
    {
      id: 'log-init',
      actor: 'system',
      actorRole: 'SYSTEM',
      action: 'In-memory security runtime initialized (no local disk store)',
      target: ENV_ADMIN_EMAIL || 'Dynamic owner setup',
      timestamp: new Date().toISOString(),
    },
  ],
  leads: [],
  analyticsEvents: [],
};

// In-memory session revocation & brute-force / rate-limit tracking
const revokedJtis = new Map<string, number>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const failedLoginTracker = new Map<string, { failures: number; lockedUntil: number }>();

setInterval(() => {
  const now = Date.now();
  for (const [jti, exp] of revokedJtis.entries()) {
    if (exp < now) revokedJtis.delete(jti);
  }
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt < now) rateBuckets.delete(key);
  }
  for (const [key, entry] of failedLoginTracker.entries()) {
    if (entry.lockedUntil > 0 && entry.lockedUntil < now) failedLoginTracker.delete(key);
  }
}, 5 * 60 * 1000).unref();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(options: { windowMs: number; max: number; prefix: string }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${options.prefix}:${getClientIp(req)}`;
    const now = Date.now();
    const current = rateBuckets.get(key);
    if (!current || current.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    if (current.count >= options.max) {
      const retrySec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
      });
      return;
    }
    current.count += 1;
    next();
  };
}

const authRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 12, prefix: 'auth' });
const publicLeadLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 15, prefix: 'lead' });
const publicAnalyticsLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120, prefix: 'evt' });
const adminApiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 160, prefix: 'admin' });

function checkBruteForceLock(key: string): number {
  const entry = failedLoginTracker.get(key);
  if (!entry) return 0;
  if (entry.lockedUntil > Date.now()) {
    return Math.ceil((entry.lockedUntil - Date.now()) / 1000);
  }
  return 0;
}

function recordFailedLogin(key: string): void {
  const entry = failedLoginTracker.get(key) ?? { failures: 0, lockedUntil: 0 };
  entry.failures += 1;
  if (entry.failures >= 5) {
    entry.lockedUntil = Date.now() + 15 * 60 * 1000;
    entry.failures = 0;
  }
  failedLoginTracker.set(key, entry);
}

function clearFailedLogins(key: string): void {
  failedLoginTracker.delete(key);
}

function hashPasscode(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifySecretString(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyScryptPasscode(input: string, cred: AdminCredential): boolean {
  const derived = crypto.scryptSync(input, cred.salt, 64);
  const stored = Buffer.from(cred.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function verifyAdminPasscode(passcode: string): { configured: boolean; valid: boolean } {
  const envPass = process.env.ADMIN_PASSCODE?.trim() || '';
  if (envPass) {
    return { configured: true, valid: verifySecretString(passcode, envPass) };
  }
  if (previewStore.adminCredential) {
    return {
      configured: true,
      valid: verifyScryptPasscode(passcode, previewStore.adminCredential),
    };
  }
  return { configured: false, valid: false };
}

interface SessionPayload {
  sub: string;
  userId: string;
  role: 'OWNER' | 'ADMIN';
  authMethod: 'passcode' | 'supabase';
  mfaEnrolled: boolean;
  mfaVerified: boolean;
  jti: string;
  iat: number;
  exp: number;
  reauthUntil: number;
}

function signSessionToken(params: {
  email: string;
  userId: string;
  role: 'OWNER' | 'ADMIN';
  authMethod: 'passcode' | 'supabase';
  mfaEnrolled: boolean;
  mfaVerified: boolean;
  reauthUntil?: number;
}): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: params.email,
    userId: params.userId,
    role: params.role,
    authMethod: params.authMethod,
    mfaEnrolled: params.mfaEnrolled,
    mfaVerified: params.mfaVerified,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + SESSION_TTL_MS,
    reauthUntil: params.reauthUntil ?? now + REAUTH_WINDOW_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (name) {
      cookies[name] = decodeURIComponent(val);
    }
  }
  return cookies;
}

function isRequestHttps(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  if (req.secure) return true;
  if (APP_URL.startsWith('https://')) return true;
  return false;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isRequestHttps(req) || IS_PRODUCTION;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isRequestHttps(req) || IS_PRODUCTION;
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

async function isJtiRevoked(jti: string): Promise<boolean> {
  if (revokedJtis.has(jti)) return true;
  if (!supabaseAdmin) return false;
  try {
    const { data } = await supabaseAdmin
      .from('revoked_sessions')
      .select('jti')
      .eq('jti', jti)
      .maybeSingle();
    if (data) {
      revokedJtis.set(jti, Date.now() + SESSION_TTL_MS);
      return true;
    }
  } catch {
    // Non-blocking fallback
  }
  return false;
}

async function revokeSessionJti(jti: string, actorEmail: string, exp: number): Promise<void> {
  revokedJtis.set(jti, exp);
  if (!supabaseAdmin) return;
  try {
    await supabaseAdmin.from('revoked_sessions').upsert({
      jti,
      actor_email: actorEmail,
      expires_at: new Date(exp).toISOString(),
    });
  } catch {
    // Non-blocking
  }
}

async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (
      (parsed.role !== 'OWNER' && parsed.role !== 'ADMIN') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now() ||
      typeof parsed.jti !== 'string'
    ) {
      return null;
    }
    if (await isJtiRevoked(parsed.jti)) {
      return null;
    }
    // Re-verify account is still active and holds OWNER or ADMIN role
    if (supabaseAdmin && parsed.authMethod === 'supabase') {
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('role, status')
        .eq('id', parsed.userId)
        .maybeSingle();
      if (!profile || profile.status !== 'active' || (profile.role !== 'OWNER' && profile.role !== 'ADMIN')) {
        return null;
      }
      parsed.role = profile.role as 'OWNER' | 'ADMIN';
    } else {
      const user = previewStore.users.find(
        (u) => u.email.toLowerCase() === parsed.sub.toLowerCase()
      );
      if (!user || user.status !== 'active' || (user.role !== 'OWNER' && user.role !== 'ADMIN')) {
        return null;
      }
      parsed.role = user.role;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function appendAuditLog(
  actor: string,
  actorRole: AccountRole | 'SYSTEM',
  action: string,
  target: string
): Promise<void> {
  const entry: AdminAuditLog = {
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    actor,
    actorRole,
    action,
    target,
    timestamp: new Date().toISOString(),
  };
  previewStore.auditLogs.unshift(entry);
  if (previewStore.auditLogs.length > 150) {
    previewStore.auditLogs = previewStore.auditLogs.slice(0, 150);
  }
  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from('admin_audit_logs').insert({
        actor_email: actor,
        actor_role: actorRole,
        action,
        target,
      });
    } catch {
      // Non-blocking audit mirror
    }
  }
}

function planDefaults(plan: PlanTier) {
  switch (plan) {
    case 'starter':
      return { promptsPerWeekLimit: 5, auditPagesLimit: 15, llmsCount: 2 };
    case 'growth':
      return { promptsPerWeekLimit: 1400, auditPagesLimit: 500, llmsCount: 8 };
    case 'agency':
      return { promptsPerWeekLimit: 5250, auditPagesLimit: 2500, llmsCount: 8 };
    case 'enterprise':
      return { promptsPerWeekLimit: 10000, auditPagesLimit: 25000, llmsCount: 8 };
  }
}

function computeAnalyticsSummary(events: AnalyticsEventRecord[], leads: LeadRecord[]) {
  let pageViews = 0;
  let ctaClicks = 0;
  let videoPlays = 0;
  let videoCompletions = 0;
  let sandboxClicks = 0;
  let pricingClicks = 0;
  let auditsStarted = 0;
  let auditsCompleted = 0;
  let signupsStarted = 0;
  let signupsCompleted = 0;
  const lcpSamples: number[] = [];
  const sectionCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();

  for (const ev of events) {
    if (ev.event === 'page_view') pageViews += 1;
    if (ev.event === 'hero_cta_click' || ev.event === 'section_conversion') ctaClicks += 1;
    if (ev.event === 'demo_video_play') videoPlays += 1;
    if (ev.event === 'demo_video_complete') videoCompletions += 1;
    if (ev.event === 'interactive_demo_action') sandboxClicks += 1;
    if (ev.event === 'pricing_interaction') pricingClicks += 1;
    if (ev.event === 'free_audit_start') auditsStarted += 1;
    if (ev.event === 'free_audit_complete') auditsCompleted += 1;
    if (ev.event === 'registration_start') signupsStarted += 1;
    if (ev.event === 'registration_complete') signupsCompleted += 1;
    if (ev.event === 'web_vital' && typeof ev.lcpMs === 'number' && ev.lcpMs > 0) {
      lcpSamples.push(ev.lcpMs);
    }

    if (ev.section && ev.event !== 'web_vital') {
      sectionCounts.set(ev.section, (sectionCounts.get(ev.section) ?? 0) + 1);
    }
    if (ev.event === 'page_view' && ev.source) {
      sourceCounts.set(ev.source, (sourceCounts.get(ev.source) ?? 0) + 1);
    }
  }

  const effectiveSignups = Math.max(
    signupsCompleted,
    leads.filter((l) => l.type === 'register').length
  );
  const effectiveAudits = Math.max(
    auditsCompleted,
    leads.filter((l) => l.type === 'audit').length
  );
  const baseViews = Math.max(pageViews, 1);
  const signupConversionPct =
    pageViews > 0 ? Math.min(100, Math.round((effectiveSignups / baseViews) * 1000) / 10) : 0;

  const avgLoadSpeedMs =
    lcpSamples.length > 0
      ? Math.round(lcpSamples.reduce((acc, v) => acc + v, 0) / lcpSamples.length)
      : null;

  const topSections = Array.from(sectionCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([section, count]) => ({ section, count }));

  const topSources = Array.from(sourceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([source, count]) => ({ source, count }));

  return {
    totalInteractions: events.filter((e) => e.event !== 'web_vital').length,
    pageViews,
    ctaClicks,
    videoPlays,
    videoCompletions,
    sandboxClicks,
    pricingClicks,
    auditsStarted,
    auditsCompleted: effectiveAudits,
    signupsStarted,
    signupsCompleted: effectiveSignups,
    signupConversionPct,
    avgLoadSpeedMs,
    topSections,
    topSources,
    recentActivity: events.filter((e) => e.event !== 'web_vital').slice(0, 18),
    storedEventsCap: ANALYTICS_CAP,
  };
}

// Verify Origin / CSRF header on cookie-authenticated mutations
function verifyCsrf(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const appUrlHost = APP_URL ? new URL(APP_URL).host : '';
      const hostMatches =
        (host && originHost === host.split(',')[0].trim()) ||
        (appUrlHost && originHost === appUrlHost);
      if (!hostMatches) {
        res.status(403).json({ error: 'Cross-origin mutation rejected.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid Origin header.' });
      return;
    }
  }

  if (!hasCustomHeader && !origin) {
    res.status(403).json({ error: 'Missing required CSRF verification header.' });
    return;
  }
  next();
}

type AuthenticatedRequest = Request & { adminSession?: SessionPayload };

async function requireAdminOrOwner(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  const bearerHeader = req.headers.authorization;
  const rawToken =
    cookieToken ||
    (bearerHeader && bearerHeader.startsWith('Bearer ') ? bearerHeader.slice(7).trim() : '');

  if (!rawToken) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }

  const payload = await verifySessionToken(rawToken);
  if (!payload) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    return;
  }

  (req as AuthenticatedRequest).adminSession = payload;
  next();
}

function requireOwner(req: Request, res: Response, next: NextFunction): void {
  const session = (req as AuthenticatedRequest).adminSession;
  if (!session || session.role !== 'OWNER') {
    res.status(403).json({
      error: 'Only the platform OWNER is authorized to perform this action.',
    });
    return;
  }
  next();
}

function requireRecentReauth(req: Request, res: Response, next: NextFunction): void {
  const session = (req as AuthenticatedRequest).adminSession;
  if (!session || session.reauthUntil < Date.now()) {
    res.status(403).json({
      code: 'REAUTH_REQUIRED',
      error: 'Please re-verify your owner passcode to confirm this sensitive action.',
    });
    return;
  }
  next();
}

async function fetchPublicSiteConfig(): Promise<SiteConfig> {
  if (!supabaseAdmin) return previewStore.siteConfig;
  try {
    const { data } = await supabaseAdmin
      .from('public_site_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    if (!data) return previewStore.siteConfig;
    return {
      announcementText: data.announcement_text,
      announcementEnabled: data.announcement_enabled,
      starterPromptsPerWeek: data.starter_prompts_per_week,
      starterAuditPages: data.starter_audit_pages,
      starterLlmsCount: data.starter_llms_count,
      growthAnnualPrice: data.growth_annual_price,
      agencyAnnualPrice: data.agency_annual_price,
    };
  } catch {
    return previewStore.siteConfig;
  }
}

async function loadUsersAndAdminsFromSource(): Promise<ManagedUser[]> {
  if (!supabaseAdmin) {
    return previewStore.users;
  }
  try {
    const [{ data: profiles }, { data: workspaces }] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, email, full_name, company, role, is_owner, status, created_at')
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('workspaces')
        .select(
          'id, owner_id, company, domain, plan, status, prompts_per_week_limit, audit_pages_limit, llms_count, created_at'
        )
        .order('created_at', { ascending: false }),
    ]);

    if (!profiles || profiles.length === 0) return previewStore.users;

    interface DbWorkspaceRow {
      id: string;
      owner_id: string;
      company: string;
      domain: string;
      plan: string;
      status: string;
      prompts_per_week_limit: number;
      audit_pages_limit: number;
      llms_count: number;
      created_at: string;
    }

    const wsByOwner = new Map<string, DbWorkspaceRow>();
    for (const ws of (workspaces ?? []) as DbWorkspaceRow[]) {
      if (!wsByOwner.has(ws.owner_id)) {
        wsByOwner.set(ws.owner_id, ws);
      }
    }

    return profiles.map((p) => {
      const ws = wsByOwner.get(p.id);
      return {
        id: ws?.id || p.id,
        name: p.full_name || p.email,
        email: p.email,
        company: ws?.company || p.company || p.email,
        domain: ws?.domain || p.email.split('@')[1] || 'workspace.local',
        role: (p.role as AccountRole) || 'CUSTOMER',
        plan: (ws?.plan as PlanTier) || 'starter',
        status: ((ws?.status || p.status) as 'active' | 'suspended') || 'active',
        isOwner: Boolean(p.is_owner) || p.role === 'OWNER',
        promptsPerWeekLimit: ws?.prompts_per_week_limit ?? 5,
        auditPagesLimit: ws?.audit_pages_limit ?? 15,
        llmsCount: ws?.llms_count ?? 2,
        createdAt: p.created_at,
      };
    });
  } catch {
    return previewStore.users;
  }
}

async function loadLeadsFromSource(): Promise<LeadRecord[]> {
  if (!supabaseAdmin) return previewStore.leads;
  try {
    const { data } = await supabaseAdmin
      .from('leads')
      .select('id, lead_type, name, email, domain, plan, source_section, created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!data) return previewStore.leads;
    return data.map((row) => ({
      id: row.id,
      type: row.lead_type === 'audit' ? 'audit' : 'register',
      name: row.name,
      email: row.email,
      domain: row.domain,
      plan: row.plan,
      sourceSection: row.source_section,
      createdAt: row.created_at,
    }));
  } catch {
    return previewStore.leads;
  }
}

async function loadAuditLogsFromSource(): Promise<AdminAuditLog[]> {
  if (!supabaseAdmin) return previewStore.auditLogs.slice(0, 40);
  try {
    const { data } = await supabaseAdmin
      .from('admin_audit_logs')
      .select('id, actor_email, actor_role, action, target, created_at')
      .order('created_at', { ascending: false })
      .limit(40);
    if (!data) return previewStore.auditLogs.slice(0, 40);
    return data.map((row) => ({
      id: row.id,
      actor: row.actor_email,
      actorRole: (row.actor_role as AccountRole | 'SYSTEM') || 'SYSTEM',
      action: row.action,
      target: row.target,
      timestamp: row.created_at,
    }));
  } catch {
    return previewStore.auditLogs.slice(0, 40);
  }
}

async function loadAnalyticsFromSource(): Promise<AnalyticsEventRecord[]> {
  if (!supabaseAdmin) return previewStore.analyticsEvents;
  try {
    const { data } = await supabaseAdmin
      .from('analytics_events')
      .select('id, event_name, section, label, metadata, utm_source, referrer_domain, landing_path, created_at')
      .order('created_at', { ascending: false })
      .limit(ANALYTICS_CAP);
    if (!data) return previewStore.analyticsEvents;
    return data.map((row) => ({
      id: row.id,
      event: row.event_name,
      section: row.section,
      label: row.label,
      source: row.utm_source || row.referrer_domain || 'Direct Visitor',
      landingPath: row.landing_path || '/',
      lcpMs:
        row.label === 'LCP' &&
        row.metadata &&
        typeof (row.metadata as Record<string, unknown>).value_ms === 'number'
          ? Math.round((row.metadata as Record<string, number>).value_ms)
          : null,
      timestamp: row.created_at,
    }));
  } catch {
    return previewStore.analyticsEvents;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  // Global Security Headers (no X-Frame-Options so AI Studio iframe preview works cleanly)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isRequestHttps(req) || IS_PRODUCTION) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Strict CORS without wildcard on API routes
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const allowedHost = APP_URL ? new URL(APP_URL).host : '';
        if (
          (host && originHost === host.split(',')[0].trim()) ||
          (allowedHost && originHost === allowedHost)
        ) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, Authorization');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
          res.setHeader('Vary', 'Origin');
        }
      } catch {
        // Ignore malformed Origin
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Health & Readiness Endpoints (Standard Node.js External Hosting)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      environment: IS_PRODUCTION ? 'production' : 'development',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ready', async (_req, res) => {
    if (!supabaseAdmin) {
      res.status(IS_PRODUCTION ? 503 : 200).json({
        ready: !IS_PRODUCTION,
        persistenceMode: 'memory-preview',
        supabaseConfigured: false,
      });
      return;
    }
    try {
      const { error } = await supabaseAdmin.from('public_site_settings').select('id').eq('id', 1).maybeSingle();
      if (error) {
        res.status(503).json({ ready: false, persistenceMode: 'supabase', supabaseConfigured: true });
        return;
      }
      res.json({ ready: true, persistenceMode: 'supabase', supabaseConfigured: true });
    } catch {
      res.status(503).json({ ready: false, persistenceMode: 'supabase', supabaseConfigured: true });
    }
  });

  // Public Config (Strictly non-sensitive UI banner & public pricing display — zero admin emails/secrets)
  app.get('/api/public/config', async (_req, res) => {
    const siteConfig = await fetchPublicSiteConfig();
    res.json({ siteConfig });
  });

  // Public Lead Capture (Rate-limited & sanitized)
  app.post('/api/public/leads', publicLeadLimiter, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const type = body.type === 'audit' ? 'audit' : 'register';
    const name = sanitizeText(body.name, 120) || 'Visitor';
    const rawEmail = sanitizeText(body.email, 160).toLowerCase();
    const email = rawEmail && isValidEmail(rawEmail) ? rawEmail : '';
    const rawDomain = sanitizeText(body.domain, 160);
    const plan =
      body.plan === 'starter' || body.plan === 'growth' || body.plan === 'agency' || body.plan === 'enterprise' || body.plan === 'audit-preview'
        ? body.plan
        : 'starter';
    const sourceSection = sanitizeText(body.sourceSection, 80) || 'landing';

    if (!rawDomain || !isValidDomain(rawDomain)) {
      res.status(400).json({ error: 'A valid public website domain is required.' });
      return;
    }

    const domain = normalizeDomain(rawDomain);
    const record: LeadRecord = {
      id: `lead-${crypto.randomUUID().slice(0, 8)}`,
      type,
      name,
      email,
      domain,
      plan,
      sourceSection,
      createdAt: new Date().toISOString(),
    };

    previewStore.leads.unshift(record);
    if (previewStore.leads.length > 200) {
      previewStore.leads = previewStore.leads.slice(0, 200);
    }

    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from('leads').insert({
          lead_type: record.type,
          name: record.name,
          email: record.email,
          domain: record.domain,
          plan: record.plan,
          source_section: record.sourceSection,
        });
      } catch {
        // Non-blocking
      }
    }
    res.status(201).json({ ok: true, id: record.id });
  });

  // Public Analytics Ingestion (Rate-limited & bounded)
  app.post('/api/public/analytics', publicAnalyticsLimiter, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const eventName = sanitizeText(body.event, 60);
    if (!eventName) {
      res.status(400).json({ error: 'Event name required.' });
      return;
    }

    const section = sanitizeText(body.section, 80) || 'landing';
    const label = sanitizeText(body.label, 120);
    const metadata =
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? (body.metadata as Record<string, unknown>)
        : {};
    const attribution =
      body.attribution && typeof body.attribution === 'object' && !Array.isArray(body.attribution)
        ? (body.attribution as Record<string, unknown>)
        : {};

    const utmSource = sanitizeText(attribution.utm_source, 80);
    const refDomain = sanitizeText(attribution.referrer_domain, 120);
    const landingPath = sanitizeText(attribution.landing_path, 120) || '/';
    const source = utmSource || refDomain || 'Direct Visitor';
    const lcpMs =
      label === 'LCP' && typeof metadata.value_ms === 'number' && Number.isFinite(metadata.value_ms)
        ? Math.max(0, Math.min(60000, Math.round(metadata.value_ms)))
        : null;

    const record: AnalyticsEventRecord = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      event: eventName,
      section,
      label,
      source,
      landingPath,
      lcpMs,
      timestamp: new Date().toISOString(),
    };

    previewStore.analyticsEvents.unshift(record);
    if (previewStore.analyticsEvents.length > ANALYTICS_CAP) {
      previewStore.analyticsEvents = previewStore.analyticsEvents.slice(0, ANALYTICS_CAP);
    }

    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from('analytics_events').insert({
          event_name: eventName,
          section,
          label,
          metadata: lcpMs !== null ? { value_ms: lcpMs } : {},
          utm_source: utmSource || null,
          utm_medium: sanitizeText(attribution.utm_medium, 80) || null,
          utm_campaign: sanitizeText(attribution.utm_campaign, 80) || null,
          referrer_domain: refDomain || null,
          landing_path: landingPath,
        });
      } catch {
        // Non-blocking
      }
    }

    res.status(201).json({ ok: true });
  });

  // Admin / Owner Status (No private emails or secrets exposed)
  app.get('/api/admin/status', (_req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim() || '';
    const mode = envPass ? 'env' : previewStore.adminCredential ? 'claimed' : 'unclaimed';
    const allowPreviewBootstrap =
      !IS_PRODUCTION && !supabaseAdmin && mode === 'unclaimed';
    res.json({
      hasAssignedOwner: Boolean(previewStore.ownerEmail),
      mode,
      allowPreviewBootstrap,
      supabaseAuthEnabled: Boolean(supabaseAdmin),
    });
  });

  // Restore Existing HttpOnly Cookie Session
  app.get('/api/admin/session', async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (!token) {
      res.json({ authenticated: false });
      return;
    }
    const payload = await verifySessionToken(token);
    if (!payload) {
      clearSessionCookie(req, res);
      res.json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      user: {
        email: payload.sub,
        name: payload.role === 'OWNER' ? 'Platform Owner' : 'Administrator',
        role: payload.role,
        isOwner: payload.role === 'OWNER',
        mfaEnrolled: payload.mfaEnrolled,
        mfaVerified: payload.mfaVerified,
        reauthValid: payload.reauthUntil > Date.now(),
      },
    });
  });

  // First-Run Local Preview Bootstrap ONLY (Strictly disabled in production & when Supabase/env secret exists)
  app.post('/api/admin/bootstrap', authRateLimiter, verifyCsrf, async (req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim() || '';
    if (IS_PRODUCTION || supabaseAdmin || envPass || previewStore.adminCredential) {
      res.status(403).json({
        error:
          'Public console initialization is disabled. Configure ADMIN_EMAIL & ADMIN_PASSCODE or sign in via Supabase OWNER credentials.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const email = sanitizeText(body.email, 160).toLowerCase();
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid OWNER email address.' });
      return;
    }
    if (passcode.length < 8 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 8 and 128 characters.' });
      return;
    }

    const { salt, hash } = hashPasscode(passcode);
    previewStore.adminCredential = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    previewStore.ownerEmail = email;
    const ownerRow = previewStore.users.find((u) => u.isOwner);
    if (ownerRow) ownerRow.email = email;

    await appendAuditLog(email, 'OWNER', 'Claimed local preview OWNER passcode', email);

    const token = signSessionToken({
      email,
      userId: ownerRow?.id || 'usr-owner',
      role: 'OWNER',
      authMethod: 'passcode',
      mfaEnrolled: false,
      mfaVerified: false,
    });
    setSessionCookie(req, res, token);

    res.status(201).json({
      user: {
        email,
        name: 'Platform Owner',
        role: 'OWNER',
        isOwner: true,
        mfaEnrolled: false,
        mfaVerified: false,
        reauthValid: true,
      },
    });
  });

  // Passcode-based OWNER / ADMIN Sign-In (Sets HttpOnly cookie; enforces brute-force protection)
  app.post('/api/admin/login', authRateLimiter, verifyCsrf, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const email = sanitizeText(body.email, 160).toLowerCase();
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    const ip = getClientIp(req);
    const lockKey = `${ip}:${email || 'unknown'}`;

    const lockRemaining = checkBruteForceLock(lockKey);
    if (lockRemaining > 0) {
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${Math.ceil(lockRemaining / 60)} minute(s).`,
      });
      return;
    }

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const check = verifyAdminPasscode(passcode);
    if (!check.configured) {
      res.status(403).json({
        error: 'Administrator passcode is not configured on the server.',
      });
      return;
    }
    if (!check.valid) {
      recordFailedLogin(lockKey);
      await appendAuditLog(email, 'SYSTEM', 'Failed administrator login attempt', ip);
      res.status(401).json({ error: 'Incorrect credentials.' });
      return;
    }

    // If OWNER email wasn't pre-set in env during preview, assign initial OWNER on verified passcode
    const ownerAccount = previewStore.users.find((u) => u.isOwner);
    if (!previewStore.ownerEmail) {
      previewStore.ownerEmail = email;
      if (ownerAccount) ownerAccount.email = email;
      await appendAuditLog(email, 'OWNER', 'Assigned initial OWNER email', email);
    }

    const allUsers = await loadUsersAndAdminsFromSource();
    const matchedUser = allUsers.find(
      (u) => u.email.toLowerCase() === email && (u.role === 'OWNER' || u.role === 'ADMIN')
    );

    if (!matchedUser || matchedUser.status !== 'active') {
      recordFailedLogin(lockKey);
      res.status(403).json({ error: 'This account does not have active OWNER or ADMIN privileges.' });
      return;
    }

    clearFailedLogins(lockKey);
    const sessionRole: 'OWNER' | 'ADMIN' = matchedUser.role === 'OWNER' ? 'OWNER' : 'ADMIN';
    await appendAuditLog(email, sessionRole, 'Authenticated console session', `${sessionRole} Dashboard`);

    const token = signSessionToken({
      email: matchedUser.email,
      userId: matchedUser.id,
      role: sessionRole,
      authMethod: 'passcode',
      mfaEnrolled: false,
      mfaVerified: false,
    });
    setSessionCookie(req, res, token);

    res.json({
      user: {
        email: matchedUser.email,
        name: matchedUser.name,
        role: sessionRole,
        isOwner: sessionRole === 'OWNER',
        mfaEnrolled: false,
        mfaVerified: false,
        reauthValid: true,
      },
    });
  });

  // Supabase Auth JWT Exchange -> HttpOnly Console Cookie (Enforces MFA aal2 for OWNER when enrolled)
  app.post('/api/admin/supabase-login', authRateLimiter, verifyCsrf, async (req, res) => {
    if (!supabaseAdmin) {
      res.status(400).json({ error: 'Supabase backend authentication is not configured.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!accessToken) {
      res.status(400).json({ error: 'Supabase access token required.' });
      return;
    }

    const { data: userRes, error: authErr } = await supabaseAdmin.auth.getUser(accessToken);
    if (authErr || !userRes.user) {
      res.status(401).json({ error: 'Invalid Supabase session token.' });
      return;
    }

    const user = userRes.user;
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, role, is_owner, status')
      .eq('id', user.id)
      .maybeSingle();

    if (
      !profile ||
      profile.status !== 'active' ||
      (profile.role !== 'OWNER' && profile.role !== 'ADMIN')
    ) {
      res.status(403).json({ error: 'Account lacks OWNER or ADMIN privileges.' });
      return;
    }

    // Decode JWT payload safely only after getUser() signature verification succeeded above
    let aal = 'aal1';
    try {
      const jwtParts = accessToken.split('.');
      if (jwtParts.length === 3) {
        const claims = JSON.parse(Buffer.from(jwtParts[1], 'base64url').toString('utf-8')) as {
          aal?: string;
        };
        if (claims.aal) aal = claims.aal;
      }
    } catch {
      aal = 'aal1';
    }

    const verifiedFactors = (user.factors ?? []).filter((f) => f.status === 'verified');
    const mfaEnrolled = verifiedFactors.length > 0;
    const mfaVerified = aal === 'aal2';

    if (profile.role === 'OWNER' && mfaEnrolled && !mfaVerified) {
      res.status(403).json({
        code: 'MFA_REQUIRED',
        error: 'Multi-factor authentication verification is required for OWNER access.',
      });
      return;
    }

    const sessionRole: 'OWNER' | 'ADMIN' = profile.role === 'OWNER' ? 'OWNER' : 'ADMIN';
    await appendAuditLog(
      profile.email,
      sessionRole,
      'Authenticated via Supabase session',
      `${sessionRole} Dashboard (MFA: ${mfaVerified ? 'verified' : mfaEnrolled ? 'pending' : 'not enrolled'})`
    );

    const token = signSessionToken({
      email: profile.email,
      userId: profile.id,
      role: sessionRole,
      authMethod: 'supabase',
      mfaEnrolled,
      mfaVerified,
    });
    setSessionCookie(req, res, token);

    res.json({
      user: {
        email: profile.email,
        name: profile.full_name || profile.email,
        role: sessionRole,
        isOwner: sessionRole === 'OWNER',
        mfaEnrolled,
        mfaVerified,
        reauthValid: true,
      },
    });
  });

  // Sensitive-Action Reauthentication (Refreshes 10-minute elevated confirmation window & rotates jti)
  app.post(
    '/api/admin/reauth',
    authRateLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const body = (req.body || {}) as Record<string, unknown>;
      const passcode = typeof body.passcode === 'string' ? body.passcode : '';

      const lockKey = `reauth:${getClientIp(req)}:${session.sub}`;
      const lockRemaining = checkBruteForceLock(lockKey);
      if (lockRemaining > 0) {
        res.status(429).json({
          error: `Reauthentication locked temporarily. Try again in ${Math.ceil(lockRemaining / 60)}m.`,
        });
        return;
      }

      const check = verifyAdminPasscode(passcode);
      if (!check.configured || !check.valid) {
        recordFailedLogin(lockKey);
        await appendAuditLog(session.sub, session.role, 'Failed reauthentication attempt', 'Security Gate');
        res.status(401).json({ error: 'Incorrect passcode.' });
        return;
      }

      clearFailedLogins(lockKey);
      await revokeSessionJti(session.jti, session.sub, session.exp);

      const newToken = signSessionToken({
        email: session.sub,
        userId: session.userId,
        role: session.role,
        authMethod: session.authMethod,
        mfaEnrolled: session.mfaEnrolled,
        mfaVerified: session.mfaVerified,
        reauthUntil: Date.now() + REAUTH_WINDOW_MS,
      });
      setSessionCookie(req, res, newToken);
      await appendAuditLog(session.sub, session.role, 'Completed sensitive-action reauthentication', 'Security Gate');

      res.json({ ok: true, reauthValid: true });
    }
  );

  // Logout & Revoke Session
  app.post('/api/admin/logout', verifyCsrf, async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (token) {
      const payload = await verifySessionToken(token);
      if (payload) {
        await revokeSessionJti(payload.jti, payload.sub, payload.exp);
        await appendAuditLog(payload.sub, payload.role, 'Locked & signed out console session', 'Session ended');
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Protected Overview (OWNER sees full governance; ADMIN sees operational view without secrets/owner-control)
  app.get('/api/admin/overview', adminApiLimiter, requireAdminOrOwner, async (req, res) => {
    const session = (req as AuthenticatedRequest).adminSession!;
    const [users, siteConfig, leads, auditLogs, analyticsEvents] = await Promise.all([
      loadUsersAndAdminsFromSource(),
      fetchPublicSiteConfig(),
      loadLeadsFromSource(),
      loadAuditLogsFromSource(),
      loadAnalyticsFromSource(),
    ]);

    const adminsList = users
      .filter((u) => u.role === 'OWNER' || u.role === 'ADMIN')
      .map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role === 'OWNER' ? ('OWNER' as const) : ('ADMIN' as const),
        status: u.status,
        appointedAt: u.createdAt,
      }));

    res.json({
      currentUser: {
        email: session.sub,
        name: session.role === 'OWNER' ? 'Platform Owner' : 'Administrator',
        role: session.role,
        isOwner: session.role === 'OWNER',
        mfaEnrolled: session.mfaEnrolled,
        mfaVerified: session.mfaVerified,
        reauthValid: session.reauthUntil > Date.now(),
      },
      assignedEmail: session.sub,
      adminsList,
      users,
      siteConfig,
      integrationsStatus: {
        supabaseConnected: Boolean(supabaseAdmin),
        geminiConfigured: GEMINI_CONFIGURED,
        ownerMfaRequired: previewStore.privateSettings.requireOwnerMfa,
        persistenceMode: supabaseAdmin ? 'supabase' : 'memory-preview',
      },
      auditLogs,
      leads,
      analyticsSummary: computeAnalyticsSummary(analyticsEvents, leads),
      supabaseConnected: Boolean(supabaseAdmin),
    });
  });

  // OWNER-ONLY: Appoint Registered User as ADMIN or Demote ADMIN back to CUSTOMER
  app.post(
    '/api/admin/roles',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    requireOwner,
    requireRecentReauth,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const body = (req.body || {}) as Record<string, unknown>;
      const targetUserId = sanitizeText(body.userId, 120);
      const targetEmail = sanitizeText(body.email, 160).toLowerCase();
      const nextRole = body.role === 'ADMIN' || body.role === 'CUSTOMER' ? body.role : null;

      if (!nextRole) {
        res.status(400).json({
          error: 'Invalid target role. Only ADMIN appointment or CUSTOMER demotion is permitted.',
        });
        return;
      }

      if (supabaseAdmin) {
        const query = targetUserId
          ? supabaseAdmin.from('profiles').select('id, email, role, is_owner').eq('id', targetUserId)
          : supabaseAdmin.from('profiles').select('id, email, role, is_owner').eq('email', targetEmail);

        const { data: profile } = await query.maybeSingle();
        if (!profile) {
          res.status(404).json({ error: 'Registered user not found.' });
          return;
        }
        if (profile.role === 'OWNER' || profile.is_owner) {
          res.status(403).json({ error: 'Platform OWNER privileges cannot be modified or removed.' });
          return;
        }

        await supabaseAdmin
          .from('profiles')
          .update({ role: nextRole, is_owner: false })
          .eq('id', profile.id);

        if (nextRole === 'ADMIN') {
          await supabaseAdmin.from('admin_assignments').upsert({
            profile_id: profile.id,
            assigned_role: 'ADMIN',
            is_active: true,
          });
        } else {
          await supabaseAdmin.from('admin_assignments').delete().eq('profile_id', profile.id);
        }

        await appendAuditLog(
          session.sub,
          'OWNER',
          nextRole === 'ADMIN' ? 'Appointed user as ADMIN' : 'Removed ADMIN privileges',
          profile.email
        );

        res.json({ ok: true, email: profile.email, role: nextRole });
        return;
      }

      const target = previewStore.users.find(
        (u) => (targetUserId && u.id === targetUserId) || (targetEmail && u.email.toLowerCase() === targetEmail)
      );
      if (!target) {
        res.status(404).json({ error: 'Registered user not found.' });
        return;
      }
      if (target.isOwner || target.role === 'OWNER') {
        res.status(403).json({ error: 'Platform OWNER privileges cannot be modified or removed.' });
        return;
      }

      target.role = nextRole;
      await appendAuditLog(
        session.sub,
        'OWNER',
        nextRole === 'ADMIN' ? 'Appointed user as ADMIN' : 'Removed ADMIN privileges',
        target.email
      );
      res.json({ ok: true, email: target.email, role: nextRole });
    }
  );

  // OWNER-ONLY: Update primary OWNER email (with reauth + blocks any ADMIN from changing ownership)
  app.post(
    '/api/admin/owner-email',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    requireOwner,
    requireRecentReauth,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const body = (req.body || {}) as Record<string, unknown>;
      const nextEmail = sanitizeText(body.email, 160).toLowerCase();

      if (!isValidEmail(nextEmail)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }

      previewStore.ownerEmail = nextEmail;
      const owner = previewStore.users.find((u) => u.isOwner);
      if (owner) owner.email = nextEmail;

      await appendAuditLog(session.sub, 'OWNER', 'Updated primary OWNER contact email', nextEmail);
      await revokeSessionJti(session.jti, session.sub, session.exp);

      const newToken = signSessionToken({
        email: nextEmail,
        userId: session.userId,
        role: 'OWNER',
        authMethod: session.authMethod,
        mfaEnrolled: session.mfaEnrolled,
        mfaVerified: session.mfaVerified,
      });
      setSessionCookie(req, res, newToken);

      res.json({ ok: true, activeEmail: nextEmail });
    }
  );

  // OWNER-ONLY: Clear rolling analytics log
  app.post(
    '/api/admin/analytics/clear',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    requireOwner,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      previewStore.analyticsEvents = [];
      if (supabaseAdmin) {
        await supabaseAdmin
          .from('analytics_events')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
      }
      await appendAuditLog(session.sub, session.role, 'Cleared rolling analytics event buffer', 'Site Analytics');
      res.json({ ok: true });
    }
  );

  // OWNER-ONLY: Create new customer workspace
  app.post(
    '/api/admin/users',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    requireOwner,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const body = (req.body || {}) as Record<string, unknown>;
      const name = sanitizeText(body.name, 100);
      const email = sanitizeText(body.email, 150).toLowerCase();
      const company = sanitizeText(body.company, 100) || name;
      const rawDomain = sanitizeText(body.domain, 120);
      const plan: PlanTier =
        body.plan === 'starter' ||
        body.plan === 'growth' ||
        body.plan === 'agency' ||
        body.plan === 'enterprise'
          ? body.plan
          : 'growth';

      if (!name || !isValidEmail(email) || !isValidDomain(rawDomain)) {
        res.status(400).json({ error: 'Valid name, email, and domain are required.' });
        return;
      }

      const domain = normalizeDomain(rawDomain);
      const defaults = planDefaults(plan);

      if (supabaseAdmin) {
        const tempPassword = `${crypto.randomBytes(12).toString('base64url')}!A1`;
        const { data: createdAuth, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { full_name: name, company, domain },
        });
        if (createErr || !createdAuth.user) {
          res.status(400).json({ error: createErr?.message || 'Unable to provision customer account.' });
          return;
        }
        await supabaseAdmin
          .from('workspaces')
          .update({
            plan,
            prompts_per_week_limit: defaults.promptsPerWeekLimit,
            audit_pages_limit: defaults.auditPagesLimit,
            llms_count: defaults.llmsCount,
          })
          .eq('owner_id', createdAuth.user.id);
        await supabaseAdmin
          .from('customers')
          .update({
            subscription_plan: plan,
            prompts_per_week_limit: defaults.promptsPerWeekLimit,
            audit_pages_limit: defaults.auditPagesLimit,
            llms_count: defaults.llmsCount,
          })
          .eq('profile_id', createdAuth.user.id);

        await appendAuditLog(session.sub, 'OWNER', `Provisioned customer (${plan})`, `${email} (${domain})`);
        res.status(201).json({
          user: {
            id: createdAuth.user.id,
            name,
            email,
            company,
            domain,
            role: 'CUSTOMER',
            plan,
            status: 'active',
            isOwner: false,
            ...defaults,
            createdAt: new Date().toISOString(),
          },
        });
        return;
      }

      const created: ManagedUser = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        name,
        email,
        company,
        domain,
        role: 'CUSTOMER',
        plan,
        status: 'active',
        isOwner: false,
        ...defaults,
        createdAt: new Date().toISOString(),
      };
      previewStore.users.unshift(created);
      await appendAuditLog(session.sub, 'OWNER', `Created ${plan} customer workspace`, `${email} (${domain})`);
      res.status(201).json({ user: created });
    }
  );

  // Update customer status (ADMIN or OWNER for non-owner customers) or subscription/limits (OWNER ONLY)
  app.patch(
    '/api/admin/users/:id',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const id = sanitizeText(req.params.id, 120);
      const body = (req.body || {}) as Record<string, unknown>;

      if (supabaseAdmin) {
        const { data: ws } = await supabaseAdmin
          .from('workspaces')
          .select('id, owner_id, plan, status, prompts_per_week_limit, audit_pages_limit, llms_count')
          .eq('id', id)
          .maybeSingle();
        if (!ws) {
          res.status(404).json({ error: 'Workspace not found.' });
          return;
        }
        const { data: targetProfile } = await supabaseAdmin
          .from('profiles')
          .select('id, email, role, is_owner')
          .eq('id', ws.owner_id)
          .maybeSingle();

        if (!targetProfile) {
          res.status(404).json({ error: 'Owner profile for workspace not found.' });
          return;
        }
        if ((targetProfile.role === 'OWNER' || targetProfile.is_owner) && session.role !== 'OWNER') {
          res.status(403).json({ error: 'Administrators cannot modify the platform OWNER account.' });
          return;
        }
        if (targetProfile.role === 'ADMIN' && session.role !== 'OWNER') {
          res.status(403).json({ error: 'Only the platform OWNER can modify another administrator.' });
          return;
        }

        const isChangingBillingOrLimits =
          (body.plan !== undefined && body.plan !== ws.plan) ||
          (body.promptsPerWeekLimit !== undefined &&
            body.promptsPerWeekLimit !== ws.prompts_per_week_limit) ||
          (body.auditPagesLimit !== undefined && body.auditPagesLimit !== ws.audit_pages_limit) ||
          (body.llmsCount !== undefined && body.llmsCount !== ws.llms_count);

        if (isChangingBillingOrLimits && session.role !== 'OWNER') {
          res.status(403).json({
            error: 'Only the platform OWNER can modify subscription plans or usage limits.',
          });
          return;
        }

        const nextPlan: PlanTier =
          body.plan === 'starter' ||
          body.plan === 'growth' ||
          body.plan === 'agency' ||
          body.plan === 'enterprise'
            ? body.plan
            : (ws.plan as PlanTier);
        const defaults = nextPlan !== ws.plan ? planDefaults(nextPlan) : null;
        const nextStatus =
          (body.status === 'active' || body.status === 'suspended') && !targetProfile.is_owner
            ? body.status
            : (ws.status as 'active' | 'suspended');

        const nextPrompts =
          typeof body.promptsPerWeekLimit === 'number' && Number.isFinite(body.promptsPerWeekLimit)
            ? Math.max(1, Math.min(100000, Math.round(body.promptsPerWeekLimit)))
            : defaults?.promptsPerWeekLimit ?? ws.prompts_per_week_limit;
        const nextPages =
          typeof body.auditPagesLimit === 'number' && Number.isFinite(body.auditPagesLimit)
            ? Math.max(1, Math.min(100000, Math.round(body.auditPagesLimit)))
            : defaults?.auditPagesLimit ?? ws.audit_pages_limit;
        const nextLlms =
          typeof body.llmsCount === 'number' && Number.isFinite(body.llmsCount)
            ? Math.max(1, Math.min(8, Math.round(body.llmsCount)))
            : defaults?.llmsCount ?? ws.llms_count;

        await supabaseAdmin
          .from('workspaces')
          .update({
            plan: nextPlan,
            status: nextStatus,
            prompts_per_week_limit: nextPrompts,
            audit_pages_limit: nextPages,
            llms_count: nextLlms,
          })
          .eq('id', ws.id);

        await supabaseAdmin
          .from('customers')
          .update({
            subscription_plan: nextPlan,
            account_status: nextStatus,
            subscription_status: nextStatus === 'suspended' ? 'suspended' : 'active',
            prompts_per_week_limit: nextPrompts,
            audit_pages_limit: nextPages,
            llms_count: nextLlms,
          })
          .eq('profile_id', targetProfile.id);

        await supabaseAdmin
          .from('profiles')
          .update({ status: nextStatus })
          .eq('id', targetProfile.id);

        await appendAuditLog(
          session.sub,
          session.role,
          `Updated workspace (${nextPlan}, ${nextStatus})`,
          targetProfile.email
        );
        res.json({
          user: {
            id: ws.id,
            email: targetProfile.email,
            plan: nextPlan,
            status: nextStatus,
            promptsPerWeekLimit: nextPrompts,
            auditPagesLimit: nextPages,
            llmsCount: nextLlms,
          },
        });
        return;
      }

      const idx = previewStore.users.findIndex((u) => u.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'User workspace not found.' });
        return;
      }

      const current = previewStore.users[idx];
      if ((current.isOwner || current.role === 'OWNER') && session.role !== 'OWNER') {
        res.status(403).json({ error: 'Administrators cannot modify the platform OWNER account.' });
        return;
      }
      if (current.role === 'ADMIN' && session.role !== 'OWNER') {
        res.status(403).json({ error: 'Only the platform OWNER can modify another administrator.' });
        return;
      }

      const isChangingBillingOrLimits =
        (body.plan !== undefined && body.plan !== current.plan) ||
        (body.promptsPerWeekLimit !== undefined &&
          body.promptsPerWeekLimit !== current.promptsPerWeekLimit) ||
        (body.auditPagesLimit !== undefined && body.auditPagesLimit !== current.auditPagesLimit) ||
        (body.llmsCount !== undefined && body.llmsCount !== current.llmsCount);

      if (isChangingBillingOrLimits && session.role !== 'OWNER') {
        res.status(403).json({
          error: 'Only the platform OWNER can modify subscription plans or usage limits.',
        });
        return;
      }

      const nextPlan: PlanTier =
        body.plan === 'starter' ||
        body.plan === 'growth' ||
        body.plan === 'agency' ||
        body.plan === 'enterprise'
          ? body.plan
          : current.plan;
      const defaults = nextPlan !== current.plan ? planDefaults(nextPlan) : null;

      const updated: ManagedUser = {
        ...current,
        plan: nextPlan,
        status:
          body.status === 'active' || body.status === 'suspended'
            ? current.isOwner
              ? 'active'
              : body.status
            : current.status,
        promptsPerWeekLimit:
          typeof body.promptsPerWeekLimit === 'number' && Number.isFinite(body.promptsPerWeekLimit)
            ? Math.max(1, Math.min(100000, Math.round(body.promptsPerWeekLimit)))
            : defaults?.promptsPerWeekLimit ?? current.promptsPerWeekLimit,
        auditPagesLimit:
          typeof body.auditPagesLimit === 'number' && Number.isFinite(body.auditPagesLimit)
            ? Math.max(1, Math.min(100000, Math.round(body.auditPagesLimit)))
            : defaults?.auditPagesLimit ?? current.auditPagesLimit,
        llmsCount:
          typeof body.llmsCount === 'number' && Number.isFinite(body.llmsCount)
            ? Math.max(1, Math.min(8, Math.round(body.llmsCount)))
            : defaults?.llmsCount ?? current.llmsCount,
      };

      previewStore.users[idx] = updated;
      await appendAuditLog(
        session.sub,
        session.role,
        `Updated workspace (${updated.plan}, ${updated.status})`,
        updated.email
      );
      res.json({ user: updated });
    }
  );

  // OWNER-ONLY (Requires Recent Reauth): Delete non-owner customer account
  app.delete(
    '/api/admin/users/:id',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    requireOwner,
    requireRecentReauth,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const id = sanitizeText(req.params.id, 120);

      if (supabaseAdmin) {
        const { data: ws } = await supabaseAdmin
          .from('workspaces')
          .select('id, owner_id')
          .eq('id', id)
          .maybeSingle();
        const profileId = ws?.owner_id || id;
        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('id, email, role, is_owner')
          .eq('id', profileId)
          .maybeSingle();
        if (!profile) {
          res.status(404).json({ error: 'Account not found.' });
          return;
        }
        if (profile.role === 'OWNER' || profile.is_owner) {
          res.status(403).json({ error: 'The platform OWNER account cannot be deleted.' });
          return;
        }
        await supabaseAdmin.auth.admin.deleteUser(profile.id);
        await appendAuditLog(session.sub, 'OWNER', 'Deleted customer account', profile.email);
        res.json({ ok: true });
        return;
      }

      const target = previewStore.users.find((u) => u.id === id);
      if (!target) {
        res.status(404).json({ error: 'Workspace not found.' });
        return;
      }
      if (target.isOwner || target.role === 'OWNER') {
        res.status(403).json({ error: 'The platform OWNER account cannot be deleted.' });
        return;
      }
      previewStore.users = previewStore.users.filter((u) => u.id !== id);
      await appendAuditLog(session.sub, 'OWNER', 'Removed customer workspace', target.email);
      res.json({ ok: true });
    }
  );

  // OWNER-ONLY (Requires Recent Reauth): Update Global Pricing, Quotas & Banner
  app.patch(
    '/api/admin/config',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    requireOwner,
    requireRecentReauth,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const body = (req.body || {}) as Record<string, unknown>;
      const current = await fetchPublicSiteConfig();

      const next: SiteConfig = {
        announcementEnabled:
          typeof body.announcementEnabled === 'boolean'
            ? body.announcementEnabled
            : current.announcementEnabled,
        announcementText:
          typeof body.announcementText === 'string'
            ? sanitizeText(body.announcementText, 200)
            : current.announcementText,
        starterPromptsPerWeek:
          typeof body.starterPromptsPerWeek === 'number' && Number.isFinite(body.starterPromptsPerWeek)
            ? Math.max(1, Math.min(500, Math.round(body.starterPromptsPerWeek)))
            : current.starterPromptsPerWeek,
        starterAuditPages:
          typeof body.starterAuditPages === 'number' && Number.isFinite(body.starterAuditPages)
            ? Math.max(1, Math.min(500, Math.round(body.starterAuditPages)))
            : current.starterAuditPages,
        starterLlmsCount:
          typeof body.starterLlmsCount === 'number' && Number.isFinite(body.starterLlmsCount)
            ? Math.max(1, Math.min(8, Math.round(body.starterLlmsCount)))
            : current.starterLlmsCount,
        growthAnnualPrice:
          typeof body.growthAnnualPrice === 'number' && Number.isFinite(body.growthAnnualPrice)
            ? Math.max(1, Math.min(999, Math.round(body.growthAnnualPrice)))
            : current.growthAnnualPrice,
        agencyAnnualPrice:
          typeof body.agencyAnnualPrice === 'number' && Number.isFinite(body.agencyAnnualPrice)
            ? Math.max(1, Math.min(2999, Math.round(body.agencyAnnualPrice)))
            : current.agencyAnnualPrice,
      };

      previewStore.siteConfig = next;
      if (supabaseAdmin) {
        await supabaseAdmin.from('public_site_settings').upsert({
          id: 1,
          announcement_text: next.announcementText,
          announcement_enabled: next.announcementEnabled,
          starter_prompts_per_week: next.starterPromptsPerWeek,
          starter_audit_pages: next.starterAuditPages,
          starter_llms_count: next.starterLlmsCount,
          growth_annual_price: next.growthAnnualPrice,
          agency_annual_price: next.agencyAnnualPrice,
        });
      }

      await appendAuditLog(session.sub, 'OWNER', 'Updated public pricing & platform settings', 'Global settings');
      res.json({ siteConfig: next });
    }
  );

  // OWNER-ONLY: Update private MFA requirement flag (never exposes secrets)
  app.patch(
    '/api/admin/security-settings',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    requireOwner,
    requireRecentReauth,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const body = (req.body || {}) as Record<string, unknown>;
      if (typeof body.requireOwnerMfa === 'boolean') {
        previewStore.privateSettings.requireOwnerMfa = body.requireOwnerMfa;
        if (supabaseAdmin) {
          await supabaseAdmin
            .from('private_platform_settings')
            .upsert({ id: 1, require_owner_mfa: body.requireOwnerMfa });
        }
        await appendAuditLog(
          session.sub,
          'OWNER',
          `Set require_owner_mfa = ${body.requireOwnerMfa}`,
          'Private Security Settings'
        );
      }
      res.json({ requireOwnerMfa: previewStore.privateSettings.requireOwnerMfa });
    }
  );

  // Protected: Impersonate customer or enter own dashboard (ADMIN cannot impersonate OWNER!)
  app.post(
    '/api/admin/impersonate',
    adminApiLimiter,
    verifyCsrf,
    requireAdminOrOwner,
    async (req, res) => {
      const session = (req as AuthenticatedRequest).adminSession!;
      const body = (req.body || {}) as Record<string, unknown>;
      const requestedUserId = sanitizeText(body.userId, 120);

      const users = await loadUsersAndAdminsFromSource();
      const targetUser = requestedUserId
        ? users.find((u) => u.id === requestedUserId)
        : users.find((u) => u.email.toLowerCase() === session.sub.toLowerCase()) ??
          (session.role === 'OWNER'
            ? users.find((u) => u.isOwner) ?? users[0]
            : users.find((u) => !u.isOwner && u.role !== 'OWNER'));

      if (!targetUser) {
        res.status(404).json({ error: 'Target workspace not found.' });
        return;
      }

      if ((targetUser.isOwner || targetUser.role === 'OWNER') && session.role !== 'OWNER') {
        res.status(403).json({
          error: 'Administrators cannot enter or impersonate the platform OWNER workspace.',
        });
        return;
      }

      await appendAuditLog(
        session.sub,
        session.role,
        'Entered User Dashboard view',
        `${targetUser.email} (${targetUser.plan})`
      );
      res.json({ user: targetUser });
    }
  );

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global Secure Error Handler (Never leak stack traces in production)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[AEOBeacon API Error]', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({
      error: IS_PRODUCTION ? 'An unexpected server error occurred.' : err instanceof Error ? err.message : 'Server error.',
    });
  });

  // Vite dev middleware vs Production dist static serving
  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`AEOBeacon server listening on port ${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
