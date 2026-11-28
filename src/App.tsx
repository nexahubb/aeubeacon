import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, LayoutDashboard, Globe, LogOut } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { TrustedBySection } from './components/TrustedBySection';
import { ProblemSection } from './components/ProblemSection';
import { WorkflowSection } from './components/WorkflowSection';
import { OnboardingModal, OnboardingMode } from './components/OnboardingModal';
import { InfoModal } from './components/InfoModal';
import { DemoTabId } from './components/InteractiveDemoSection';
import { CursorFollower } from './components/CursorFollower';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AdminDashboard } from './components/AdminDashboard';
import { UserDashboard } from './components/UserDashboard';
import { EnterpriseSalesModal } from './components/EnterpriseSalesModal';
import { ToastViewport, type ToastItem } from './components/Toast';
import { resolvePaddlePriceId, type BillingCycle } from './config/paddle';
import {
  initPaddleBilling,
  openPaddleCheckout,
  setPaddleEventCallback,
} from './lib/paddle';
import {
  getAnalyticsSessionId,
  initWebVitalsMonitoring,
  trackEvent,
} from './lib/analytics';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabaseClient';
import {
  callAdminConsole,
  consumeMagicLinkUrlSession,
  fetchCurrentProfile,
  fetchCurrentSubscription,
  fetchPublicSiteConfig,
  fetchUserWorkspaces,
  linkSessionTelemetryToUser,
  revokeAndSignOutAdmin,
  signOutSupabase,
} from './lib/supabaseApi';
import type {
  AdminSessionUser,
  ManagedUser,
  PlanTier,
  PricingPlan,
  SiteConfig,
  UserSubscriptionRow,
} from './types/admin';

const CapabilitiesSuite = lazy(() =>
  import('./components/CapabilitiesSuite').then((m) => ({ default: m.CapabilitiesSuite }))
);
const MultiDevicePreviewSection = lazy(() =>
  import('./components/MultiDevicePreviewSection').then((m) => ({
    default: m.MultiDevicePreviewSection,
  }))
);
const UseCasesSection = lazy(() =>
  import('./components/UseCasesSection').then((m) => ({ default: m.UseCasesSection }))
);
const InteractiveDemoSection = lazy(() =>
  import('./components/InteractiveDemoSection').then((m) => ({ default: m.InteractiveDemoSection }))
);
const VideoDemoSection = lazy(() =>
  import('./components/VideoDemoSection').then((m) => ({ default: m.VideoDemoSection }))
);
const PricingSection = lazy(() =>
  import('./components/PricingSection').then((m) => ({ default: m.PricingSection }))
);
const ReviewsSection = lazy(() =>
  import('./components/ReviewsSection').then((m) => ({ default: m.ReviewsSection }))
);
const FaqSection = lazy(() =>
  import('./components/FaqSection').then((m) => ({ default: m.FaqSection }))
);
const ConversionAndFooter = lazy(() =>
  import('./components/ConversionAndFooter').then((m) => ({ default: m.ConversionAndFooter }))
);

function SectionFallback() {
  return <div className="py-20 bg-[#060B19]" aria-hidden="true" />;
}

type ViewMode = 'public' | 'admin' | 'user';

interface PendingPaddleCheckout {
  planId: 'growth' | 'agency';
  billingCycle: BillingCycle;
  priceId: string;
  label: string;
  createdAt: number;
}

const PENDING_CHECKOUT_STORAGE_KEY = 'aeobeacon_pending_checkout';

function readStoredPendingCheckout(): PendingPaddleCheckout | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingPaddleCheckout;
    if (
      !parsed ||
      typeof parsed.priceId !== 'string' ||
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > 30 * 60 * 1000
    ) {
      window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function persistPendingCheckout(item: PendingPaddleCheckout | null) {
  if (typeof window === 'undefined') return;
  try {
    if (!item) {
      window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(item));
    }
  } catch {
    // Ignore storage restriction
  }
}

function mergeSubscriptionIntoUser(
  base: ManagedUser,
  sub: UserSubscriptionRow | null
): ManagedUser {
  if (!sub) return base;
  const subPlan = sub.plan;
  const isCanceled = sub.subscription_status === 'canceled';
  const effectivePlan: PlanTier = isCanceled
    ? 'starter'
    : subPlan !== 'starter'
    ? subPlan
    : base.plan;

  const quotas =
    effectivePlan === 'growth'
      ? { prompts: 1400, pages: 500, llms: 8 }
      : effectivePlan === 'scale' || effectivePlan === 'agency'
      ? { prompts: 8400, pages: 2500, llms: 8 }
      : effectivePlan === 'enterprise'
      ? { prompts: 10000, pages: 25000, llms: 8 }
      : { prompts: 5, pages: 15, llms: 2 };

  return {
    ...base,
    plan: effectivePlan,
    billingCycle: isCanceled ? null : sub.billing_cycle,
    subscriptionStatus: sub.subscription_status,
    currentPeriodEnd: sub.current_period_end,
    promptsPerWeekLimit:
      effectivePlan === 'starter'
        ? base.promptsPerWeekLimit
        : Math.max(base.promptsPerWeekLimit, quotas.prompts),
    auditPagesLimit:
      effectivePlan === 'starter'
        ? base.auditPagesLimit
        : Math.max(base.auditPagesLimit, quotas.pages),
    llmsCount:
      effectivePlan === 'starter'
        ? base.llmsCount
        : Math.max(base.llmsCount, quotas.llms),
  };
}

export default function App() {
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<OnboardingMode>('register');
  const [selectedPlan, setSelectedPlan] = useState<string>('starter');
  const [sourceSection, setSourceSection] = useState<string>('hero');
  const [enterpriseModalOpen, setEnterpriseModalOpen] = useState(false);
  const [pendingCheckout, setPendingCheckout] = useState<PendingPaddleCheckout | null>(() =>
    readStoredPendingCheckout()
  );

  const [infoModalKey, setInfoModalKey] = useState<
    'docs' | 'privacy' | 'terms' | 'refund' | 'contact' | null
  >(null);

  const [demoTab, setDemoTab] = useState<DemoTabId>('visibility');
  const [videoPlaySignal, setVideoPlaySignal] = useState(0);

  // Cookie-backed console session (OWNER or ADMIN) & view mode switching
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('public');
  const [activeUser, setActiveUser] = useState<ManagedUser | null>(null);
  const [supabaseUser, setSupabaseUser] = useState<ManagedUser | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const lastWelcomeAtRef = useRef<number>(0);
  const lastSignInTelemetryAtRef = useRef<number>(0);
  const hasAutoRoutedOwnerRef = useRef(false);
  const hydrateFnRef = useRef<(() => Promise<ManagedUser | null>) | null>(null);
  const checkoutRefreshTimersRef = useRef<number[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-2), { id, ...toast }]);
    },
    []
  );

  const showWelcomeToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const now = Date.now();
      if (now - lastWelcomeAtRef.current < 4000) return;
      lastWelcomeAtRef.current = now;
      showToast(toast);
    },
    [showToast]
  );

  useEffect(() => {
    const cleanup = initWebVitalsMonitoring();
    return cleanup;
  }, []);

  useEffect(() => {
    void initPaddleBilling();
    setPaddleEventCallback((event) => {
      if (event.name === 'checkout.completed') {
        showToast({
          title: 'Payment confirmed!',
          message: 'Activating your upgraded AEOBeacon plan and refreshing workspace allowances.',
          variant: 'success',
        });

        const runRefresh = () => {
          void hydrateFnRef.current?.();
        };
        runRefresh();
        checkoutRefreshTimersRef.current.forEach((id) => window.clearTimeout(id));
        checkoutRefreshTimersRef.current = [
          window.setTimeout(runRefresh, 2000),
          window.setTimeout(runRefresh, 5000),
        ];
      }
    });

    return () => {
      setPaddleEventCallback(null);
      checkoutRefreshTimersRef.current.forEach((id) => window.clearTimeout(id));
      checkoutRefreshTimersRef.current = [];
    };
  }, [showToast]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    if (!client) return;

    fetchPublicSiteConfig()
      .then((cfg) => {
        if (cfg) setSiteConfig(cfg);
      })
      .catch(() => {
        // Non-blocking config load
      });

    const hydrate = async (): Promise<ManagedUser | null> => {
      try {
        const [{ data: userData }, profile, workspaces, subscription] = await Promise.all([
          client.auth.getUser(),
          fetchCurrentProfile(),
          fetchUserWorkspaces(),
          fetchCurrentSubscription(),
        ]);
        const ws = workspaces[0];
        let hydratedUser: ManagedUser | null = null;
        if (profile) {
          hydratedUser = mergeSubscriptionIntoUser(
            {
              id: ws?.id || profile.id,
              profileId: profile.id,
              name: profile.full_name || profile.email,
              email: profile.email,
              workEmail: ws?.work_email || profile.work_email || undefined,
              company: ws?.company || profile.company || profile.full_name || 'AEOBeacon',
              domain: ws?.domain || 'pending-setup.com',
              industry: ws?.industry || '',
              targetRegion: ws?.target_region || 'Global',
              competitors: Array.isArray(ws?.competitors) ? ws.competitors : [],
              enabledLlms: Array.isArray(ws?.enabled_llms)
                ? ws.enabled_llms
                : ['chatgpt', 'perplexity'],
              setupCompleted: Boolean(ws?.setup_completed),
              role: profile.role,
              isOwner: profile.is_owner,
              plan: ws?.plan || 'starter',
              status: ws?.status || profile.status,
              promptsPerWeekLimit: ws?.prompts_per_week_limit ?? 5,
              auditPagesLimit: ws?.audit_pages_limit ?? 15,
              llmsCount: ws?.llms_count ?? 2,
              createdAt: ws?.created_at || profile.created_at,
            },
            subscription
          );
          setSupabaseUser(hydratedUser);
        } else if (userData.user) {
          const authEmail = userData.user.email || '';
          const authName =
            (typeof userData.user.user_metadata?.full_name === 'string' &&
              userData.user.user_metadata.full_name.trim()) ||
            authEmail ||
            'Account Owner';
          hydratedUser = mergeSubscriptionIntoUser(
            {
              id: userData.user.id,
              profileId: userData.user.id,
              name: authName,
              email: authEmail,
              company: authName,
              domain: 'pending-setup.com',
              role: 'CUSTOMER',
              isOwner: false,
              plan: 'starter',
              status: 'active',
              promptsPerWeekLimit: 5,
              auditPagesLimit: 15,
              llmsCount: 2,
              createdAt: userData.user.created_at || new Date().toISOString(),
            },
            subscription
          );
          setSupabaseUser(hydratedUser);
        }

        if (profile && (profile.role === 'OWNER' || profile.is_owner) && profile.status === 'active') {
          setAdminUser({
            email: profile.email,
            name: profile.full_name || profile.email,
            role: 'OWNER',
            isOwner: true,
            mfaEnrolled: true,
            mfaVerified: true,
            reauthValid: true,
          });
          if (!hasAutoRoutedOwnerRef.current) {
            hasAutoRoutedOwnerRef.current = true;
            setViewMode('admin');
          }
        } else if (profile && profile.role === 'ADMIN' && profile.status === 'active') {
          setAdminUser({
            email: profile.email,
            name: profile.full_name || profile.email,
            role: 'ADMIN',
            isOwner: false,
            mfaEnrolled: true,
            mfaVerified: true,
            reauthValid: true,
          });
          if (!hasAutoRoutedOwnerRef.current) {
            hasAutoRoutedOwnerRef.current = true;
            setViewMode('admin');
          }
        } else {
          setAdminUser(null);
        }
        return hydratedUser;
      } catch {
        setAdminUser(null);
        return null;
      }
    };

    hydrateFnRef.current = hydrate;

    void consumeMagicLinkUrlSession()
      .catch(() => false)
      .then(() => hydrate())
      .catch(() => {});

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          hasAutoRoutedOwnerRef.current = false;
        }
        if (event === 'SIGNED_IN') {
          if (Date.now() - lastSignInTelemetryAtRef.current > 4000) {
            lastSignInTelemetryAtRef.current = Date.now();
            void linkSessionTelemetryToUser(getAnalyticsSessionId());
            const provider =
              typeof session.user.app_metadata?.provider === 'string'
                ? session.user.app_metadata.provider
                : 'email';
            trackEvent('user_signed_in', { section: 'auth', label: provider });
          }
        }
        if (
          event === 'SIGNED_IN' ||
          event === 'INITIAL_SESSION' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED'
        ) {
          void hydrate()
            .then((hydratedUser) => {
              if (event === 'SIGNED_IN' && Date.now() - lastWelcomeAtRef.current > 4000) {
                const displayName =
                  hydratedUser?.name ||
                  (typeof session.user.user_metadata?.full_name === 'string' &&
                    session.user.user_metadata.full_name.trim()) ||
                  session.user.email ||
                  'there';
                const createdMs = session.user.created_at
                  ? new Date(session.user.created_at).getTime()
                  : 0;
                const isNewUser = createdMs > 0 && Date.now() - createdMs < 90_000;
                showWelcomeToast({
                  title: isNewUser
                    ? `Welcome to AEOBeacon, ${displayName}!`
                    : `Welcome back, ${displayName}!`,
                  message:
                    hydratedUser?.role === 'OWNER'
                      ? 'Platform Owner account authenticated.'
                      : isNewUser
                      ? 'Your Starter ($0 Forever) workspace is ready.'
                      : 'You are signed in to your AEOBeacon workspace.',
                  variant: 'success',
                });
              }
            })
            .catch(() => {});
        }
      } else {
        setSupabaseUser(null);
        setAdminUser(null);
        setActiveUser(null);
        hasAutoRoutedOwnerRef.current = false;
        setViewMode('public');
      }
    });

    return () => {
      hydrateFnRef.current = null;
      subscription.unsubscribe();
    };
  }, [showWelcomeToast]);

  useEffect(() => {
    if (!supabaseUser || !pendingCheckout) return;
    const checkout = pendingCheckout;
    setPendingCheckout(null);
    persistPendingCheckout(null);

    const authUserId = supabaseUser.profileId || supabaseUser.id;
    void openPaddleCheckout({
      priceId: checkout.priceId,
      email: supabaseUser.email,
      userId: authUserId,
    }).catch((err) => {
      showToast({
        title: 'Checkout unavailable',
        message: err instanceof Error ? err.message : 'Unable to open Paddle Checkout.',
        variant: 'info',
      });
    });
  }, [supabaseUser, pendingCheckout, showToast]);

  // Desktop auto-hiding scrollbar: reveal on scroll, mouse movement, or right-edge hover
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;
    let hideTimer: number | undefined;

    const showScrollbar = (persistHover = false) => {
      if (window.innerWidth < 768) {
        root.classList.remove('scrollbar-visible');
        return;
      }
      root.classList.add('scrollbar-visible');
      if (hideTimer) window.clearTimeout(hideTimer);
      if (!persistHover) {
        hideTimer = window.setTimeout(() => {
          root.classList.remove('scrollbar-visible');
        }, 1100);
      }
    };

    const onScroll = () => showScrollbar(false);
    const onMouseMove = (e: MouseEvent) => {
      const nearRightEdge = window.innerWidth - e.clientX <= 32;
      showScrollbar(nearRightEdge);
    };
    const onMouseLeave = () => {
      if (hideTimer) window.clearTimeout(hideTimer);
      root.classList.remove('scrollbar-visible');
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);

    return () => {
      if (hideTimer) window.clearTimeout(hideTimer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      root.classList.remove('scrollbar-visible');
    };
  }, []);

  const openRegistration = (section: string, plan = 'starter') => {
    setOnboardingMode('register');
    setSelectedPlan(plan);
    setSourceSection(section);
    setOnboardingOpen(true);
  };

  const openSignIn = (section: string) => {
    setOnboardingMode('signin');
    setSourceSection(section);
    setOnboardingOpen(true);
  };

  const openFreeAudit = (section: string) => {
    setOnboardingMode('audit');
    setSourceSection(section);
    setOnboardingOpen(true);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSelectPricingPlan = (
    planId: PricingPlan['id'],
    billingCycle: BillingCycle
  ) => {
    if (planId === 'starter') {
      if (supabaseUser && supabaseUser.role !== 'OWNER') {
        setViewMode('user');
      } else {
        openRegistration('pricing', 'starter');
      }
      return;
    }

    if (planId === 'enterprise') {
      setEnterpriseModalOpen(true);
      return;
    }

    const priceId = resolvePaddlePriceId(planId, billingCycle);
    if (!priceId) return;

    const planName = planId === 'growth' ? 'Growth' : 'Scale & Agency';
    const label = `${planName} (${billingCycle === 'annual' ? 'Annual' : 'Monthly'})`;

    if (supabaseUser && supabaseUser.email) {
      const authUserId = supabaseUser.profileId || supabaseUser.id;
      void openPaddleCheckout({
        priceId,
        email: supabaseUser.email,
        userId: authUserId,
      }).catch((err) => {
        showToast({
          title: 'Checkout unavailable',
          message: err instanceof Error ? err.message : 'Unable to open Paddle Checkout.',
          variant: 'info',
        });
      });
      return;
    }

    const nextPending: PendingPaddleCheckout = {
      planId,
      billingCycle,
      priceId,
      label,
      createdAt: Date.now(),
    };
    setPendingCheckout(nextPending);
    persistPendingCheckout(nextPending);
    openRegistration('pricing', planId);
  };

  const handleWatchDemo = () => {
    scrollToSection('demo-video');
    setVideoPlaySignal((prev) => prev + 1);
  };

  const handleExploreDemo = (tab: DemoTabId = 'visibility') => {
    setDemoTab(tab);
    scrollToSection('interactive-demo');
  };

  const handleAdminAuthenticated = useCallback(
    (user: AdminSessionUser) => {
      setAdminUser(user);
      setAdminAuthOpen(false);
      setViewMode('admin');
      showWelcomeToast({
        title: `Welcome back, ${user.name}!`,
        message: `${user.isOwner ? 'Owner' : 'Admin'} console session unlocked.`,
        variant: 'success',
      });
    },
    [showWelcomeToast]
  );

  const handleSwitchToUserView = async () => {
    if (!adminUser) return;
    try {
      const targetWsId = activeUser?.id;
      const res = await callAdminConsole<{ user?: ManagedUser }>(
        'impersonate-preview',
        targetWsId ? { userId: targetWsId } : {}
      );
      if (res.status === 401) {
        handleLockSession();
        return;
      }
      if (res.data?.user) {
        setActiveUser(res.data.user);
        setViewMode('user');
        return;
      }
    } catch {
      // Fall back to cached activeUser when already selected
    }
    if (activeUser) {
      setViewMode('user');
    }
  };

  const handleLockSession = useCallback(() => {
    setAdminUser(null);
    setActiveUser(null);
    setSupabaseUser(null);
    hasAutoRoutedOwnerRef.current = false;
    setViewMode('public');
    void revokeAndSignOutAdmin();
  }, []);

  const handleAdminSessionUpdated = useCallback((nextUser: AdminSessionUser) => {
    setAdminUser((prev) => {
      if (
        prev &&
        prev.email === nextUser.email &&
        prev.name === nextUser.name &&
        prev.role === nextUser.role &&
        prev.isOwner === nextUser.isOwner &&
        prev.mfaVerified === nextUser.mfaVerified
      ) {
        return prev;
      }
      return nextUser;
    });
  }, []);

  const handleConfigUpdated = useCallback((next: SiteConfig) => {
    setSiteConfig(next);
  }, []);

  const handleEnterUserDashboardFromAdmin = useCallback((user: ManagedUser) => {
    setActiveUser(user);
    setViewMode('user');
  }, []);

  const handleViewPublicSite = useCallback(() => {
    setViewMode('public');
  }, []);

  const ownerSwitcherBar = adminUser ? (
    <div className="sticky top-0 z-50 bg-[#040813] border-b border-blue-500/40 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-1.5 text-teal-300 font-medium min-w-0">
        <ShieldCheck className="w-4 h-4 shrink-0" />
        <span className="whitespace-nowrap">
          {adminUser.isOwner ? 'Owner Mode' : 'Admin Mode'}
        </span>
        <span className="hidden md:inline font-mono text-slate-400 truncate">
          ({adminUser.email})
        </span>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => setViewMode('admin')}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'admin'
              ? 'bg-blue-600 text-white'
              : 'bg-[#0B1224] text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{adminUser.isOwner ? 'Owner' : 'Admin'}</span>
        </button>

        <button
          type="button"
          onClick={handleSwitchToUserView}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'user'
              ? 'bg-blue-600 text-white'
              : 'bg-[#0B1224] text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>
            User{activeUser ? ` (${activeUser.company})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('public')}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'public'
              ? 'bg-blue-600 text-white'
              : 'bg-[#0B1224] text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Site</span>
        </button>

        <button
          type="button"
          onClick={handleLockSession}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md font-medium text-red-300 hover:bg-red-950/50 border border-slate-800 cursor-pointer whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </div>
  ) : null;

  if (adminUser && viewMode === 'admin') {
    return (
      <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
        <ToastViewport toasts={toasts} onDismiss={dismissToast} />
        {ownerSwitcherBar}
        <AdminDashboard
          sessionUser={adminUser}
          onEnterUserDashboard={handleEnterUserDashboardFromAdmin}
          onViewPublicSite={handleViewPublicSite}
          onLockSession={handleLockSession}
          onConfigUpdated={handleConfigUpdated}
          onSessionUpdated={handleAdminSessionUpdated}
        />
      </div>
    );
  }

  const handleUserSignOut = async () => {
    await signOutSupabase();
    setSupabaseUser(null);
    setAdminUser(null);
    hasAutoRoutedOwnerRef.current = false;
    setViewMode('public');
  };

  if (adminUser && viewMode === 'user' && activeUser) {
    return (
      <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
        <ToastViewport toasts={toasts} onDismiss={dismissToast} />
        {ownerSwitcherBar}
        <UserDashboard
          user={activeUser}
          isAdminImpersonation
          onBackToAdmin={() => setViewMode('admin')}
          onViewPublicSite={() => setViewMode('public')}
          onUpdateWorkspace={(nextUser) => setActiveUser(nextUser)}
        />
      </div>
    );
  }

  if (!adminUser && supabaseUser && viewMode === 'user' && supabaseUser.role !== 'OWNER') {
    return (
      <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
        <ToastViewport toasts={toasts} onDismiss={dismissToast} />
        <UserDashboard
          user={supabaseUser}
          isAdminImpersonation={false}
          onBackToAdmin={() => setAdminAuthOpen(true)}
          onViewPublicSite={() => setViewMode('public')}
          onSignOutUser={handleUserSignOut}
          onUpdateWorkspace={(nextUser) => setSupabaseUser(nextUser)}
          onUpgradePlan={() => {
            setViewMode('public');
            window.setTimeout(() => scrollToSection('pricing'), 80);
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      <CursorFollower />
      {ownerSwitcherBar}

      {!adminUser && supabaseUser && (
        <div className="bg-[#0B1224] border-b border-teal-500/40 px-4 py-2 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-300 truncate">
            Signed in as <strong className="text-white">{supabaseUser.email}</strong> (
            {supabaseUser.role === 'OWNER' ? 'Platform Owner' : supabaseUser.domain})
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {supabaseUser.role === 'OWNER' || supabaseUser.role === 'ADMIN' ? (
              <button
                type="button"
                onClick={() => {
                  setAdminUser({
                    email: supabaseUser.email,
                    name: supabaseUser.name,
                    role: supabaseUser.role === 'OWNER' ? 'OWNER' : 'ADMIN',
                    isOwner: supabaseUser.isOwner || supabaseUser.role === 'OWNER',
                    mfaEnrolled: true,
                    mfaVerified: true,
                    reauthValid: true,
                  });
                  setViewMode('admin');
                }}
                className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
              >
                Open Admin Console
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setViewMode('user')}
                className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
              >
                Open My Workspace
              </button>
            )}
            <button
              type="button"
              onClick={handleUserSignOut}
              className="px-2.5 py-1 rounded border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}

      {siteConfig?.announcementEnabled && siteConfig.announcementText && (
        <div className="bg-blue-600 text-white text-center text-xs font-medium px-4 py-2">
          {siteConfig.announcementText}
        </div>
      )}

      <Navbar
        onStartFree={(sec) => openRegistration(sec)}
        onLogIn={(sec) => openSignIn(sec)}
      />

      <main className="flex-1">
        <HeroSection
          onStartFree={(sec) => openRegistration(sec)}
          onWatchDemo={handleWatchDemo}
          onExploreDemo={() => handleExploreDemo('visibility')}
        />

        <TrustedBySection />

        <ProblemSection />

        <WorkflowSection />

        <Suspense fallback={<SectionFallback />}>
          <CapabilitiesSuite
            onStartFree={(sec) => openRegistration(sec)}
            onRunAudit={(sec) => openFreeAudit(sec)}
            onJumpToDemo={(tab) => handleExploreDemo(tab)}
          />

          <MultiDevicePreviewSection
            onStartFree={(sec) => openRegistration(sec)}
            onExploreDemo={() => handleExploreDemo('visibility')}
          />

          <UseCasesSection onStartFree={(sec) => openRegistration(sec)} />

          <InteractiveDemoSection
            externalTab={demoTab}
            onStartFree={(sec) => openRegistration(sec)}
          />

          <VideoDemoSection
            autoPlaySignal={videoPlaySignal}
            onStartFree={(sec) => openRegistration(sec)}
          />

          <ReviewsSection />

          <PricingSection
            siteConfig={siteConfig}
            currentPlan={supabaseUser?.plan ?? null}
            onSelectPlan={handleSelectPricingPlan}
          />

          <FaqSection />

          <ConversionAndFooter
            onStartFree={(sec) => openRegistration(sec)}
            onExplorePlatform={() => scrollToSection('platform')}
            onOpenInfoModal={(key) => setInfoModalKey(key)}
            onOpenAdminLogin={() => {
              if (adminUser) {
                setViewMode('admin');
              } else {
                setAdminAuthOpen(true);
              }
            }}
          />
        </Suspense>
      </main>

      <OnboardingModal
        isOpen={onboardingOpen}
        initialMode={onboardingMode}
        selectedPlan={selectedPlan}
        pendingCheckoutLabel={pendingCheckout?.label ?? null}
        sourceSection={sourceSection}
        onClose={() => setOnboardingOpen(false)}
        onSupabaseAuthenticated={(user) => {
          setSupabaseUser(user);
          if (user.role === 'OWNER' || user.isOwner || user.role === 'ADMIN') {
            setAdminUser({
              email: user.email,
              name: user.name,
              role: user.role === 'OWNER' || user.isOwner ? 'OWNER' : 'ADMIN',
              isOwner: Boolean(user.isOwner) || user.role === 'OWNER',
              mfaEnrolled: true,
              mfaVerified: true,
              reauthValid: true,
            });
            hasAutoRoutedOwnerRef.current = true;
            setViewMode('admin');
          } else if (!pendingCheckout) {
            setViewMode((prev) => (prev === 'public' ? 'user' : prev));
          }
        }}
        onNotify={showWelcomeToast}
      />

      <EnterpriseSalesModal
        isOpen={enterpriseModalOpen}
        defaultEmail={supabaseUser?.email ?? ''}
        defaultName={supabaseUser?.name ?? ''}
        defaultDomain={supabaseUser?.domain ?? ''}
        onClose={() => setEnterpriseModalOpen(false)}
        onSubmitted={() => {
          showToast({
            title: 'Enterprise inquiry submitted',
            message: 'Our solutions team will follow up shortly.',
            variant: 'success',
          });
        }}
      />

      <InfoModal modalKey={infoModalKey} onClose={() => setInfoModalKey(null)} />

      <AdminAuthModal
        isOpen={adminAuthOpen}
        onClose={() => setAdminAuthOpen(false)}
        onAuthenticated={handleAdminAuthenticated}
      />
    </div>
  );
}
