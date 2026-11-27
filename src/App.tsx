import { lazy, Suspense, useEffect, useState } from 'react';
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
import { initWebVitalsMonitoring } from './lib/analytics';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabaseClient';
import {
  callAdminConsole,
  fetchCurrentProfile,
  fetchPublicSiteConfig,
  fetchUserWorkspaces,
  revokeAndSignOutAdmin,
  signOutSupabase,
  verifyAdminConsoleSession,
} from './lib/supabaseApi';
import type { AdminSessionUser, ManagedUser, SiteConfig } from './types/admin';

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

export default function App() {
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<OnboardingMode>('register');
  const [selectedPlan, setSelectedPlan] = useState<string>('starter');
  const [sourceSection, setSourceSection] = useState<string>('hero');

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

  useEffect(() => {
    const cleanup = initWebVitalsMonitoring();
    return cleanup;
  }, []);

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

    const hydrate = async () => {
      const [profile, workspaces] = await Promise.all([
        fetchCurrentProfile(),
        fetchUserWorkspaces(),
      ]);
      const ws = workspaces[0];
      if (profile && ws) {
        setSupabaseUser({
          id: ws.id,
          name: profile.full_name || profile.email,
          email: profile.email,
          company: ws.company,
          domain: ws.domain,
          role: profile.role,
          isOwner: profile.is_owner,
          plan: ws.plan,
          status: ws.status,
          promptsPerWeekLimit: ws.prompts_per_week_limit,
          auditPagesLimit: ws.audit_pages_limit,
          llmsCount: ws.llms_count,
          createdAt: ws.created_at,
        });
      }

      if (profile && (profile.role === 'OWNER' || profile.role === 'ADMIN')) {
        const check = await verifyAdminConsoleSession();
        if (check.user) {
          setAdminUser(check.user);
        } else {
          setAdminUser(null);
        }
      } else {
        setAdminUser(null);
      }
    };

    void hydrate();
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        void hydrate();
      } else {
        setSupabaseUser(null);
        setAdminUser(null);
        setActiveUser(null);
        setViewMode('public');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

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

  const handleWatchDemo = () => {
    scrollToSection('demo-video');
    setVideoPlaySignal((prev) => prev + 1);
  };

  const handleExploreDemo = (tab: DemoTabId = 'visibility') => {
    setDemoTab(tab);
    scrollToSection('interactive-demo');
  };

  const handleAdminAuthenticated = (user: AdminSessionUser) => {
    setAdminUser(user);
    setAdminAuthOpen(false);
    setViewMode('admin');
  };

  const handleSwitchToUserView = async () => {
    if (!adminUser) return;
    if (activeUser) {
      setViewMode('user');
      return;
    }
    try {
      const res = await callAdminConsole<{ user?: ManagedUser }>('impersonate-preview', {});
      if (res.status === 401 || res.code === 'MFA_REQUIRED' || res.code === 'MFA_ENROLLMENT_REQUIRED') {
        handleLockSession();
        return;
      }
      if (res.data?.user) {
        setActiveUser(res.data.user);
        setViewMode('user');
      }
    } catch {
      // Ignore network hiccup
    }
  };

  const handleLockSession = () => {
    setAdminUser(null);
    setActiveUser(null);
    setSupabaseUser(null);
    setViewMode('public');
    void revokeAndSignOutAdmin();
  };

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
          <span className="hidden sm:inline">Lock</span>
        </button>
      </div>
    </div>
  ) : null;

  if (adminUser && viewMode === 'admin') {
    return (
      <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
        {ownerSwitcherBar}
        <AdminDashboard
          sessionUser={adminUser}
          onEnterUserDashboard={(user) => {
            setActiveUser(user);
            setViewMode('user');
          }}
          onViewPublicSite={() => setViewMode('public')}
          onLockSession={handleLockSession}
          onConfigUpdated={(next) => setSiteConfig(next)}
          onSessionUpdated={(nextUser) => setAdminUser(nextUser)}
        />
      </div>
    );
  }

  const handleUserSignOut = async () => {
    await signOutSupabase();
    setSupabaseUser(null);
    setViewMode('public');
  };

  if (adminUser && viewMode === 'user' && activeUser) {
    return (
      <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
        {ownerSwitcherBar}
        <UserDashboard
          user={activeUser}
          isAdminImpersonation
          onBackToAdmin={() => setViewMode('admin')}
          onViewPublicSite={() => setViewMode('public')}
        />
      </div>
    );
  }

  if (!adminUser && supabaseUser && viewMode === 'user') {
    return (
      <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
        <UserDashboard
          user={supabaseUser}
          isAdminImpersonation={false}
          onBackToAdmin={() => setAdminAuthOpen(true)}
          onViewPublicSite={() => setViewMode('public')}
          onSignOutUser={handleUserSignOut}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#060B19] text-slate-100">
      <CursorFollower />
      {ownerSwitcherBar}

      {!adminUser && supabaseUser && (
        <div className="bg-[#0B1224] border-b border-teal-500/40 px-4 py-2 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-300 truncate">
            Signed in as <strong className="text-white">{supabaseUser.email}</strong> ({supabaseUser.domain})
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('user')}
              className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
            >
              Open My Workspace
            </button>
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
            onSelectPlan={(planId) => openRegistration('pricing', planId)}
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
        sourceSection={sourceSection}
        onClose={() => setOnboardingOpen(false)}
        onSupabaseAuthenticated={(user) => {
          setSupabaseUser(user);
          setViewMode('user');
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
