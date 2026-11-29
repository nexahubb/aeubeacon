import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  isBlockedHostname,
  isBlockedIpv4,
  isBlockedIpv6,
  resolveAndPinPublicIp,
  validateAuditTargetUrl,
} from '../supabase/functions/run-aeo-audit/security.ts';
import {
  authorizeAdminAction,
  checkActorSessionAccess,
  type ActorContext,
} from '../supabase/functions/admin-console/rbac.ts';
import {
  computeBusinessIntelligence,
  maskEmail,
} from '../supabase/functions/admin-console/bi.ts';
import {
  extractPaddlePriceId,
  PADDLE_PRICE_MAP,
  verifyPaddleSignature,
} from '../supabase/functions/paddle-webhook/paddle.ts';
import {
  analyzeExecutiveAgent,
  normalizeAssignedTasks,
  type AgentLiveSnapshot,
} from '../supabase/functions/run-autonomous-agents/agents.ts';

const ROOT = process.cwd();

describe('1. SSRF & DNS Rebinding Protection (run-aeo-audit)', () => {
  it('blocks private, loopback, CGNAT, metadata, unspecified, and multicast IPv4 ranges', () => {
    const blocked = [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.10.2',
      '192.168.1.1',
      '100.64.0.1',
      '169.254.169.254',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
    ];
    for (const ip of blocked) {
      assert.equal(isBlockedIpv4(ip), true, `Expected ${ip} to be blocked`);
    }
    assert.equal(isBlockedIpv4('93.184.216.34'), false);
    assert.equal(isBlockedIpv4('1.1.1.1'), false);
  });

  it('blocks loopback, ULA, link-local, NAT64, 6to4, Teredo, and IPv4-mapped IPv6 addresses', () => {
    const blockedV6 = [
      '::',
      '::1',
      '::ffff:127.0.0.1',
      '0:0:0:0:0:ffff:7f00:1',
      '::ffff:169.254.169.254',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      '64:ff9b::10.0.0.1',
      '2002:7f00:0001::',
      '2001::1',
    ];
    for (const ip of blockedV6) {
      assert.equal(isBlockedIpv6(ip), true, `Expected IPv6 ${ip} to be blocked`);
    }
    assert.equal(isBlockedIpv6('2606:4700:4700::1111'), false);
  });

  it('blocks dangerous hostnames, raw numeric IPs, credentials, and unauthorized workspace domains', () => {
    assert.equal(isBlockedHostname('localhost'), true);
    assert.equal(isBlockedHostname('metadata.google.internal'), true);
    assert.equal(isBlockedHostname('service.local'), true);
    assert.equal(isBlockedHostname('2130706433'), true);
    assert.equal(isBlockedHostname('0x7f000001'), true);
    assert.equal(isBlockedHostname('acme.com'), false);

    const crossTenant = validateAuditTargetUrl('https://victim.com', 'acme.com');
    assert.equal(crossTenant.ok, false);
    if (!crossTenant.ok) {
      assert.equal(crossTenant.status, 403);
    }

    const validSubdomain = validateAuditTargetUrl('https://docs.acme.com', 'acme.com');
    assert.equal(validSubdomain.ok, true);
  });

  it('fails closed on CNAME internal pivot, poisoned dual A records, and resolves once for IP pinning', async () => {
    const poisoned = await resolveAndPinPublicIp('rebind.acme.com', {
      resolveA: async () => ['93.184.216.34', '169.254.169.254'],
      resolveAaaa: async () => [],
    });
    assert.equal(poisoned, null);

    const cnameInternal = await resolveAndPinPublicIp('alias.acme.com', {
      resolveA: async () => ['93.184.216.34'],
      resolveAaaa: async () => [],
      resolveCname: async () => ['db.internal'],
    });
    assert.equal(cnameInternal, null);

    // Simulate DNS rebinding between call #1 (public) and call #2 (127.0.0.1):
    // resolveAndPinPublicIp resolves strictly once and pins that exact public IP.
    let lookups = 0;
    const pinned = await resolveAndPinPublicIp('acme.com', {
      resolveA: async () => {
        lookups += 1;
        return lookups === 1 ? ['93.184.216.34'] : ['127.0.0.1'];
      },
      resolveAaaa: async () => [],
    });
    assert.equal(lookups, 1);
    assert.equal(pinned?.ip, '93.184.216.34');
  });
});

describe('2. RBAC & Mandatory OWNER MFA Enforcement (admin-console)', () => {
  const ownerAal2: ActorContext = {
    userId: 'owner-1',
    email: 'owner@aeobeacon.com',
    role: 'OWNER',
    isOwner: true,
    status: 'active',
    aal: 'aal2',
    mfaEnrolled: true,
    requireOwnerMfa: true,
  };

  const adminActor: ActorContext = {
    userId: 'admin-1',
    email: 'admin@aeobeacon.com',
    role: 'ADMIN',
    isOwner: false,
    status: 'active',
    aal: 'aal1',
    mfaEnrolled: false,
    requireOwnerMfa: true,
  };

  const customerActor: ActorContext = {
    userId: 'cust-1',
    email: 'cust@example.com',
    role: 'CUSTOMER',
    isOwner: false,
    status: 'active',
    aal: 'aal1',
    mfaEnrolled: false,
    requireOwnerMfa: true,
  };

  it('rejects CUSTOMER accounts across session gate and all admin actions', () => {
    const gate = checkActorSessionAccess(customerActor);
    assert.equal(gate.allowed, false);
    assert.equal(gate.status, 403);
  });

  it('allows active OWNER and ADMIN sign-ins directly without secondary OTP/MFA/AAL2 locks', () => {
    const directOwner = checkActorSessionAccess({
      ...ownerAal2,
      aal: 'aal1',
      emailConfirmed: true,
      emailOtpVerified: false,
      requireOwnerMfa: true,
    });
    assert.equal(directOwner.allowed, true);

    const aal2 = checkActorSessionAccess(ownerAal2);
    assert.equal(aal2.allowed, true);

    const suspendedOwner = checkActorSessionAccess({
      ...ownerAal2,
      status: 'suspended',
    });
    assert.equal(suspendedOwner.allowed, false);
  });

  it('restricts Business Intelligence, role appointments, billing, and OWNER protection strictly', () => {
    // ADMIN cannot open OWNER BI reports, campaigns, or billing lifecycle events
    for (const action of [
      'bi-report',
      'create-campaign',
      'delete-campaign',
      'record-subscription-event',
      'set-role',
      'create-customer',
      'delete-user',
      'update-config',
      'update-security-settings',
      'clear-analytics',
    ] as const) {
      const res = authorizeAdminAction({ actor: adminActor, action });
      assert.equal(res.allowed, false, `ADMIN should be blocked from ${action}`);
      assert.equal(res.status, 403);
    }

    // ADMIN cannot alter customer plans or quotas, nor touch/impersonate OWNER
    assert.equal(
      authorizeAdminAction({
        actor: adminActor,
        action: 'update-user',
        target: { id: 'cust-1', email: 'c@acme.com', role: 'CUSTOMER', isOwner: false },
        changingBillingOrLimits: true,
      }).allowed,
      false
    );
    assert.equal(
      authorizeAdminAction({
        actor: adminActor,
        action: 'impersonate-preview',
        target: { id: 'owner-1', email: 'owner@aeobeacon.com', role: 'OWNER', isOwner: true },
      }).allowed,
      false
    );

    // OWNER at aal2 has access to BI, role appointments, and cannot delete/demote OWNER
    assert.equal(authorizeAdminAction({ actor: ownerAal2, action: 'bi-report' }).allowed, true);
    assert.equal(
      authorizeAdminAction({
        actor: ownerAal2,
        action: 'set-role',
        target: { id: 'cust-1', email: 'c@acme.com', role: 'CUSTOMER', isOwner: false },
        requestedRole: 'ADMIN',
      }).allowed,
      true
    );
    assert.equal(
      authorizeAdminAction({
        actor: ownerAal2,
        action: 'delete-user',
        target: { id: 'owner-1', email: 'owner@aeobeacon.com', role: 'OWNER', isOwner: true },
      }).allowed,
      false
    );
  });
});

describe('3. OWNER Business Intelligence Engine & Privacy Masking', () => {
  it('never invents missing historical data when the database has empty telemetry/spend', () => {
    const report = computeBusinessIntelligence({
      preset: '30d',
      now: new Date('2026-11-27T00:00:00.000Z'),
      profiles: [],
      customers: [],
      workspaces: [],
      subscriptionEvents: [],
      marketingCampaigns: [],
      leads: [],
      analyticsEvents: [],
      planPricingMonthlyDollars: { starter: 0, growth: 38, agency: 118, enterprise: 299 },
    });

    assert.equal(report.customerAnalytics.totalCustomers, 0);
    assert.equal(report.revenueAnalytics.mrrDollars, 0);
    assert.equal(report.revenueAnalytics.arrDollars, 0);
    assert.equal(report.revenueAnalytics.projectedMrr3MonthsDollars, null);
    assert.equal(report.churnAnalytics.estimatedLtvDollars, null);
    assert.equal(report.marketingPerformance.cacDollars, null);
    assert.equal(report.marketingPerformance.marketingRoiPct, null);
  });

  it('computes exact metrics, forecasts, churn scores, and privacy-masked emails from real DB rows', () => {
    const now = new Date('2026-11-27T12:00:00.000Z');
    const report = computeBusinessIntelligence({
      preset: '30d',
      now,
      profiles: [
        {
          id: 'owner-id',
          email: 'founder@aeobeacon.com',
          full_name: 'Founder',
          company: 'AEOBeacon',
          role: 'OWNER',
          status: 'active',
          last_active_at: '2026-11-26T00:00:00.000Z',
          acquisition_source: 'Direct Visitor',
          created_at: '2026-09-01T00:00:00.000Z',
        },
        {
          id: 'cust-1',
          email: 'alice@noorpay.io',
          full_name: 'Alice',
          company: 'NoorPay',
          role: 'CUSTOMER',
          status: 'active',
          last_active_at: '2026-11-25T00:00:00.000Z',
          acquisition_source: 'google',
          created_at: '2026-11-05T00:00:00.000Z',
        },
        {
          id: 'cust-2',
          email: 'bob@cobaltlabs.ai',
          full_name: 'Bob',
          company: 'CobaltLabs',
          role: 'CUSTOMER',
          status: 'active',
          last_active_at: '2026-10-01T00:00:00.000Z', // dormant > 30d
          acquisition_source: 'google',
          created_at: '2026-10-01T00:00:00.000Z',
        },
        {
          id: 'cust-3',
          email: 'carol@vervecloud.com',
          full_name: 'Carol',
          company: 'VerveCloud',
          role: 'CUSTOMER',
          status: 'suspended',
          last_active_at: '2026-11-02T00:00:00.000Z',
          acquisition_source: 'linkedin',
          created_at: '2026-10-10T00:00:00.000Z',
        },
      ],
      customers: [
        {
          profile_id: 'cust-1',
          account_status: 'active',
          subscription_plan: 'agency',
          subscription_status: 'active',
          monthly_price_cents: 11800,
          created_at: '2026-11-05T00:00:00.000Z',
          canceled_at: null,
        },
        {
          profile_id: 'cust-2',
          account_status: 'active',
          subscription_plan: 'growth',
          subscription_status: 'past_due',
          monthly_price_cents: 3800,
          created_at: '2026-10-01T00:00:00.000Z',
          canceled_at: null,
        },
        {
          profile_id: 'cust-3',
          account_status: 'suspended',
          subscription_plan: 'growth',
          subscription_status: 'canceled',
          monthly_price_cents: 0,
          created_at: '2026-10-10T00:00:00.000Z',
          canceled_at: '2026-11-10T00:00:00.000Z',
        },
      ],
      workspaces: [
        {
          id: 'ws-1',
          owner_id: 'cust-1',
          company: 'NoorPay',
          domain: 'noorpay.io',
          plan: 'agency',
          status: 'active',
          audit_runs_used_month: 4,
          last_audit_at: '2026-11-25T00:00:00.000Z',
          created_at: '2026-11-05T00:00:00.000Z',
        },
        {
          id: 'ws-2',
          owner_id: 'cust-2',
          company: 'CobaltLabs',
          domain: 'cobaltlabs.ai',
          plan: 'growth',
          status: 'active',
          audit_runs_used_month: 0,
          last_audit_at: null,
          created_at: '2026-10-01T00:00:00.000Z',
        },
        {
          id: 'ws-3',
          owner_id: 'cust-3',
          company: 'VerveCloud',
          domain: 'vervecloud.com',
          plan: 'growth',
          status: 'suspended',
          audit_runs_used_month: 0,
          last_audit_at: null,
          created_at: '2026-10-10T00:00:00.000Z',
        },
      ],
      subscriptionEvents: [
        {
          id: 'ev-1',
          profile_id: 'cust-1',
          workspace_id: 'ws-1',
          event_type: 'upgraded',
          previous_plan: 'growth',
          new_plan: 'agency',
          mrr_cents: 11800,
          mrr_delta_cents: 8000,
          cancellation_reason: null,
          acquisition_channel: 'google',
          campaign_name: 'Search Q4',
          created_at: '2026-11-12T00:00:00.000Z',
        },
        {
          id: 'ev-2',
          profile_id: 'cust-2',
          workspace_id: 'ws-2',
          event_type: 'renewal_failed',
          previous_plan: 'growth',
          new_plan: 'growth',
          mrr_cents: 3800,
          mrr_delta_cents: 0,
          cancellation_reason: null,
          acquisition_channel: 'google',
          campaign_name: null,
          created_at: '2026-11-15T00:00:00.000Z',
        },
        {
          id: 'ev-3',
          profile_id: 'cust-3',
          workspace_id: 'ws-3',
          event_type: 'canceled',
          previous_plan: 'growth',
          new_plan: 'growth',
          mrr_cents: 0,
          mrr_delta_cents: -3800,
          cancellation_reason: 'Too expensive',
          acquisition_channel: 'linkedin',
          campaign_name: null,
          created_at: '2026-11-10T00:00:00.000Z',
        },
      ],
      marketingCampaigns: [
        {
          id: 'camp-1',
          channel: 'google',
          campaign_name: 'AI Visibility Search',
          spend_cents: 20000, // $200 spend
          period_start: '2026-11-01',
          period_end: '2026-11-30',
          notes: '',
          created_at: '2026-11-01T00:00:00.000Z',
        },
      ],
      leads: [
        {
          id: 'lead-1',
          lead_type: 'audit',
          domain: 'noorpay.io',
          plan: 'audit-preview',
          source_section: 'hero',
          created_at: '2026-11-04T00:00:00.000Z',
        },
      ],
      analyticsEvents: [
        {
          id: 'an-1',
          event_name: 'page_view',
          section: 'landing',
          label: '/',
          utm_source: 'google',
          utm_campaign: 'AI Visibility Search',
          referrer_domain: null,
          created_at: '2026-11-04T00:00:00.000Z',
        },
      ],
      planPricingMonthlyDollars: { starter: 0, growth: 38, agency: 118, enterprise: 299 },
    });

    // OWNER excluded -> 3 total customers
    assert.equal(report.customerAnalytics.totalCustomers, 3);
    assert.equal(report.customerAnalytics.activeCustomers, 1);
    assert.equal(report.customerAnalytics.dormantCustomers, 1);
    assert.equal(report.customerAnalytics.suspendedCustomers, 1);
    assert.equal(report.customerAnalytics.newRegistrations.current, 1);

    // MRR = $118 + $38 = $156, ARR = $1872
    assert.equal(report.revenueAnalytics.mrrDollars, 156);
    assert.equal(report.revenueAnalytics.arrDollars, 1872);
    assert.equal(report.revenueAnalytics.arpuPaidDollars, 78);
    assert.equal(report.revenueAnalytics.expansionMrrDollars, 80);
    assert.equal(report.revenueAnalytics.churnedMrrDollars, 38);

    // Churn & Cancellation reasons
    assert.equal(report.churnAnalytics.subscriptionCancellations.current, 1);
    assert.equal(report.churnAnalytics.cancellationReasons[0]?.reason, 'Too expensive');
    assert.ok(report.churnAnalytics.estimatedLtvDollars !== null);

    // Marketing Spend ($200) / 1 New Customer = $200 CAC
    assert.equal(report.marketingPerformance.totalSpendDollars, 200);
    assert.equal(report.marketingPerformance.cacDollars, 200);

    // Privacy masking check
    assert.equal(maskEmail('alice@noorpay.io'), 'al***@noorpay.io');
    assert.equal(report.growthIntelligence.highValueCustomers[0]?.maskedContact, 'al***@noorpay.io');
    // At-risk queue catches CobaltLabs (failed renewal + dormant + 0 audits = 90/100)
    assert.equal(report.growthIntelligence.churnPredictions[0]?.company, 'CobaltLabs');
    assert.equal(report.growthIntelligence.churnPredictions[0]?.riskLevel, 'High');
    // Separate forecast points
    assert.ok(report.growthIntelligence.timeSeries.some((p) => p.isForecast));
    assert.ok(report.growthIntelligence.timeSeries.some((p) => !p.isForecast));
  });
});

describe('4. PostgreSQL Schema & RLS Security Invariants (0001_initial_schema.sql)', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/0001_initial_schema.sql'),
    'utf8'
  );

  it('fixes is_service_role() without checking current_user', () => {
    const fnMatch = sql.match(/CREATE OR REPLACE FUNCTION public\.is_service_role\(\)[\s\S]*?\$\$;/);
    assert.ok(fnMatch, 'is_service_role function must exist');
    assert.equal(fnMatch[0].includes('current_user'), false, 'must NOT inspect current_user');
    assert.equal(fnMatch[0].includes('request.jwt.claims'), true);
  });

  it('locks SECURITY DEFINER functions, OWNER MFA aal2, BI tables, customer isolation, and storage buckets', () => {
    assert.equal(sql.includes("aal', 'aal1') = 'aal2'"), true);
    assert.equal(sql.includes('REVOKE ALL ON FUNCTION public.owner_set_user_role(UUID, public.account_role) FROM PUBLIC, anon;'), true);
    assert.equal(sql.includes('REVOKE INSERT, UPDATE, DELETE ON public.leads FROM anon, authenticated;'), true);
    assert.equal(sql.includes('ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;'), true);
    assert.equal(sql.includes('ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;'), true);
    assert.equal(sql.includes("bucket_id = 'workspace-reports'"), true);
    assert.equal(sql.includes('uidx_single_owner_profile'), true);
  });

  it('locks single-shot exclusive owner setup RPCs with advisory lock and anon revocation (0004_owner_setup.sql)', () => {
    const setupSql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0004_owner_setup.sql'),
      'utf8'
    );
    assert.equal(setupSql.includes("pg_advisory_xact_lock(hashtext('aeobeacon_initial_owner_claim'))"), true);
    assert.equal(setupSql.includes('REVOKE ALL ON FUNCTION public.claim_initial_owner() FROM PUBLIC, anon;'), true);
    assert.equal(setupSql.includes('REVOKE ALL ON FUNCTION public.get_owner_setup_status() FROM PUBLIC, anon;'), true);
    assert.equal(setupSql.includes('SET search_path = public, auth'), true);
  });

  it('permanently closes initial owner claim and restricts per-user telemetry RPCs (0005_lock_owner_and_user_telemetry.sql)', () => {
    const lockSql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0005_lock_owner_and_user_telemetry.sql'),
      'utf8'
    );
    assert.equal(lockSql.includes('Initial platform OWNER setup is permanently closed.'), true);
    assert.equal(lockSql.includes('REVOKE ALL ON FUNCTION public.claim_initial_owner() FROM PUBLIC, anon, authenticated;'), true);
    assert.equal(lockSql.includes('REVOKE ALL ON FUNCTION public.get_owner_setup_status() FROM PUBLIC, anon, authenticated;'), true);
    assert.equal(lockSql.includes('REVOKE ALL ON FUNCTION public.get_all_users_telemetry_summary() FROM PUBLIC, anon;'), true);
    assert.equal(lockSql.includes('REVOKE ALL ON FUNCTION public.get_user_telemetry_preview(UUID) FROM PUBLIC, anon;'), true);
    assert.equal(lockSql.includes('IF NOT public.is_admin() THEN'), true);
    assert.equal(lockSql.includes('v_uid UUID := auth.uid();'), true);
  });

  it('allows Email OTP verified sessions and clean MFA toggle-off in owner_mfa_satisfied() (0006_owner_email_otp_mfa.sql)', () => {
    const otpSql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0006_owner_email_otp_mfa.sql'),
      'utf8'
    );
    assert.equal(otpSql.includes('CREATE OR REPLACE FUNCTION public.owner_mfa_satisfied()'), true);
    assert.equal(otpSql.includes('u.email_confirmed_at IS NOT NULL'), true);
    assert.equal(otpSql.includes('[{"method": "otp"}]'), true);
    assert.equal(otpSql.includes('[{"method": "magiclink"}]'), true);
    assert.equal(otpSql.includes("aal', 'aal1') = 'aal2'"), true);
    assert.equal(otpSql.includes('require_owner_mfa'), true);
    assert.equal(otpSql.includes('REVOKE ALL ON FUNCTION public.owner_mfa_satisfied() FROM PUBLIC, anon;'), true);
  });

  it('removes secondary verification lock for authenticated OWNER sessions (0008_remove_owner_verification_lock.sql)', () => {
    const unlockSql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0008_remove_owner_verification_lock.sql'),
      'utf8'
    );
    assert.equal(unlockSql.includes('CREATE OR REPLACE FUNCTION public.owner_mfa_satisfied()'), true);
    assert.equal(unlockSql.includes('SELECT auth.uid() IS NOT NULL;'), true);
    assert.equal(unlockSql.includes('SET require_owner_mfa = FALSE'), true);
  });
});

describe('5. Frontend Secret Exposure & Vercel/Bun Integrity Check', () => {
  it('ensures zero server secrets or legacy Express /api/ endpoints appear anywhere in frontend src/', () => {
    const forbidden = [
      'ADMIN_PASSCODE',
      'SUPABASE_SECRET_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'GEMINI_API_KEY',
      '/api/admin/',
      '/api/public/',
    ];

    function walk(dir: string): string[] {
      const files: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walk(full));
        else if (/\.(ts|tsx|html)$/.test(entry.name)) files.push(full);
      }
      return files;
    }

    const targets = [...walk(path.join(ROOT, 'src')), path.join(ROOT, 'index.html')];
    for (const file of targets) {
      const content = fs.readFileSync(file, 'utf8');
      for (const needle of forbidden) {
        assert.equal(
          content.includes(needle),
          false,
          `Forbidden secret/legacy string "${needle}" found in ${path.relative(ROOT, file)}`
        );
      }
    }
  });

  it('verifies Vercel frontend-only deployment configuration matches bun.lock', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as {
      installCommand: string;
      buildCommand: string;
      outputDirectory: string;
    };
    assert.equal(vercel.installCommand, 'bun install --frozen-lockfile');
    assert.equal(vercel.buildCommand, 'bun run build');
    assert.equal(vercel.outputDirectory, 'dist');
    assert.equal(fs.existsSync(path.join(ROOT, 'bun.lock')), true);
    assert.equal(fs.existsSync(path.join(ROOT, 'server.ts')), false);
  });
});

describe('6. Paddle Billing Webhook HMAC Verification, Price Map & SQL RLS (0007_paddle_subscriptions.sql)', () => {
  it('accepts valid Paddle-Signature HMAC-SHA256 headers and rejects tampered/stale payloads', async () => {
    const secret = 'pdl_ntfset_test_secret_123456';
    const rawBody = JSON.stringify({
      event_type: 'subscription.created',
      data: { id: 'sub_01test', custom_data: { userId: '00000000-0000-4000-8000-000000000001' } },
    });
    const ts = 1764320000;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`${ts}:${rawBody}`));
    const h1 = Array.from(new Uint8Array(mac))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    assert.equal(
      await verifyPaddleSignature({
        signatureHeader: `ts=${ts};h1=${h1}`,
        rawBody,
        webhookSecret: secret,
        nowSeconds: ts + 10,
        maxAgeSeconds: 600,
      }),
      true
    );

    assert.equal(
      await verifyPaddleSignature({
        signatureHeader: `ts=${ts};h1=${h1}`,
        rawBody: rawBody.replace('sub_01test', 'sub_tampered'),
        webhookSecret: secret,
        nowSeconds: ts + 10,
        maxAgeSeconds: 600,
      }),
      false
    );

    assert.equal(
      await verifyPaddleSignature({
        signatureHeader: `ts=${ts};h1=${h1}`,
        rawBody,
        webhookSecret: secret,
        nowSeconds: ts + 1200,
        maxAgeSeconds: 600,
      }),
      false
    );

    assert.equal(
      await verifyPaddleSignature({
        signatureHeader: null,
        rawBody,
        webhookSecret: secret,
      }),
      false
    );
  });

  it('maps all 4 configured Paddle Sandbox Price IDs accurately and extracts nested price IDs', () => {
    assert.deepEqual(
      {
        plan: PADDLE_PRICE_MAP.pri_01m8gf51zc7dm536zp5r9pqcxw?.plan,
        cycle: PADDLE_PRICE_MAP.pri_01m8gf51zc7dm536zp5r9pqcxw?.billing_cycle,
      },
      { plan: 'growth', cycle: 'monthly' }
    );
    assert.deepEqual(
      {
        plan: PADDLE_PRICE_MAP.pri_01m8gfcd4q6zgpqskc4hhrj8qj?.plan,
        cycle: PADDLE_PRICE_MAP.pri_01m8gfcd4q6zgpqskc4hhrj8qj?.billing_cycle,
      },
      { plan: 'growth', cycle: 'annual' }
    );
    assert.deepEqual(
      {
        plan: PADDLE_PRICE_MAP.pri_01m8gffway449b25n374j691w1?.plan,
        cycle: PADDLE_PRICE_MAP.pri_01m8gffway449b25n374j691w1?.billing_cycle,
      },
      { plan: 'scale', cycle: 'monthly' }
    );
    assert.deepEqual(
      {
        plan: PADDLE_PRICE_MAP.pri_01m8gfknws402t5j6zyy3586mj?.plan,
        cycle: PADDLE_PRICE_MAP.pri_01m8gfknws402t5j6zyy3586mj?.billing_cycle,
      },
      { plan: 'scale', cycle: 'annual' }
    );

    assert.equal(
      extractPaddlePriceId({ items: [{ price: { id: 'pri_01m8gfcd4q6zgpqskc4hhrj8qj' } }] }),
      'pri_01m8gfcd4q6zgpqskc4hhrj8qj'
    );
  });

  it('enforces RLS and starter auto-initialization in 0007_paddle_subscriptions.sql', () => {
    const paddleSql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0007_paddle_subscriptions.sql'),
      'utf8'
    );
    assert.equal(paddleSql.includes('CREATE TABLE IF NOT EXISTS public.user_subscriptions'), true);
    assert.equal(paddleSql.includes('ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;'), true);
    assert.equal(paddleSql.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_subscriptions FROM authenticated;'), true);
    assert.equal(paddleSql.includes('USING (auth.uid() = user_id);'), true);
    assert.equal(paddleSql.includes('CREATE TRIGGER trg_auth_user_default_subscription'), true);
  });
});

describe('7. Autonomous Executive AI Agents RBAC, Live Analysis & Guardrails (0009_autonomous_agents.sql)', () => {
  const emptySnapshot: AgentLiveSnapshot = {
    authUserCount: 0,
    unverifiedAuthUsers: 0,
    profiles: [],
    userSubscriptions: [],
    workspaces: [],
    auditFindings: [],
    trackedPrompts: [],
    visibilitySnapshots: [],
    optimizationTasks: [],
    leads: [],
    analyticsEvents: [],
    siteSettings: null,
  };

  it('restricts all agent governance actions strictly to OWNER role', () => {
    const owner: ActorContext = {
      userId: 'owner-1',
      email: 'owner@aeobeacon.com',
      role: 'OWNER',
      isOwner: true,
      status: 'active',
      aal: 'aal1',
      mfaEnrolled: false,
      requireOwnerMfa: false,
    };
    const admin: ActorContext = {
      userId: 'admin-1',
      email: 'admin@aeobeacon.com',
      role: 'ADMIN',
      isOwner: false,
      status: 'active',
      aal: 'aal1',
      mfaEnrolled: false,
      requireOwnerMfa: false,
    };
    const customer: ActorContext = {
      userId: 'cust-1',
      email: 'user@company.com',
      role: 'CUSTOMER',
      isOwner: false,
      status: 'active',
      aal: 'aal1',
      mfaEnrolled: false,
      requireOwnerMfa: false,
    };

    const actions = ['agents-list', 'agent-create', 'agent-update', 'agent-delete', 'agent-run'] as const;
    for (const action of actions) {
      assert.equal(authorizeAdminAction({ actor: owner, action }).allowed, true);
      const adminRes = authorizeAdminAction({ actor: admin, action });
      assert.equal(adminRes.allowed, false);
      assert.equal(adminRes.status, 403);
      const custRes = authorizeAdminAction({ actor: customer, action });
      assert.equal(custRes.allowed, false);
      assert.equal(custRes.status, 403);
    }
  });

  it('produces zero-based live metrics with zero dummy data on empty database snapshots', () => {
    const cfoZero = analyzeExecutiveAgent(
      {
        role_code: 'CFO',
        name: 'CFO Agent',
        responsibilities: 'Audit live billing revenue',
        permission_level: 1,
        assigned_tasks: [],
      },
      emptySnapshot
    );
    assert.equal(cfoZero.metrics_analyzed.mrrDollars, 0);
    assert.equal(cfoZero.metrics_analyzed.arrDollars, 0);
    assert.equal(cfoZero.metrics_analyzed.activePaidSubscriptions, 0);
    assert.equal(cfoZero.run_status, 'success');
    assert.equal(cfoZero.tasks_executed.length, 0);
  });

  it('computes real CFO MRR/ARR & enforces L1 read-only vs L3 auto-remediation on custom assigned_tasks', () => {
    const now = new Date('2026-11-28T10:00:00.000Z');
    const liveSnapshot: AgentLiveSnapshot = {
      ...emptySnapshot,
      userSubscriptions: [
        {
          user_id: 'u1',
          plan: 'growth',
          billing_cycle: 'annual',
          subscription_status: 'active',
          paddle_subscription_id: 'sub_1',
          current_period_end: null,
          updated_at: '2026-11-28T00:00:00.000Z',
        },
        {
          user_id: 'u2',
          plan: 'scale',
          billing_cycle: 'monthly',
          subscription_status: 'active',
          paddle_subscription_id: 'sub_2',
          current_period_end: null,
          updated_at: '2026-11-28T00:00:00.000Z',
        },
      ],
      workspaces: [
        {
          id: 'ws-1',
          owner_id: 'u1',
          company: 'Acme',
          domain: 'acme.com',
          plan: 'starter', // mismatched vs active growth subscription
          status: 'active',
          prompts_per_week_limit: 5,
          audit_pages_limit: 15,
          llms_count: 2,
          audit_runs_used_month: 0,
          last_audit_at: null,
          created_at: '2026-11-01T00:00:00.000Z',
        },
      ],
      trackedPrompts: [
        {
          id: 'tp-1',
          workspace_id: 'ws-1',
          intent_stage: 'commercial',
          schedule: 'daily',
          is_active: true,
          created_at: '2026-11-01T00:00:00.000Z',
        },
      ],
      siteSettings: { growth_annual_price: 38, agency_annual_price: 118 },
    };

    const tasks = normalizeAssignedTasks([
      {
        id: 't1',
        title: 'Sync paid workspace entitlements',
        instruction: 'Ensure Paddle subscribers receive paid limits.',
        target_metric: 'planEntitlementMismatches',
        auto_fix_enabled: true,
        active: true,
      },
    ]);

    // L1 Read-Only: detects mismatch & warns, zero mutations queued
    const cfoL1 = analyzeExecutiveAgent(
      {
        role_code: 'CFO',
        name: 'CFO Agent',
        responsibilities: 'Billing reconciliation',
        permission_level: 1,
        assigned_tasks: tasks,
      },
      liveSnapshot,
      now
    );
    assert.equal(cfoL1.metrics_analyzed.mrrDollars, 38 + 149);
    assert.equal(cfoL1.metrics_analyzed.arrDollars, (38 + 149) * 12);
    assert.equal(cfoL1.run_status, 'warning');
    assert.equal(cfoL1.remediationPlan.subscriptionTierSyncs.length, 0);
    assert.equal(cfoL1.tasks_executed[0]?.status, 'attention');

    // L3 Auto-Remediate: automatically queues tier sync + records action_taken
    const cfoL3 = analyzeExecutiveAgent(
      {
        role_code: 'CFO',
        name: 'CFO Agent',
        responsibilities: 'Billing reconciliation',
        permission_level: 3,
        assigned_tasks: tasks,
      },
      liveSnapshot,
      now
    );
    assert.equal(cfoL3.run_status, 'action_taken');
    assert.equal(cfoL3.remediationPlan.subscriptionTierSyncs.length, 1);
    assert.equal(cfoL3.remediationPlan.subscriptionTierSyncs[0]?.targetPlan, 'growth');
    assert.equal(cfoL3.tasks_executed[0]?.status, 'auto_fixed');
  });

  it('verifies 0009_autonomous_agents.sql enforces OWNER RLS, tasks columns, 15m Level 3 seeds & cron SQL', () => {
    const agentsSql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0009_autonomous_agents.sql'),
      'utf8'
    );
    assert.equal(agentsSql.includes('CREATE TABLE IF NOT EXISTS public.autonomous_agents'), true);
    assert.equal(agentsSql.includes('CREATE TABLE IF NOT EXISTS public.agent_execution_logs'), true);
    assert.equal(agentsSql.includes('assigned_tasks JSONB NOT NULL'), true);
    assert.equal(agentsSql.includes('tasks_executed JSONB NOT NULL'), true);
    assert.equal(agentsSql.includes('public.is_owner() AND public.owner_mfa_satisfied()'), true);
    assert.equal(agentsSql.includes("'CTO'"), true);
    assert.equal(agentsSql.includes("'CFO'"), true);
    assert.equal(agentsSql.includes("'CMO'"), true);
    assert.equal(agentsSql.includes("'CPO'"), true);
    assert.equal(agentsSql.includes("'COO'"), true);
    assert.equal(agentsSql.includes('pg_cron'), true);
    assert.equal(agentsSql.includes('x-cron-secret'), true);
  });

  it('CTO official detects technical maintenance issues & auto-remediates at Level 3, and 0010 migration adds stopped + workspace execution schema', () => {
    const now = new Date('2026-11-28T05:00:00.000Z');
    const ctoTasks = normalizeAssignedTasks([
      {
        id: 'cto-technical-maintenance',
        title: 'Handle all technical problems & platform maintenance',
        instruction: 'Monitor telemetry error events, stalled audits, and high-severity blockers.',
        target_metric: 'technicalMaintenance',
        auto_fix_enabled: true,
        active: true,
      },
    ]);

    const ctoSnapshot: AgentLiveSnapshot = {
      authUserCount: 2,
      unverifiedAuthUsers: 0,
      profiles: [],
      userSubscriptions: [],
      workspaces: [
        {
          id: 'ws-stalled',
          owner_id: 'u1',
          company: 'Acme',
          domain: 'acme.com',
          plan: 'growth',
          status: 'active',
          prompts_per_week_limit: 1400,
          audit_pages_limit: 500,
          llms_count: 8,
          audit_runs_used_month: 0,
          last_audit_at: null,
          created_at: '2026-11-01T00:00:00.000Z',
        },
      ],
      auditFindings: [
        {
          id: 'af-1',
          workspace_id: 'ws-stalled',
          category: 'Structured Data',
          severity: 'High',
          scanned_at: '2026-11-27T00:00:00.000Z',
        },
      ],
      trackedPrompts: [
        {
          id: 'tp-stalled',
          workspace_id: 'ws-stalled',
          intent_stage: 'commercial',
          schedule: 'weekly',
          is_active: true,
          created_at: '2026-11-01T00:00:00.000Z',
        },
      ],
      visibilitySnapshots: [],
      optimizationTasks: [
        {
          id: 'opt-1',
          workspace_id: 'ws-stalled',
          category: 'Structured Data',
          impact: 'High',
          stage: 'Detected',
          created_at: '2026-11-27T00:00:00.000Z',
        },
      ],
      leads: [],
      analyticsEvents: [
        {
          id: 'ev-err',
          user_id: 'u1',
          event_name: 'audit_fetch_error',
          section: 'audit',
          label: 'timeout',
          metadata: null,
          created_at: '2026-11-28T04:00:00.000Z',
        },
      ],
      siteSettings: null,
    };

    const ctoL3 = analyzeExecutiveAgent(
      {
        role_code: 'CTO',
        name: 'CTO Agent - Infra & AEO Engine',
        responsibilities: 'Handle every technical problem and platform maintenance.',
        permission_level: 3,
        assigned_tasks: ctoTasks,
      },
      ctoSnapshot,
      now
    );

    assert.equal(Number(ctoL3.metrics_analyzed.technicalMaintenance) > 0, true);
    assert.equal(ctoL3.run_status, 'action_taken');
    assert.equal(ctoL3.tasks_executed[0]?.status, 'auto_fixed');
    assert.equal(ctoL3.remediationPlan.stalledWorkspaceIds.includes('ws-stalled'), true);

    const migration10 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0010_workspace_execution_schema.sql'),
      'utf8'
    );
    assert.equal(migration10.includes("'stopped'"), true);
    assert.equal(migration10.includes('cto-technical-maintenance'), true);
    assert.equal(migration10.includes('ADD COLUMN IF NOT EXISTS industry'), true);
    assert.equal(migration10.includes('ADD COLUMN IF NOT EXISTS target_region'), true);
    assert.equal(migration10.includes('ADD COLUMN IF NOT EXISTS competitors'), true);
    assert.equal(migration10.includes('ADD COLUMN IF NOT EXISTS enabled_llms'), true);
    assert.equal(migration10.includes('ADD COLUMN IF NOT EXISTS setup_completed'), true);
    assert.equal(migration10.includes('ADD COLUMN IF NOT EXISTS latest_visibility_pct'), true);
  });
});

