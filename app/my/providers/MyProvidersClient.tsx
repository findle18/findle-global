// Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2 / §4.4).
// /my/providers — Providers directory (read side): categories
// (Mortgage, Legal, Moving, Home services); every card labelled
// "Listed provider" or "Featured provider — advertising"; licence
// numbers shown for regulated categories; the enquiry button creates
// a consented introduction, nothing more (POST
// /api/my/provider-enquiry — contact details + provider reference
// only, never financial details).
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import ConsentLinks from '../../components/ConsentLinks';
import {
  PROVIDER_CATEGORIES,
  PROVIDER_ENQUIRY_MARKETING_CONSENT_TEXT,
  PROVIDER_ENQUIRY_SERVICE_CONSENT_TEXT,
  providerLabel,
  providerNeedsLicence,
  validateProviderEnquiry,
  type ProviderCategory,
  type ProviderProfile,
} from '../../../lib/client-app';

export default function MyProvidersClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [category, setCategory] = useState<'All' | ProviderCategory>('All');
  const [enquiryFor, setEnquiryFor] = useState<ProviderProfile | null>(null);
  const [complaintFor, setComplaintFor] = useState<ProviderProfile | null>(null);
  const [complaintName, setComplaintName] = useState('');
  const [complaintText, setComplaintText] = useState('');
  const [complaintBusy, setComplaintBusy] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('provider_profiles')
      .select('*')
      .in('status', ['published', 'active'])
      .order('featured', { ascending: false })
      .order('business_name', { ascending: true });
    setProviders((data || []) as ProviderProfile[]);
  }, []);

  useEffect(() => {
    async function gate() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push('/sign-in?next=/my/providers');
        return;
      }
      setUserEmail(user.email || '');
      await load();
      setLoading(false);
    }
    gate();
  }, [router, load]);

  async function submitEnquiry(e: React.FormEvent) {
    e.preventDefault();
    if (!enquiryFor) return;
    setError('');
    setNotice('');
    const validationError = validateProviderEnquiry({
      providerId: enquiryFor.id,
      clientName: name,
      clientEmail: userEmail,
      clientPhone: phone,
      serviceConsent,
      marketingConsent,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    setBusy(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Your session expired — please sign in again.');
      const res = await fetch('/api/my/provider-enquiry', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: enquiryFor.id,
          clientName: name,
          clientEmail: userEmail,
          clientPhone: phone,
          serviceConsent,
          marketingConsent,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not send the introduction.');
      setNotice(`Introduction sent to ${enquiryFor.business_name}. They will contact you directly.`);
      setEnquiryFor(null);
      setServiceConsent(false);
      setMarketingConsent(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the introduction.');
    } finally {
      setBusy(false);
    }
  }

  async function submitComplaint(e: React.FormEvent) {
    e.preventDefault();
    if (!complaintFor) return;
    setError('');
    setNotice('');
    if (!complaintName.trim()) {
      setError('Your name is required to report a problem.');
      return;
    }
    if (complaintText.trim().length < 1 || complaintText.trim().length > 2000) {
      setError('Describe the problem in 1–2000 characters.');
      return;
    }
    setComplaintBusy(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Your session expired — please sign in again.');
      const res = await fetch('/api/providers/complaints', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: complaintFor.id,
          clientName: complaintName,
          text: complaintText,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not record the complaint.');
      setNotice(
        `Complaint recorded for ${complaintFor.business_name}. The listing has been taken down while it is reviewed.`,
      );
      setComplaintFor(null);
      setComplaintText('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the complaint.');
    } finally {
      setComplaintBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 text-white">
        <h1 className="text-[26px] font-bold">Providers</h1>
        <p className="mt-2 text-white/70">Loading providers…</p>
      </main>
    );
  }

  const shown = category === 'All' ? providers : providers.filter((p) => p.category === category);

  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">Providers</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Mortgage, legal, moving and home-service providers. Every listing is labelled — a featured listing is
        advertising, never a recommendation. An enquiry shares only your contact details with that provider.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}

      <div className="mt-6 flex flex-wrap gap-2">
        {(['All', ...PROVIDER_CATEGORIES] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${
              category === c ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-white/70'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <section className="mt-6 space-y-4">
        {shown.length === 0 ? (
          <p className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
            No providers listed in this category yet.
          </p>
        ) : (
          shown.map((p) => (
            <article key={p.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-bold">{p.business_name}</h2>
                  <p className="mt-1 text-[13px] text-white/60">
                    {p.category}
                    {p.service_area ? ` · ${p.service_area}` : ''}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-[#263C6D] px-3 py-1 text-[12px] font-semibold text-[#42E5F7]">
                  {providerLabel(p)}
                </span>
              </div>
              {p.contact_name ? <p className="mt-2 text-[14px] text-white/85">{p.contact_name}</p> : null}
              <p className="mt-1 text-[14px] text-white/85">
                {[p.phone, p.email, p.website].filter(Boolean).join(' · ') || 'Contact details not published.'}
              </p>
              {providerNeedsLicence(p.category) ? (
                <p className="mt-2 text-[13px] text-white/70">
                  {p.licence_number
                    ? `Licence / registration: ${p.licence_number}${p.licence_regulator ? ` (${p.licence_regulator})` : ''}`
                    : 'Licence / registration number not published.'}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setEnquiryFor(p);
                  setError('');
                  setNotice('');
                }}
                className="mt-4 rounded-full bg-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#060D36]"
              >
                Ask for an introduction
              </button>

              {enquiryFor?.id === p.id ? (
                <form onSubmit={submitEnquiry} className="mt-4 rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
                  <h3 className="text-[15px] font-bold">Introduction to {p.business_name}</h3>
                  <p className="mt-1 text-[13px] text-white/70">
                    Only your name, email and phone number are shared — no financial details.
                  </p>
                  <label className="mt-3 block text-[13px] font-semibold">
                    Your name
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-[#263C6D] bg-[#0E144E] px-3 py-2.5 text-[15px] text-white"
                    />
                  </label>
                  <p className="mt-2 text-[13px] text-white/70">Email: {userEmail} (your signed-in account)</p>
                  <label className="mt-2 block text-[13px] font-semibold">
                    Phone (optional)
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#263C6D] bg-[#0E144E] px-3 py-2.5 text-[15px] text-white"
                    />
                  </label>
                  <label className="mt-3 flex gap-2 text-[13px] text-white/85">
                    <input
                      type="checkbox"
                      checked={serviceConsent}
                      onChange={(e) => setServiceConsent(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>{PROVIDER_ENQUIRY_SERVICE_CONSENT_TEXT}</span>
                  </label>
                  <label className="mt-2 flex gap-2 text-[13px] text-white/85">
                    <input
                      type="checkbox"
                      checked={marketingConsent}
                      onChange={(e) => setMarketingConsent(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>{PROVIDER_ENQUIRY_MARKETING_CONSENT_TEXT}</span>
                  </label>
                  <ConsentLinks className="mt-2" />
                  <div className="mt-3 flex gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#060D36] disabled:opacity-50"
                    >
                      Send introduction
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnquiryFor(null)}
                      className="rounded-full border border-[#263C6D] px-5 py-2.5 text-[14px] font-semibold text-white/80"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  setComplaintFor(p);
                  setError('');
                  setNotice('');
                }}
                className="mt-3 text-[13px] font-semibold text-white/60 underline"
              >
                Report a problem with this listing
              </button>

              {complaintFor?.id === p.id ? (
                <form onSubmit={submitComplaint} className="mt-3 rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
                  <h3 className="text-[15px] font-bold">Report a problem with {p.business_name}</h3>
                  <p className="mt-1 text-[13px] text-white/70">
                    An open complaint takes the listing down while it is reviewed. Your name and email are
                    shared with Findle only — never with the provider.
                  </p>
                  <label className="mt-3 block text-[13px] font-semibold">
                    Your name
                    <input
                      value={complaintName}
                      onChange={(e) => setComplaintName(e.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-[#263C6D] bg-[#0E144E] px-3 py-2.5 text-[15px] text-white"
                    />
                  </label>
                  <label className="mt-2 block text-[13px] font-semibold">
                    What went wrong
                    <textarea
                      value={complaintText}
                      onChange={(e) => setComplaintText(e.target.value)}
                      required
                      rows={3}
                      maxLength={2000}
                      className="mt-1 w-full rounded-lg border border-[#263C6D] bg-[#0E144E] px-3 py-2.5 text-[15px] text-white"
                    />
                  </label>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="submit"
                      disabled={complaintBusy}
                      className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#060D36] disabled:opacity-50"
                    >
                      Send complaint
                    </button>
                    <button
                      type="button"
                      onClick={() => setComplaintFor(null)}
                      className="rounded-full border border-[#263C6D] px-5 py-2.5 text-[14px] font-semibold text-white/80"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}
            </article>
          ))
        )}
      </section>
    </main>
  );
}
