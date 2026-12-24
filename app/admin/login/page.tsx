"use client";

import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { getCaptchaConfig, captchaOptions } from '../../../lib/captcha';
import { mfaChallengeRequired, verifyTotpCode } from '../../../lib/mfa';
import CaptchaWidget from '../../components/CaptchaWidget';

// Admin login (MFA + CAPTCHA hardening, Nov 26, 2026).
//
// Two steps: (1) email + password (+ CAPTCHA token when configured),
// (2) TOTP code — shown ONLY when the account has a verified
// authenticator and the session is still at AAL1. Without step 2, enrolling
// MFA would lock Sam out: the old page routed straight to /admin after
// password sign-in, and an AAL1 session never completes the second factor.
// The CAPTCHA widget renders only when NEXT_PUBLIC_CAPTCHA_SITE_KEY is set;
// until then sign-in behaves exactly as before.
// Same-site path only (must start with / and not with //) — blocks open
// redirects through ?next=.
function safeNext(raw: string | null): string {
  if (!raw) return '/crm';
  // Internal admin path only — reject //, /\ and full URLs (open redirect).
  if (raw.startsWith('/admin') && !raw.startsWith('//') && !raw.startsWith('/\\')) return raw;
  return '/crm';
}

function AdminLoginContent() {
  const searchParams = useSearchParams();
  // D1 + D5 (navigation plan, 2026-11-28): after login, return to the
  // page the admin came from; default is the Findle CRM (/crm),
  // the decided admin landing — no longer always /admin/add-listing.
  const next = safeNext(searchParams.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [step, setStep] = useState<'password' | 'mfa'>('password');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  // Remount the widget after a failed attempt — tokens are single-use.
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const captcha = getCaptchaConfig();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
        options: captchaOptions(captchaToken),
      });

      if (signInError) throw signInError;

      // Admin role lives in app_metadata only (P0-1); user_metadata is user-editable.
      if (!isAdmin(data.user)) {
        await supabase.auth.signOut();
        throw new Error('ACCESS DENIED: Insufficient clearance level.');
      }

      // MFA: a verified authenticator means the session is still AAL1 —
      // ask for the code before entering the admin zone.
      if (await mfaChallengeRequired()) {
        setStep('mfa');
        return;
      }

      window.location.assign(next);
    } catch (err: any) {
      setError(err.message || 'AUTH FAILED');
      setCaptchaToken(null);
      setCaptchaNonce((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await verifyTotpCode(mfaCode);
      window.location.assign(next);
    } catch (err: any) {
      setError(err.message || 'That code did not work — try the current code from your authenticator app.');
      setMfaCode('');
    } finally {
      setLoading(false);
    }
  };

  const backToPassword = async () => {
    await supabase.auth.signOut();
    setStep('password');
    setMfaCode('');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#030305] text-slate-100 flex items-center justify-center p-4 font-mono">
      <div className="w-full max-w-md bg-slate-950 border border-slate-900 rounded-2xl p-8 relative overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.8)]">

        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-red-500/50 to-transparent" />

        <div className="mb-8 text-center">
          <span className="text-[10px] tracking-widest text-red-400 font-bold uppercase">// ADMIN_SECURE_GATEWAY</span>
          <h1 className="text-xl font-black text-white uppercase mt-1 tracking-wider">Admin Access</h1>
          <p className="text-[11px] text-slate-500 mt-2">RESTRICTED — AUTHORIZED PERSONNEL ONLY</p>
        </div>

        {error && (
          <div className="mb-6 p-3 bg-red-950/30 border border-red-500/30 rounded-xl text-[11px] text-red-400 text-center tracking-wide uppercase">
            {error}
          </div>
        )}

        {step === 'password' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-[10px] uppercase tracking-widest text-slate-400 mb-1.5 pl-1">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@findle.com"
                className="w-full bg-slate-900/40 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-red-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-[10px] uppercase tracking-widest text-slate-400 mb-1.5 pl-1">Admin Passkey</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-slate-900/40 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-red-500 transition-colors"
              />
            </div>

            {captcha.enabled && (
              <div className="flex justify-center pt-1">
                <CaptchaWidget key={captchaNonce} onToken={setCaptchaToken} />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-6 bg-red-900/40 hover:bg-red-600 border border-red-500/50 text-red-300 hover:text-white font-bold uppercase tracking-widest text-xs py-3.5 rounded-xl transition-all disabled:opacity-50"
            >
              {loading ? 'VERIFYING CLEARANCE...' : 'ENTER ADMIN ZONE →'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleMfa} className="space-y-4">
            <p className="text-[12px] leading-relaxed text-slate-400 text-center">
              Two-factor is on for this account. Enter the 6-digit code from your authenticator app.
            </p>
            <div>
              <label className="block text-[10px] uppercase tracking-widest text-slate-400 mb-1.5 pl-1">Authenticator code</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                pattern="[0-9]{6}"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-full bg-slate-900/40 border border-slate-800 rounded-xl px-4 py-3 text-center text-lg tracking-[0.5em] text-white placeholder-slate-600 focus:outline-none focus:border-red-500 transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={loading || mfaCode.length !== 6}
              className="w-full mt-6 bg-red-900/40 hover:bg-red-600 border border-red-500/50 text-red-300 hover:text-white font-bold uppercase tracking-widest text-xs py-3.5 rounded-xl transition-all disabled:opacity-50"
            >
              {loading ? 'VERIFYING CODE...' : 'VERIFY CODE →'}
            </button>
            <button
              type="button"
              onClick={backToPassword}
              className="w-full text-[11px] text-slate-500 underline underline-offset-2 hover:text-slate-300 py-1"
            >
              ← Back to password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// useSearchParams() requires a Suspense boundary in Next.js.
export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#030305] flex items-center justify-center">
          <p className="text-[12px] text-slate-500">Loading…</p>
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}
