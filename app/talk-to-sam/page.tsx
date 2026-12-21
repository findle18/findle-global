'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import ConsentLinks from '../components/ConsentLinks';

// Talk to a Findle Expert — request intake for Sam (Release 1).
//
// Request types: showing / consultation / callback / valuation /
// commercial / mortgage. Nothing here is booked — every submit creates
// a request ("Request received — awaiting confirmation") plus one agent
// task in Sam's CRM. Preferred dates/times are preferences, never a
// confirmed appointment.
//
// Consent is two separate boxes: service contact (required, unchecked
// by default — the request cannot be sent without it) and marketing
// (optional, unchecked by default, never required). Both are stored
// with timestamp + source.
//
// Valuation is a request for Sam only — no value or price range is
// shown on this site. Commercial intake keeps business-sale data
// distinct from lease/purchase space, and zoning / permitted use is
// never guaranteed. No rent figures are shown, so no net-rent vs
// additional-rent explanation is rendered.

const TYPES = [
  ['showing', 'Request a showing'],
  ['consultation', 'Buyer / seller consultation'],
  ['callback', 'Ask Findle to call me'],
  ['valuation', 'Home valuation — request from Sam'],
  ['commercial', 'Commercial space'],
  ['mortgage', 'Mortgage professional help'],
  // Phase C (§15 L04): VIP access — the header "Get VIP Access" link
  // lands here with ?type=vip, so the request arrives as a VIP-access
  // request (floor plans, pricing, incentives) instead of a generic
  // callback. Project-level VIP buttons still use the project modal.
  ['vip', 'VIP access — floor plans & pricing'],
];

const FINANCING_STAGES = [
  '',
  'Not started yet',
  'Pre-approval in progress',
  'Pre-approved',
  'Prefer not to say',
];

const COMMERCIAL_PURPOSES = [
  ['lease_space', 'Lease a space'],
  ['buy_space', 'Buy a space'],
  ['sell_business', 'Sell my business'],
  ['buy_business', 'Buy a business'],
];

const COMMERCIAL_USES = ['', 'Office', 'Retail', 'Industrial / warehouse', 'Restaurant / food', 'Medical / clinic', 'Other'];

type Details = {
  project: string;
  // Dec 3, 2026 (local SEO): exact project identity from the
  // "Check availability" card — slug disambiguates duplicate titles.
  projectSlug: string;
  preferredDate: string;
  preferredTime: string;
  questions: string;
  areas: string;
  budget: string;
  timeline: string;
  financingStage: string;
  requestedAction: string;
  propertyAddress: string;
  city: string;
  propertyType: string;
  bedrooms: string;
  bathrooms: string;
  sizeSqft: string;
  commercialPurpose: string;
  commercialUse: string;
  commercialSize: string;
  commercialLocation: string;
  parkingLoading: string;
  leaseOrPurchase: string;
  businessDetails: string;
};

const EMPTY_DETAILS: Details = {
  project: '',
  projectSlug: '',
  preferredDate: '',
  preferredTime: '',
  questions: '',
  areas: '',
  budget: '',
  timeline: '',
  financingStage: '',
  requestedAction: '',
  propertyAddress: '',
  city: '',
  propertyType: '',
  bedrooms: '',
  bathrooms: '',
  sizeSqft: '',
  commercialPurpose: 'lease_space',
  commercialUse: '',
  commercialSize: '',
  commercialLocation: '',
  parkingLoading: '',
  leaseOrPurchase: 'lease',
  businessDetails: '',
};

const inputCls =
  'w-full bg-[#0E144E] border border-[#263C6D] rounded-2xl px-5 py-3.5 text-[15px] text-[#FFFFFF] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8]';
const labelCls = 'block text-[12px] font-semibold uppercase tracking-wide text-[#9A9CA8] mb-1.5';

export default function TalkToSamPage() {
  const [form, setForm] = useState({
    name: '', email: '', phone: '',
    requestType: 'callback', message: '',
    serviceConsent: false,
    marketingConsent: false,
  });
  const [details, setDetails] = useState<Details>(EMPTY_DETAILS);
  const [campaign, setCampaign] = useState('');
  // Dec 3, 2026: visible prefill context from a local-SEO card
  // ("Checking availability: <project> in <city> — <plan>").
  const [enquiryContext, setEnquiryContext] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [tracked, setTracked] = useState(true);
  const [error, setError] = useState('');

  // Prefill the request type (?type=valuation) and campaign (?utm_campaign=)
  // from the URL on mount — no Suspense boundary needed.
  // Phase C (§15 L04): ?project= and ?model= preserve the project and
  // model/collection the buyer was looking at when they came from a
  // VIP entry point. Only a project title and model name travel this
  // way — never names, emails, budgets or any client data.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const t = q.get('type') || '';
      if (TYPES.some(([v]) => v === t)) setForm((f) => ({ ...f, requestType: t }));
      const c = q.get('utm_campaign') || q.get('campaign') || '';
      if (c) setCampaign(c);
      const project = (q.get('project') || '').trim();
      const model = (q.get('model') || '').trim();
      // Dec 3, 2026 (local SEO): city + project slug ride along so the
      // request names the exact project; city prefills details.city.
      const city = (q.get('city') || '').trim();
      const slug = (q.get('slug') || '').trim();
      if (project) {
        setDetails((d) => ({
          ...d,
          project: model ? `${project} — Model/collection: ${model}` : project,
          projectSlug: slug,
          city: city || d.city,
        }));
        setEnquiryContext(
          `Checking availability: ${project}${city ? ` in ${city}` : ''}${model ? ` — ${model}` : ''}`,
        );
      } else if (city) {
        setDetails((d) => ({ ...d, city }));
      }
    } catch {}
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError('Please add your name and a valid email.');
      return;
    }
    if (!form.serviceConsent) {
      setError('Please confirm Sam Sharma Realty may contact you about this request.');
      return;
    }
    setSending(true);
    try {
      // Attach the session token when signed in, so the request is linked
      // to the client (readable back in My Move) instead of anonymous.
      let headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) headers = { ...headers, Authorization: `Bearer ${session.access_token}` };
      } catch {}
      const r = await fetch('/api/service-request', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          requestType: form.requestType,
          message: form.message.trim() || null,
          contactConsent: form.serviceConsent,
          marketingConsent: form.marketingConsent,
          details: { ...details, campaign: campaign || undefined },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not send request');
      setTracked(d.tracked !== false);
      setDone(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSending(false);
    }
  };

  const set = (k: string, v: string | boolean) => setForm({ ...form, [k]: v });
  const setD = (k: keyof Details, v: string) => setDetails({ ...details, [k]: v });
  const t = form.requestType;
  const isBusiness = t === 'commercial' && (details.commercialPurpose === 'sell_business' || details.commercialPurpose === 'buy_business');

  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <header className="border-b border-[#263C6D] px-4 py-4 bg-[#0E144E]/95 sticky top-0 z-10 backdrop-blur">
        <div className="max-w-xl mx-auto flex items-center justify-between">
          <div className="type-h3 text-[20px]">Talk to a <span className="text-[#FFFFFF]">Findle Expert</span></div>
          <nav className="flex gap-4 text-[13px]">
            <a href="/ask" className="text-[#D9D9D9] hover:text-[#FFFFFF]">Findle</a>
            <a href="/directory" className="text-[#D9D9D9] hover:text-[#FFFFFF]">Explore</a>
            <a href="/my-move" className="text-[#D9D9D9] hover:text-[#FFFFFF]">My Move</a>
            <a href="/talk-to-sam" className="text-[#FFFFFF] font-bold">Talk to Findle Expert</a>
          </nav>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-8">
        {done ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-[#12385D] text-[#FFFFFF] flex items-center justify-center text-3xl font-bold">✓</div>
            <h2 className="type-h2 text-[26px] text-[#FFFFFF] mb-3">Request received — awaiting confirmation</h2>
            <p className="type-body text-[15px] text-[#D9D9D9]">
              Sam or his team will reach out shortly.<br />
              This is a request, not a confirmed appointment.
            </p>
            {!tracked && (
              <p className="type-body text-[13px] text-[#D9D9D9] mt-3">
                Tip: sign in to track this request in My Move.
              </p>
            )}
            <a href="/ask" className="inline-block mt-6 text-[#FFFFFF] text-[14px] font-semibold">
              ← Back to Findle
            </a>
          </div>
        ) : (
          <>
            {/* C4 (Phase C): keyword H1 + 200–300-word intro. The header
                wordmark above is a div, not the H1. Only D6-published facts
                about Sam are used here: name, Sam Sharma Realty, Century 21
                Property Zone Realty Inc. */}
            <h1 className="text-[26px] leading-tight font-bold text-[#FFFFFF] mb-4">
              Talk to Sales About Pre-Construction in Ontario
            </h1>
            <div className="space-y-4 text-[15px] leading-relaxed text-[#D9D9D9] mb-7">
              <p>
                Sam Sharma works with buyers, sellers and investors through Sam Sharma
                Realty (Century 21 Property Zone Realty Inc.). He covers{' '}
                <a href="/directory" className="text-[#FFFFFF] underline underline-offset-2">Ontario pre-construction</a>
                {' '}— from a first home to an investment property — and the form on this
                page is the way to reach him.
              </p>
              <p>
                Use the form below to send Sam one of seven requests: a showing, a buyer
                or seller consultation, a callback, a home valuation, commercial space,
                mortgage help, or VIP access to floor plans and pricing before the public
                release. Your request creates a task for Sam&apos;s team. Nothing is booked
                until they confirm with you.
              </p>
              <p>
                Sending a request costs nothing. To help Sam answer well, use the
                form&apos;s optional fields: the areas you are looking in, your budget, your
                timeline, and the project name if you already have one in mind. For a
                valuation, add the property address and a few details about the home. For
                commercial space, say whether you want to lease or buy, and what the space
                is for.
              </p>
              <p>
                Your details are used only to answer this request. The form asks you to
                agree that Sam Sharma Realty (Century 21 Property Zone Realty Inc.) may
                contact you about it — that box is required, and the marketing emails box
                is optional. If you would rather start with a quick question first,{' '}
                <a href="/ask" className="text-[#FFFFFF] underline underline-offset-2">ask Findle</a>,
                then come back here when you want a person involved. For anything that is
                not a request for Sam — a question about the site, for example — use the{' '}
                <a href="/contact" className="text-[#FFFFFF] underline underline-offset-2">contact page</a> instead.
              </p>
              <p className="text-[13px] text-[#9A9CA8]">Last reviewed: December 1, 2026</p>
            </div>
            {enquiryContext && (
              <p className="text-[14px] leading-relaxed text-[#FFFFFF] bg-[#12385D] border border-[#466BA4]/40 rounded-2xl px-4 py-3 mb-4">
                {enquiryContext}
              </p>
            )}
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {TYPES.map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => set('requestType', v)}
                    className={`px-3 py-3.5 rounded-2xl border text-[14px] transition-colors shadow-sm ${
                      form.requestType === v
                        ? 'bg-[#151C67] text-white border-[#466BA4] font-bold'
                        : 'border-[#263C6D] bg-[#0E144E] text-[#D9D9D9] hover:border-[#42E5F7]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {t === 'valuation' && (
                <p className="text-[13px] leading-relaxed text-[#D9D9D9] bg-[#12385D] border border-[#466BA4]/20 rounded-2xl px-4 py-3">
                  This sends a valuation <strong>request</strong> to Sam — no value or price range is given on this site.
                  Sam or his team will follow up with you.
                </p>
              )}
              {t === 'vip' && (
                <div className="space-y-4 bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
                  <p className="text-[13px] leading-relaxed text-[#D9D9D9]">
                    VIP access means early floor plans, pricing and incentives — before the public release.
                    Tell us which project below and Sam&rsquo;s team will send the VIP package. Nothing is
                    booked until they confirm with you.
                  </p>
                  <div>
                    <label className={labelCls}>Project</label>
                    <input
                      placeholder="e.g. UpTown Woodbridge"
                      value={details.project}
                      onChange={(e) => setD('project', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}
              {t === 'commercial' && (
                <p className="text-[13px] leading-relaxed text-[#D9D9D9] bg-[#141B52] border border-[#42E5F7] rounded-2xl px-4 py-3">
                  Zoning and permitted use are not guaranteed and must be verified before any decision.
                  Rent figures, if any, will come from Sam — this site does not estimate rent.
                </p>
              )}

              {/* Showing: project + preferred time + questions */}
              {t === 'showing' && (
                <div className="space-y-4 bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
                  <div>
                    <label className={labelCls}>Project / property</label>
                    <input
                      placeholder="e.g. UpTown Woodbridge, or an address"
                      value={details.project}
                      onChange={(e) => setD('project', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Preferred date</label>
                      <input type="date" value={details.preferredDate} onChange={(e) => setD('preferredDate', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Preferred time</label>
                      <input type="text" placeholder="e.g. Saturday morning" value={details.preferredTime} onChange={(e) => setD('preferredTime', e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  <p className="text-[12px] text-[#9A9CA8]">Preferred only — Sam&apos;s team confirms the actual showing time with you.</p>
                  <div>
                    <label className={labelCls}>Questions for the showing</label>
                    <textarea
                      placeholder="Anything to ask at the showing?"
                      value={details.questions}
                      onChange={(e) => setD('questions', e.target.value)}
                      rows={2}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              {/* Valuation: property details (request only — no range shown) */}
              {t === 'valuation' && (
                <div className="space-y-4 bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
                  <div>
                    <label className={labelCls}>Property address</label>
                    <input
                      placeholder="Street address"
                      value={details.propertyAddress}
                      onChange={(e) => setD('propertyAddress', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>City</label>
                      <input placeholder="e.g. Brampton" value={details.city} onChange={(e) => setD('city', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Property type</label>
                      <input placeholder="e.g. Detached" value={details.propertyType} onChange={(e) => setD('propertyType', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Bedrooms</label>
                      <input type="number" min="0" placeholder="e.g. 3" value={details.bedrooms} onChange={(e) => setD('bedrooms', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Bathrooms</label>
                      <input type="number" min="0" step="0.5" placeholder="e.g. 2" value={details.bathrooms} onChange={(e) => setD('bathrooms', e.target.value)} className={inputCls} />
                    </div>
                    <div className="col-span-2">
                      <label className={labelCls}>Size (sq ft, if known)</label>
                      <input type="number" min="0" placeholder="e.g. 1800" value={details.sizeSqft} onChange={(e) => setD('sizeSqft', e.target.value)} className={inputCls} />
                    </div>
                  </div>
                </div>
              )}

              {/* Commercial: intended use, size, location, parking/loading, lease vs purchase */}
              {t === 'commercial' && (
                <div className="space-y-4 bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
                  <div>
                    <label className={labelCls}>What do you need?</label>
                    <div className="grid grid-cols-2 gap-2">
                      {COMMERCIAL_PURPOSES.map(([v, label]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setD('commercialPurpose', v)}
                          className={`px-3 py-2.5 rounded-xl border text-[13px] ${
                            details.commercialPurpose === v
                              ? 'bg-[#151C67] text-white border-[#466BA4] font-bold'
                              : 'border-[#263C6D] bg-[#060D36] text-[#D9D9D9] hover:border-[#42E5F7]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {isBusiness ? (
                    <div>
                      <label className={labelCls}>About the business</label>
                      <textarea
                        placeholder="Type of business, location, and what matters most — kept separate from space leasing/buying."
                        value={details.businessDetails}
                        onChange={(e) => setD('businessDetails', e.target.value)}
                        rows={3}
                        className={inputCls}
                      />
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={labelCls}>Intended use</label>
                          <select value={details.commercialUse} onChange={(e) => setD('commercialUse', e.target.value)} className={inputCls}>
                            {COMMERCIAL_USES.map((u) => (
                              <option key={u} value={u}>{u || 'Select use'}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Lease or purchase</label>
                          <select value={details.leaseOrPurchase} onChange={(e) => setD('leaseOrPurchase', e.target.value)} className={inputCls}>
                            <option value="lease">Lease</option>
                            <option value="purchase">Purchase</option>
                            <option value="either">Either</option>
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Size needed (sq ft)</label>
                          <input placeholder="e.g. 2,000" value={details.commercialSize} onChange={(e) => setD('commercialSize', e.target.value)} className={inputCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Location / area</label>
                          <input placeholder="e.g. Mississauga" value={details.commercialLocation} onChange={(e) => setD('commercialLocation', e.target.value)} className={inputCls} />
                        </div>
                      </div>
                      <div>
                        <label className={labelCls}>Parking / loading needs</label>
                        <input
                          placeholder="e.g. 4 spots + loading dock"
                          value={details.parkingLoading}
                          onChange={(e) => setD('parkingLoading', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Shared optional context: areas, budget, timeline, financing, requested action */}
              {(t === 'consultation' || t === 'callback' || t === 'mortgage' || t === 'showing') && (
                <div className="space-y-4 bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Areas (optional)</label>
                      <input placeholder="e.g. Brampton" value={details.areas} onChange={(e) => setD('areas', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Budget (optional)</label>
                      <input placeholder="e.g. up to $900K" value={details.budget} onChange={(e) => setD('budget', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Timeline (optional)</label>
                      <input placeholder="e.g. 3 months" value={details.timeline} onChange={(e) => setD('timeline', e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Financing stage (optional)</label>
                      <select value={details.financingStage} onChange={(e) => setD('financingStage', e.target.value)} className={inputCls}>
                        {FINANCING_STAGES.map((s) => (
                          <option key={s} value={s}>{s || 'Select'}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>What should Sam do next? (optional)</label>
                    <input
                      placeholder="e.g. Call me to book a showing"
                      value={details.requestedAction}
                      onChange={(e) => setD('requestedAction', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              <input
                placeholder="Full name *"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                className={inputCls}
              />
              <input
                placeholder="Email *"
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                className={inputCls}
              />
              <input
                placeholder="Phone (optional)"
                type="tel"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                className={inputCls}
              />
              <textarea
                placeholder="Anything Sam should know? (optional)"
                value={form.message}
                onChange={(e) => set('message', e.target.value)}
                rows={3}
                className={inputCls}
              />

              {/* Consent: service contact (required) is separate from marketing (optional). */}
              <label className="flex items-start gap-3 text-[13px] text-[#D9D9D9] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={form.serviceConsent}
                  onChange={(e) => set('serviceConsent', e.target.checked)}
                  className="mt-1 accent-[#42E5F7] w-4 h-4"
                />
                <span>
                  <span className="text-[#FFFFFF] font-semibold">Required:</span> I agree Sam Sharma Realty
                  (Century 21 Property Zone Realty Inc.) may contact me about this request.
                </span>
              </label>
              <label className="flex items-start gap-3 text-[13px] text-[#D9D9D9] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={form.marketingConsent}
                  onChange={(e) => set('marketingConsent', e.target.checked)}
                  className="mt-1 accent-[#42E5F7] w-4 h-4"
                />
                <span>
                  <span className="text-[#FFFFFF] font-semibold">Optional:</span> send me
                  market updates and new listings by email. You can unsubscribe anytime.
                  (Your service request does not depend on this.) You may withdraw consent at any time.
                </span>
              </label>
              <ConsentLinks />
              {error && <p className="text-[13px] text-red-600">{error}</p>}
              <button
                type="submit"
                disabled={sending}
                className="w-full py-4 rounded-full bg-[#151C67] hover:bg-[#060D36] disabled:opacity-60 text-white font-bold text-[15px] tracking-wide transition-colors shadow-md"
              >
                {sending ? 'Sending…' : 'Send request'}
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
