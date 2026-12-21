'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  calculateReadiness,
  READINESS_CREDIT_RANGES,
  READINESS_TIMELINES,
} from '../../../lib/finance-conversion';
import { formatCentsCAD } from '../../../lib/finance';
import { NIDHI_BOOKING_URL, PROVIDER_DISCLOSURE } from '../../../lib/finance-provider';
import { trackSiteEvent } from '../../components/trackSiteEvent';
import { createFinanceFormToken } from '../../../lib/finance-spam-guard';

export interface ReadinessProject {
  slug: string;
  title: string;
  city: string | null;
  priceText: string | null;
  priceBasisLabel: string;
  depositPublished: boolean;
  depositFact: string | null;
}

const inputCls =
  'w-full rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3 text-[15px] text-[#101828] outline-none focus:border-[#42E5F7]';
const labelCls = 'mb-1.5 block text-[13px] font-bold text-[#475467]';
const parseDollars = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};

export default function ReadinessForm({
  project,
  source,
}: {
  project: ReadinessProject | null;
  source: string;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [income, setIncome] = useState('');
  const [down, setDown] = useState('');
  const [debts, setDebts] = useState('');
  const [rate, setRate] = useState('');
  const [timeline, setTimeline] = useState('');
  const [creditRange, setCreditRange] = useState('');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [website, setWebsite] = useState('');
  const formGuard = useRef(createFinanceFormToken());
  const [error, setError] = useState('');
  const [bookingUrl, setBookingUrl] = useState(
    NIDHI_BOOKING_URL,
  );
  const [whatsappUrl, setWhatsappUrl] = useState('https://wa.me/14375800999');
  const started = useRef(false);
  const submissionId = useRef(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `readiness-${Date.now()}`,
  );

  useEffect(() => {
    trackSiteEvent({
      event: 'readiness_start',
      project_slug: project?.slug,
      metadata: { source, surface: 'readiness', project_slug: project?.slug || '' },
    });
    // Start is once per page view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const result = useMemo(() => {
    const incomeCents = parseDollars(income);
    const downCents = parseDollars(down);
    const debtsCents = parseDollars(debts);
    if (!incomeCents || downCents === null || debtsCents === null) return null;
    const ratePct = rate.trim() === '' ? null : Number(rate);
    if (ratePct !== null && (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 30)) return null;
    return calculateReadiness({
      annualIncomeCents: incomeCents,
      downPaymentCents: downCents,
      monthlyDebtsCents: debtsCents,
      ratePct,
      amortizationYears: 25,
    });
  }, [income, down, debts, rate]);

  const markStarted = () => {
    if (started.current) return;
    started.current = true;
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!serviceConsent) {
      setError('Please tick the introduction request so Nidhi Sharma may contact you.');
      return;
    }
    if (!result) {
      setError('Enter income, down payment and monthly debts to calculate your range.');
      return;
    }
    setStatus('sending');
    let visitorId = '';
    try {
      visitorId = window.localStorage.getItem('findle-visitor-id') || '';
    } catch {}
    try {
      const res = await fetch('/api/finance/readiness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId: submissionId.current,
          contactName: name.trim(),
          contactEmail: email.trim(),
          contactPhone: phone.trim() || undefined,
          annualIncomeCents: parseDollars(income),
          downPaymentCents: parseDollars(down),
          monthlyDebtsCents: parseDollars(debts),
          ratePct: rate.trim() === '' ? null : Number(rate),
          timeline,
          creditRange: creditRange || undefined,
          projectSlug: project?.slug,
          source,
          visitorId: visitorId || undefined,
          website,
          formStartedAt: formGuard.current.formStartedAt,
          formToken: formGuard.current.formToken,
          contactConsent: true,
          marketingConsent,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not record the request.');
      if (body.bookingUrl) setBookingUrl(body.bookingUrl);
      if (body.whatsappUrl) setWhatsappUrl(body.whatsappUrl);
      setStatus('sent');
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Could not record the request.');
    }
  }

  const trackBooked = () =>
    trackSiteEvent({
      event: 'finance_booked_click',
      project_slug: project?.slug,
      metadata: { source, surface: 'readiness', project_slug: project?.slug || '' },
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <form onSubmit={submit} onChange={markStarted} className="relative rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-sm sm:p-8">
        <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>
        {project && (
          <div className="mb-6 rounded-2xl bg-[#F0FDFF] p-4 text-[14px] leading-relaxed text-[#475467]">
            <strong className="text-[#101828]">{project.title}</strong>
            {project.city ? ` · ${project.city}` : ''}
            <br />
            Starting price {project.priceText || 'not published'} · {project.priceBasisLabel}
            <br />
            Deposit structure:{' '}
            {project.depositPublished
              ? project.depositFact || 'published on the project page'
              : 'not published — never guessed'}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ready-name" className={labelCls}>Full name</label>
            <input id="ready-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} autoComplete="name" />
          </div>
          <div>
            <label htmlFor="ready-email" className={labelCls}>Email</label>
            <input id="ready-email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} autoComplete="email" />
          </div>
          <div>
            <label htmlFor="ready-phone" className={labelCls}>Phone (optional)</label>
            <input id="ready-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} autoComplete="tel" />
          </div>
          <div>
            <label htmlFor="ready-income" className={labelCls}>Gross annual household income ($)</label>
            <input id="ready-income" required inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="150,000" className={inputCls} />
          </div>
          <div>
            <label htmlFor="ready-down" className={labelCls}>Down payment saved ($)</label>
            <input id="ready-down" required inputMode="decimal" value={down} onChange={(e) => setDown(e.target.value)} placeholder="100,000" className={inputCls} />
          </div>
          <div>
            <label htmlFor="ready-debts" className={labelCls}>Other monthly debts ($)</label>
            <input id="ready-debts" required inputMode="decimal" value={debts} onChange={(e) => setDebts(e.target.value)} placeholder="500" className={inputCls} />
          </div>
          <div>
            <label htmlFor="ready-rate" className={labelCls}>Your quoted rate % (optional)</label>
            <input id="ready-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Leave blank if unknown" className={inputCls} />
            <p className="mt-1 text-[12px] text-[#667085]">No rate is assumed. Without one, you get a payment-capacity range only.</p>
          </div>
          <div>
            <label htmlFor="ready-timeline" className={labelCls}>Buying timeline</label>
            <select id="ready-timeline" required value={timeline} onChange={(e) => setTimeline(e.target.value)} className={inputCls}>
              <option value="">Choose one</option>
              {READINESS_TIMELINES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ready-credit" className={labelCls}>Credit range (optional)</label>
            <select id="ready-credit" value={creditRange} onChange={(e) => setCreditRange(e.target.value)} className={inputCls}>
              <option value="">Prefer not to say</option>
              {READINESS_CREDIT_RANGES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
        </div>

        <p className="mt-6 rounded-2xl bg-[#F8FAFC] p-4 text-[13px] leading-relaxed text-[#475467]">
          {PROVIDER_DISCLOSURE} Your financial inputs go only into Nidhi&apos;s gated mortgage
          CRM; the introduction notification carries contact, project and source only.
        </p>
        <label className="mt-4 flex gap-3 text-[14px] leading-relaxed text-[#101828]">
          <input type="checkbox" checked={serviceConsent} onChange={(e) => setServiceConsent(e.target.checked)} className="mt-1 h-4 w-4" />
          <span>Yes — introduce me to Nidhi Sharma and contact me about my mortgage readiness.</span>
        </label>
        <label className="mt-3 flex gap-3 text-[14px] leading-relaxed text-[#475467]">
          <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} className="mt-1 h-4 w-4" />
          <span>Optional: send me Findle market and project updates.</span>
        </label>
        {error && <p role="alert" className="mt-4 text-[14px] font-semibold text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={status === 'sending' || status === 'sent'}
          className="mt-6 w-full rounded-full bg-[#060D36] px-6 py-3.5 text-[15px] font-bold disabled:opacity-50 sm:w-auto" style={{ color: '#FFFFFF' }}
        >
          {status === 'sending' ? 'Recording…' : status === 'sent' ? 'Request received ✓' : 'Get my readiness range →'}
        </button>
        <p className="mt-3 text-[12px] text-[#667085]">
          By submitting you agree to Findle&apos;s <Link href="/privacy" className="underline">privacy policy</Link>.
        </p>
      </form>

      <aside className="h-fit rounded-3xl border border-[#E5E7EB] bg-[#F8FAFC] p-6 shadow-sm sm:p-8" aria-live="polite">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0E7490]">Indicative range</p>
        {result?.priceRangeCents ? (
          <>
            <h2 className="mt-2 text-[28px] font-bold leading-tight text-[#101828]">
              {formatCentsCAD(result.priceRangeCents.low)}–{formatCentsCAD(result.priceRangeCents.high)}
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[#475467]">
              Price range from your down payment plus the mortgage your payment capacity supports
              at your entered rate over 25 years.
            </p>
          </>
        ) : result?.paymentRangeCents ? (
          <>
            <h2 className="mt-2 text-[28px] font-bold leading-tight text-[#101828]">
              {formatCentsCAD(result.paymentRangeCents.low)}–{formatCentsCAD(result.paymentRangeCents.high)}/mo
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[#475467]">
              Monthly mortgage-payment capacity before property tax, heating and condo fees.
              Add your quoted rate to convert this into a price range.
            </p>
          </>
        ) : (
          <p className="mt-3 text-[15px] leading-relaxed text-[#475467]">
            Enter income, down payment and debts. Your range appears here instantly — nothing is
            sent until you submit with consent.
          </p>
        )}
        {result && (
          <ul className="mt-5 list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-[#475467]">
            {result.assumptions.map((a) => <li key={a}>{a}</li>)}
          </ul>
        )}
        {status === 'sent' && (
          <div className="mt-6 rounded-2xl bg-white p-4">
            <p className="text-[14px] font-bold text-[#101828]">Request received.</p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#475467]">
              Book Nidhi now or start on WhatsApp. This was not a mortgage application and implies no approval.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={bookingUrl} target="_blank" rel="noopener noreferrer" onClick={trackBooked} className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#060D36]">
                Book a call with Nidhi →
              </a>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#0E7490]">
                WhatsApp Nidhi
              </a>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
