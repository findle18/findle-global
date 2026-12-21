// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4, Flow D).
// /providers/apply — provider application. The visitor signs up for a
// Findle account (email + password, real Supabase Auth) and then
// applies. The application creates a PENDING profile only — never
// listed, never publishable — until an admin verifies the licence
// (regulated categories) and publishes it. The page shows the pending
// state honestly when the account already has an application.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { getCaptchaConfig, captchaOptions } from '../../../lib/captcha';
import CaptchaWidget from '../../components/CaptchaWidget';
import SignupConsentBoxes, { recordSignupConsent } from '../../components/SignupConsentBoxes';
import { CONSENT_TEXT_VERSION } from '../../../lib/consent-capture';
import {
  PROVIDER_APPLICATION_CATEGORIES,
  PROVIDER_LISTING_TIER_PRICING,
  PROVIDER_PAY_PER_INTRO_PRICING,
  providerCategoryNeedsLicence,
  validateProviderApplication,
} from '../../../lib/providers';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

export default function ProviderApplyClient() {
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
  const [existingStatus, setExistingStatus] = useState<string | null>(null);
  const [existingName, setExistingName] = useState('');

  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState('');
  const [serviceArea, setServiceArea] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [licenceNumber, setLicenceNumber] = useState('');
  const [licenceRegulator, setLicenceRegulator] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [applyMsg, setApplyMsg] = useState('');
  const [applyError, setApplyError] = useState('');
  const [applyBusy, setApplyBusy] = useState(false);
  // Phase 2: unticked service (required) + marketing (optional) boxes
  // on both steps.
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
          .from('provider_profiles')
          .select('business_name, status')
          .eq('owner_user_id', session.user.id)
          .maybeSingle();
        if (profile) {
          const p = profile as { business_name: string; status: string };
          setExistingStatus(p.status);
          setExistingName(p.business_name);
        }
      }
    }
    check().catch(() => setSignedIn(false));
  }, []);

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
          consent_source: 'provider_signup',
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
    await recordSignupConsent({ email: email.trim(), source: 'provider_signup', contactConsent, marketingConsent });
    setSignedIn(true);
    setAuthMsg('Account created — now apply below.');
  }

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    setApplyMsg('');
    setApplyError('');
    const validationError = validateProviderApplication({
      businessName,
      category,
      serviceArea,
      contactName,
      phone,
      email: contactEmail,
      website,
      licenceNumber,
      licenceRegulator,
      photoUrl,
      logoUrl,
    });
    if (validationError) {
      setApplyError(validationError);
      return;
    }
    if (!contactConsent) {
      setApplyError('Please tick the required box so we may contact you about your provider application.');
      return;
    }
    setApplyBusy(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) throw new Error('Sign in first.');
      const res = await fetch('/api/providers/apply', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName,
          category,
          serviceArea,
          contactName,
          phone,
          email: contactEmail,
          website,
          licenceNumber,
          licenceRegulator,
          photoUrl,
          logoUrl,
        }),
      });
      const json = (await res.json()) as { error?: string; status?: string };
      if (!res.ok) throw new Error(json.error || 'Could not send the application.');
      await recordSignupConsent({ email: contactEmail.trim() || session.user.email || '', source: 'provider_application', contactConsent, marketingConsent });
      setExistingStatus(json.status || 'pending');
      setExistingName(businessName);
      setApplyMsg('Application received. An admin will review it before your listing appears on Findle.');
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : 'Could not send the application.');
    } finally {
      setApplyBusy(false);
    }
  }

  const licenceRequired = providerCategoryNeedsLicence(category);

  return (
    <main className="mx-auto max-w-xl px-4 py-10 text-white">
      <h1 className="text-[26px] font-bold">Apply as a provider on Findle</h1>
      <p className="mt-1 text-[14px] text-white/70">
        List your business in the providers directory and at the moments buyers need you — for example, movers
        in the closing checklist. Applications are reviewed by an admin before anything is published.
      </p>
      <p className="mt-3 text-[13px] text-white/60">
        Listing tiers: {PROVIDER_LISTING_TIER_PRICING}. Pay-per-introduction (future):{' '}
        {PROVIDER_PAY_PER_INTRO_PRICING}. No payment is taken now.
      </p>

      {existingStatus === 'pending' ? (
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">Application pending</h2>
          <p className="mt-2 text-[15px] text-white/85">
            Your application for {existingName} is waiting for admin verification. It is not listed in the
            directory and cannot be published until then. You can follow its status in your{' '}
            <Link href="/providers/me" className="text-[#42E5F7] underline">provider dashboard</Link>.
          </p>
        </section>
      ) : existingStatus === 'active' || existingStatus === 'published' ? (
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">You are listed</h2>
          <p className="mt-2 text-[15px] text-white/85">
            {existingName} is published in the providers directory. Manage it in your{' '}
            <Link href="/providers/me" className="text-[#42E5F7] underline">provider dashboard</Link>.
          </p>
        </section>
      ) : existingStatus === 'suspended' ? (
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">Listing suspended</h2>
          <p className="mt-2 text-[15px] text-white/85">
            {existingName} is suspended while an open complaint is reviewed. See the status in your{' '}
            <Link href="/providers/me" className="text-[#42E5F7] underline">provider dashboard</Link>.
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
            Already have an account? <Link href="/sign-in" className="text-[#42E5F7] underline">Sign in</Link> instead.
          </p>
        </form>
      ) : signedIn === true ? (
        <form onSubmit={apply} className="mt-6 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">2 · Your business</h2>
          <div>
            <label className={labelCls} htmlFor="app-business">Business name</label>
            <input id="app-business" className={inputCls} value={businessName} onChange={(e) => setBusinessName(e.target.value)} required maxLength={120} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-category">Category</label>
            <select id="app-category" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} required>
              <option value="">Choose a category</option>
              {PROVIDER_APPLICATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="app-area">Service area</label>
            <input id="app-area" className={inputCls} value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} placeholder="e.g. Greater Toronto Area" maxLength={200} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-contact">Contact name</label>
            <input id="app-contact" className={inputCls} value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={120} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-phone">Phone</label>
            <input id="app-phone" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-email">Contact email</label>
            <input id="app-email" type="email" className={inputCls} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} maxLength={200} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-website">Website</label>
            <input id="app-website" className={inputCls} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="example.com or https://example.com" maxLength={200} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-licence">
              Licence / registration number{licenceRequired ? ' (required for this category)' : ''}
            </label>
            <input id="app-licence" className={inputCls} value={licenceNumber} onChange={(e) => setLicenceNumber(e.target.value)} required={licenceRequired} maxLength={100} />
            <p className="mt-1 text-[13px] text-white/60">
              For mortgage, legal and insurance providers this number is verified by an admin before your
              listing can be published.
            </p>
          </div>
          <div>
            <label className={labelCls} htmlFor="app-regulator">Licence regulator (optional)</label>
            <input id="app-regulator" className={inputCls} value={licenceRegulator} onChange={(e) => setLicenceRegulator(e.target.value)} placeholder="e.g. FSRA" maxLength={200} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-photo">Photo URL (optional)</label>
            <input id="app-photo" className={inputCls} value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="https://…" maxLength={500} />
          </div>
          <div>
            <label className={labelCls} htmlFor="app-logo">Logo URL (optional)</label>
            <input id="app-logo" className={inputCls} value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://…" maxLength={500} />
          </div>
          <SignupConsentBoxes dark contactConsent={contactConsent} marketingConsent={marketingConsent} onContactChange={setContactConsent} onMarketingChange={setMarketingConsent} requiredText="I agree Findle Global may contact me about my provider application." />
          {applyMsg ? <p className="text-[14px] text-[#42E5F7]">{applyMsg}</p> : null}
          {applyError ? <p className="text-[14px] text-red-300">{applyError}</p> : null}
          <button type="submit" disabled={applyBusy} className={btnCls}>
            {applyBusy ? 'Sending…' : 'Submit application'}
          </button>
        </form>
      ) : (
        <p className="mt-6 text-white/70">Loading…</p>
      )}
      <button type="button" onClick={() => router.push('/providers')} className="mt-6 text-[14px] text-white/60 underline">
        Back to Providers
      </button>
    </main>
  );
}
