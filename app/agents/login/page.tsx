// Findle Experts — Social layer, Phase 1 (2026-11-25).
// /agents/login — agent sign-in. Email + password via Supabase Auth; the
// account must already have an agent profile (created by Sam/admin) or be
// an admin. Clients use /sign-in instead.
'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { getCaptchaConfig, captchaOptions } from '../../../lib/captcha';
import CaptchaWidget from '../../components/CaptchaWidget';

// Same-site path only (must start with / and not with //) — blocks open
// redirects through ?next=.
function safeNext(raw: string | null): string {
  if (!raw) return '/agents/workspace';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  return '/agents/workspace';
}

function AgentLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // D12 (navigation plan, 2026-11-28): approved agents land on the
  // workspace (Today), their working home — Studio stays one tap away
  // under More. An explicit ?next= (e.g. from the workspace gate) wins.
  const next = safeNext(searchParams.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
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
    if (password.length < 6) {
      setError('Password needs to be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: captchaOptions(captchaToken),
      });
      if (err) throw err;
      const user = data.user;
      if (!user) throw new Error('Sign-in did not return a user.');
      // Must be an agent (own profile) or an admin (Sam posts as an agent too).
      const { data: profile } = await supabase
        .from('agent_profiles')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!profile && !isAdmin(user)) {
        await supabase.auth.signOut();
        setError(
          'This account has no agent profile on Findle yet. Ask Sam Sharma Realty to set one up for you, then sign in again.',
        );
        return;
      }
      router.push(next);
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed.');
      // CAPTCHA tokens are single-use — get a fresh one after a failure.
      setCaptchaToken(null);
      setCaptchaNonce((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-white flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px] bg-[#0E144E] border border-[#263C6D] rounded-2xl p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">
            Findle Experts · Agents
          </p>
          <h1 className="text-2xl font-bold mt-1">Agent sign in</h1>
          <p className="text-[13px] text-[#9A9CA8] mt-1 leading-relaxed">
            Post videos and content, build your followers, and turn your work
            into leads. Your agent profile must already exist — it is created
            by Sam Sharma Realty.
          </p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7]"
            autoComplete="email"
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7]"
            autoComplete="current-password"
          />
          {error && <p className="text-[13px] text-red-400">{error}</p>}
          {captcha.enabled && (
            <div className="flex justify-center">
              <CaptchaWidget key={captchaNonce} onToken={setCaptchaToken} />
            </div>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-full bg-[#42E5F7] text-[#060D36] font-bold text-[15px] hover:brightness-110 cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="text-[13px] text-[#9A9CA8] text-center">
          <Link href="/forgot-password" className="font-bold text-[#42E5F7] hover:underline">
            Forgot password?
          </Link>
        </p>
        <p className="text-[13px] text-[#9A9CA8] text-center">
          Looking for a home instead?{' '}
          <Link href="/sign-in" className="font-bold text-[#42E5F7] hover:underline">
            Client sign in →
          </Link>
        </p>
        <p className="text-[12px] text-[#9A9CA8] text-center">
          <Link href="/agents" className="hover:underline">← Browse agents without signing in</Link>
        </p>
      </div>
    </div>
  );
}

// useSearchParams() requires a Suspense boundary in Next.js.
export default function AgentLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060D36] flex items-center justify-center">
          <p className="text-[15px] text-[#D9D9D9]">Loading…</p>
        </div>
      }
    >
      <AgentLoginContent />
    </Suspense>
  );
}
