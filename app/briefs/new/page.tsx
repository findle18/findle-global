'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  parseBriefDraft,
  projectBrief,
  type BriefDraft,
  type CashTranche,
  type MustHaveKind,
} from '../../../lib/let-builders-find-me';

// "Let builders find me" — buyer brief flow (2026-11-27).
//
// Step 1: "What would make a home worth visiting for you?" — natural
//   language, parsed into an editable draft (rule-based, client-side).
// Step 2: edit the draft. The form asks ONLY for details that affect
//   the match (travel mode, nearby intersection, when dated funds
//   become available) — never a full profile. Cash is dated tranches;
//   a tranche with an unknown day stays dateless, never guessed.
// Step 3: contact details (name/email/phone + required service consent,
//   separate optional marketing consent — the VipModal pattern).
// Step 4: preview EXACTLY what reps will see — rendered from the same
//   projectBrief() projection the rep view renders from — then approve.
// Names, contact details, exact addresses and the original chat message
// stay private; the buyer can edit sensitive details before approving
// and withdraw the brief afterwards from their brief link.

const HOME_TYPE_OPTIONS = ['townhouse', 'condo', 'detached', 'semi-detached', 'stacked'];
const TRAVEL_MODES = [
  { value: '', label: 'Not sure yet' },
  { value: 'driving', label: 'Driving' },
  { value: 'transit', label: 'Transit' },
  { value: 'walking', label: 'Walking' },
  { value: 'cycling', label: 'Cycling' },
];

const inputCls =
  'w-full min-h-[48px] rounded-xl border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[15px] text-[#FFFFFF] placeholder:text-[#9A9CA8] focus:border-[#42E5F7] focus:outline-none';
const labelCls = 'block text-[13px] font-bold text-[#FFFFFF] mb-1.5';
const btnPrimary =
  'inline-flex items-center justify-center rounded-full bg-[#151C67] hover:bg-[#060D36] px-6 py-3 min-h-[48px] text-white font-bold text-[14px] transition-colors disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center justify-center rounded-full border border-[#263C6D] bg-[#0E144E] px-6 py-3 min-h-[48px] text-[#FFFFFF] font-bold text-[14px] hover:border-[#42E5F7] transition-colors disabled:opacity-50';

function dollars(cents: number): string {
  return cents ? String(Math.round(cents / 100)) : '';
}

function NewBriefForm() {
  const searchParams = useSearchParams();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [nl, setNl] = useState('');
  const [draft, setDraft] = useState<BriefDraft | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  function startFromText(text: string) {
    const parsed = parseBriefDraft(text);
    // Prefill from the search the buyer came from (directory filters).
    const city = searchParams.get('city');
    const maxPrice = searchParams.get('maxPrice');
    const beds = searchParams.get('beds');
    const type = searchParams.get('type');
    if (parsed.cities.length === 0 && city) parsed.cities = [city];
    if (parsed.priceCeilingCents === null && maxPrice && /^\d+$/.test(maxPrice)) {
      parsed.priceCeilingCents = Number(maxPrice) * 100;
    }
    if (parsed.bedrooms === null && beds && /^\d+$/.test(beds)) parsed.bedrooms = Number(beds);
    if (parsed.homeTypes.length === 0 && type) parsed.homeTypes = [type];
    setDraft(parsed);
    setStep(2);
  }

  function updateTranche(i: number, patch: Partial<CashTranche>) {
    if (!draft) return;
    const tranches = draft.cashTranches.map((t, idx) => (idx === i ? { ...t, ...patch } : t));
    setDraft({ ...draft, cashTranches: tranches });
  }

  function addTranche() {
    if (!draft) return;
    setDraft({
      ...draft,
      cashTranches: [...draft.cashTranches, { amountCents: 0, availableDate: null, label: 'Later' }],
    });
  }

  async function submitBrief() {
    if (!draft) return;
    setError(null);
    setSaving(true);
    try {
      const res = await fetch('/api/buyer-briefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactName: name.trim(),
          contactEmail: email.trim(),
          contactPhone: phone.trim() || null,
          rawMessage: draft.rawMessage,
          contactConsent,
          marketingConsent,
          cities: draft.cities,
          nearbyPlace: draft.nearbyPlace,
          travelMode: draft.travelMode,
          homeTypes: draft.homeTypes,
          bedrooms: draft.bedrooms,
          priceCeilingCents: draft.priceCeilingCents,
          cashTranches: draft.cashTranches,
          moveInWindow: draft.moveInWindow,
          mustHaves: draft.mustHaves,
          preferredProjectIds: draft.preferredProjectIds,
          source: 'directory',
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Could not save your brief (${res.status})`);
      setResultUrl(body.url as string);
      setStep(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your brief.');
    } finally {
      setSaving(false);
    }
  }

  const preview = draft
    ? projectBrief({
        ...draft,
        id: 'preview',
        status: 'draft',
      })
    : null;

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        <p className="type-spec text-[12px] font-bold tracking-[0.18em] text-[#42E5F7] uppercase">
          Let builders find me
        </p>
        <h1 className="text-3xl font-black mt-2">What would make a home worth visiting for you?</h1>
        <p className="text-[15px] text-[#D9D9D9] mt-3 leading-relaxed">
          Describe it in your own words. Builders bring you a specific unit, a price and a deposit
          schedule — only if it fits your brief. Your name, contact details and exact address stay
          private until you approve an introduction.
        </p>

        {error && (
          <div data-testid="lbfm-error" className="mt-6 rounded-2xl border border-red-400 bg-red-950/40 px-4 py-3 text-[14px] text-red-200">
            {error}
          </div>
        )}

        {step === 1 && (
          <section className="mt-8" data-testid="lbfm-step-nl">
            <label htmlFor="lbfm-nl" className={labelCls}>
              Tell us in your own words
            </label>
            <textarea
              id="lbfm-nl"
              data-testid="lbfm-nl-input"
              value={nl}
              onChange={(e) => setNl(e.target.value)}
              rows={4}
              placeholder="I want a three-bedroom townhome within 20 minutes of my parents in Brampton. I have $40,000 now and another $30,000 in June. I need two parking spots."
              className={`${inputCls} resize-y`}
            />
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                data-testid="lbfm-draft-button"
                className={btnPrimary}
                disabled={!nl.trim()}
                onClick={() => startFromText(nl)}
              >
                Draft my brief
              </button>
              <button
                type="button"
                className={btnSecondary}
                onClick={() => startFromText('I want a three-bedroom townhome within 20 minutes of my parents in Brampton. I have $40,000 now and another $30,000 in June. I need two parking spots.')}
              >
                Use the example
              </button>
            </div>
            <p className="text-[13px] text-[#9A9CA8] mt-4">
              Nothing is shared yet — you edit the draft first, then you approve exactly what builders see.
            </p>
          </section>
        )}

        {step === 2 && draft && (
          <section className="mt-8 space-y-6" data-testid="lbfm-step-edit">
            <h2 className="text-xl font-bold">Your brief — check it and fix anything</h2>

            <div>
              <label htmlFor="lbfm-cities" className={labelCls}>Cities (comma-separated)</label>
              <input
                id="lbfm-cities"
                data-testid="lbfm-cities"
                className={inputCls}
                value={draft.cities.join(', ')}
                onChange={(e) => setDraft({ ...draft, cities: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="lbfm-beds" className={labelCls}>Bedrooms</label>
                <input
                  id="lbfm-beds"
                  data-testid="lbfm-bedrooms"
                  type="number"
                  min={1}
                  max={8}
                  className={inputCls}
                  value={draft.bedrooms ?? ''}
                  onChange={(e) => setDraft({ ...draft, bedrooms: e.target.value ? Number(e.target.value) : null })}
                />
              </div>
              <div>
                <label htmlFor="lbfm-ceiling" className={labelCls}>Price ceiling ($, optional)</label>
                <input
                  id="lbfm-ceiling"
                  data-testid="lbfm-ceiling"
                  type="number"
                  min={0}
                  className={inputCls}
                  value={draft.priceCeilingCents ? String(Math.round(draft.priceCeilingCents / 100)) : ''}
                  onChange={(e) => setDraft({ ...draft, priceCeilingCents: e.target.value ? Math.round(Number(e.target.value) * 100) : null })}
                />
              </div>
            </div>

            <fieldset>
              <legend className={labelCls}>Home type</legend>
              <div className="flex flex-wrap gap-2">
                {HOME_TYPE_OPTIONS.map((t) => {
                  const active = draft.homeTypes.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      data-testid={`lbfm-type-${t}`}
                      aria-pressed={active}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          homeTypes: active ? draft.homeTypes.filter((x) => x !== t) : [...draft.homeTypes, t],
                        })
                      }
                      className={`rounded-full px-4 py-2.5 min-h-[44px] text-[13px] font-bold border transition-colors ${active ? 'bg-[#151C67] border-[#42E5F7] text-white' : 'border-[#263C6D] bg-[#0E144E] text-[#FFFFFF]'}`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {draft.needs.includes('nearbyPlace') && (
              <div className="rounded-2xl border border-[#466BA4] bg-[#0E144E] p-4">
                <label htmlFor="lbfm-nearby" className={labelCls}>
                  Nearby place — a neighbourhood or intersection near your parents (not your address)
                </label>
                <input
                  id="lbfm-nearby"
                  data-testid="lbfm-nearby"
                  className={inputCls}
                  placeholder="e.g. Bovaird &amp; Chinguacousy, Brampton"
                  value={draft.nearbyPlace ?? ''}
                  onChange={(e) => setDraft({ ...draft, nearbyPlace: e.target.value.trim() || null })}
                />
              </div>
            )}
            {draft.needs.includes('travelMode') && (
              <div>
                <label htmlFor="lbfm-travel" className={labelCls}>How would you travel there?</label>
                <select
                  id="lbfm-travel"
                  data-testid="lbfm-travel-mode"
                  className={inputCls}
                  value={draft.travelMode ?? ''}
                  onChange={(e) => setDraft({ ...draft, travelMode: (e.target.value || null) as BriefDraft['travelMode'] })}
                >
                  {TRAVEL_MODES.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
                <p className="text-[13px] text-[#9A9CA8] mt-1.5">Travel time only means something with a mode — Findle never guesses a drive time.</p>
              </div>
            )}

            <fieldset>
              <legend className={labelCls}>Cash available, by date</legend>
              <div className="space-y-3">
                {draft.cashTranches.map((t, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr] gap-3 items-end">
                    <div>
                      <label htmlFor={`lbfm-cash-${i}`} className="block text-[12px] text-[#9A9CA8] mb-1">Amount ($)</label>
                      <input
                        id={`lbfm-cash-${i}`}
                        data-testid={`lbfm-cash-amount-${i}`}
                        type="number"
                        min={0}
                        className={inputCls}
                        value={dollars(t.amountCents)}
                        onChange={(e) => updateTranche(i, { amountCents: e.target.value ? Math.round(Number(e.target.value) * 100) : 0 })}
                      />
                    </div>
                    <div>
                      <label htmlFor={`lbfm-cash-date-${i}`} className="block text-[12px] text-[#9A9CA8] mb-1">
                        Available from {t.label === 'Now' ? '(now)' : `(${t.label})`}
                      </label>
                      <input
                        id={`lbfm-cash-date-${i}`}
                        data-testid={`lbfm-cash-date-${i}`}
                        type="date"
                        className={inputCls}
                        value={t.availableDate ?? ''}
                        onChange={(e) => updateTranche(i, { availableDate: e.target.value || null })}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {draft.needs.includes('trancheDate') && (
                <p className="text-[13px] text-[#D9D9D9] mt-2">
                  When in June do the funds become available? Add the date above — until then the June
                  money cannot cover a deposit deadline.
                </p>
              )}
              <button type="button" className={`${btnSecondary} mt-3`} onClick={addTranche}>
                Add another cash date
              </button>
            </fieldset>

            <div>
              <label htmlFor="lbfm-movein" className={labelCls}>Move-in window</label>
              <input
                id="lbfm-movein"
                data-testid="lbfm-movein"
                className={inputCls}
                placeholder="e.g. Within 12 months"
                value={draft.moveInWindow ?? ''}
                onChange={(e) => setDraft({ ...draft, moveInWindow: e.target.value.trim() || null })}
              />
            </div>

            <fieldset>
              <legend className={labelCls}>Must-haves — mark each one a preference or a deal-breaker</legend>
              <div className="space-y-3">
                {draft.mustHaves.map((m, i) => (
                  <div key={i} className="flex flex-col sm:flex-row gap-3">
                    <input
                      data-testid={`lbfm-musthave-${i}`}
                      className={`${inputCls} flex-1`}
                      value={m.text}
                      onChange={(e) => {
                        const mustHaves = draft.mustHaves.map((x, idx) => (idx === i ? { ...x, text: e.target.value } : x));
                        setDraft({ ...draft, mustHaves });
                      }}
                    />
                    <select
                      data-testid={`lbfm-musthave-kind-${i}`}
                      aria-label="Preference or deal-breaker"
                      className={`${inputCls} sm:w-44`}
                      value={m.kind}
                      onChange={(e) => {
                        const mustHaves = draft.mustHaves.map((x, idx) =>
                          idx === i ? { ...x, kind: e.target.value as MustHaveKind } : x,
                        );
                        setDraft({ ...draft, mustHaves });
                      }}
                    >
                      <option value="preference">Preference</option>
                      <option value="deal_breaker">Deal-breaker</option>
                    </select>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className={`${btnSecondary} mt-3`}
                onClick={() => setDraft({ ...draft, mustHaves: [...draft.mustHaves, { text: '', kind: 'preference' as MustHaveKind }] })}
              >
                Add a must-have
              </button>
            </fieldset>

            <div className="flex flex-wrap gap-3">
              <button type="button" className={btnSecondary} onClick={() => setStep(1)}>Back</button>
              <button type="button" data-testid="lbfm-to-contact" className={btnPrimary} onClick={() => setStep(3)}>
                Continue — your details
              </button>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="mt-8 space-y-5" data-testid="lbfm-step-contact">
            <h2 className="text-xl font-bold">How can Sam reach you?</h2>
            <p className="text-[14px] text-[#D9D9D9]">
              Builders never see these details. Sam uses them only to share your brief with the
              builders you approve and to tell you when an offer arrives.
            </p>
            <div>
              <label htmlFor="lbfm-name" className={labelCls}>Your name</label>
              <input id="lbfm-name" data-testid="lbfm-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
            <div>
              <label htmlFor="lbfm-email" className={labelCls}>Email</label>
              <input id="lbfm-email" data-testid="lbfm-email" type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </div>
            <div>
              <label htmlFor="lbfm-phone" className={labelCls}>Phone (optional)</label>
              <input id="lbfm-phone" data-testid="lbfm-phone" type="tel" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
            </div>
            <label className="flex items-start gap-3 text-[14px] text-[#D9D9D9]">
              <input type="checkbox" data-testid="lbfm-consent" checked={contactConsent} onChange={(e) => setContactConsent(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#42E5F7]" />
              <span>I agree Sam Sharma Realty may contact me about this brief. (Required.)</span>
            </label>
            <label className="flex items-start gap-3 text-[14px] text-[#D9D9D9]">
              <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#42E5F7]" />
              <span>Also send me new-launch updates. (Optional — you can opt out any time.)</span>
            </label>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={btnSecondary} onClick={() => setStep(2)}>Back</button>
              <button type="button" data-testid="lbfm-to-preview" className={btnPrimary} disabled={!name.trim() || !email.trim() || !contactConsent} onClick={() => setStep(4)}>
                Review what builders will see
              </button>
            </div>
          </section>
        )}

        {step === 4 && draft && preview && (
          <section className="mt-8 space-y-5" data-testid="lbfm-step-preview">
            <h2 className="text-xl font-bold">Exactly what builders will see</h2>
            <p className="text-[14px] text-[#D9D9D9]">
              This is the whole brief a builder rep receives — nothing else. Your name, contact
              details, exact address and original message are NOT in it.
            </p>
            <div className="rounded-3xl border border-[#263C6D] bg-[#0E144E] p-5 space-y-2 text-[15px]" data-testid="lbfm-preview">
              <p><strong>Cities:</strong> {preview.cities.join(', ') || 'Not specified'}</p>
              {preview.nearbyPlace && <p><strong>Near:</strong> {preview.nearbyPlace}{preview.travelMode ? ` (${preview.travelMode})` : ' — travel mode not set'}</p>}
              <p><strong>Home type:</strong> {preview.homeTypes.join(', ') || 'Not specified'}</p>
              <p><strong>Bedrooms:</strong> {preview.bedrooms ?? 'Not specified'}</p>
              <p><strong>Price ceiling:</strong> {preview.priceCeilingCents ? `$${Math.round(preview.priceCeilingCents / 100).toLocaleString('en-CA')}` : 'Not specified'}</p>
              <p><strong>Cash by date:</strong>{' '}
                {preview.cashTranches.length
                  ? preview.cashTranches.map((t) => `$${Math.round(t.amountCents / 100).toLocaleString('en-CA')} ${t.availableDate ? `from ${t.availableDate}` : `(${t.label} — date not set)`}`).join('; ')
                  : 'Not specified'}
              </p>
              <p><strong>Move-in:</strong> {preview.moveInWindow || 'Not specified'}</p>
              <p><strong>Must-haves:</strong>{' '}
                {preview.mustHaves.length
                  ? preview.mustHaves.map((m) => `${m.text} (${m.kind === 'deal_breaker' ? 'deal-breaker' : 'preference'})`).join('; ')
                  : 'None listed'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={btnSecondary} onClick={() => setStep(2)}>Edit the brief</button>
              <button type="button" data-testid="lbfm-submit" className={btnPrimary} disabled={saving} onClick={submitBrief}>
                {saving ? 'Saving…' : 'Share my brief with Sales'}
              </button>
            </div>
            <p className="text-[13px] text-[#9A9CA8]">
              Sam reviews every brief before any builder sees it, and you can withdraw it any time
              from your brief link.
            </p>
          </section>
        )}

        {step === 5 && resultUrl && (
          <section className="mt-8 space-y-5" data-testid="lbfm-step-done">
            <h2 className="text-xl font-bold">Your brief is with Sales</h2>
            <p className="text-[15px] text-[#D9D9D9] leading-relaxed">
              Sam reviews it first, then shares it with the builders who fit. Your offers, questions
              and showing requests all live at your private brief link — save it:
            </p>
            <p className="rounded-2xl border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[14px] break-all">
              {typeof window !== 'undefined' ? window.location.origin : ''}{resultUrl}
            </p>
            <Link href={resultUrl} data-testid="lbfm-open-brief" className={btnPrimary}>
              Open my brief
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}

export default function NewBriefPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#060D36] text-white p-8">Loading…</main>}>
      <NewBriefForm />
    </Suspense>
  );
}
