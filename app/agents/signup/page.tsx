// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /agents/signup — self-serve signup request. The visitor signs up
// for a Findle account (email + password, real Supabase Auth) and
// then requests an agent profile. The request creates a PENDING
// profile only — never listed on /agents, never publishable — until
// an admin activates it. The page shows the pending state honestly
// when the account already has a request.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { getCaptchaConfig, captchaOptions } from '../../../lib/captcha';
import CaptchaWidget from '../../components/CaptchaWidget';
import SignupConsentBoxes, { recordSignupConsent } from '../../components/SignupConsentBoxes';
import { CONSENT_TEXT_VERSION } from '../../../lib/consent-capture';
import { normalizeHandle } from '../../../lib/agents';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

export default function AgentSignupPage() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  // CAPTCHA (Nov 26, 2026): widget renders only when a site key is set.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const captcha = getCaptchaConfig();

  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [brokerage, setBrokerage] = useState('');
  const [phone, setPhone] = useState('');
  const [tagline, setTagline] = useState('');
  const [bio, setBio] = useState('');
  const [requestMsg, setRequestMsg] = useState('');
  const [requestError, setRequestError] = useState('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestedHandle, setRequestedHandle] = useState<string | null>(null);
  // Phase 2: unticked service (required) + marketing (optional) boxes
  // on both steps, so an existing account requesting a profile is
  // captured too.
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

  useEffect(() => {
    async function check() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      setSignedIn(Boolean(session?.user));
      if (session?.user) {
        const { data: profile } = await supabase
          .from('agent_profiles')
          .select('handle, status')
          .eq('user_id', session.user.id)
          .maybeSingle();
        if (profile) {
          const p = profile as { handle: string; status: string };
          if (p.status === 'pending') setRequestedHandle(p.handle);
          else if (p.status === 'active') router.push(`/agents/${p.handle}`);
        }
      }
    }
    check().catch(() => setSignedIn(false));
  }, [router]);

  async function signUp(e: React.FormEvent) {
    e.preventDefault();
    setAuthMsg('');
    if (!contactConsent) {
      setAuthMsg('Please tick the required box so we may contact you about your account.');
      return;
    }
    setAuthBusy(true);
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        ...captchaOptions(captchaToken),
        data: {
          contact_consent: contactConsent,
          marketing_consent: marketingConsent,
          consent_at: new Date().toISOString(),
          consent_source: 'agent_signup',
          consent_text_version: CONSENT_TEXT_VERSION,
          consent_channels: ['email'],
        },
      },
    });
    setAuthBusy(false);
    if (error) {
      setAuthMsg(error.message);
      // CAPTCHA tokens are single-use — get a fresh one after a failure.
      setCaptchaToken(null);
      setCaptchaNonce((n) => n + 1);
      return;
    }
    await recordSignupConsent({ email: email.trim(), source: 'agent_signup', contactConsent, marketingConsent });
    setSignedIn(true);
    setAuthMsg('Account created — now request your agent profile below.');
  }

  async function requestProfile(e: React.FormEvent) {
    e.preventDefault();
    setRequestMsg('');
    setRequestError('');
    if (!contactConsent) {
      setRequestError('Please tick the required box so we may contact you about your agent profile request.');
      return;
    }
    setRequestBusy(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) throw new Error('Sign in first.');
      const res = await fetch('/api/agents/signup', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: normalizeHandle(handle),
          displayName,
          brokerage,
          phone,
          tagline,
          bio,
        }),
      });
      const json = (await res.json()) as { error?: string; handle?: string; status?: string };
      if (!res.ok) throw new Error(json.error || 'Could not send the request.');
      await recordSignupConsent({ email: session.user.email || '', source: 'agent_profile_request', contactConsent, marketingConsent });
      setRequestedHandle(json.handle || normalizeHandle(handle));
      setRequestMsg('Request received. An admin will review it before your profile appears on Findle.');
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Could not send the request.');
    } finally {
      setRequestBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10 text-white">
      <h1 className="text-[26px] font-bold">Become an agent on Findle</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Run your own clients inside your own private tenancy — your CRM, deal files, client app
        seats, launch digest and billing. Requests are reviewed by an admin before anything is
        published.
      </p>

      {requestedHandle ? (
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">Request pending</h2>
          <p className="mt-2 text-[15px] text-white/85">
            Your profile (@{requestedHandle}) is waiting for admin activation. It is not listed on{' '}
            <Link href="/agents" className="text-[#42E5F7] underline">/agents</Link> and cannot publish
            until then. We will show your workspace here once it is active.
          </p>
        </section>
      ) : signedIn === false ? (
        <form onSubmit={signUp} className="mt-6 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">1 · Create your Findle account</h2>
          <div>
            <label className={labelCls} htmlFor="signup-email">Email</label>
            <input id="signup-email" type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="signup-password">Password</label>
            <input id="signup-password" type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          </div>
          <SignupConsentBoxes dark contactConsent={contactConsent} marketingConsent={marketingConsent} onContactChange={setContactConsent} onMarketingChange={setMarketingConsent} requiredText="I agree Findle Global may contact me about my account." />
          {authMsg ? <p className="text-[14px] text-[#42E5F7]">{authMsg}</p> : null}
          {captcha.enabled && (
            <div className="flex justify-center">
              <CaptchaWidget key={captchaNonce} onToken={setCaptchaToken} />
            </div>
          )}
          <button type="submit" disabled={authBusy} className={btnCls}>{authBusy ? 'Creating…' : 'Create account'}</button>
          <p className="text-[13px] text-white/60">
            Already have an account? <Link href="/agents/login" className="text-[#42E5F7] underline">Sign in</Link> instead.
          </p>
        </form>
      ) : signedIn === true ? (
        <form onSubmit={requestProfile} className="mt-6 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">2 · Request your agent profile</h2>
          <div>
            <label className={labelCls} htmlFor="req-handle">Handle (public URL, lowercase)</label>
            <input id="req-handle" className={inputCls} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="e.g. samsharma" required />
          </div>
          <div>
            <label className={labelCls} htmlFor="req-name">Display name</label>
            <input id="req-name" className={inputCls} value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={120} />
          </div>
          <div>
            <label className={labelCls} htmlFor="req-brokerage">Brokerage (optional)</label>
            <input id="req-brokerage" className={inputCls} value={brokerage} onChange={(e) => setBrokerage(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="req-phone">Phone (optional)</label>
            <input id="req-phone" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="req-tagline">Tagline (optional)</label>
            <input id="req-tagline" className={inputCls} value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={200} />
          </div>
          <div>
            <label className={labelCls} htmlFor="req-bio">Bio (optional)</label>
            <textarea id="req-bio" className={inputCls} rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={2000} />
          </div>
          <SignupConsentBoxes dark contactConsent={contactConsent} marketingConsent={marketingConsent} onContactChange={setContactConsent} onMarketingChange={setMarketingConsent} requiredText="I agree Findle Global may contact me about my agent profile request." />
          {requestMsg ? <p className="text-[14px] text-[#42E5F7]">{requestMsg}</p> : null}
          {requestError ? <p className="text-[14px] text-red-300">{requestError}</p> : null}
          <button type="submit" disabled={requestBusy} className={btnCls}>
            {requestBusy ? 'Sending…' : 'Request agent profile'}
          </button>
        </form>
      ) : (
        <p className="mt-6 text-white/70">Loading…</p>
      )}
    </main>
  );
}
