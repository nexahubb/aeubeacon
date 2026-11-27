import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Crown,
  Lock,
  Loader2,
  AlertCircle,
  QrCode,
  Smartphone,
  LogOut,
} from 'lucide-react';
import type { AccountRole, AdminSessionUser } from '../types/admin';
import {
  enrollOwnerTotpMfa,
  getMfaAssuranceInfo,
  verifyAdminConsoleSession,
  verifyOwnerTotpChallenge,
} from '../lib/supabaseApi';

interface OwnerSetupPageProps {
  userEmail: string;
  currentRole: AccountRole;
  initialMfaMode?: 'enroll' | 'verify' | null;
  onOwnerUnlocked: (adminUser: AdminSessionUser) => void;
  onSignOut: () => void;
}

type SetupStep = 'mfa-enroll' | 'mfa-verify';

export function OwnerSetupPage({
  userEmail,
  currentRole,
  initialMfaMode = null,
  onOwnerUnlocked,
  onSignOut,
}: OwnerSetupPageProps) {
  const [step, setStep] = useState<SetupStep>(
    initialMfaMode === 'verify' ? 'mfa-verify' : 'mfa-enroll'
  );
  const [initializingMfa, setInitializingMfa] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [enrollQrSvg, setEnrollQrSvg] = useState<string | null>(null);
  const [enrollSecret, setEnrollSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const onOwnerUnlockedRef = useRef(onOwnerUnlocked);
  onOwnerUnlockedRef.current = onOwnerUnlocked;

  const beginMfaOrUnlock = useCallback(async () => {
    if (currentRole !== 'OWNER') {
      setErrorMsg('Exclusive platform OWNER role is locked.');
      setInitializingMfa(false);
      return;
    }

    setInitializingMfa(true);
    setErrorMsg('');
    try {
      const check = await verifyAdminConsoleSession();
      if (check.user) {
        onOwnerUnlockedRef.current(check.user);
        return;
      }

      if (check.code === 'MFA_ENROLLMENT_REQUIRED') {
        const enrolled = await enrollOwnerTotpMfa();
        setPendingFactorId(enrolled.id);
        setEnrollQrSvg(enrolled.totp?.qr_code ?? null);
        setEnrollSecret(enrolled.totp?.secret ?? null);
        setMfaCode('');
        setStep('mfa-enroll');
        return;
      }

      if (check.code === 'MFA_REQUIRED') {
        const mfa = await getMfaAssuranceInfo();
        if (!mfa.verifiedTotpFactorId) {
          const enrolled = await enrollOwnerTotpMfa();
          setPendingFactorId(enrolled.id);
          setEnrollQrSvg(enrolled.totp?.qr_code ?? null);
          setEnrollSecret(enrolled.totp?.secret ?? null);
          setMfaCode('');
          setStep('mfa-enroll');
          return;
        }
        setPendingFactorId(mfa.verifiedTotpFactorId);
        setMfaCode('');
        setStep('mfa-verify');
        return;
      }

      setErrorMsg(check.error || 'Unable to verify Owner console privileges.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to initialize Owner MFA verification.');
    } finally {
      setInitializingMfa(false);
    }
  }, [currentRole]);

  useEffect(() => {
    void beginMfaOrUnlock();
  }, [beginMfaOrUnlock]);

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmedCode = mfaCode.trim();
    if (!pendingFactorId || !/^\d{6}$/.test(trimmedCode)) {
      setErrorMsg('Enter the 6-digit code from your authenticator app.');
      return;
    }

    setSubmitting(true);
    try {
      await verifyOwnerTotpChallenge(pendingFactorId, trimmedCode);
      const check = await verifyAdminConsoleSession();
      if (!check.user) {
        throw new Error(check.error || 'Authenticator verification was not accepted.');
      }
      onOwnerUnlocked(check.user);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid 6-digit authenticator code. Try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060B19] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-[#0B1224] px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-teal-300 shrink-0">
            <Crown className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-white truncate">
              AEOBeacon Owner Verification
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Signed in as {userEmail}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/50 bg-[#060B19] border border-slate-800 rounded-lg cursor-pointer shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </header>

      {/* Main MFA Unlock Card */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl bg-[#0B1224] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
          <div className="px-5 sm:px-8 py-4 border-b border-slate-800 bg-[#0E1730] flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-600 text-white text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Owner MFA Verification &amp; Admin Console</span>
            </div>

            <span className="text-[11px] font-mono text-teal-300 uppercase">
              Single-Owner Locked
            </span>
          </div>

          <div className="p-5 sm:p-8 space-y-6">
            {initializingMfa ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
                <span>Preparing Owner MFA &amp; Admin Dashboard verification...</span>
              </div>
            ) : currentRole !== 'OWNER' ? (
              <div className="py-8 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
                <div className="text-sm font-semibold text-white">
                  Platform Ownership Permanently Locked
                </div>
                <p className="text-xs text-slate-400">
                  Only the assigned platform OWNER may access this verification console.
                </p>
              </div>
            ) : step === 'mfa-enroll' ? (
              <form onSubmit={handleVerifyTotp} className="space-y-5">
                <div className="space-y-1.5">
                  <h1 className="font-display text-xl font-bold text-white">
                    Bind Your Authenticator App to Unlock Owner Console
                  </h1>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Your account now holds exclusive <strong className="text-teal-300">OWNER</strong>{' '}
                    privileges. Scan this QR code in Google Authenticator, 1Password, or Authy and
                    enter the 6-digit code to unlock the Admin Dashboard.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center bg-[#060B19] border border-slate-800 rounded-xl p-4">
                  <div className="flex justify-center">
                    {enrollQrSvg ? (
                      <div className="bg-white p-3 rounded-xl inline-block">
                        <img
                          src={enrollQrSvg}
                          alt="Owner TOTP Authenticator QR Code"
                          className="w-40 h-40"
                        />
                      </div>
                    ) : (
                      <div className="w-40 h-40 rounded-xl border border-slate-800 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                        <QrCode className="w-6 h-6 text-slate-500" />
                        <span>QR unavailable</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    {enrollSecret && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-slate-400">
                          Or enter manual setup key:
                        </div>
                        <div className="rounded-lg bg-[#0B1224] border border-slate-700 px-3 py-2 text-xs font-mono text-teal-300 break-all select-all">
                          {enrollSecret}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label htmlFor="owner-setup-totp" className="text-xs font-medium text-slate-300">
                        6-Digit Verification Code
                      </label>
                      <div className="relative">
                        <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                        <input
                          id="owner-setup-totp"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          autoFocus
                          value={mfaCode}
                          onChange={(e) => setMfaCode(e.target.value)}
                          placeholder="123456"
                          className="w-full pl-10 pr-4 py-2.5 text-sm font-mono tracking-widest bg-[#0B1224] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-950/50 border border-red-800/60 px-3.5 py-2.5 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying MFA &amp; Unlocking...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Verify MFA &amp; Enter Owner Admin Dashboard</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyTotp} className="space-y-5 max-w-md mx-auto">
                <div className="space-y-1.5 text-center">
                  <div className="w-11 h-11 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-teal-300 mx-auto">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h1 className="font-display text-xl font-bold text-white">
                    Verify Owner Authenticator Code
                  </h1>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Welcome back, <span className="text-white font-semibold">{userEmail}</span>.
                    Enter your 6-digit authenticator code to open your Owner Admin Dashboard.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="owner-verify-totp" className="text-xs font-medium text-slate-300">
                    6-Digit Authenticator Code
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                    <input
                      id="owner-verify-totp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      autoFocus
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="123456"
                      className="w-full pl-10 pr-4 py-2.5 text-sm font-mono tracking-widest bg-[#060B19] border border-slate-700 rounded-lg text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-950/50 border border-red-800/60 px-3.5 py-2.5 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Unlock Owner Admin Dashboard</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
