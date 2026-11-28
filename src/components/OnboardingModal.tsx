import { useState, useEffect } from 'react';
import { X, CheckCircle2, ArrowRight, Globe, Loader2, LogIn } from 'lucide-react';
import { trackEvent } from '../lib/analytics';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import {
  fetchCurrentProfile,
  fetchUserWorkspaces,
  runPublicFreeAuditPreview,
  sendPasswordResetEmail,
  signInWithGoogleSupabase,
  signInWithSupabase,
  signUpWithSupabase,
  submitPublicLead,
} from '../lib/supabaseApi';
import type { FreeAuditResult, ManagedUser } from '../types/admin';
import { TrustIndicators } from './TrustIndicators';

export type OnboardingMode = 'register' | 'audit' | 'signin';

interface OnboardingModalProps {
  isOpen: boolean;
  initialMode: OnboardingMode;
  selectedPlan?: string;
  pendingCheckoutLabel?: string | null;
  sourceSection: string;
  onClose: () => void;
  onSupabaseAuthenticated?: (user: ManagedUser) => void;
  onNotify?: (toast: { title: string; message?: string; variant?: 'success' | 'info' }) => void;
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function isValidDomainOrUrl(raw: string): boolean {
  try {
    const url = new URL(normalizeUrl(raw));
    return url.hostname.includes('.') && url.hostname.length >= 4;
  } catch {
    return false;
  }
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.3l3.2 2.3C7.7 7.5 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.3z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.5-1.9.9-3.4.9-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.1 4.8 5.4 8.8 5.4z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.2-1 2.2-2.1 2.9l2.9 2.4c1.7-1.6 2.8-4 2.8-7.6z"
      />
    </svg>
  );
}

export function OnboardingModal({
  isOpen,
  initialMode,
  selectedPlan = 'starter',
  pendingCheckoutLabel = null,
  sourceSection,
  onClose,
  onSupabaseAuthenticated,
  onNotify,
}: OnboardingModalProps) {
  const supabaseReady = isSupabaseConfigured();

  const [mode, setMode] = useState<OnboardingMode>(initialMode);
  const [domainInput, setDomainInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [fullName, setFullName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoNotice, setInfoNotice] = useState('');

  // Live Free Audit State
  const [auditRunning, setAuditRunning] = useState(false);
  const [auditResult, setAuditResult] = useState<FreeAuditResult | null>(null);

  // Registration / Sign-in State
  const [registerSubmitting, setRegisterSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [registerSuccess, setRegisterSuccess] = useState(false);
  const [emailConfirmationPending, setEmailConfirmationPending] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setErrorMsg('');
    setInfoNotice('');
    setPasswordInput('');
    setAuditRunning(false);
    setAuditResult(null);
    setRegisterSubmitting(false);
    setGoogleSubmitting(false);
    setRegisterSuccess(false);
    setEmailConfirmationPending(false);
    if (initialMode === 'register') {
      trackEvent('registration_start', { section: sourceSection, label: 'starter' });
    }
  }, [isOpen, initialMode, selectedPlan, sourceSection]);

  if (!isOpen) return null;

  const hydrateAndOpenSupabaseWorkspace = async (): Promise<ManagedUser | null> => {
    const [profile, workspaces] = await Promise.all([
      fetchCurrentProfile(),
      fetchUserWorkspaces(),
    ]);
    const ws = workspaces[0];
    if (profile && ws) {
      const userObj: ManagedUser = {
        id: ws.id,
        profileId: profile.id,
        name: profile.full_name || profile.email,
        email: profile.email,
        workEmail: profile.work_email || undefined,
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
      };
      onSupabaseAuthenticated?.(userObj);
      onClose();
      return userObj;
    }
    return null;
  };

  const handleGoogleAuth = async (intent: 'register' | 'signin') => {
    setErrorMsg('');
    setInfoNotice('');
    trackEvent('section_conversion', {
      section: sourceSection,
      label: `google_${intent}`,
    });

    if (!supabaseReady) {
      setInfoNotice(
        'Google sign-in activates automatically once VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY are configured and Google OAuth is enabled in Supabase.'
      );
      return;
    }

    setGoogleSubmitting(true);
    try {
      await signInWithGoogleSupabase(window.location.origin);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to start Google sign-in right now.'
      );
      setGoogleSubmitting(false);
    }
  };

  const handleRunAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!isValidDomainOrUrl(domainInput)) {
      setErrorMsg('Please enter a valid website domain (for example, acme.com).');
      return;
    }

    const hostname = new URL(normalizeUrl(domainInput)).hostname;
    setAuditRunning(true);
    setAuditResult(null);
    trackEvent('free_audit_start', {
      section: sourceSection,
      label: 'free_audit_preview',
    });

    try {
      const result = await runPublicFreeAuditPreview(hostname, sourceSection);
      setAuditResult(result);
      trackEvent('free_audit_complete', {
        section: sourceSection,
        label: 'free_audit_preview_complete',
      });
    } catch {
      setErrorMsg('Unable to complete the website inspection right now. Please try again.');
    } finally {
      setAuditRunning(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoNotice('');

    const cleanName = fullName.trim();
    const cleanEmail = emailInput.trim().toLowerCase();

    if (!cleanName) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (passwordInput.length < 8) {
      setErrorMsg('Please choose a password with at least 8 characters.');
      return;
    }

    const emailHost = cleanEmail.split('@')[1] || 'pending-setup.com';
    const assignedPlan = 'starter';
    setRegisterSubmitting(true);
    submitPublicLead({
      type: 'register',
      name: cleanName,
      email: cleanEmail,
      domain: emailHost,
      plan: assignedPlan,
      sourceSection,
    }).catch(() => {
      // Non-blocking lead persistence
    });

    if (supabaseReady) {
      try {
        const res = await signUpWithSupabase({
          email: cleanEmail,
          password: passwordInput,
          fullName: cleanName,
          company: cleanName,
        });
        trackEvent('registration_complete', {
          section: sourceSection,
          label: assignedPlan,
        });
        if (res.session) {
          const openedUser = await hydrateAndOpenSupabaseWorkspace();
          if (openedUser) {
            onNotify?.({
              title: `Welcome to AEOBeacon, ${cleanName}!`,
              message: 'Your Starter ($0 Forever) workspace is ready.',
              variant: 'success',
            });
            return;
          }
        }
        setEmailConfirmationPending(true);
        setRegisterSuccess(true);
        onNotify?.({
          title: `Welcome to AEOBeacon, ${cleanName}!`,
          message: `Check ${cleanEmail} to confirm your account and open your workspace.`,
          variant: 'success',
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to create your account right now.'
        );
      } finally {
        setRegisterSubmitting(false);
      }
      return;
    }

    window.setTimeout(() => {
      setRegisterSubmitting(false);
      setRegisterSuccess(true);
      onNotify?.({
        title: `Welcome to AEOBeacon, ${cleanName}!`,
        message: 'Your Starter ($0 Forever) workspace request has been recorded.',
        variant: 'success',
      });
      trackEvent('registration_complete', {
        section: sourceSection,
        label: assignedPlan,
      });
    }, 700);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoNotice('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim()) || !passwordInput) {
      setErrorMsg('Enter your account email and password.');
      return;
    }
    if (!supabaseReady) {
      setInfoNotice(
        'Customer login activates once Supabase Auth credentials are configured in your environment variables.'
      );
      return;
    }
    setRegisterSubmitting(true);
    try {
      await signInWithSupabase(emailInput.trim(), passwordInput);
      const openedUser = await hydrateAndOpenSupabaseWorkspace();
      if (!openedUser) {
        setErrorMsg('Signed in, but no active workspace was found for this account.');
      } else {
        onNotify?.({
          title: `Welcome back, ${openedUser.name}!`,
          message: 'You are now signed in to your AEOBeacon workspace.',
          variant: 'success',
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setRegisterSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setErrorMsg('');
    setInfoNotice('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim())) {
      setErrorMsg('Enter your email above first, then click Forgot password.');
      return;
    }
    if (!supabaseReady) {
      setInfoNotice('Password recovery emails activate once Supabase Auth is configured.');
      return;
    }
    try {
      await sendPasswordResetEmail(emailInput.trim());
      setInfoNotice('Password reset link sent to your email.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[#0B1224] text-slate-100 border border-slate-800 rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 flex items-center justify-between gap-2 bg-[#0E1730]">
          <div className="flex items-center gap-1.5 sm:gap-2 p-1 bg-[#060B19] border border-slate-800 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
                setInfoNotice('');
                trackEvent('registration_start', { section: 'modal_tab', label: 'starter' });
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Start Free Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('audit');
                setErrorMsg('');
                setInfoNotice('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'audit' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Free Website Audit
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
                setInfoNotice('');
              }}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'signin' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="w-3 h-3" />
              <span>Log in</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {pendingCheckoutLabel && (mode === 'register' || mode === 'signin') && (
            <div className="mb-4 rounded-lg bg-blue-950/60 border border-blue-500/40 px-3.5 py-2.5 text-xs text-blue-100">
              Sign in or create an account to continue directly to checkout for{' '}
              <strong className="text-white">{pendingCheckoutLabel}</strong>.
            </div>
          )}
          {mode === 'audit' ? (
            <div className="space-y-5">
              <div>
                <h2 id="onboarding-modal-title" className="font-display text-xl font-bold text-white">
                  Run a Free Website AEO Audit
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Enter any public website domain to run the same live HTTPS checks used inside your
                  AEOBeacon workspace (/robots.txt AI crawlers, JSON-LD schema, canonicals &amp; sitemap).
                </p>
              </div>

              <form onSubmit={(e) => void handleRunAudit(e)} className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Globe className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      placeholder="yourcompany.com"
                      aria-label="Website domain"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={auditRunning}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {auditRunning ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Inspecting HTTPS...</span>
                      </>
                    ) : (
                      <span>Run Free Audit</span>
                    )}
                  </button>
                </div>
                {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
              </form>

              {auditResult && (
                <div className="bg-[#060B19] border border-slate-800 rounded-xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-teal-400">
                      Live Audit Report for {auditResult.domain}
                    </span>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      Readiness: {auditResult.readinessScore}/100
                    </span>
                  </div>
                  <TrustIndicators
                    variant="dark"
                    compact
                    technicalStatus={`${
                      auditResult.findings.filter((f) => f.severity !== 'Pass').length
                    } Item(s) Flagged`}
                    citationStatus={auditResult.reachable ? 'HTTPS Reachable' : 'Check Needed'}
                    reachStatus="Workspace Ready"
                  />
                  <div className="space-y-2.5 text-xs text-slate-300">
                    {auditResult.findings.map((finding, idx) => (
                      <div
                        key={`${finding.category}-${idx}`}
                        className="p-3 rounded-lg bg-[#0B1224] border border-slate-800/80 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-400">{finding.category}</span>
                          <span
                            className={`font-semibold ${
                              finding.severity === 'High'
                                ? 'text-red-400'
                                : finding.severity === 'Medium'
                                ? 'text-amber-300'
                                : 'text-teal-400'
                            }`}
                          >
                            {finding.severity === 'Pass'
                              ? 'Verified Pass'
                              : `${finding.severity} Priority`}
                          </span>
                        </div>
                        <div className="font-medium text-white">{finding.title}</div>
                        <p className="text-[11px] text-teal-300">{finding.remediation}</p>
                      </div>
                    ))}
                  </div>

                  {/* Value Breakdown encouraging conversion */}
                  <div className="bg-[#0B1224] border border-blue-500/30 rounded-lg p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-white">
                      Save this audit &amp; run AI visibility scans for {auditResult.domain}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Create a free Starter ($0) workspace or upgrade to Growth ($38/mo annual) to
                      save audit tasks, configure competitors &amp; buyer prompts, and scan visibility
                      across up to 8 LLMs.
                    </p>
                    <div className="pt-1 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('register');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        <span>Start Free Account</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : mode === 'signin' ? (
            <div className="space-y-5">
              <div>
                <h2 id="onboarding-modal-title" className="font-display text-xl font-bold text-white">
                  Log in to your AEOBeacon Workspace
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Access your tracked domains, audit findings, and optimization checklists.
                </p>
              </div>

              {/* Continue with Google Button */}
              <button
                type="button"
                disabled={googleSubmitting}
                onClick={() => handleGoogleAuth('signin')}
                className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold text-slate-900 bg-white hover:bg-slate-100 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {googleSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                ) : (
                  <GoogleIcon />
                )}
                <span>Continue with Google</span>
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-slate-800" />
                <span className="px-3 text-[11px] text-slate-500 uppercase tracking-wider">
                  or log in with email
                </span>
                <div className="flex-grow border-t border-slate-800" />
              </div>

              <form onSubmit={handleSignIn} className="space-y-3.5">
                <div className="space-y-1">
                  <label htmlFor="signin-email" className="text-xs font-medium text-slate-300">
                    Email
                  </label>
                  <input
                    id="signin-email"
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="signin-password" className="text-xs font-medium text-slate-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      className="text-[11px] text-teal-400 hover:text-teal-300 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    id="signin-password"
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
                {infoNotice && <p className="text-xs text-teal-300">{infoNotice}</p>}

                <button
                  type="submit"
                  disabled={registerSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {registerSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <span>Open Workspace</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <p className="text-center text-xs text-slate-400">
                New to AEOBeacon?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg('');
                    setInfoNotice('');
                  }}
                  className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
                >
                  Create a free account
                </button>
              </p>
            </div>
          ) : registerSuccess ? (
            <div className="py-6 text-center space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-teal-500/15 text-teal-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 id="onboarding-modal-title" className="font-display text-2xl font-bold text-white">
                {emailConfirmationPending ? 'Confirm Your Email to Sign In' : 'Starter Workspace Ready'}
              </h2>
              <p className="text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                {emailConfirmationPending ? (
                  <>
                    We sent a verification link to{' '}
                    <span className="text-white font-semibold">{emailInput.trim()}</span>. Once
                    confirmed, your <span className="text-teal-300 font-semibold">Starter ($0 Forever)</span>{' '}
                    workspace will open—you can add your website domain anytime inside your dashboard.
                  </>
                ) : (
                  <>
                    Thank you, <span className="font-semibold text-white">{fullName.trim()}</span>. Your{' '}
                    <span className="font-semibold text-teal-300">Starter ($0 Forever)</span> workspace is ready.
                    Look for confirmation details at <span className="text-white">{emailInput.trim()}</span>.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
              >
                Return to Page
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 id="onboarding-modal-title" className="font-display text-xl font-bold text-white">
                  Start Free with AEOBeacon
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Launch on Starter ($0 Forever) in seconds—add your website domain later inside your dashboard.
                </p>
              </div>

              {/* Continue with Google Sign-Up */}
              <button
                type="button"
                disabled={googleSubmitting}
                onClick={() => handleGoogleAuth('register')}
                className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold text-slate-900 bg-white hover:bg-slate-100 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {googleSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                ) : (
                  <GoogleIcon />
                )}
                <span>Sign up with Google</span>
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-slate-800" />
                <span className="px-3 text-[11px] text-slate-500 uppercase tracking-wider">
                  or sign up with email
                </span>
                <div className="flex-grow border-t border-slate-800" />
              </div>

              <form onSubmit={handleRegister} className="space-y-3.5">
                <div className="space-y-1">
                  <label htmlFor="reg-name" className="text-xs font-medium text-slate-300">
                    Full name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="reg-email" className="text-xs font-medium text-slate-300">
                    Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="reg-password" className="text-xs font-medium text-slate-300">
                    Password (min 8 characters)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={8}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
                {infoNotice && <p className="text-xs text-teal-300">{infoNotice}</p>}

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={registerSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {registerSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Creating Starter workspace...</span>
                      </>
                    ) : (
                      <>
                        <span>Create Free Workspace</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>

              <p className="text-center text-xs text-slate-400">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg('');
                    setInfoNotice('');
                  }}
                  className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
                >
                  Log in
                </button>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
