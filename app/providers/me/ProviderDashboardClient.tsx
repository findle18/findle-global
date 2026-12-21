// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4).
// /providers/me — the provider's own dashboard: listing profile
// editor (own row only), enquiry inbox (consented enquiries with the
// client contact as submitted — read-only), monthly report (simple
// counts: enquiries this month + all time, by source), and complaint
// status (status + dates only — complainant details are never shown
// to providers). A suspended listing is hidden from the public
// directory until an admin verifies it again.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { providerLabel } from '../../../lib/client-app';
import {
  PROVIDER_APPLICATION_CATEGORIES,
  PROVIDER_LISTING_TIER_PRICING,
  PROVIDER_PAY_PER_INTRO_PRICING,
  monthlyReport,
  providerCategoryNeedsLicence,
  providerStatusLabel,
  validateProviderApplication,
  type ProviderMonthlyReport,
} from '../../../lib/providers';

type ProviderRow = {
  id: string;
  business_name: string;
  category: string;
  service_area: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  licence_number: string | null;
  licence_regulator: string | null;
  photo_url: string | null;
  logo_url: string | null;
  featured: boolean;
  status: string;
  created_at: string;
};

type EnquiryRow = {
  id: string;
  provider_id: string;
  client_name: string;
  client_email: string;
  client_phone: string | null;
  service_consent: boolean;
  marketing_consent: boolean;
  consent_at: string;
  source: string | null;
  status: string;
  created_at: string;
};

type ComplaintRow = {
  id: string;
  provider_id: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
};

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

function fmtCounts(counts: Record<string, number>): string {
  const entries = Object.entries(counts);
  if (entries.length === 0) return '0';
  return entries.map(([source, n]) => `${n} via ${source}`).join(', ');
}

export default function ProviderDashboardClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [profile, setProfile] = useState<ProviderRow | null>(null);
  const [enquiries, setEnquiries] = useState<EnquiryRow[]>([]);
  const [complaints, setComplaints] = useState<ComplaintRow[]>([]);
  const [report, setReport] = useState<ProviderMonthlyReport | null>(null);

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
  const [saveBusy, setSaveBusy] = useState(false);
  const [markBusyId, setMarkBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      router.push('/sign-in?next=/providers/me');
      return;
    }
    const { data: profiles } = await supabase
      .from('provider_profiles')
      .select('*')
      .eq('owner_user_id', session.user.id)
      .order('created_at', { ascending: true })
      .limit(1);
    const row = ((profiles || [])[0] || null) as ProviderRow | null;
    setProfile(row);
    if (!row) return;
    setBusinessName(row.business_name);
    setCategory(row.category);
    setServiceArea(row.service_area || '');
    setContactName(row.contact_name || '');
    setPhone(row.phone || '');
    setContactEmail(row.email || '');
    setWebsite(row.website || '');
    setLicenceNumber(row.licence_number || '');
    setLicenceRegulator(row.licence_regulator || '');
    setPhotoUrl(row.photo_url || '');
    setLogoUrl(row.logo_url || '');
    const { data: enq } = await supabase
      .from('provider_enquiries')
      .select('*')
      .eq('provider_id', row.id)
      .order('created_at', { ascending: false });
    const rows = (enq || []) as EnquiryRow[];
    setEnquiries(rows);
    setReport(monthlyReport(rows, new Date().toISOString()));
    const res = await fetch('/api/providers/me/complaints', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (res.ok) {
      const json = (await res.json()) as { complaints?: ComplaintRow[] };
      setComplaints(json.complaints || []);
    }
  }, [router]);

  useEffect(() => {
    load()
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
      })
      .finally(() => setLoading(false));
  }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setError('');
    setNotice('');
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
      setError(validationError);
      return;
    }
    setSaveBusy(true);
    try {
      const { error: updErr } = await supabase
        .from('provider_profiles')
        .update({
          business_name: businessName.trim(),
          category,
          service_area: serviceArea.trim() || null,
          contact_name: contactName.trim() || null,
          phone: phone.trim() || null,
          email: contactEmail.trim() || null,
          website: website.trim() || null,
          licence_number: licenceNumber.trim() || null,
          licence_regulator: licenceRegulator.trim() || null,
          photo_url: photoUrl.trim() || null,
          logo_url: logoUrl.trim() || null,
        })
        .eq('id', profile.id);
      if (updErr) throw new Error(updErr.message);
      setNotice('Listing updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your listing.');
    } finally {
      setSaveBusy(false);
    }
  }

  async function markEnquiry(enquiry: EnquiryRow, status: 'contacted' | 'closed') {
    setError('');
    setNotice('');
    setMarkBusyId(enquiry.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Your session expired — please sign in again.');
      const res = await fetch('/api/providers/me/enquiries', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ enquiryId: enquiry.id, status }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update the enquiry.');
      setNotice(`Enquiry marked ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the enquiry.');
    } finally {
      setMarkBusyId(null);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 text-white">
        <h1 className="text-[26px] font-bold">My provider dashboard</h1>
        <p className="mt-2 text-white/70">Loading your dashboard…</p>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 text-white">
        <h1 className="text-[26px] font-bold">My provider dashboard</h1>
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">No provider listing on this account yet</h2>
          <p className="mt-2 text-[15px] text-white/85">
            Apply to list your business and your dashboard will appear here once the application is in.
          </p>
          <Link href="/providers/apply" className="mt-4 inline-block rounded-full bg-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#060D36]">
            Apply as a provider
          </Link>
        </section>
      </main>
    );
  }

  const licenceRequired = providerCategoryNeedsLicence(category);
  const openComplaints = complaints.filter((c) => c.status === 'open');

  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">My provider dashboard</h1>
      <p className="mt-1 text-[14px] text-white/70">
        {profile.business_name} · {providerStatusLabel(profile.status)} · {providerLabel(profile)}
      </p>
      {profile.status === 'pending' ? (
        <p className="mt-4 rounded-lg bg-amber-500/10 px-4 py-3 text-[14px] text-amber-300">
          Your listing is waiting for admin verification. It is not in the public directory until then
          {licenceRequired ? ' — your licence number will be verified first.' : '.'}
        </p>
      ) : null}
      {profile.status === 'suspended' ? (
        <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">
          Your listing is suspended while an open complaint is reviewed. It is hidden from the public
          directory until an admin verifies it again.
        </p>
      ) : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}

      <form onSubmit={saveProfile} className="mt-6 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Listing profile</h2>
        <p className="text-[13px] text-white/60">
          You can edit your business details here. Your listing status is set by an admin, not by you.
        </p>
        <div>
          <label className={labelCls} htmlFor="dash-business">Business name</label>
          <input id="dash-business" className={inputCls} value={businessName} onChange={(e) => setBusinessName(e.target.value)} required maxLength={120} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-category">Category</label>
          <select id="dash-category" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} required>
            {PROVIDER_APPLICATION_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-area">Service area</label>
          <input id="dash-area" className={inputCls} value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} maxLength={200} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-contact">Contact name</label>
          <input id="dash-contact" className={inputCls} value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={120} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-phone">Phone</label>
          <input id="dash-phone" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-email">Contact email</label>
          <input id="dash-email" type="email" className={inputCls} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} maxLength={200} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-website">Website</label>
          <input id="dash-website" className={inputCls} value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-licence">
            Licence / registration number{licenceRequired ? ' (required for this category)' : ''}
          </label>
          <input id="dash-licence" className={inputCls} value={licenceNumber} onChange={(e) => setLicenceNumber(e.target.value)} required={licenceRequired} maxLength={100} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-regulator">Licence regulator</label>
          <input id="dash-regulator" className={inputCls} value={licenceRegulator} onChange={(e) => setLicenceRegulator(e.target.value)} maxLength={200} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-photo">Photo URL</label>
          <input id="dash-photo" className={inputCls} value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} maxLength={500} />
        </div>
        <div>
          <label className={labelCls} htmlFor="dash-logo">Logo URL</label>
          <input id="dash-logo" className={inputCls} value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} maxLength={500} />
        </div>
        <button type="submit" disabled={saveBusy} className={btnCls}>{saveBusy ? 'Saving…' : 'Save listing'}</button>
      </form>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Monthly report</h2>
        {report ? (
          <ul className="mt-2 space-y-1 text-[15px] text-white/85">
            <li>Enquiries this month: {report.thisMonthTotal} ({fmtCounts(report.thisMonthBySource)})</li>
            <li>Enquiries all time: {report.allTimeTotal} ({fmtCounts(report.allTimeBySource)})</li>
          </ul>
        ) : (
          <p className="mt-2 text-[15px] text-white/70">No enquiries yet.</p>
        )}
        <p className="mt-3 text-[13px] text-white/60">
          Listing tiers: {PROVIDER_LISTING_TIER_PRICING}. Pay-per-introduction (future):{' '}
          {PROVIDER_PAY_PER_INTRO_PRICING}.
        </p>
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Enquiry inbox</h2>
        {enquiries.length === 0 ? (
          <p className="mt-2 text-[15px] text-white/70">
            No enquiries yet. Consented introductions from buyers will appear here with their contact details.
          </p>
        ) : (
          <ul className="mt-3 space-y-4">
            {enquiries.map((enq) => (
              <li key={enq.id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
                <p className="text-[15px] font-bold">{enq.client_name}</p>
                <p className="mt-1 text-[14px] text-white/85">
                  {[enq.client_email, enq.client_phone].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 text-[13px] text-white/60">
                  {new Date(enq.created_at).toLocaleDateString('en-CA')} · via {enq.source || 'directory'} ·{' '}
                  {enq.service_consent ? 'service consent given' : 'no service consent'} · status: {enq.status}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={markBusyId === enq.id || enq.status !== 'new'}
                    onClick={() => markEnquiry(enq, 'contacted')}
                    className="rounded-full border border-[#263C6D] px-4 py-2 text-[13px] font-semibold text-white/80 disabled:opacity-50"
                  >
                    Mark contacted
                  </button>
                  <button
                    type="button"
                    disabled={markBusyId === enq.id || enq.status === 'closed'}
                    onClick={() => markEnquiry(enq, 'closed')}
                    className="rounded-full border border-[#263C6D] px-4 py-2 text-[13px] font-semibold text-white/80 disabled:opacity-50"
                  >
                    Mark closed
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Complaints</h2>
        <p className="mt-1 text-[13px] text-white/60">
          You see the status of each complaint only — complainant details are never shown to providers.
        </p>
        {complaints.length === 0 ? (
          <p className="mt-2 text-[15px] text-white/70">No complaints against your listing.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-[15px]">
            {complaints.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 rounded-xl border border-[#263C6D] bg-[#060D36] px-4 py-3">
                <span>
                  {c.status === 'open' ? 'Open' : 'Resolved'}
                  <span className="block text-[13px] text-white/60">
                    {new Date(c.created_at).toLocaleDateString('en-CA')}
                    {c.resolved_at ? ` · resolved ${new Date(c.resolved_at).toLocaleDateString('en-CA')}` : ''}
                  </span>
                </span>
                {c.status === 'open' ? (
                  <span className="shrink-0 text-[13px] font-semibold text-red-300">
                    Listing suspended while open
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {openComplaints.length > 0 ? (
          <p className="mt-3 text-[14px] text-red-300">
            {openComplaints.length} unresolved complaint{openComplaints.length === 1 ? '' : 's'} — your listing
            stays hidden from the public directory until an admin reviews it.
          </p>
        ) : null}
      </section>

      <p className="mt-6 text-[13px] text-white/60">
        <Link href="/my/providers" className="text-[#42E5F7] underline">See your listing as buyers see it</Link>
        {' · '}
        <Link href="/providers" className="text-[#42E5F7] underline">Providers home</Link>
      </p>
    </main>
  );
}
