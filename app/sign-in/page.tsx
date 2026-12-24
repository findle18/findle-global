'use client';

// Signup Phase 2 (Dec 22, 2026): email-first join.
// - Create-account links / header "Sign in / Join" (new device) open
//   the Create form; known devices open Sign in.
// - Order: Google (only when NEXT_PUBLIC_GOOGLE_AUTH_ENABLED — hidden
//   until Sam's Google Cloud setup, see PHASE2-REPORT), email +
//   "Email me a sign-in link", small "Use a password instead".
// - Email only first step (no name/phone); optional profile after.
// - CASL: service box required for account, marketing unticked and
//   never required; choice + page + wording recorded (consent ledger).
// - Errors never reveal whether an account exists. Link resend has a
//   30s cooldown on top of Supabase rate limits + CAPTCHA (when keyed).
// - Returns to `next` (same-site only); guest saves copied to account.
import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, getRememberMe, setRememberMe } from '../../lib/supabase';
import { getCaptchaConfig, captchaOptions } from '../../lib/captcha';
import CaptchaWidget from '../components/CaptchaWidget';
import SignupConsentBoxes, { recordSignupConsent } from '../components/SignupConsentBoxes';
import { CONSENT_TEXT_VERSION, MARKETING_CONSENT_TEXT } from '../../lib/consent-capture';
import Footer from '../components/Footer';
import { trackEvent } from '../../lib/analytics';
import { ALERT_PROMISE, genericAuthError, pageTypeForPath, parseAccountSource, safeNext } from '../../lib/signup-phase2';

const AUTH_TIMEOUT_MS = 15000;
function withTimeout<T>(promise: PromiseLike<T>, ms = AUTH_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}
const KNOWN_DEVICE_KEY = 'findle_known_device';
const inputCls = 'w-full bg-white border border-[#D0D5DD] rounded-2xl px-5 py-3.5 text-[16px] text-[#0B1533] outline-none focus:border-[#0A8EA3] focus:ring-2 focus:ring-[#42E5F7]/40 placeholder:text-[#98A2B3] mb-4';
const labelCls = 'block text-[13px] font-semibold text-[#475467] mb-1.5';

async function copyGuestSaves(accessToken: string): Promise<number> {
  let copied = 0;
  try {
    const ids = new Set<string>();
    const titles = new Map<string, string>();
    try {
      for (const r of JSON.parse(localStorage.getItem('mymove_saved') || '[]')) {
        const id = r?.listing_id || r?.id;
        if (typeof id === 'string' && !id.startsWith('local-')) { ids.add(id); if (r.listing_title) titles.set(id, r.listing_title); }
        else if (typeof id === 'string') { const bare = id.replace(/^local-/, ''); ids.add(bare); if (r.listing_title) titles.set(bare, r.listing_title); }
      }
    } catch {}
    try { for (const id of JSON.parse(localStorage.getItem('findle-saved-homes') || '[]')) if (typeof id === 'string') ids.add(id); } catch {}
    for (const listingId of [...ids].slice(0, 50)) {
      const r = await fetch('/api/save-home', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ listingId, title: titles.get(listingId) || null, source: 'guest-copy' }) }).catch(() => null);
      if (r?.ok) copied += 1;
    }
  } catch { /* guest saves stay on device; My Move also merges */ }
  return copied;
}

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get('next'));
  const src = searchParams.get('src') ?? 'sign-in-page';
  const pageType = pageTypeForPath(next);
  const [mode, setMode] = useState<'signin' | 'signup'>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPasswordField, setShowPasswordField] = useState(false);
  const [rememberMe, setRememberMeState] = useState(true);
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [showProfile, setShowProfile] = useState(searchParams.get('profile') === '1');
  const [profile, setProfile] = useState({ name: '', city: '', budget: '', homeType: '', phone: '' });
  const [profileMarketing, setProfileMarketing] = useState(false); // Google/link signups get same CASL choice
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const captcha = getCaptchaConfig();
  const startedRef = useRef(false);
  const confirmFailed = searchParams.get('auth') === 'confirm-failed';

  useEffect(() => {
    setRememberMeState(getRememberMe());
    // Default tab is Sign in; Create account only with mode=signup.
    // Capture account source once per session (landing/referrer/UTM).
    try {
      if (!sessionStorage.getItem('findle_account_source')) {
        sessionStorage.setItem('findle_account_source', JSON.stringify(
          parseAccountSource(window.location.href, document.referrer, src)));
      }
    } catch {}
    withTimeout(supabase.auth.getSession(), 8000).then(({ data }) => {
      if (data?.session?.user?.email) setSignedInEmail(data.session.user.email);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const landingAfterLogin = async (userId: string): Promise<string> => {
    if (searchParams.get('next')) return next;
    const { data: broker } = await withTimeout(supabase.from('mortgage_brokers')
      .select('id').eq('user_id', userId).eq('status', 'active').maybeSingle(), 5000)
      .catch(() => ({ data: null }));
    return broker ? '/mortgage' : next;
  };

  const afterSession = async (session: any, user: any, method: string, isSignup: boolean) => {
    try { localStorage.setItem(KNOWN_DEVICE_KEY, '1'); } catch {}
    if (session?.access_token) {
      const copied = await copyGuestSaves(session.access_token);
      if (copied > 0) trackEvent('save_project', { page_type: pageType, method: 'guest_copy' });
    }
    trackEvent(isSignup ? 'sign_up' : 'login', { method, page_type: pageType, source: src });
    if (isSignup && !user?.user_metadata?.profile_done) { setSignedInEmail(user?.email ?? email); setShowProfile(true); return; }
    router.push(user ? await landingAfterLogin(user.id) : next);
  };

  const recordSourceAndConsent = async () => {
    await recordSignupConsent({ email: email.trim(), source: 'account_signup', contactConsent, marketingConsent });
    try {
      const stored = sessionStorage.getItem('findle_account_source');
      await fetch('/api/account-source', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), landingUrl: window.location.href,
          referrer: document.referrer, source: src, stored: stored ? JSON.parse(stored) : null }) });
    } catch {}
  };

  const validEmail = () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const beginSignup = () => {
    if (mode === 'signup' && !startedRef.current) {
      startedRef.current = true;
      trackEvent('sign_up_start', { page_type: pageType, source: src });
    }
  };

  const sendLink = async () => {
    setError(''); setNotice('');
    if (!validEmail()) { setError('Please enter a valid email address.'); return; }
    if (mode === 'signup' && !contactConsent) {
      setError('Please tick the required box so we may contact you about your account.'); return;
    }
    if (cooldown > 0) return;
    beginSignup();
    setBusy(true); setRememberMe(rememberMe);
    try {
      const { error: err } = await withTimeout(supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          ...captchaOptions(captchaToken),
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          data: mode === 'signup' ? {
            contact_consent: contactConsent, marketing_consent: marketingConsent,
            consent_at: new Date().toISOString(), consent_source: 'account_signup',
            consent_text_version: CONSENT_TEXT_VERSION, consent_page: '/sign-in',
            consent_wording: marketingConsent ? MARKETING_CONSENT_TEXT : '',
          } : undefined,
        },
      }));
      if (err) throw err;
      if (mode === 'signup') {
        await recordSourceAndConsent();
        trackEvent('sign_up', { method: 'email_link', page_type: pageType, source: src });
      }
      setCooldown(30);
      setNotice('Check your email — we sent a sign-in link. It returns you to where you left off. (No password needed.)');
    } catch (err: any) {
      setError(genericAuthError(err?.message, 'link'));
      setCaptchaToken(null); setCaptchaNonce((n) => n + 1);
    } finally { setBusy(false); }
  };

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setNotice('');
    if (!validEmail()) { setError('Please enter a valid email address.'); return; }
    if (password.length < 6) { setError('Password needs to be at least 6 characters.'); return; }
    if (mode === 'signup' && !contactConsent) {
      setError('Please tick the required box so we may contact you about your account.'); return;
    }
    beginSignup();
    setBusy(true); setRememberMe(rememberMe);
    try {
      if (mode === 'signin') {
        const { data, error: err } = await withTimeout(supabase.auth.signInWithPassword({
          email: email.trim(), password, options: captchaOptions(captchaToken) }));
        if (err) throw err;
        if (data?.session) { await afterSession(data.session, data.user, 'password', false); return; }
        router.push(next);
      } else {
        const { data, error: err } = await withTimeout(supabase.auth.signUp({
          email: email.trim(), password,
          options: { ...captchaOptions(captchaToken),
            data: { contact_consent: contactConsent, marketing_consent: marketingConsent,
              consent_at: new Date().toISOString(), consent_source: 'account_signup',
              consent_text_version: CONSENT_TEXT_VERSION, consent_page: '/sign-in',
              consent_wording: marketingConsent ? MARKETING_CONSENT_TEXT : '' },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
        }));
        if (err) throw err;
        await recordSourceAndConsent();
        if (data?.session) { await afterSession(data.session, data.user, 'password', true); return; }
        trackEvent('sign_up', { method: 'password', page_type: pageType, source: src });
        setNotice('Almost there — check your email for the confirmation link. After confirming, you’ll return to where you left off.');
        setMode('signin');
      }
    } catch (err: any) {
      setError(genericAuthError(err?.message, mode));
      setCaptchaToken(null); setCaptchaNonce((n) => n + 1);
    } finally { setBusy(false); }
  };

  const saveProfile = async (skip: boolean) => {
    setBusy(true);
    try {
      await supabase.auth.updateUser({ data: skip ? { profile_done: true } : {
        profile_done: true, full_name: profile.name.trim() || undefined,
        city: profile.city.trim() || undefined, budget: profile.budget || undefined,
        home_type: profile.homeType || undefined, phone: profile.phone.trim() || undefined } });
      if (signedInEmail) await recordSignupConsent({ email: signedInEmail, source: 'account_signup', contactConsent: true, marketingConsent: profileMarketing });
    } catch {}
    setBusy(false); setShowProfile(false);
    router.push(next);
  };

  const signOut = async () => { await supabase.auth.signOut(); setSignedInEmail(null); router.refresh(); };

  return (
    <div className="min-h-screen bg-[#F6F8F9] text-[#0B1533]">
      <main className="max-w-xl mx-auto px-4 py-10 sm:py-14">
        <div className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-8 shadow-sm">
          {signedInEmail && showProfile ? (
            <div>
              <h2 className="type-h2 text-[24px] text-[#0B1533] mb-2">Make Findle yours <span className="text-[14px] text-[#475467]">(optional)</span></h2>
              <p className="type-body text-[15px] text-[#475467] mb-6">A few details help us match homes and alerts. Skip anytime.</p>
              <label htmlFor="profile-name" className={labelCls}>Name</label>
              <input id="profile-name" autoComplete="name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className={inputCls} placeholder="Your name" />
              <label htmlFor="profile-city" className={labelCls}>City you’re looking in</label>
              <input id="profile-city" value={profile.city} onChange={(e) => setProfile({ ...profile, city: e.target.value })} className={inputCls} placeholder="e.g. Brampton" />
              <label htmlFor="profile-budget" className={labelCls}>Budget</label>
              <select id="profile-budget" value={profile.budget} onChange={(e) => setProfile({ ...profile, budget: e.target.value })} className={inputCls}>
                <option value="">Prefer not to say</option><option>Under $600K</option><option>$600K–$800K</option>
                <option>$800K–$1M</option><option>$1M–$1.5M</option><option>$1.5M+</option>
              </select>
              <label htmlFor="profile-type" className={labelCls}>Home type</label>
              <select id="profile-type" value={profile.homeType} onChange={(e) => setProfile({ ...profile, homeType: e.target.value })} className={inputCls}>
                <option value="">No preference</option><option>Detached</option><option>Semi-detached</option>
                <option>Townhouse</option><option>Condo</option>
              </select>
              <label htmlFor="profile-phone" className={labelCls}>Phone <span className="font-normal">(optional)</span></label>
              <input id="profile-phone" type="tel" autoComplete="tel" inputMode="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className={inputCls} placeholder="905-555-0123" />
              <label className="flex items-start gap-2 text-[13px] leading-snug text-[#475467] mb-4">
                <input type="checkbox" checked={profileMarketing} onChange={(e) => setProfileMarketing(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#0A8EA3]" />
                <span><span className="font-semibold text-[#0B1533]">Optional:</span> {MARKETING_CONSENT_TEXT} (Creating your account does not depend on this.)</span>
              </label>
              <button type="button" disabled={busy} onClick={() => saveProfile(false)}
                className="w-full px-7 py-3.5 rounded-full bg-[#0B1533] hover:bg-[#0A8EA3] disabled:opacity-50 text-white text-[15px] font-bold">Save and continue</button>
              <button type="button" disabled={busy} onClick={() => saveProfile(true)}
                className="w-full mt-3 text-[14px] font-semibold text-[#475467] underline underline-offset-2">Skip</button>
            </div>
          ) : signedInEmail ? (
            <div className="text-center py-4">
              <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-[#E6F7FA] text-[#0A8EA3] flex items-center justify-center text-2xl font-bold">✓</div>
              <h2 className="type-h2 text-[24px] text-[#0B1533] mb-2">You&rsquo;re signed in</h2>
              <p className="type-body text-[15px] text-[#475467] mb-6">{signedInEmail}</p>
              <a href={next} className="inline-block px-7 py-3 rounded-full bg-[#0B1533] hover:bg-[#0A8EA3] text-white text-[14px] font-bold transition-colors">
                {next === '/my-move' ? 'Go to My Move' : 'Continue →'}</a>
              <div><button type="button" onClick={signOut} className="mt-4 text-[13px] text-[#475467] underline underline-offset-2 hover:text-[#0B1533]">Sign out</button></div>
            </div>
          ) : (
            <>
              <h2 className="type-h2 text-[26px] text-[#0B1533] mb-2">
                {mode === 'signup' ? 'Create your free Findle account' : 'Welcome back'}
              </h2>
              <p className="type-body text-[15px] text-[#475467] mb-6">
                {mode === 'signup' ? ALERT_PROMISE
                  : 'Sign in to see your saved homes, alerts and journey — on any device.'}
              </p>
              <div className="flex gap-2 mb-6" role="tablist" aria-label="Sign in or create account">
                {(['signin', 'signup'] as const).map((m) => (
                  <button key={m} type="button" role="tab" aria-selected={mode === m}
                    onClick={() => { setMode(m); setError(''); setNotice(''); }}
                    className={`flex-1 px-4 py-2.5 rounded-full text-[14px] font-bold transition-colors ${mode === m ? 'bg-[#0B1533] text-white' : 'bg-white text-[#475467] border border-[#D0D5DD]'}`}>
                    {m === 'signin' ? 'Sign in' : 'Create account'}
                  </button>
                ))}
              </div>

              {process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true' ? (
                <button type="button" onClick={async () => {
                    beginSignup();
                    // Dec 23, 2026: remember the destination in case
                    // Supabase falls back to the Site URL (/?code=...);
                    // RecoveryRedirect reads this instead of assuming
                    // a password recovery. Allowlist wildcards should
                    // prevent that landing, this is the belt-and-braces.
                    try { localStorage.setItem('findle_auth_next', next); } catch {}
                    const { error: err } = await supabase.auth.signInWithOAuth({ provider: 'google',
                      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
                    if (err) setError(genericAuthError(err.message, mode));
                  }}
                  className="w-full mb-3 px-7 py-3.5 rounded-full bg-white border border-[#D0D5DD] text-[#0B1533] text-[15px] font-bold">
                  Continue with Google</button>
              ) : null}

              <label htmlFor="signin-email" className={labelCls}>Email</label>
              <input id="signin-email" name="email" type="email" autoComplete="email" inputMode="email" required
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputCls} />

              {mode === 'signup' && (
                <div className="mb-4">
                  <SignupConsentBoxes contactConsent={contactConsent} marketingConsent={marketingConsent}
                    onContactChange={setContactConsent} onMarketingChange={setMarketingConsent}
                    requiredText="I agree Findle Global may contact me about my account." />
                </div>
              )}

              {captcha.enabled && (
                <div className="flex justify-center mb-4"><CaptchaWidget key={captchaNonce} onToken={setCaptchaToken} /></div>
              )}

              <button type="button" onClick={sendLink} disabled={busy || cooldown > 0}
                className="w-full px-7 py-3.5 rounded-full bg-[#0B1533] hover:bg-[#0A8EA3] disabled:opacity-50 text-white text-[15px] font-bold transition-colors">
                {busy ? 'Please wait…' : cooldown > 0 ? `Link sent — resend in ${cooldown}s` : 'Email me a sign-in link'}
              </button>

              {!showPasswordField ? (
                <p className="text-center mt-4">
                  <button type="button" onClick={() => setShowPasswordField(true)}
                    className="text-[13px] font-semibold text-[#475467] underline underline-offset-2">
                    Use a password instead</button>
                </p>
              ) : (
                <form onSubmit={submitPassword} noValidate autoComplete="on" className="mt-5">
                  <label htmlFor="signin-password" className={labelCls}>Password</label>
                  <input id="signin-password" name="password" type="password"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required minLength={6}
                    value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signin' ? 'Your password' : 'At least 6 characters'} className={inputCls} />
                  <label className="flex items-center gap-2 text-[14px] text-[#475467] cursor-pointer select-none">
                    <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMeState(e.target.checked)} className="h-4 w-4 accent-[#42E5F7]" />
                    Remember me</label>
                  {mode === 'signin' && (
                    <p className="text-right mt-2"><a href="/forgot-password" className="text-[13px] font-semibold text-[#0A8EA3] hover:underline">Forgot password?</a></p>
                  )}
                  <button type="submit" disabled={busy}
                    className="w-full mt-4 px-7 py-3.5 rounded-full bg-white border border-[#0B1533] disabled:opacity-50 text-[#0B1533] text-[15px] font-bold">
                    {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in with password' : 'Create account with password'}
                  </button>
                </form>
              )}

              {error && <p role="alert" className="mt-4 text-[14px] text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-2xl px-4 py-3">{error}</p>}
              {confirmFailed && !error && (
                <p role="alert" className="mt-4 text-[14px] text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-2xl px-4 py-3">
                  That link didn’t work — it may have expired or already been used. Email yourself a fresh sign-in link above.</p>
              )}
              {notice && <p role="status" className="mt-4 text-[14px] text-[#067647] bg-[#ECFDF3] border border-[#ABEFC6] rounded-2xl px-4 py-3">{notice}</p>}

              <p className="text-center text-[12px] text-[#667085] mt-5">
                Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage</p>
            </>
          )}
        </div>
        <div className="mt-5 bg-[#E6F7FA] border border-[#B9F3FB] rounded-2xl px-5 py-4 text-center">
          <p className="type-body text-[14px] text-[#0B1533]">
            Just browsing? No account needed — you can still explore and save homes on this device.<br />
            <a href={next} className="font-semibold text-[#0A8EA3] underline underline-offset-2">Continue as guest →</a>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F6F8F9] flex items-center justify-center">
      <p className="text-[15px] text-[#475467]">Loading…</p></div>}>
      <SignInContent />
    </Suspense>
  );
}
