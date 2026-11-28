import { useEffect, useRef, useState } from 'react';
import { X, ShieldCheck, Loader2, AlertCircle, ArrowRight } from 'lucide-react';
import type { AdminSessionUser } from '../types/admin';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import {
  fetchCurrentProfile,
  signInWithGoogleSupabase,
  signInWithSupabase,
} from '../lib/supabaseApi';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: AdminSessionUser) => void;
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

export function AdminAuthModal({
  isOpen,
  onClose,
  onAuthenticated,
}: AdminAuthModalProps) {
  const supabaseReady = isSupabaseConfigured();

  const [checkingExisting, setCheckingExisting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const onAuthenticatedRef = useRef(onAuthenticated);
  onAuthenticatedRef.current = onAuthenticated;

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setErrorMsg('');
    setPassword('');
    setGoogleSubmitting(false);

    if (!supabaseReady) return;
    const client = getSupabaseClient();
    if (!client) return;

    setCheckingExisting(true);
    fetchCurrentProfile()
      .then((profile) => {
        if (cancelled || !profile) return;
        if ((profile.role === 'OWNER' || profile.role === 'ADMIN') && profile.status === 'active') {
          onAuthenticatedRef.current({
            email: profile.email,
            name: profile.full_name || profile.email,
            role: profile.role,
            isOwner: Boolean(profile.is_owner) || profile.role === 'OWNER',
            mfaEnrolled: true,
            mfaVerified: true,
            reauthValid: true,
          });
        }
      })
      .catch(() => {
        // Stay on direct sign-in screen
      })
      .finally(() => {
        if (!cancelled) setCheckingExisting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, supabaseReady]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    if (!supabaseReady) {
      setErrorMsg(
        'Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to authenticate with Supabase.'
      );
      return;
    }
    setGoogleSubmitting(true);
    try {
      await signInWithGoogleSupabase(window.location.origin);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setGoogleSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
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
      setErrorMsg('Enter your OWNER or ADMIN email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const authData = await signInWithSupabase(normalizedEmail, password);
      if (!authData.session?.access_token) {
        throw new Error('Authentication completed without an active session.');
      }

      const profile = await fetchCurrentProfile();
      if (!profile || (profile.role !== 'OWNER' && profile.role !== 'ADMIN')) {
        throw new Error('Access denied: this account does not hold OWNER or ADMIN privileges.');
      }
      if (profile.status !== 'active') {
        throw new Error('Account is currently suspended.');
      }

      onAuthenticated({
        email: profile.email,
        name: profile.full_name || profile.email,
        role: profile.role,
        isOwner: Boolean(profile.is_owner) || profile.role === 'OWNER',
        mfaEnrolled: true,
        mfaVerified: true,
        reauthValid: true,
      });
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
                Owner &amp; Admin Console Sign-In
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Direct Governance Access · No Secondary Lock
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
              <span>Opening Admin Console...</span>
            </div>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                disabled={googleSubmitting || !supabaseReady}
                onClick={handleGoogleSignIn}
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
                  or sign in with email
                </span>
                <div className="flex-grow border-t border-slate-800" />
              </div>

              <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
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
                      <span>Entering Console...</span>
                    </>
                  ) : (
                    <>
                      <span>Enter Admin Console</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
