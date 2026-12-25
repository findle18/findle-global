'use client';
// Home Report flow (Dec 19, 2026): address+unit -> confirm/edit facts
// -> result BEFORE any contact ask -> optional REALTOR® review.
// Estimate call creates no lead. Review submit goes to the existing
// /api/service-request CRM endpoint only on explicit submit; its 24h
// duplicate guard makes repeat submits idempotent (409 = already
// received, shown as confirmation, never a second lead).
import { useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import SaleReadiness from './readiness';

type Estimate = { low: number; high: number; compsUsed: number; confidence: string; basis: string };
type Comp = {
  key: string; address: string | null; askingPrice: number;
  beds: number | null; baths: number | null; sqft: number | null;
  brokerage: string | null; mls: string;
};
type Result = {
  estimate: Estimate | null; compsFound: number; reason: string;
  comps: Comp[]; disclaimers: string[];
};

const inp: React.CSSProperties = {
  width: '100%', padding: '14px 16px', border: '1px solid #B9CBD6', borderRadius: 14,
  fontSize: 16, background: '#fff', boxSizing: 'border-box', color: '#0B1533',
};
const lbl: React.CSSProperties = { display: 'grid', gap: 6, fontSize: 14, fontWeight: 700, color: '#24344D' };
const btn: React.CSSProperties = {
  background: '#076B7A', color: '#fff', border: 0, borderRadius: 999,
  padding: '15px 26px', fontWeight: 900, fontSize: 16, cursor: 'pointer', minHeight: 52,
};
const ghost: React.CSSProperties = {
  background: '#fff', color: '#0B1533', border: '1px solid #B9CBD6', borderRadius: 999,
  padding: '13px 22px', fontWeight: 800, fontSize: 15, cursor: 'pointer', minHeight: 48,
};
const money = (n: number) => `$${n.toLocaleString('en-CA')}`;

export default function HomeReportForm() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [f, setF] = useState({
    address: '', unit: '', city: '', postalCode: '', type: 'Detached', beds: '4', baths: '3',
    sqft: '', condition: 'Good', timeline: 'Just curious',
  });
  const [factsConfirmed, setFactsConfirmed] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [contact, setContact] = useState({ name: '', email: '', phone: '' });
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [sent, setSent] = useState<'yes' | 'already' | ''>('');
  const [monthlyConsent, setMonthlyConsent] = useState(false);
  const [monthlyEmail, setMonthlyEmail] = useState('');
  const [monthlySent, setMonthlySent] = useState('');
  const [readiness, setReadiness] = useState('');
  const submitting = useRef(false);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((prev) => ({ ...prev, [k]: e.target.value }));

  async function getResult(e: React.FormEvent) {
    e.preventDefault();
    if (!factsConfirmed) {
      setError('Please confirm the home facts are correct to the best of your knowledge.');
      return;
    }
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/home-evaluation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'estimate', ...f, beds: Number(f.beds), baths: Number(f.baths), sqft: f.sqft ? Number(f.sqft) : undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok && !d.reason) throw new Error(d.error ?? 'Could not check comparables.');
      setResult({
        estimate: d.estimate ?? null,
        compsFound: d.compsFound ?? 0,
        reason: d.reason ?? '',
        comps: d.comps ?? [],
        disclaimers: d.disclaimers ?? [],
      });
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check comparables. Call Sales at 905-805-4955.');
    } finally {
      setBusy(false);
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current || sent) return; // single-flight: no double lead
    if (!serviceConsent) {
      setError('Please tick the required box so Sales may contact you about this review.');
      return;
    }
    submitting.current = true;
    setBusy(true); setError('');
    try {
      let headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) headers = { ...headers, Authorization: `Bearer ${session.access_token}` };
      } catch { /* guest submit still works */ }
      const est = result?.estimate;
      const summary =
        `Home Report REALTOR review request. ${f.unit ? `Unit ${f.unit}, ` : ''}${f.address}, ${f.city}. ` +
        `${f.type}, ${f.beds} bed, ${f.baths} bath${f.sqft ? `, ${f.sqft} sq ft` : ''}, condition ${f.condition}, timeline ${f.timeline}. ` +
        (est
          ? `Shown before contact: asking-price range ${money(est.low)}-${money(est.high)} from ${est.compsUsed} comparable active listings (asking, not closed/market value). `
          : 'Shown before contact: not enough verified data, no range shown. ') +
        readiness +
        ' Equity/proceeds unknown, not included.';
      const r = await fetch('/api/service-request', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: contact.name.trim(),
          email: contact.email.trim(),
          phone: contact.phone.trim() || null,
          requestType: 'valuation',
          message: summary,
          contactConsent: serviceConsent,
          marketingConsent,
          details: {
            propertyAddress: `${f.unit ? `Unit ${f.unit}, ` : ''}${f.address}`,
            city: f.city,
            propertyType: f.type,
            bedrooms: f.beds,
            bathrooms: f.baths,
            sizeSqft: f.sqft || undefined,
            timeline: f.timeline,
            requestedAction: 'Home Report REALTOR review',
            questions: `Condition: ${f.condition}. ${summary}`,
          },
        }),
      });
      if (r.status === 409) {
        // Idempotent outcome: same email + valuation request in 24h.
        setSent('already');
        return;
      }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? 'Could not send the review request.');
      setSent('yes');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send. Call Sales at 905-805-4955.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function submitMonthly(e: React.FormEvent) {
    e.preventDefault();
    if (!monthlyConsent) {
      setError('Please tick the monthly report box — it is a marketing email and needs your explicit consent.');
      return;
    }
    setBusy(true); setError('');
    try {
      let headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) headers = { ...headers, Authorization: `Bearer ${session.access_token}` };
      } catch { /* guest opt-in still works */ }
      const r = await fetch('/api/owner-reports', {
        method: 'POST', headers,
        body: JSON.stringify({
          ...f, beds: Number(f.beds), baths: Number(f.baths),
          sqft: f.sqft ? Number(f.sqft) : undefined,
          email: (monthlyEmail || contact.email).trim(),
          name: contact.name.trim() || undefined,
          phone: contact.phone.trim() || undefined,
          timeline: f.timeline, marketingConsent: monthlyConsent,
          source: 'home-evaluation',
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? 'Could not turn on the monthly report.');
      setMonthlySent(d.message ?? 'Monthly home report is on for this home.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not turn on the monthly report. Call Sales at 905-805-4955.');
    } finally { setBusy(false); }
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <ol aria-label="Home Report steps" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, listStyle: 'none', margin: 0, padding: 0, fontSize: 13, fontWeight: 800, color: '#40536B' }}>
        {['1 · Address', '2 · Confirm facts', '3 · Your result'].map((s, i) => (
          <li key={s} aria-current={step === i + 1 ? 'step' : undefined}
            style={{ padding: '7px 12px', borderRadius: 999, background: step === i + 1 ? '#0B1533' : '#EAF1F5', color: step === i + 1 ? '#fff' : '#40536B' }}>
            {s}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <form
          onSubmit={(e) => { e.preventDefault(); setError(''); setStep(2); }}
          style={{ display: 'grid', gap: 14, background: '#fff', border: '1px solid #DCE8EE', borderRadius: 24, padding: 24 }}
        >
          <h2 style={{ margin: 0, fontSize: 22, color: '#0B1533' }}>Start with your home address</h2>
          <p style={{ margin: 0, color: '#40536B', lineHeight: 1.6 }}>
            No name, email or phone is asked for your result. Contact details are only
            requested later if you choose an optional REALTOR® review.
          </p>
          <label style={lbl}>Street address
            <input style={inp} name="address" autoComplete="street-address" required minLength={5}
              placeholder="e.g. 123 Main Street" value={f.address} onChange={set('address')} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
            <label style={lbl}>Unit (if any)
              <input style={inp} name="unit" autoComplete="address-line2" placeholder="Unit / suite"
                value={f.unit} onChange={set('unit')} />
            </label>
            <label style={lbl}>City
              <input style={inp} name="city" autoComplete="address-level2" required placeholder="e.g. Brampton"
                value={f.city} onChange={set('city')} />
            </label>
            <label style={lbl}>Postal code (optional — helps match your neighbourhood)
              <input style={inp} name="postalCode" autoComplete="postal-code" placeholder="e.g. L6Y 6H4"
                value={f.postalCode} onChange={set('postalCode')} />
            </label>
          </div>
          <button type="submit" style={btn}>Continue — confirm home facts →</button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={getResult}
          style={{ display: 'grid', gap: 14, background: '#fff', border: '1px solid #DCE8EE', borderRadius: 24, padding: 24 }}>
          <h2 style={{ margin: 0, fontSize: 22, color: '#0B1533' }}>Confirm or edit your home facts</h2>
          <p style={{ margin: 0, color: '#40536B', lineHeight: 1.6 }}>
            {f.unit ? `Unit ${f.unit}, ` : ''}{f.address}, {f.city}. Comparables are matched
            on these facts — correct anything that is off.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
            <label style={lbl}>Home type
              <select style={inp} value={f.type} onChange={set('type')}>
                {['Detached', 'Semi-Detached', 'Townhouse', 'Condo'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label style={lbl}>Bedrooms
              <select style={inp} value={f.beds} onChange={set('beds')}>
                {['1', '2', '3', '4', '5', '6'].map((x) => <option key={x} value={x}>{x} bed</option>)}
              </select>
            </label>
            <label style={lbl}>Bathrooms
              <select style={inp} value={f.baths} onChange={set('baths')}>
                {['1', '2', '3', '4', '5'].map((x) => <option key={x} value={x}>{x} bath</option>)}
              </select>
            </label>
            <label style={lbl}>Sq ft (approx, optional)
              <input style={inp} inputMode="numeric" placeholder="e.g. 2000" value={f.sqft} onChange={set('sqft')} />
            </label>
            <label style={lbl}>Condition
              <select style={inp} value={f.condition} onChange={set('condition')}>
                {['Needs work', 'Good', 'Renovated', 'Luxury'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label style={lbl}>Timeline
              <select style={inp} value={f.timeline} onChange={set('timeline')}>
                {['Just curious', 'Ready now', '1-3 months', '3-6 months', '6-12 months'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
          <label style={{ display: 'flex', gap: 10, lineHeight: 1.55, color: '#24344D' }}>
            <input type="checkbox" required checked={factsConfirmed}
              onChange={(e) => setFactsConfirmed(e.target.checked)} style={{ width: 20, height: 20, flexShrink: 0 }} />
            These facts are correct to the best of my knowledge. I understand Findle has not
            verified them against title or MPAC records.
          </label>
          {error && <p role="alert" style={{ margin: 0, color: '#B3261E', fontWeight: 700 }}>{error}</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="submit" disabled={busy} style={btn}>
              {busy ? 'Checking comparables…' : 'See my Home Report result →'}
            </button>
            <button type="button" style={ghost} onClick={() => setStep(1)}>← Edit address</button>
          </div>
          <small style={{ color: '#52657D', lineHeight: 1.6 }}>
            Result first, contact optional. A range is shown only with at least 8 comparable
            active listings; otherwise you will see “not enough verified data” and no number.
          </small>
        </form>
      )}

      {step === 3 && result && (
        <>
          <section aria-live="polite"
            style={{ display: 'grid', gap: 14, background: '#fff', border: '1px solid #DCE8EE', borderRadius: 24, padding: 24 }}>
            <h2 style={{ margin: 0, fontSize: 22, color: '#0B1533' }}>Your Home Report result</h2>
            <p style={{ margin: 0, color: '#40536B' }}>
              {f.unit ? `Unit ${f.unit}, ` : ''}{f.address}, {f.city} · {f.type} · {f.beds} bed · {f.baths} bath
              {f.sqft ? ` · ${Number(f.sqft).toLocaleString('en-CA')} sq ft` : ''}
            </p>
            {result.estimate ? (
              <>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: '.06em', color: '#076B7A' }}>
                  ASKING-PRICE RANGE FROM {result.estimate.compsUsed} COMPARABLE ACTIVE LISTINGS
                </p>
                <p style={{ margin: 0, fontSize: 'clamp(30px,6vw,44px)', fontWeight: 950, color: '#0B1533', lineHeight: 1.1 }}>
                  {money(result.estimate.low)} – {money(result.estimate.high)}
                </p>
                <p style={{ margin: 0, color: '#40536B' }}>
                  Confidence: <strong>{result.estimate.confidence}</strong>. This is what comparable
                  homes are <strong>asking</strong> — not what homes closed for, not market value,
                  and not an appraisal.
                </p>
              </>
            ) : (
              <>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 950, color: '#0B1533' }}>
                  Not enough verified data — no number shown
                </p>
                <p style={{ margin: 0, color: '#40536B', lineHeight: 1.65 }}>
                  Findle will not invent a value for your home. A REALTOR® review below can
                  still look at your home with full comparables, including closed sales
                  available to registered clients.
                </p>
              </>
            )}
            <p style={{ margin: 0, color: '#40536B', lineHeight: 1.65 }}>{result.reason}</p>
            <div style={{ background: '#F6F8F9', borderRadius: 16, padding: 16, display: 'grid', gap: 8 }}>
              <p style={{ margin: 0, lineHeight: 1.6, color: '#24344D' }}>
                <strong>Asking vs closed:</strong> asking prices are sellers’ list prices today.
                Closed prices are what buyers actually paid — that sold history is
                registered-client (VOW) data. <Link href="/mls/sold">Sign in free to view sold history →</Link>
              </p>
              <p style={{ margin: 0, lineHeight: 1.6, color: '#24344D' }}>
                <strong>Equity / proceeds: unknown — not included.</strong> Findle does not know
                your mortgage balance, selling costs or taxes, so no equity or net-proceeds
                figure is shown.
              </p>
            </div>
            {result.comps.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <h3 style={{ margin: '4px 0 8px', fontSize: 16, color: '#0B1533' }}>
                  Comparable active listings used (asking prices)
                </h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 520 }}>
                  <thead>
                    <tr>{['Comparable', 'Asking price', 'Beds/Baths', 'Sq ft'].map((h) => (
                      <th key={h} style={{ textAlign: 'left', padding: '8px 6px', borderBottom: '2px solid #DCE8EE', color: '#40536B' }}>{h}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {result.comps.map((c) => (
                      <tr key={c.key}>
                        <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>
                          <Link href={`/mls/${encodeURIComponent(c.key)}`}>{c.address ?? 'Active listing'}</Link>
                          <div style={{ color: '#52657D', fontSize: 12 }}>
                            Listed by {c.brokerage ?? 'listing brokerage'} · MLS® {c.mls}
                          </div>
                        </td>
                        <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6', fontWeight: 800 }}>{money(c.askingPrice)}</td>
                        <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>{c.beds ?? '—'}/{c.baths ?? '—'}</td>
                        <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>{c.sqft?.toLocaleString('en-CA') ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ul style={{ margin: 0, paddingLeft: 18, color: '#52657D', fontSize: 13, lineHeight: 1.65 }}>
              {result.disclaimers.map((d) => <li key={d}>{d}</li>)}
            </ul>
            <div>
              <button type="button" style={ghost} onClick={() => { setStep(2); setSent(''); }}>
                ← Edit facts and re-check
              </button>
            </div>
          </section>

          {/* Sale-readiness (Sam, Dec 19): after the result, before
              the optional review — still no contact asked. */}
          <SaleReadiness comps={result.estimate?.compsUsed ?? result.compsFound} onChange={setReadiness} />

          {/* Owner Console (Dec 25): monthly report opt-in, separate
              unchecked marketing consent. Nothing emailed on opt-in. */}
          <section style={{ display: 'grid', gap: 14, background: '#fff', border: '2px solid #076B7A', borderRadius: 24, padding: 24 }}>
            <h2 style={{ margin: 0, fontSize: 22, color: '#0B1533' }}>Email me this monthly</h2>
            <p style={{ margin: 0, color: '#40536B', lineHeight: 1.65 }}>
              A monthly update for this home from comparable active listings in your
              neighbourhood only — asking prices, never sold prices, and no number
              in any month with fewer than 8 comparable homes. Manage it anytime in
              your <Link href="/my/home">Owner Console</Link>.
            </p>
            {monthlySent ? (
              <div role="status" style={{ background: '#E6F4F6', borderRadius: 16, padding: 18, lineHeight: 1.65, color: '#0B1533' }}>
                <strong>{monthlySent}</strong>
              </div>
            ) : (
              <form onSubmit={submitMonthly} style={{ display: 'grid', gap: 12 }}>
                <label style={lbl}>Email for the monthly report
                  <input style={inp} required type="email" autoComplete="email"
                    value={monthlyEmail || contact.email}
                    onChange={(e) => setMonthlyEmail(e.target.value)} />
                </label>
                <label style={{ display: 'flex', gap: 10, lineHeight: 1.55, color: '#24344D' }}>
                  <input type="checkbox" checked={monthlyConsent}
                    onChange={(e) => setMonthlyConsent(e.target.checked)}
                    style={{ width: 20, height: 20, flexShrink: 0 }} />
                  <span>Email me a monthly home value report for this home. I understand
                  it is a marketing email, I can unsubscribe anytime, and I may withdraw
                  consent at any time.</span>
                </label>
                {error && <p role="alert" style={{ margin: 0, color: '#B3261E', fontWeight: 700 }}>{error}</p>}
                <button type="submit" disabled={busy} style={btn}>
                  {busy ? 'Turning on…' : 'Turn on my monthly report →'}
                </button>
              </form>
            )}
          </section>

          <section style={{ display: 'grid', gap: 14, background: '#0B1533', borderRadius: 24, padding: 24, color: '#fff' }}>
            <h2 style={{ margin: 0, fontSize: 22 }}>Optional: ask for a REALTOR® review</h2>
            <p style={{ margin: 0, lineHeight: 1.65, color: '#D7E3EE' }}>
              You already have your result above — this step is optional. Sales can review
              your home with full comparables and prepare a free branded CMA. Nothing is
              booked and no listing agreement is created by sending this request.
              Prefer to talk? <a href="tel:+19058054955" style={{ color: '#fff', fontWeight: 900 }}>Call Sales at 905-805-4955</a>.
            </p>
            {sent ? (
              <div role="status" style={{ background: '#12385D', borderRadius: 16, padding: 18, lineHeight: 1.65 }}>
                <strong>{sent === 'already' ? 'Already received — thank you.' : 'Request received — thank you.'}</strong>
                <br />
                {sent === 'already'
                  ? 'Sales already has a valuation request from this email in the last 24 hours, so no duplicate was created.'
                  : 'Sales will contact you about your Home Report review. This is a request, not a confirmed appointment.'}
              </div>
            ) : (
              <form onSubmit={submitReview} style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
                  <label style={{ ...lbl, color: '#fff' }}>Your name
                    <input style={inp} required autoComplete="name" value={contact.name}
                      onChange={(e) => setContact({ ...contact, name: e.target.value })} />
                  </label>
                  <label style={{ ...lbl, color: '#fff' }}>Email
                    <input style={inp} required type="email" autoComplete="email" value={contact.email}
                      onChange={(e) => setContact({ ...contact, email: e.target.value })} />
                  </label>
                  <label style={{ ...lbl, color: '#fff' }}>Phone (optional)
                    <input style={inp} type="tel" autoComplete="tel" value={contact.phone}
                      onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
                  </label>
                </div>
                <label style={{ display: 'flex', gap: 10, lineHeight: 1.55 }}>
                  <input type="checkbox" required checked={serviceConsent}
                    onChange={(e) => setServiceConsent(e.target.checked)}
                    style={{ width: 20, height: 20, flexShrink: 0 }} />
                  <span><strong>Required:</strong> I agree Sales (Sam Sharma Realty, Century 21
                  Property Zone Realty Inc., Brokerage) may contact me about this Home Report review.</span>
                </label>
                <label style={{ display: 'flex', gap: 10, lineHeight: 1.55 }}>
                  <input type="checkbox" checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    style={{ width: 20, height: 20, flexShrink: 0 }} />
                  <span><strong>Optional:</strong> send me market updates and new listings by email.
                  You can unsubscribe anytime. Leave unchecked if you only want this review.</span>
                </label>
                <p style={{ margin: 0, fontSize: 12, color: '#D7E3EE' }}>
                  See our <Link href="/privacy" style={{ color: '#fff', fontWeight: 800 }}>Privacy Policy</Link> and{' '}
                  <Link href="/terms" style={{ color: '#fff', fontWeight: 800 }}>Terms of Use</Link>.
                </p>
                {error && <p role="alert" style={{ margin: 0, color: '#FFC9C4', fontWeight: 700 }}>{error}</p>}
                <button type="submit" disabled={busy}
                  style={{ ...btn, background: '#42E5F7', color: '#0B1533' }}>
                  {busy ? 'Sending…' : 'Request my free REALTOR® review →'}
                </button>
              </form>
            )}
          </section>
        </>
      )}
    </div>
  );
}
