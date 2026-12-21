'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, getRememberMe, setRememberMe } from '../../lib/supabase';
import { getCaptchaConfig, captchaOptions } from '../../lib/captcha';
import CaptchaWidget from '../components/CaptchaWidget';
import SignupConsentBoxes, { recordSignupConsent } from '../components/SignupConsentBoxes';
import { CONSENT_TEXT_VERSION } from '../../lib/consent-capture';
import Footer from '../components/Footer';
import { trackEvent } from '../../lib/analytics';

// Show/hide password eye (Dec 1, 2026 — Sam: no show-password button).
// Inline SVG, currentColor, no emoji.
function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-6.5 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <path d="m1 1 22 22" />
    </svg>
  );
}

// Client sign-in for Findle.global (Release 1).
// Email + password via Supabase Auth (lib/supabase.ts). The phone-OTP routes
// (/api/otp/send, /api/otp/verify) were NOT used: they verify a code but
// never create a Supabase Auth session, so they cannot power account saves
// under RLS. This page is for clients only — agents use /portal, admins use
// /admin/login.
//
// Nov 10, 2026 (Issues 1 + 3): the page honours ?mode=signup&next=…
// from the Finance plan page — sign-up starts in "Create account" mode
// and, once the user has a session, returns them to `next` (their plan)
// instead of always /my-move. `next` is validated to a same-site path.
// Sign-up passes emailRedirectTo to /auth/callback, which exchanges the
// confirmation code for a session — without it, the confirmation link
// had nowhere to land and "didn't work".
// Login never-stuck fix (Dec 17, 2026 — Sam stuck on "Please wait…"
// while Supabase was throttled): every auth call races a timeout so
// busy always clears with a retryable error instead of hanging.
const AUTH_TIMEOUT_MS = 15000;
function withTimeout<T>(promise: PromiseLike<T>, ms = AUTH_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Sign-in is taking too long — the server is busy. Please tap Sign in again.')), ms),
    ),
  ]);
}

function safeNext(raw: string | null): string {
  if (!raw) return '/my-move';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  return '/my-move';
}

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get('next'));

  // D7 (navigation plan, 2026-11-28): a broker signing in with no
  // explicit destination lands on her workspace (/mortgage), not the
  // client default (/my-move). The check reads the broker's OWN row
  // (RLS allows self-read); the /mortgage layout gate still enforces.
  const landingAfterLogin = async (userId: string): Promise<string> => {
    if (searchParams.get('next')) return next;
    const { data: broker } = await withTimeout(supabase
      .from('mortgage_brokers')
      .select('id')
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle(), 5000).catch(() => ({ data: null }));
    return broker ? '/mortgage' : next;
  };
  const confirmFailed = searchParams.get('auth') === 'confirm-failed';
  const [mode, setMode] = useState<'signin' | 'signup'>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin',
  );
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // Remember me (Dec 1, 2026 — Sam: no remember-me checkbox). Default
  // true = today's behaviour (400-day persistent cookie); synced from
  // localStorage after mount so server and client render the same first
  // paint (no hydration mismatch).
  const [rememberMe, setRememberMeState] = useState(true);
  // Phase 2: sign-up consent boxes, unticked — service required,
  // marketing optional. Sign-in mode never asks again.
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  useEffect(() => {
    setRememberMeState(getRememberMe());
  }, []);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  // CAPTCHA (Nov 26, 2026): widget renders only when a site key is set;
  // the token is sent with sign-in/sign-up and is single-use.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const captcha = getCaptchaConfig();

  useEffect(() => {
    withTimeout(supabase.auth.getSession(), 8000).then(({ data }) => {
      if (data?.session?.user?.email) setSignedInEmail(data.session.user.email);
    }).catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password needs to be at least 6 characters.');
      return;
    }
    if (mode === 'signup' && !contactConsent) {
      setError('Please tick the required box so we may contact you about your account.');
      return;
    }
    // Move 1 funnel: signup_start = a valid signup submit attempt;
    // source is the coarse ?src= surface label (no PII).
    if (mode === 'signup') {
      trackEvent('signup_start', { source: searchParams.get('src') ?? 'sign-in-page' });
    }
    setBusy(true);
    // Apply the remember-me choice BEFORE the auth call writes the
    // session cookie — lib/supabase.ts honours it on every cookie write
    // (sign-in and later refreshes).
    setRememberMe(rememberMe);
    try {
      if (mode === 'signin') {
        const { data, error: err } = await withTimeout(supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
          options: captchaOptions(captchaToken),
        }));
        if (err) throw err;
        if (data?.session) {
          router.push(data.user ? await landingAfterLogin(data.user.id) : next);
          return;
        }
        setNotice('Signed in — taking you back…');
        router.push(next);
      } else {
        const { data, error: err } = await withTimeout(supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            ...captchaOptions(captchaToken),
            data: {
              full_name: fullName.trim() || undefined,
              phone: phone.trim() || undefined,
              contact_consent: contactConsent,
              marketing_consent: marketingConsent,
              consent_at: new Date().toISOString(),
              consent_source: 'account_signup',
              consent_text_version: CONSENT_TEXT_VERSION,
              consent_channels: phone.trim() ? ['email', 'phone'] : ['email'],
            },
            // Confirmation link target: /auth/callback exchanges the
            // code for a session, then returns to `next` (the plan).
            // Requires Supabase Auth → Site URL https://findle.global
            // and Redirect URL https://findle.global/auth/callback
            // allowlisted — see app/auth/callback/route.ts.
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        }));
        if (err) throw err;
        await recordSignupConsent({ email: email.trim(), source: 'account_signup', contactConsent, marketingConsent });
        trackEvent('signup_complete', {
          source: searchParams.get('src') ?? 'sign-in-page',
        });
        if (data?.session) {
          // Email confirmation off: signed straight in.
          router.push(data.user ? await landingAfterLogin(data.user.id) : next);
          return;
        }
        // Email confirmation on: no session until the link is clicked.
        setNotice(
          'Account created — check your email for the confirmation link. After confirming, sign in here and you’ll return to where you left off.',
        );
        setMode('signin');
      }
    } catch (err: any) {
      setError(err?.message || 'Something went wrong. Please try again.');
      // CAPTCHA tokens are single-use — get a fresh one after a failure.
      setCaptchaToken(null);
      setCaptchaNonce((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSignedInEmail(null);
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[#F6F8F9] text-[#0B1533]">
      {/* Symmetry fix (2026-11-27): this page used to render its own
          navy header bar under SiteNavbar — two stacked headers. The
          bar is removed; SiteNavbar is the one header (its links cover
          Findle, Explore, My Move and Talk to Findle Expert). The auth surface is Futuristic White at source
          (2026-12-03: Sam saw blue on preview — no reliance on the
          .fw-app override layer for this page). */}
      <main className="max-w-xl mx-auto px-4 py-10 sm:py-14">
        <div className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-8 shadow-sm">
          {signedInEmail ? (
            <div className="text-center py-4">
              <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-[#E6F7FA] text-[#0A8EA3] flex items-center justify-center text-2xl font-bold">✓</div>
              <h2 className="type-h2 text-[24px] text-[#0B1533] mb-2">You&rsquo;re signed in</h2>
              <p className="type-body text-[15px] text-[#475467] mb-6">{signedInEmail}</p>
              <a
                href={next}
                className="inline-block px-7 py-3 rounded-full bg-[#0B1533] hover:bg-[#0A8EA3] text-white text-[14px] font-bold transition-colors"
              >
                {next === '/my-move' ? 'Go to My Move' : 'Continue →'}
              </a>
              <div>
                <button
                  type="button"
                  onClick={signOut}
                  className="mt-4 text-[13px] text-[#475467] underline underline-offset-2 hover:text-[#0B1533]"
                >
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <>
              <h2 className="type-h2 text-[26px] text-[#0B1533] mb-2">
                {mode === 'signin' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p className="type-body text-[15px] text-[#475467] mb-6">
                Ask anything. Find your place. Know your next move.
              </p>
              <p className="type-body text-[15px] text-[#475467] mb-6">
                {mode === 'signin'
                  ? 'Sign in to see your saved homes, requests and journey — on any device.'
                  : 'One account keeps your shortlist, requests and journey with you — on any device.'}
              </p>

              {/* Mode toggle */}
              <div className="flex gap-2 mb-6" role="tablist" aria-label="Sign in or create account">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => { setMode('signin'); setError(''); setNotice(''); }}
                  className={`flex-1 px-4 py-2.5 rounded-full text-[14px] font-bold transition-colors ${
                    mode === 'signin' ? 'bg-[#0B1533] text-white' : 'bg-white text-[#475467] border border-[#D0D5DD]'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => { setMode('signup'); setError(''); setNotice(''); }}
                  className={`flex-1 px-4 py-2.5 rounded-full text-[14px] font-bold transition-colors ${
                    mode === 'signup' ? 'bg-[#0B1533] text-white' : 'bg-white text-[#475467] border border-[#D0D5DD]'
                  }`}
                >
                  Create account
                </button>
              </div>

              {process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true' ? (
                <button type="button" onClick={async()=>{const {error:err}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:`${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`}});if(err)setError(err.message);}} className="w-full mb-3 px-7 py-3.5 rounded-full bg-white border border-[#D0D5DD] text-[#0B1533] text-[15px] font-bold">Continue with Google</button>
              ) : null}
              <button type="button" onClick={async()=>{if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())){setError('Enter your email first, then tap magic link.');return}setBusy(true);try{const {error:err}=await withTimeout(supabase.auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:`${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`}}));if(err)setError(err.message);else setNotice('Magic link sent — check your email. You will return to where you left off.');}catch(e:any){setError(e?.message||'Magic link failed — please try again.')}finally{setBusy(false)}}} className="w-full mb-5 px-7 py-3.5 rounded-full bg-[#E6F7FA] text-[#0B1533] text-[15px] font-bold">Email me a magic link</button>
              <form onSubmit={submit} noValidate autoComplete="on">
                {mode === 'signup' && (<>
                <label htmlFor="signin-name" className="block text-[13px] font-semibold text-[#475467] mb-1.5">Full name</label>
                <input id="signin-name" name="name" type="text" autoComplete="name" value={fullName} onChange={(e)=>setFullName(e.target.value)} placeholder="Your name" className="w-full bg-white border border-[#D0D5DD] rounded-2xl px-5 py-3.5 text-[16px] text-[#0B1533] outline-none focus:border-[#0A8EA3] mb-4"/>
                <label htmlFor="signin-phone" className="block text-[13px] font-semibold text-[#475467] mb-1.5">Phone <span className="font-normal">(optional)</span></label>
                <input id="signin-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(e)=>setPhone(e.target.value)} placeholder="905-555-0123" className="w-full bg-white border border-[#D0D5DD] rounded-2xl px-5 py-3.5 text-[16px] text-[#0B1533] outline-none focus:border-[#0A8EA3] mb-4"/>
                </>)}
                <label htmlFor="signin-email" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
                  Email
                </label>
                <input
                  id="signin-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full bg-white border border-[#D0D5DD] rounded-2xl px-5 py-3.5 text-[16px] text-[#0B1533] outline-none focus:border-[#0A8EA3] focus:ring-2 focus:ring-[#42E5F7]/40 placeholder:text-[#98A2B3] mb-4"
                />
                <label htmlFor="signin-password" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="signin-password" name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signin' ? 'Your password' : 'At least 6 characters'}
                    className="w-full bg-white border border-[#D0D5DD] rounded-2xl px-5 pr-12 py-3.5 text-[16px] text-[#0B1533] outline-none focus:border-[#0A8EA3] focus:ring-2 focus:ring-[#42E5F7]/40 placeholder:text-[#98A2B3]"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#0B1533] focus:outline-none focus:text-[#0A8EA3]"
                  >
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </div>
                {mode === 'signup' && (
                  <div className="mt-4">
                    <SignupConsentBoxes
                      contactConsent={contactConsent}
                      marketingConsent={marketingConsent}
                      onContactChange={setContactConsent}
                      onMarketingChange={setMarketingConsent}
                      requiredText="I agree Findle Global may contact me about my account."
                    />
                  </div>
                )}
                <label className="mt-3 flex items-center gap-2 text-[14px] text-[#475467] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMeState(e.target.checked)}
                    className="h-4 w-4 accent-[#42E5F7]"
                  />
                  Remember me
                </label>
                {mode === 'signin' && (
                  <p className="text-right mt-2">
                    <a href="/forgot-password" className="text-[13px] font-semibold text-[#0A8EA3] hover:underline">
                      Forgot password?
                    </a>
                  </p>
                )}

                {error && (
                  <p role="alert" className="mt-4 text-[14px] text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-2xl px-4 py-3">
                    {error}
                  </p>
                )}
                {confirmFailed && !error && (
                  <p role="alert" className="mt-4 text-[14px] text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-2xl px-4 py-3">
                    That confirmation link didn’t work — it may have expired or already been used. Sign in below, or create a new account.
                  </p>
                )}
                {notice && (
                  <p role="status" className="mt-4 text-[14px] text-[#067647] bg-[#ECFDF3] border border-[#ABEFC6] rounded-2xl px-4 py-3">
                    {notice}
                  </p>
                )}

                {captcha.enabled && (
                  <div className="flex justify-center mt-5">
                    <CaptchaWidget key={captchaNonce} onToken={setCaptchaToken} />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full mt-6 px-7 py-3.5 rounded-full bg-[#0B1533] hover:bg-[#0A8EA3] disabled:opacity-50 text-white text-[15px] font-bold transition-colors"
                >
                  {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
                </button>
              </form>

              <p className="text-center text-[12px] text-[#667085] mt-5">
                Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage
              </p>
            </>
          )}
        </div>

        <div className="mt-5 bg-[#E6F7FA] border border-[#B9F3FB] rounded-2xl px-5 py-4 text-center">
          <p className="type-body text-[14px] text-[#0B1533]">
            Just browsing? No account needed — you can still explore and save homes on this device.
            <br />
            <a href={next} className="font-semibold text-[#0A8EA3] underline underline-offset-2">Continue as guest →</a>
          </p>
        </div>
      </main>
      {/* Symmetry fix (2026-11-27): the sign-in page had no footer —
          it is the landing page of the /my-move → /my guest path. */}
      <Footer />
    </div>
  );
}

// useSearchParams() requires a Suspense boundary in Next.js — the page
// itself is the boundary so ?mode=signup&next=… works on first load.
export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F6F8F9] flex items-center justify-center">
          <p className="text-[15px] text-[#475467]">Loading…</p>
        </div>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
