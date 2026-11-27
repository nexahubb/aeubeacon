import { useEffect, useRef, useState } from 'react';
import {
  X,
  Lock,
  ShieldCheck,
  Loader2,
  AlertCircle,
  Smartphone,
  QrCode,
} from 'lucide-react';
import type { AdminSessionUser } from '../types/admin';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import {
  enrollOwnerTotpMfa,
  getMfaAssuranceInfo,
  signInWithSupabase,
  verifyAdminConsoleSession,
  verifyOwnerTotpChallenge,
} from '../lib/supabaseApi';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: AdminSessionUser) => void;
}

type AuthStep = 'credentials' | 'mfa-verify' | 'mfa-enroll';

export function AdminAuthModal({
  isOpen,
  onClose,
  onAuthenticated,
}: AdminAuthModalProps) {
  const supabaseReady = isSupabaseConfigured();

  const [step, setStep] = useState<AuthStep>('credentials');
  const [checkingExisting, setCheckingExisting] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');

  // Mandatory MFA state
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [enrollQrSvg, setEnrollQrSvg] = useState<string | null>(null);
  const [enrollSecret, setEnrollSecret] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const onAuthenticatedRef = useRef(onAuthenticated);
  onAuthenticatedRef.current = onAuthenticated;

  // Probe if current Supabase session already qualifies or needs MFA elevation/enrollment
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setErrorMsg('');
    setPassword('');
    setMfaCode('');
    setPendingFactorId(null);
    setEnrollQrSvg(null);
    setEnrollSecret(null);
    setStep('credentials');

    if (!supabaseReady) return;

    const client = getSupabaseClient();
    if (!client) return;

    setCheckingExisting(true);
    client.auth
      .getSession()
      .then(async ({ data }) => {
        if (cancelled || !data.session) return;
        const check = await verifyAdminConsoleSession();
        if (cancelled) return;
        if (check.user) {
          onAuthenticatedRef.current(check.user);
          return;
        }
        if (check.code === 'MFA_ENROLLMENT_REQUIRED') {
          const enrolled = await enrollOwnerTotpMfa();
          if (cancelled) return;
          setPendingFactorId(enrolled.id);
          setEnrollQrSvg(enrolled.totp?.qr_code ?? null);
          setEnrollSecret(enrolled.totp?.secret ?? null);
          setStep('mfa-enroll');
        } else if (check.code === 'MFA_REQUIRED') {
          const mfa = await getMfaAssuranceInfo();
          if (cancelled) return;
          if (mfa.verifiedTotpFactorId) {
            setPendingFactorId(mfa.verifiedTotpFactorId);
            setStep('mfa-verify');
          }
        }
      })
      .catch(() => {
        // Stay on credentials screen
      })
      .finally(() => {
        if (!cancelled) setCheckingExisting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, supabaseReady]);

  if (!isOpen) return null;

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!supabaseReady) {
      setErrorMsg(
        'Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to authenticate with Supabase.'
      );
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || !password) {
      setErrorMsg('Enter your authorized OWNER or ADMIN email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const authData = await signInWithSupabase(normalizedEmail, password);
      if (!authData.session?.access_token) {
        throw new Error('Authentication completed without an active session.');
      }

      const check = await verifyAdminConsoleSession();
      if (check.user) {
        onAuthenticated(check.user);
        return;
      }

      if (check.code === 'MFA_ENROLLMENT_REQUIRED') {
        const enrolled = await enrollOwnerTotpMfa();
        setPendingFactorId(enrolled.id);
        setEnrollQrSvg(enrolled.totp?.qr_code ?? null);
        setEnrollSecret(enrolled.totp?.secret ?? null);
        setStep('mfa-enroll');
        return;
      }

      if (check.code === 'MFA_REQUIRED') {
        const mfa = await getMfaAssuranceInfo();
        if (!mfa.verifiedTotpFactorId) {
          throw new Error('Verified TOTP MFA factor is required but none was found.');
        }
        setPendingFactorId(mfa.verifiedTotpFactorId);
        setStep('mfa-verify');
        return;
      }

      throw new Error(check.error || 'Access denied: account lacks OWNER or ADMIN privileges.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!pendingFactorId || !/^\d{6}$/.test(mfaCode.trim())) {
      setErrorMsg('Enter the 6-digit code from your authenticator app.');
      return;
    }

    setSubmitting(true);
    try {
      await verifyOwnerTotpChallenge(pendingFactorId, mfaCode.trim());
      const check = await verifyAdminConsoleSession();
      if (!check.user) {
        throw new Error(check.error || 'MFA elevation was not accepted.');
      }
      onAuthenticated(check.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid authenticator verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto bg-[#0B1224] text-slate-100 border border-slate-800 rounded-2xl shadow-2xl">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800 bg-[#0E1730] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="admin-auth-title" className="font-display text-sm font-bold text-white truncate">
                Owner &amp; Admin Governance Sign-In
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Supabase Auth · Mandatory OWNER AAL2 MFA
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close console authentication"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {checkingExisting ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
              <span>Verifying Supabase session &amp; MFA assurance...</span>
            </div>
          ) : step === 'mfa-enroll' ? (
            <form onSubmit={handleTotpSubmit} className="space-y-4">
              <div className="rounded-lg bg-amber-950/40 border border-amber-700/50 p-3 text-xs text-amber-200 leading-relaxed flex items-start gap-2">
                <QrCode className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span>
                  Mandatory OWNER MFA Enrollment: Scan this QR code in your authenticator app and
                  enter the 6-digit code to activate AAL2 governance access.
                </span>
              </div>

              {enrollQrSvg && (
                <div className="flex justify-center">
                  <div className="bg-white p-2.5 rounded-xl inline-block">
                    <img src={enrollQrSvg} alt="Owner TOTP QR Code" className="w-36 h-36" />
                  </div>
                </div>
              )}

              {enrollSecret && (
                <div className="rounded-lg bg-[#060B19] border border-slate-800 px-3 py-2 text-[11px] font-mono text-slate-300 break-all">
                  Manual secret: {enrollSecret}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="sb-enroll-code" className="text-xs font-medium text-slate-300">
                  6-Digit Verification Code
                </label>
                <div className="relative">
                  <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="sb-enroll-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-mono tracking-widest bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg bg-red-950/50 border border-red-800/60 px-3 py-2.5 text-xs text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Verify MFA &amp; Enter Console</span>
                  </>
                )}
              </button>
            </form>
          ) : step === 'mfa-verify' ? (
            <form onSubmit={handleTotpSubmit} className="space-y-4">
              <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                OWNER AAL2 Verification Required: Enter the 6-digit code from your authenticator app
                to unlock governance controls.
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sb-admin-mfa" className="text-xs font-medium text-slate-300">
                  6-Digit Authenticator Code
                </label>
                <div className="relative">
                  <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="sb-admin-mfa"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-mono tracking-widest bg-[#060B19] border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg bg-red-950/50 border border-red-800/60 px-3 py-2.5 text-xs text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying MFA...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Verify MFA &amp; Enter</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                {supabaseReady
                  ? 'Sign in with your Supabase OWNER or appointed ADMIN account. TOTP MFA (AAL2) is enforced automatically for OWNER without passcode bypasses.'
                  : 'Connect VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to authenticate your Supabase OWNER or ADMIN account.'}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sb-admin-email" className="text-xs font-medium text-slate-300">
                  OWNER or Appointed ADMIN Email
                </label>
                <input
                  id="sb-admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  placeholder="owner@yourcompany.com"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sb-admin-password" className="text-xs font-medium text-slate-300">
                  Password
                </label>
                <input
                  id="sb-admin-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg bg-red-950/50 border border-red-800/60 px-3 py-2.5 text-xs text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !supabaseReady}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Verify Account &amp; Enter</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
