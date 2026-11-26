import { useEffect, useState } from 'react';
import {
  X,
  Lock,
  ShieldCheck,
  KeyRound,
  Loader2,
  AlertCircle,
  Smartphone,
} from 'lucide-react';
import type { AdminAuthStatus, AdminSessionUser } from '../types/admin';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import {
  exchangeSupabaseTokenForConsoleSession,
  getVerifiedTotpFactorId,
  signInWithSupabase,
  verifyOwnerTotpChallenge,
} from '../lib/supabaseApi';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: AdminSessionUser) => void;
}

type ConsoleLoginTab = 'passcode' | 'supabase';

export function AdminAuthModal({
  isOpen,
  onClose,
  onAuthenticated,
}: AdminAuthModalProps) {
  const supabaseReady = isSupabaseConfigured();

  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [loginTab, setLoginTab] = useState<ConsoleLoginTab>('passcode');

  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setErrorMsg('');
    setPasscode('');
    setConfirmPasscode('');
    setPassword('');
    setMfaCode('');
    setPendingFactorId(null);
    setLoadingStatus(true);

    fetch('/api/admin/status', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to reach console verification endpoint.');
        return (await res.json()) as AdminAuthStatus;
      })
      .then((data) => {
        if (cancelled) return;
        setStatus(data);
        if (data.supabaseAuthEnabled && data.mode === 'unclaimed') {
          setLoginTab('supabase');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to verify administrator status.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const isPreviewBootstrap = Boolean(status?.allowPreviewBootstrap);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMsg('Please enter a valid OWNER or ADMIN email address.');
      return;
    }

    if (isPreviewBootstrap) {
      if (passcode.length < 8) {
        setErrorMsg('Preview owner passcode must be at least 8 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setErrorMsg('Passcodes do not match.');
        return;
      }
    } else if (!passcode) {
      setErrorMsg('Please enter your administrator passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isPreviewBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email: normalizedEmail, passcode }),
      });

      const data = (await res.json()) as {
        error?: string;
        user?: AdminSessionUser;
      };

      if (!res.ok || !data.user) {
        setErrorMsg(data.error || 'Authentication failed.');
        return;
      }

      onAuthenticated(data.user);
    } catch {
      setErrorMsg('Network error while verifying administrator credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupabaseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      if (pendingFactorId) {
        if (!/^\d{6}$/.test(mfaCode.trim())) {
          setErrorMsg('Enter the 6-digit authenticator verification code.');
          setSubmitting(false);
          return;
        }
        await verifyOwnerTotpChallenge(pendingFactorId, mfaCode.trim());
        const client = getSupabaseClient();
        const { data } = await client!.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error('Unable to refresh MFA session.');
        const res = await exchangeSupabaseTokenForConsoleSession(token);
        if (!res.user) throw new Error(res.error || 'MFA verification rejected.');
        onAuthenticated(res.user);
        return;
      }

      const authData = await signInWithSupabase(email.trim().toLowerCase(), password);
      const token = authData.session?.access_token;
      if (!token) throw new Error('Supabase sign-in succeeded without a session.');

      const res = await exchangeSupabaseTokenForConsoleSession(token);
      if (res.code === 'MFA_REQUIRED') {
        const factorId = await getVerifiedTotpFactorId();
        if (!factorId) {
          throw new Error('MFA factor required, but no verified TOTP factor was found.');
        }
        setPendingFactorId(factorId);
        return;
      }
      if (!res.user) {
        throw new Error(res.error || 'Console access denied for this account.');
      }
      onAuthenticated(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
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
                {isPreviewBootstrap ? 'Local Preview Owner Setup' : 'Owner & Admin Sign-In'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                HttpOnly Cookie · Role-Enforced Console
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
          {loadingStatus ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
              <span>Checking console security status...</span>
            </div>
          ) : (
            <>
              {(supabaseReady || status?.supabaseAuthEnabled) && !isPreviewBootstrap && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#060B19] border border-slate-800 rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('passcode');
                      setErrorMsg('');
                      setPendingFactorId(null);
                    }}
                    className={`py-1.5 rounded-md cursor-pointer ${
                      loginTab === 'passcode'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Passcode Access
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab('supabase');
                      setErrorMsg('');
                    }}
                    className={`py-1.5 rounded-md cursor-pointer ${
                      loginTab === 'supabase'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Supabase + MFA
                  </button>
                </div>
              )}

              {loginTab === 'supabase' && supabaseReady ? (
                <form onSubmit={handleSupabaseLogin} className="space-y-4">
                  <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                    {pendingFactorId
                      ? 'OWNER MFA verification required. Enter the 6-digit code from your authenticator app.'
                      : 'Sign in with your Supabase OWNER or appointed ADMIN account. TOTP MFA is enforced for OWNER when enrolled.'}
                  </div>

                  {!pendingFactorId ? (
                    <>
                      <div className="space-y-1.5">
                        <label htmlFor="sb-admin-email" className="text-xs font-medium text-slate-300">
                          Account Email
                        </label>
                        <input
                          id="sb-admin-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@yourcompany.com"
                          className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white"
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
                          placeholder="Enter your password"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white"
                        />
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1.5">
                      <label htmlFor="sb-admin-mfa" className="text-xs font-medium text-slate-300">
                        6-Digit Authenticator Code (MFA)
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
                  )}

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
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>{pendingFactorId ? 'Verify MFA & Enter' : 'Verify Account'}</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handlePasscodeSubmit} className="space-y-4">
                  <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                    {isPreviewBootstrap
                      ? 'Development preview only: claim an initial in-memory OWNER passcode (disabled automatically in production or once Supabase/secrets are configured).'
                      : !status?.hasAssignedOwner
                      ? 'Enter your OWNER email and server passcode to establish initial OWNER access.'
                      : 'Sign in using an authorized OWNER or appointed ADMIN email and the server passcode.'}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="admin-email" className="text-xs font-medium text-slate-300">
                      OWNER or Appointed ADMIN Email
                    </label>
                    <input
                      id="admin-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="username"
                      placeholder="owner@yourcompany.com"
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="admin-passcode" className="text-xs font-medium text-slate-300">
                      {isPreviewBootstrap ? 'Preview Passcode (min. 8 characters)' : 'Server Passcode'}
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                      <input
                        id="admin-passcode"
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        autoComplete={isPreviewBootstrap ? 'new-password' : 'current-password'}
                        placeholder="Enter passcode"
                        className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {isPreviewBootstrap && (
                    <div className="space-y-1.5">
                      <label htmlFor="admin-passcode-confirm" className="text-xs font-medium text-slate-300">
                        Confirm Passcode
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                        <input
                          id="admin-passcode-confirm"
                          type="password"
                          value={confirmPasscode}
                          onChange={(e) => setConfirmPasscode(e.target.value)}
                          autoComplete="new-password"
                          placeholder="Re-enter passcode"
                          className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="flex items-start gap-2 rounded-lg bg-red-950/50 border border-red-800/60 px-3 py-2.5 text-xs text-red-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>{isPreviewBootstrap ? 'Save Preview Passcode & Enter' : 'Unlock Console'}</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
