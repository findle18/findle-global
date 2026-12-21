// Password reset, step 1 (Sam, Nov 27, 2026): there was no "forgot
// password" anywhere — the reset helper existed in lib/captcha.ts but
// no page called it. This page sends the reset link; the link lands on
// /auth/callback?next=/reset-password, which exchanges the code for a
// session and sends the user to step 2 (/reset-password) to choose a
// new password. Dec 1, 2026: if Supabase falls back to the Site URL
// instead (redirect_to not an exact allowlist match — see
// app/components/RecoveryRedirect.tsx), the homepage rescues the
// landing. The success message never says whether the email has
// an account (no user-enumeration).
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { getCaptchaConfig, resetPasswordWithCaptcha } from '../../lib/captcha';
import CaptchaWidget from '../components/CaptchaWidget';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  // CAPTCHA (Nov 26, 2026): widget renders only when a site key is set.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const captcha = getCaptchaConfig();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      const { error: err } = await resetPasswordWithCaptcha(
        supabase,
        email.trim(),
        captchaToken,
        `${window.location.origin}/auth/callback?next=/reset-password`,
      );
      if (err) throw err;
      setSent(true);
    } catch (err: any) {
      setError(err?.message || 'Could not send the reset link.');
      // CAPTCHA tokens are single-use — get a fresh one after a failure.
      setCaptchaToken(null);
      setCaptchaNonce((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F8F9] text-[#0B1533] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px] bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-[11px] tracking-widest uppercase text-[#0A8EA3] font-semibold">
            Findle
          </p>
          <h1 className="text-2xl font-bold mt-1">Reset your password</h1>
          <p className="text-[13px] text-[#667085] mt-1 leading-relaxed">
            Enter the email you signed up with and we will send you a link to
            choose a new password.
          </p>
        </div>
        {sent ? (
          <p role="status" className="text-[14px] leading-relaxed">
            Check your inbox — if an account exists for {email.trim()}, a
            reset link is on its way. If the link does not work, request a
            new one.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-white border border-[#D0D5DD] text-[#0B1533] placeholder:text-[#98A2B3] rounded-xl px-4 py-3 text-[15px] outline-none focus:border-[#0A8EA3]"
              autoComplete="email"
            />
            {error && <p className="text-[13px] text-[#B42318]">{error}</p>}
            {captcha.enabled && (
              <div className="flex justify-center">
                <CaptchaWidget key={captchaNonce} onToken={setCaptchaToken} />
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-full bg-[#42E5F7] text-[#0B1533] font-bold text-[15px] hover:brightness-110 cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}
        <p className="text-[13px] text-[#667085] text-center">
          <Link href="/sign-in" className="font-bold text-[#0A8EA3] hover:underline">
            ← Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
