// MFA setup — /admin/mfa-setup (Nov 26, 2026).
//
// Sam-only page: enrol the TOTP authenticator for the connect@ admin
// account. Admin-guarded like the other admin pages (app_metadata role
// check, redirect to /admin/login otherwise). Enrolment is the step only
// Sam can do: the QR code + secret must be scanned into HIS authenticator
// app, and the first code comes from HIS device.
//
// Flow: Start setup → scan QR (or type the secret) → enter the 6-digit
// code → verified → generate recovery codes (shown ONCE — save them).
// If the device is ever lost, recovery is the saved recovery codes, or
// the authenticator app's own cloud backup; as a last resort the factor
// can be removed from the Supabase dashboard / Admin API by Uzi.
// Recovery codes need server support — if the project has them off, the
// page says so plainly instead of pretending codes exist.
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import {
  enrollTotp,
  verifyEnrollment,
  listTotpFactors,
  unenrollFactor,
  generateRecoveryCodes,
  type TotpEnrollment,
} from '../../../lib/mfa';

type Step = 'loading' | 'ready' | 'enrolling' | 'verified';

export default function MfaSetupPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('loading');
  const [hasVerified, setHasVerified] = useState(false);
  const [verifiedFactorId, setVerifiedFactorId] = useState<string | null>(null);
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [recoveryNote, setRecoveryNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    async function guardAndLoad() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !isAdmin(user)) {
        router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
        return;
      }
      try {
        const factors = await listTotpFactors();
        const verified = factors.find((f) => f.status === 'verified');
        setHasVerified(Boolean(verified));
        setVerifiedFactorId(verified?.id ?? null);
      } catch (e: any) {
        setError(e?.message || 'Could not check authenticator status.');
      }
      setStep('ready');
    }
    guardAndLoad();
  }, [router]);

  const startEnroll = async () => {
    setError(null);
    setBusy(true);
    try {
      const data = await enrollTotp('Findle Admin');
      setEnrollment(data);
      setStep('enrolling');
    } catch (e: any) {
      setError(e?.message || 'Could not start authenticator setup.');
    } finally {
      setBusy(false);
    }
  };

  const confirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    setError(null);
    setBusy(true);
    try {
      await verifyEnrollment(enrollment.factorId, code);
      setHasVerified(true);
      setVerifiedFactorId(enrollment.factorId);
      setStep('verified');
    } catch (err: any) {
      setError(err?.message || 'That code did not work — check the time on your phone and try again.');
    } finally {
      setBusy(false);
    }
  };

  const makeRecoveryCodes = async () => {
    setRecoveryNote(null);
    setBusy(true);
    try {
      const codes = await generateRecoveryCodes();
      setRecoveryCodes(codes);
    } catch (e: any) {
      // Server has recovery codes off (default on this project) — say so.
      setRecoveryNote(
        'Recovery codes are not switched on for this project, so none were created. ' +
        'Your authenticator app’s own backup is your recovery path — turn its cloud backup on. ' +
        'If the device is ever lost, Uzi can remove the old authenticator from the Supabase dashboard so you can set up a new one.',
      );
    } finally {
      setBusy(false);
    }
  };

  const removeFactor = async () => {
    if (!verifiedFactorId) return;
    if (!window.confirm('Remove this authenticator? You will sign in with password only until you set up a new one.')) return;
    setError(null);
    setBusy(true);
    try {
      await unenrollFactor(verifiedFactorId);
      setHasVerified(false);
      setVerifiedFactorId(null);
      setStep('ready');
    } catch (e: any) {
      setError(e?.message || 'Could not remove the authenticator.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'loading') {
    return (
      <div className="min-h-screen bg-[#030305] text-slate-100 flex items-center justify-center font-mono">
        <p className="text-xs tracking-widest text-slate-500">CHECKING CLEARANCE…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#030305] text-slate-100 flex items-center justify-center p-4 font-mono">
      <div className="w-full max-w-md bg-slate-950 border border-slate-900 rounded-2xl p-8 relative overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.8)]">
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-red-500/50 to-transparent" />
        <div className="mb-6 text-center">
          <span className="text-[10px] tracking-widest text-red-400 font-bold uppercase">// ADMIN_MFA_SETUP</span>
          <h1 className="text-xl font-black text-white uppercase mt-1 tracking-wider">Authenticator setup</h1>
          <p className="text-[11px] text-slate-500 mt-2">TWO-FACTOR FOR THE ADMIN ACCOUNT</p>
        </div>

        {error && (
          <div className="mb-6 p-3 bg-red-950/30 border border-red-500/30 rounded-xl text-[11px] text-red-400 text-center tracking-wide">
            {error}
          </div>
        )}

        {step === 'ready' && (
          <div className="space-y-4">
            <p className="text-[12px] leading-relaxed text-slate-400">
              {hasVerified
                ? '✓ An authenticator is already verified on this account. Every admin sign-in will now ask for a 6-digit code after the password.'
                : 'No authenticator is set up yet. Set one up below — from then on, every admin sign-in asks for a 6-digit code from your authenticator app after the password.'}
            </p>
            <button
              type="button"
              onClick={startEnroll}
              disabled={busy}
              className="w-full bg-red-900/40 hover:bg-red-600 border border-red-500/50 text-red-300 hover:text-white font-bold uppercase tracking-widest text-xs py-3.5 rounded-xl transition-all disabled:opacity-50"
            >
              {busy ? 'STARTING…' : hasVerified ? 'Set up a new authenticator' : 'Set up authenticator →'}
            </button>
            {hasVerified && (
              <button
                type="button"
                onClick={removeFactor}
                disabled={busy}
                className="w-full text-[11px] text-slate-500 underline underline-offset-2 hover:text-slate-300 py-2"
              >
                Remove the current authenticator
              </button>
            )}
            <p className="text-[11px] leading-relaxed text-slate-500">
              Use Google Authenticator, Microsoft Authenticator or Apple Passwords. Turn the app’s cloud backup on — it is your way back in if the phone is lost.
            </p>
          </div>
        )}

        {step === 'enrolling' && enrollment && (
          <form onSubmit={confirmEnroll} className="space-y-4">
            <p className="text-[12px] leading-relaxed text-slate-400">
              1. Scan this QR code with your authenticator app — or type the secret in by hand.
            </p>
            <div className="flex justify-center bg-white rounded-xl p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img decoding="async" src={enrollment.qrCode} alt="Authenticator QR code" className="w-48 h-48" />
            </div>
            <p className="text-[11px] text-slate-500 break-all text-center">
              Secret: <span className="text-slate-300">{enrollment.secret}</span>
            </p>
            <p className="text-[12px] leading-relaxed text-slate-400">
              2. Enter the 6-digit code the app shows now.
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="w-full bg-slate-900/40 border border-slate-800 rounded-xl px-4 py-3 text-center text-lg tracking-[0.5em] text-white placeholder-slate-600 focus:outline-none focus:border-red-500 transition-colors"
            />
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="w-full bg-red-900/40 hover:bg-red-600 border border-red-500/50 text-red-300 hover:text-white font-bold uppercase tracking-widest text-xs py-3.5 rounded-xl transition-all disabled:opacity-50"
            >
              {busy ? 'VERIFYING…' : 'Verify and turn on →'}
            </button>
            <button
              type="button"
              onClick={() => { setStep('ready'); setEnrollment(null); setCode(''); }}
              className="w-full text-[11px] text-slate-500 underline underline-offset-2 hover:text-slate-300 py-1"
            >
              Cancel
            </button>
          </form>
        )}

        {step === 'verified' && (
          <div className="space-y-4">
            <div className="p-4 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-center">
              <p className="text-[12px] text-emerald-300 font-bold uppercase tracking-widest">✓ Authenticator turned on</p>
              <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                Your next admin sign-in will ask for a code from your authenticator app after the password.
              </p>
            </div>
            {!recoveryCodes && (
              <>
                <button
                  type="button"
                  onClick={makeRecoveryCodes}
                  disabled={busy}
                  className="w-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold uppercase tracking-widest text-xs py-3 rounded-xl transition-all disabled:opacity-50"
                >
                  {busy ? 'GENERATING…' : 'Generate recovery codes'}
                </button>
                {recoveryNote && (
                  <p className="text-[11px] leading-relaxed text-amber-300/90 bg-amber-950/30 border border-amber-500/20 rounded-xl p-3">
                    {recoveryNote}
                  </p>
                )}
              </>
            )}
            {recoveryCodes && (
              <div className="p-4 bg-amber-950/30 border border-amber-500/30 rounded-xl">
                <p className="text-[11px] text-amber-300 font-bold uppercase tracking-widest mb-2">
                  Recovery codes — shown once, save them now
                </p>
                <p className="text-[11px] text-slate-400 leading-relaxed mb-3">
                  Each code works once if your authenticator is lost. Store them somewhere safe — not in this chat.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {recoveryCodes.map((c) => (
                    <code key={c} className="bg-slate-900 rounded px-2 py-1.5 text-[12px] text-white text-center tracking-wider">{c}</code>
                  ))}
                </div>
              </div>
            )}
            <a
              href="/admin/login"
              className="block text-center text-[11px] text-slate-400 underline underline-offset-2 hover:text-slate-200 py-2"
            >
              Back to admin sign-in →
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
