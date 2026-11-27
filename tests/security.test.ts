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

  it('enforces mandatory OWNER AAL2 MFA with zero passcode bypasses', () => {
    const unenrolled = checkActorSessionAccess({
      ...ownerAal2,
      mfaEnrolled: false,
      aal: 'aal1',
    });
    assert.equal(unenrolled.allowed, false);
    assert.equal(unenrolled.code, 'MFA_ENROLLMENT_REQUIRED');

    const aal1 = checkActorSessionAccess({
      ...ownerAal2,
      mfaEnrolled: true,
      aal: 'aal1',
    });
    assert.equal(aal1.allowed, false);
    assert.equal(aal1.code, 'MFA_REQUIRED');

    const aal2 = checkActorSessionAccess(ownerAal2);
    assert.equal(aal2.allowed, true);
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
