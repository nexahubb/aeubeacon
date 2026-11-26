import { useEffect, useState } from 'react';
import { X, Lock, ShieldCheck, KeyRound, Loader2, AlertCircle, UserPlus, RefreshCw } from 'lucide-react';
import type { AdminAuthStatus } from '../types/admin';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (payload: { token: string; email: string; name: string }) => void;
}

type AuthActionMode = 'signin' | 'add' | 'replace';

export function AdminAuthModal({
  isOpen,
  onClose,
  onAuthenticated,
}: AdminAuthModalProps) {
  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [actionMode, setActionMode] = useState<AuthActionMode>('signin');
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setErrorMsg('');
    setPasscode('');
    setConfirmPasscode('');
    setActionMode('signin');
    setLoadingStatus(true);

    fetch('/api/admin/status')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to reach administrator verification endpoint.');
        return (await res.json()) as AdminAuthStatus;
      })
      .then((data) => {
        if (cancelled) return;
        setStatus(data);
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

  const isUnclaimed = status?.mode === 'unclaimed';
  const showEmailModeSwitcher = Boolean(status && !isUnclaimed && status.hasAssignedEmails);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMsg('Please enter a valid administrator email address.');
      return;
    }

    if (isUnclaimed) {
      if (passcode.length < 6) {
        setErrorMsg('Passcode must be at least 6 characters.');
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
      const endpoint = isUnclaimed ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isUnclaimed
            ? { email: normalizedEmail, passcode }
            : { email: normalizedEmail, passcode, action: actionMode }
        ),
      });

      const data = (await res.json()) as {
        error?: string;
        token?: string;
        admin?: { email: string; name: string };
      };

      if (!res.ok || !data.token || !data.admin) {
        setErrorMsg(data.error || 'Authentication failed.');
        return;
      }

      onAuthenticated({
        token: data.token,
        email: data.admin.email,
        name: data.admin.name,
      });
    } catch {
      setErrorMsg('Network error while verifying administrator credentials.');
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
                {isUnclaimed ? 'Set Initial Admin Access' : 'Owner Admin Verification'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Passcode-protected console authentication
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin verification"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {loadingStatus ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
              <span>Checking console security status...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {status && (
                <div className="rounded-lg bg-[#060B19] border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                  {isUnclaimed
                    ? 'Enter the administrator email you want to assign and set your initial passcode to unlock the console.'
                    : !status.hasAssignedEmails
                    ? 'Passcode protection is active with no default email assigned yet. Enter your admin email and passcode to assign ownership and sign in.'
                    : actionMode === 'signin'
                    ? 'Sign in with an authorized admin email and your passcode, or add/replace the admin email below when providing the valid passcode.'
                    : actionMode === 'add'
                    ? 'Verify your passcode to add a new authorized administrator email alongside existing owner access.'
                    : 'Verify your passcode to replace the assigned primary administrator email.'}
                </div>
              )}

              {showEmailModeSwitcher && (
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#060B19] border border-slate-800 rounded-lg text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setActionMode('signin');
                      setErrorMsg('');
                    }}
                    className={`py-1.5 px-2 rounded-md transition-colors cursor-pointer ${
                      actionMode === 'signin'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionMode('add');
                      setErrorMsg('');
                    }}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md transition-colors cursor-pointer ${
                      actionMode === 'add'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <UserPlus className="w-3 h-3 shrink-0" />
                    <span>Add Email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionMode('replace');
                      setErrorMsg('');
                    }}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md transition-colors cursor-pointer ${
                      actionMode === 'replace'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <RefreshCw className="w-3 h-3 shrink-0" />
                    <span>Replace</span>
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="admin-email" className="text-xs font-medium text-slate-300">
                  {actionMode === 'add'
                    ? 'New Authorized Admin Email'
                    : actionMode === 'replace'
                    ? 'Replacement Primary Admin Email'
                    : 'Administrator Email'}
                </label>
                <input
                  id="admin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  placeholder="admin@yourcompany.com"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-passcode" className="text-xs font-medium text-slate-300">
                  {isUnclaimed ? 'Set Initial Passcode (min. 6 characters)' : 'Admin Passcode'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="admin-passcode"
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    autoComplete={isUnclaimed ? 'new-password' : 'current-password'}
                    placeholder="Enter passcode"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {isUnclaimed && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="text-xs font-medium text-slate-300"
                  >
                    Confirm Initial Passcode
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
                    <span>
                      {isUnclaimed
                        ? 'Save Passcode & Unlock'
                        : actionMode === 'add'
                        ? 'Authorize Email & Enter'
                        : actionMode === 'replace'
                        ? 'Replace Admin Email & Enter'
                        : 'Unlock Admin Console'}
                    </span>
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
