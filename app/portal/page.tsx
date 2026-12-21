"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../lib/supabase';
import { getCaptchaConfig, captchaOptions } from '../../lib/captcha';
import { mfaChallengeRequired, verifyTotpCode } from '../../lib/mfa';
import CaptchaWidget from '../components/CaptchaWidget';

// Admin-only gateway (MFA + CAPTCHA hardening, Nov 26, 2026) — same
// two-step flow as /admin/login: password (+ CAPTCHA token when
// configured), then the TOTP code when the account has MFA enrolled.
export default function PortalGateway() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [step, setStep] = useState<'password' | 'mfa'>('password');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const captcha = getCaptchaConfig();

  const handleAgentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
        options: captchaOptions(captchaToken),
      });

      if (error) throw error;

      // P2-12: /portal is admin-only. Any authenticated user used to reach
      // /crm from here; the role lives in app_metadata only (P0-1).
      if (!isAdmin(data.user)) {
        await supabase.auth.signOut();
        throw new Error('ACCESS DENIED: Admin access only.');
      }

      // MFA: a verified authenticator means the session is still AAL1.
      if (await mfaChallengeRequired()) {
        setStep('mfa');
        return;
      }

      // Authentication success: Route them straight to the hidden dashboard
      router.push('./crm');
      router.refresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Access Denied: Invalid Security Credentials');
      setCaptchaToken(null);
      setCaptchaNonce((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      await verifyTotpCode(mfaCode);
      router.push('./crm');
      router.refresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'That code did not work — try the current code from your authenticator app.');
      setMfaCode('');
    } finally {
      setLoading(false);
    }
  };

  const backToPassword = async () => {
    await supabase.auth.signOut();
    setStep('password');
    setMfaCode('');
    setErrorMsg(null);
  };

  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF] flex items-center justify-center p-4 font-sans selection:bg-purple-600">
      <div className="w-full max-w-md bg-[#0E144E] border border-slate-900 rounded-2xl p-8 backdrop-blur-xl relative overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.8)]">
        
        {/* Subtle Cyber Accents */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-purple-500/50 to-transparent" />
        
        <div className="mb-8 text-center">
          <span className="text-[10px] tracking-widest text-purple-400 font-bold uppercase"> SECURE LOGIN</span>
          <h1 className="text-xl font-black text-[#FFFFFF] uppercase mt-1 tracking-wider">Agent Workspace</h1>
          <p className="text-[11px] text-[#9A9CA8] mt-2">AUTHORIZED NETWORK PERSONNEL ONLY</p>
        </div>

        {errorMsg && (
          <div className="mb-6 p-3 bg-red-950/30 border border-red-500/30 rounded-xl text-[11px] text-red-400 text-center tracking-wide uppercase animate-shake">
            {errorMsg}
          </div>
        )}

        {step === 'password' ? (
        <form onSubmit={handleAgentLogin} className="space-y-4">
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-[#D9D9D9] mb-1.5 pl-1"> Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="agent@network.com"
              className="w-full bg-[#0E144E]/70 border border-[#263C6D] rounded-xl px-4 py-3 text-xs text-[#FFFFFF] placeholder-slate-600 focus:outline-none focus:border-purple-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase tracking-widest text-[#D9D9D9] mb-1.5 pl-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full bg-[#0E144E]/70 border border-[#263C6D] rounded-xl px-4 py-3 text-xs text-[#FFFFFF] placeholder-slate-600 focus:outline-none focus:border-purple-500 transition-colors"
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
            className="w-full mt-6 bg-slate-100 hover:bg-white text-black font-bold uppercase tracking-widest text-xs py-3.5 rounded-xl transition-all disabled:opacity-50 shadow-[0_4px_20px_rgba(255,255,255,0.15)] flex items-center justify-center gap-2"
          >
            {loading ? 'INITIALIZING UPLINK...' : ' ENTER →'}
          </button>
        </form>
        ) : (
        <form onSubmit={handleMfa} className="space-y-4">
          <p className="text-[12px] leading-relaxed text-[#D9D9D9] text-center">
            Two-factor is on for this account. Enter the 6-digit code from your authenticator app.
          </p>
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-[#D9D9D9] mb-1.5 pl-1">Authenticator code</label>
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
              className="w-full bg-[#0E144E]/70 border border-[#263C6D] rounded-xl px-4 py-3 text-center text-lg tracking-[0.5em] text-[#FFFFFF] placeholder-slate-600 focus:outline-none focus:border-purple-500 transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={loading || mfaCode.length !== 6}
            className="w-full mt-6 bg-slate-100 hover:bg-white text-black font-bold uppercase tracking-widest text-xs py-3.5 rounded-xl transition-all disabled:opacity-50 shadow-[0_4px_20px_rgba(255,255,255,0.15)] flex items-center justify-center gap-2"
          >
            {loading ? 'VERIFYING CODE...' : 'VERIFY CODE →'}
          </button>
          <button
            type="button"
            onClick={backToPassword}
            className="w-full text-[11px] text-[#9A9CA8] underline underline-offset-2 hover:text-[#FFFFFF] py-1"
          >
            ← Back to password
          </button>
        </form>
        )}
      </div>
    </div>
  );
}