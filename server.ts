import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const PORT = 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'admin-store.json');
const ANALYTICS_CAP = 500;

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

const RAW_ENV_ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
const ENV_ADMIN_EMAIL = isValidEmail(RAW_ENV_ADMIN_EMAIL) ? RAW_ENV_ADMIN_EMAIL : '';
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

const supabaseAdmin: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY && SUPABASE_URL.startsWith('https://')
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface AdminCredential {
  salt: string;
  hash: string;
  claimedAt: string;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  company: string;
  domain: string;
  plan: 'starter' | 'growth' | 'agency' | 'enterprise';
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

interface AdminAuditLog {
  id: string;
  actor: string;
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

interface StoreState {
  adminCredential: AdminCredential | null;
  adminEmails: string[];
  users: ManagedUser[];
  siteConfig: SiteConfig;
  auditLogs: AdminAuditLog[];
  leads: LeadRecord[];
  analyticsEvents: AnalyticsEventRecord[];
}

function defaultStore(): StoreState {
  const initialAdmins = ENV_ADMIN_EMAIL ? [ENV_ADMIN_EMAIL] : [];
  return {
    adminCredential: null,
    adminEmails: initialAdmins,
    users: [
      {
        id: 'usr-owner',
        name: 'Platform Owner',
        email: ENV_ADMIN_EMAIL || 'owner@kestrelbilling.com',
        company: 'AEOBeacon Operations',
        domain: 'kestrelbilling.com',
        plan: 'enterprise',
        status: 'active',
        isOwner: true,
        promptsPerWeekLimit: 10000,
        auditPagesLimit: 25000,
        llmsCount: 8,
        createdAt: '2026-10-01T09:00:00.000Z',
      },
      {
        id: 'usr-kenji',
        name: 'Kenji Takahashi',
        email: 'kenji@kurodacloud.jp',
        company: 'Kuroda Cloud',
        domain: 'kurodacloud.jp',
        plan: 'growth',
        status: 'active',
        promptsPerWeekLimit: 1400,
        auditPagesLimit: 500,
        llmsCount: 8,
        createdAt: '2026-10-14T11:20:00.000Z',
      },
      {
        id: 'usr-amara',
        name: 'Amara Okafor',
        email: 'amara@zuridigital.co',
        company: 'Zuri Digital',
        domain: 'zuridigital.co',
        plan: 'agency',
        status: 'active',
        promptsPerWeekLimit: 5250,
        auditPagesLimit: 2500,
        llmsCount: 8,
        createdAt: '2026-11-02T14:05:00.000Z',
      },
      {
        id: 'usr-sofia',
        name: 'Sofia Mendez',
        email: 'sofia@casasolana.es',
        company: 'CasaSolana',
        domain: 'casasolana.es',
        plan: 'starter',
        status: 'active',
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
    auditLogs: [
      {
        id: 'log-init',
        actor: 'system',
        action: 'Workspace store initialized',
        target: ENV_ADMIN_EMAIL || 'Dynamic owner email',
        timestamp: new Date().toISOString(),
      },
    ],
    leads: [],
    analyticsEvents: [],
  };
}

function loadStore(): StoreState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      const base = defaultStore();
      const loadedEmails = Array.isArray(parsed.adminEmails)
        ? parsed.adminEmails
            .filter((e): e is string => typeof e === 'string' && isValidEmail(e.trim().toLowerCase()))
            .map((e) => e.trim().toLowerCase())
        : base.adminEmails;
      return {
        adminCredential: parsed.adminCredential ?? null,
        adminEmails: Array.from(new Set(loadedEmails)),
        users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : base.users,
        siteConfig: { ...base.siteConfig, ...(parsed.siteConfig ?? {}) },
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : base.auditLogs,
        leads: Array.isArray(parsed.leads) ? parsed.leads : [],
        analyticsEvents: Array.isArray(parsed.analyticsEvents)
          ? parsed.analyticsEvents.slice(0, ANALYTICS_CAP)
          : [],
      };
    }
  } catch {
    // Fallback cleanly to default store
  }
  return defaultStore();
}

function saveStore(state: StoreState): void {
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

const store: StoreState = loadStore();
const revokedJtis = new Set<string>();

function getEffectiveAdminEmails(): string[] {
  const combined = new Set(store.adminEmails.map((e) => e.toLowerCase()));
  if (ENV_ADMIN_EMAIL && combined.size === 0) {
    combined.add(ENV_ADMIN_EMAIL);
  }
  return Array.from(combined);
}

function syncOwnerEmail(email: string): void {
  const owner = store.users.find((u) => u.isOwner);
  if (owner) {
    owner.email = email;
  }
}

function syncSupabaseSiteSettings(): void {
  if (!supabaseAdmin) return;
  void supabaseAdmin
    .from('site_settings')
    .upsert({
      id: 1,
      announcement_text: store.siteConfig.announcementText,
      announcement_enabled: store.siteConfig.announcementEnabled,
      starter_prompts_per_week: store.siteConfig.starterPromptsPerWeek,
      starter_audit_pages: store.siteConfig.starterAuditPages,
      starter_llms_count: store.siteConfig.starterLlmsCount,
      growth_annual_price: store.siteConfig.growthAnnualPrice,
      agency_annual_price: store.siteConfig.agencyAnnualPrice,
      admin_emails: getEffectiveAdminEmails(),
    })
    .then(() => undefined, () => undefined);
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
  if (store.adminCredential) {
    return { configured: true, valid: verifyScryptPasscode(passcode, store.adminCredential) };
  }
  return { configured: false, valid: false };
}

interface SessionPayload {
  sub: string;
  role: 'superadmin';
  jti: string;
  exp: number;
}

function signSessionToken(email: string): string {
  const payload: SessionPayload = {
    sub: email,
    role: 'superadmin',
    jti: crypto.randomUUID(),
    exp: Date.now() + 1000 * 60 * 60 * 8,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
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
    const allowedAdmins = getEffectiveAdminEmails();
    if (
      parsed.role !== 'superadmin' ||
      !allowedAdmins.includes(parsed.sub.toLowerCase()) ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now() ||
      revokedJtis.has(parsed.jti)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function appendAuditLog(actor: string, action: string, target: string): void {
  store.auditLogs.unshift({
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    actor,
    action,
    target,
    timestamp: new Date().toISOString(),
  });
  if (store.auditLogs.length > 100) {
    store.auditLogs = store.auditLogs.slice(0, 100);
  }
  saveStore(store);
  if (supabaseAdmin) {
    void supabaseAdmin
      .from('admin_audit_logs')
      .insert({ actor_email: actor, action, target })
      .then(() => undefined, () => undefined);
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

  // Fallback to leads if user signed up before analytics event arrived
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

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  const token = auth.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired administrator session.' });
    return;
  }
  (req as Request & { adminSession?: SessionPayload }).adminSession = payload;
  next();
}

function planDefaults(plan: ManagedUser['plan']) {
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Public config endpoint
  app.get('/api/public/config', (_req, res) => {
    res.json({
      siteConfig: store.siteConfig,
    });
  });

  // Public lead capture for Free Audit & Starter Registration
  app.post('/api/public/leads', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const type = body.type === 'audit' ? 'audit' : 'register';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const email = typeof body.email === 'string' ? body.email.trim().slice(0, 160) : '';
    const domain = typeof body.domain === 'string' ? body.domain.trim().slice(0, 160) : '';
    const plan = typeof body.plan === 'string' ? body.plan.trim().slice(0, 40) : 'starter';
    const sourceSection =
      typeof body.sourceSection === 'string' ? body.sourceSection.trim().slice(0, 80) : 'landing';

    if (!domain) {
      res.status(400).json({ error: 'A valid domain is required.' });
      return;
    }

    const record: LeadRecord = {
      id: `lead-${crypto.randomUUID().slice(0, 8)}`,
      type,
      name: name || 'Visitor',
      email,
      domain,
      plan,
      sourceSection,
      createdAt: new Date().toISOString(),
    };
    store.leads.unshift(record);
    if (store.leads.length > 200) {
      store.leads = store.leads.slice(0, 200);
    }
    saveStore(store);
    if (supabaseAdmin) {
      void supabaseAdmin
        .from('leads')
        .insert({
          lead_type: record.type,
          name: record.name,
          email: record.email,
          domain: record.domain,
          plan: record.plan,
          source_section: record.sourceSection,
        })
        .then(() => undefined, () => undefined);
    }
    res.status(201).json({ ok: true, id: record.id });
  });

  // Public automatic analytics event ingestion (rolling 500-event window)
  app.post('/api/public/analytics', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const eventName = typeof body.event === 'string' ? body.event.trim().slice(0, 60) : '';
    if (!eventName) {
      res.status(400).json({ error: 'Event name required.' });
      return;
    }

    const section =
      typeof body.section === 'string' ? body.section.trim().slice(0, 80) : 'landing';
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 120) : '';
    const metadata =
      body.metadata && typeof body.metadata === 'object'
        ? (body.metadata as Record<string, unknown>)
        : {};
    const attribution =
      body.attribution && typeof body.attribution === 'object'
        ? (body.attribution as Record<string, unknown>)
        : {};

    const utmSource =
      typeof attribution.utm_source === 'string' ? attribution.utm_source.trim().slice(0, 80) : '';
    const refDomain =
      typeof attribution.referrer_domain === 'string'
        ? attribution.referrer_domain.trim().slice(0, 120)
        : '';
    const landingPath =
      typeof attribution.landing_path === 'string'
        ? attribution.landing_path.trim().slice(0, 120)
        : '/';

    const source = utmSource || refDomain || 'Direct Visitor';
    const lcpMs =
      label === 'LCP' && typeof metadata.value_ms === 'number'
        ? Math.round(metadata.value_ms)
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

    store.analyticsEvents.unshift(record);
    if (store.analyticsEvents.length > ANALYTICS_CAP) {
      store.analyticsEvents = store.analyticsEvents.slice(0, ANALYTICS_CAP);
    }
    saveStore(store);

    if (supabaseAdmin) {
      void supabaseAdmin
        .from('analytics_events')
        .insert({
          event_name: eventName,
          section,
          label,
          metadata,
          utm_source: utmSource || null,
          utm_medium:
            typeof attribution.utm_medium === 'string'
              ? attribution.utm_medium.trim().slice(0, 80)
              : null,
          utm_campaign:
            typeof attribution.utm_campaign === 'string'
              ? attribution.utm_campaign.trim().slice(0, 80)
              : null,
          referrer_domain: refDomain || null,
          landing_path: landingPath,
        })
        .then(() => undefined, () => undefined);
    }

    res.status(201).json({ ok: true });
  });

  // Admin auth status (does not expose private admin emails publicly)
  app.get('/api/admin/status', (_req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim() || '';
    const mode = envPass ? 'env' : store.adminCredential ? 'claimed' : 'unclaimed';
    res.json({
      hasAssignedEmails: getEffectiveAdminEmails().length > 0,
      mode,
    });
  });

  // One-time first-run passcode + email setup when ADMIN_PASSCODE env is unset
  app.post('/api/admin/bootstrap', (req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim() || '';
    if (envPass || store.adminCredential) {
      res.status(409).json({
        error: 'Initial admin passcode is already configured. Please sign in directly.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid administrator email address.' });
      return;
    }
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }

    const { salt, hash } = hashPasscode(passcode);
    store.adminCredential = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    store.adminEmails = [email];
    syncOwnerEmail(email);
    appendAuditLog(email, 'Claimed initial admin passcode & email', email);
    syncSupabaseSiteSettings();

    const token = signSessionToken(email);
    res.status(201).json({
      token,
      admin: {
        email,
        name: 'Platform Owner',
      },
    });
  });

  // Admin login / passcode-authorized email assignment or replacement
  app.post('/api/admin/login', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    const action =
      body.action === 'add' || body.action === 'replace' ? body.action : 'signin';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const check = verifyAdminPasscode(passcode);
    if (!check.configured) {
      res.status(400).json({
        error: 'No initial admin passcode has been set yet. Complete the first-run setup.',
      });
      return;
    }
    if (!check.valid) {
      res.status(401).json({ error: 'Incorrect administrator passcode.' });
      return;
    }

    const currentAdmins = getEffectiveAdminEmails();

    if (currentAdmins.length === 0) {
      store.adminEmails = [email];
      syncOwnerEmail(email);
      appendAuditLog(email, 'Assigned initial admin email using passcode', email);
    } else if (action === 'add') {
      if (!currentAdmins.includes(email)) {
        store.adminEmails = [...currentAdmins, email];
        appendAuditLog(email, 'Added authorized admin email using passcode', email);
      }
    } else if (action === 'replace') {
      store.adminEmails = [email];
      syncOwnerEmail(email);
      appendAuditLog(email, 'Replaced primary admin email using passcode', email);
    } else if (!currentAdmins.includes(email)) {
      res.status(403).json({
        error:
          'This email is not yet authorized. Passcode was verified—select "Add Admin Email" or "Replace Admin Email" above to authorize it.',
      });
      return;
    }

    appendAuditLog(email, 'Admin login verified', 'Admin Control Dashboard');
    syncSupabaseSiteSettings();
    const token = signSessionToken(email);
    res.json({
      token,
      admin: {
        email,
        name: 'Platform Owner',
      },
    });
  });

  // Protected: Add, replace, or remove authorized admin emails while signed in (requires valid passcode)
  app.post('/api/admin/emails', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    const body = req.body as Record<string, unknown>;
    const action =
      body.action === 'add' || body.action === 'replace' || body.action === 'remove'
        ? body.action
        : null;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const passcode = typeof body.currentPasscode === 'string' ? body.currentPasscode : '';

    if (!action || !isValidEmail(email)) {
      res.status(400).json({ error: 'Valid action and email address are required.' });
      return;
    }

    const check = verifyAdminPasscode(passcode);
    if (!check.valid) {
      res.status(401).json({ error: 'Valid administrator passcode is required to modify admin emails.' });
      return;
    }

    const currentAdmins = getEffectiveAdminEmails();

    if (action === 'add') {
      if (!currentAdmins.includes(email)) {
        store.adminEmails = [...currentAdmins, email];
        appendAuditLog(session.sub, 'Added authorized admin email', email);
      }
    } else if (action === 'replace') {
      store.adminEmails = [email];
      syncOwnerEmail(email);
      appendAuditLog(session.sub, 'Replaced primary admin email', email);
      syncSupabaseSiteSettings();
      const token = signSessionToken(email);
      res.json({ adminEmails: store.adminEmails, token, activeEmail: email });
      return;
    } else if (action === 'remove') {
      if (currentAdmins.length <= 1) {
        res.status(400).json({ error: 'At least one authorized admin email must remain.' });
        return;
      }
      if (email === session.sub) {
        res.status(400).json({ error: 'Cannot remove the email currently signed in.' });
        return;
      }
      store.adminEmails = currentAdmins.filter((e) => e !== email);
      appendAuditLog(session.sub, 'Removed authorized admin email', email);
    }

    syncSupabaseSiteSettings();
    res.json({ adminEmails: getEffectiveAdminEmails() });
  });

  // Revoke session token on logout
  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession;
    if (session?.jti) {
      revokedJtis.add(session.jti);
      appendAuditLog(session.sub, 'Admin locked & signed out', 'Session ended');
    }
    res.json({ ok: true });
  });

  // Protected: Admin dashboard overview
  app.get('/api/admin/overview', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    res.json({
      assignedEmail: session.sub,
      adminEmails: getEffectiveAdminEmails(),
      users: store.users,
      siteConfig: store.siteConfig,
      auditLogs: store.auditLogs.slice(0, 30),
      leads: store.leads.slice(0, 30),
      analyticsSummary: computeAnalyticsSummary(store.analyticsEvents, store.leads),
      supabaseConnected: Boolean(supabaseAdmin),
    });
  });

  // Protected: Optional analytics counter reset for clean maintenance
  app.post('/api/admin/analytics/clear', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    store.analyticsEvents = [];
    appendAuditLog(session.sub, 'Cleared rolling analytics event buffer', 'Site Analytics');
    res.json({ ok: true });
  });

  // Protected: Create workspace user
  app.post('/api/admin/users', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 150) : '';
    const company = typeof body.company === 'string' ? body.company.trim().slice(0, 100) : '';
    const domain = typeof body.domain === 'string' ? body.domain.trim().toLowerCase().slice(0, 120) : '';
    const plan =
      body.plan === 'starter' ||
      body.plan === 'growth' ||
      body.plan === 'agency' ||
      body.plan === 'enterprise'
        ? body.plan
        : 'growth';

    if (!name || !isValidEmail(email) || !domain) {
      res.status(400).json({ error: 'Valid name, email, and domain are required.' });
      return;
    }

    const defaults = planDefaults(plan);
    const created: ManagedUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      company: company || name,
      domain,
      plan,
      status: 'active',
      ...defaults,
      createdAt: new Date().toISOString(),
    };
    store.users.unshift(created);
    appendAuditLog(session.sub, `Created ${plan} workspace`, `${email} (${domain})`);
    res.status(201).json({ user: created });
  });

  // Protected: Update any user's plan, limits, or status (absolute control)
  app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    const id = req.params.id;
    const idx = store.users.findIndex((u) => u.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'User workspace not found.' });
      return;
    }

    const current = store.users[idx];
    const body = req.body as Record<string, unknown>;

    const nextPlan =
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
          : defaults
          ? defaults.promptsPerWeekLimit
          : current.promptsPerWeekLimit,
      auditPagesLimit:
        typeof body.auditPagesLimit === 'number' && Number.isFinite(body.auditPagesLimit)
          ? Math.max(1, Math.min(100000, Math.round(body.auditPagesLimit)))
          : defaults
          ? defaults.auditPagesLimit
          : current.auditPagesLimit,
      llmsCount:
        typeof body.llmsCount === 'number' && Number.isFinite(body.llmsCount)
          ? Math.max(1, Math.min(8, Math.round(body.llmsCount)))
          : defaults
          ? defaults.llmsCount
          : current.llmsCount,
    };

    store.users[idx] = updated;
    appendAuditLog(
      session.sub,
      `Updated workspace (${updated.plan}, ${updated.status})`,
      updated.email
    );
    res.json({ user: updated });
  });

  // Protected: Delete non-owner workspace
  app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    const id = req.params.id;
    const target = store.users.find((u) => u.id === id);
    if (!target) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }
    if (target.isOwner) {
      res.status(400).json({ error: 'The assigned owner account cannot be deleted.' });
      return;
    }
    store.users = store.users.filter((u) => u.id !== id);
    appendAuditLog(session.sub, 'Removed workspace', target.email);
    res.json({ ok: true });
  });

  // Protected: Update platform site config
  app.patch('/api/admin/config', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    const body = req.body as Record<string, unknown>;
    const next: SiteConfig = {
      ...store.siteConfig,
      announcementEnabled:
        typeof body.announcementEnabled === 'boolean'
          ? body.announcementEnabled
          : store.siteConfig.announcementEnabled,
      announcementText:
        typeof body.announcementText === 'string'
          ? body.announcementText.trim().slice(0, 200)
          : store.siteConfig.announcementText,
      starterPromptsPerWeek:
        typeof body.starterPromptsPerWeek === 'number'
          ? Math.max(1, Math.min(500, Math.round(body.starterPromptsPerWeek)))
          : store.siteConfig.starterPromptsPerWeek,
      starterAuditPages:
        typeof body.starterAuditPages === 'number'
          ? Math.max(1, Math.min(500, Math.round(body.starterAuditPages)))
          : store.siteConfig.starterAuditPages,
      starterLlmsCount:
        typeof body.starterLlmsCount === 'number'
          ? Math.max(1, Math.min(8, Math.round(body.starterLlmsCount)))
          : store.siteConfig.starterLlmsCount,
      growthAnnualPrice:
        typeof body.growthAnnualPrice === 'number'
          ? Math.max(1, Math.min(999, Math.round(body.growthAnnualPrice)))
          : store.siteConfig.growthAnnualPrice,
      agencyAnnualPrice:
        typeof body.agencyAnnualPrice === 'number'
          ? Math.max(1, Math.min(2999, Math.round(body.agencyAnnualPrice)))
          : store.siteConfig.agencyAnnualPrice,
    };

    store.siteConfig = next;
    appendAuditLog(session.sub, 'Updated platform configuration', 'Global settings');
    if (supabaseAdmin) {
      void supabaseAdmin
        .from('site_settings')
        .upsert({
          id: 1,
          announcement_text: next.announcementText,
          announcement_enabled: next.announcementEnabled,
          starter_prompts_per_week: next.starterPromptsPerWeek,
          starter_audit_pages: next.starterAuditPages,
          starter_llms_count: next.starterLlmsCount,
          growth_annual_price: next.growthAnnualPrice,
          agency_annual_price: next.agencyAnnualPrice,
          admin_emails: getEffectiveAdminEmails(),
        })
        .then(() => undefined, () => undefined);
    }
    res.json({ siteConfig: next });
  });

  // Protected: Enter User Dashboard (impersonation or own user workspace)
  app.post('/api/admin/impersonate', requireAdmin, (req, res) => {
    const session = (req as Request & { adminSession?: SessionPayload }).adminSession!;
    const body = req.body as Record<string, unknown>;
    const userId = typeof body.userId === 'string' ? body.userId : 'usr-owner';
    const targetUser = store.users.find((u) => u.id === userId) ?? store.users[0];
    appendAuditLog(
      session.sub,
      'Entered User Dashboard view',
      `${targetUser.email} (${targetUser.plan})`
    );
    res.json({ user: targetUser });
  });

  // Vite dev middleware vs production dist static serving
  if (process.env.NODE_ENV !== 'production') {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AEOBeacon server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
