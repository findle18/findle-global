'use client';
// Test My Purchase panel (Dec 17, 2026): Findle Estimate (CMA-style,
// range + confidence + visible comps), finance tools prefilled from the
// listing, Buy/Wait/Walk Away verdict. Deterministic math only
// (lib/purchase-test + lib/finance). Sold comps load ONLY through the
// existing VOW-gated /api/mls/sold route after sign-in + terms accept.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { estimateFromComps, financeTest, purchaseVerdict, type CompHome, type Estimate, type SubjectHome } from '../../lib/purchase-test';
import styles from './mls.module.css';

const fmt = (n?: number) => (n == null || !Number.isFinite(n) ? '—' : `$${Math.round(n).toLocaleString('en-CA')}`);
const inp: React.CSSProperties = { width: '100%', padding: '11px 12px', border: '1px solid #DCE8EE', borderRadius: 12, fontSize: 16, background: '#fff', boxSizing: 'border-box' };
const lbl: React.CSSProperties = { display: 'grid', gap: 5, fontSize: 13, fontWeight: 700, color: '#40536B' };
const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 };
const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: '1px solid #EEF3F6', fontSize: 15 };
const note: React.CSSProperties = { color: '#52657D', lineHeight: 1.6, fontSize: 14 };

export interface TestPurchaseProps {
  subject: SubjectHome & { key: string; address: string };
  estimate: Estimate;
  activeComps: CompHome[];
  financeHref: string;
  taxAnnual?: number;
  condoFee?: number;
}

export function TestPurchasePanel(p: TestPurchaseProps) {
  const price = p.subject.price;
  const [soldComps, setSoldComps] = useState<CompHome[]>([]);
  const [soldMsg, setSoldMsg] = useState('');
  const [vowTerms, setVowTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const est = useMemo(
    () => (soldComps.length ? estimateFromComps(p.subject, [...p.activeComps, ...soldComps]) : p.estimate),
    [soldComps, p.activeComps, p.estimate, p.subject],
  );

  const [down, setDown] = useState(() => Math.round(price * 0.2));
  const [rate, setRate] = useState(4.79);
  const [amort, setAmort] = useState(25);
  const [ftb, setFtb] = useState(false);
  const [income, setIncome] = useState(0);
  const [debts, setDebts] = useState(0);
  const [cash, setCash] = useState(0);
  const [rent, setRent] = useState(0);
  const [vacancy, setVacancy] = useState(5);
  const [expenses, setExpenses] = useState(150);
  const [legal, setLegal] = useState(2000);
  const f = financeTest({
    price, down, ratePct: rate, amortYears: amort, firstTimeBuyer: ftb,
    toronto: /toronto/i.test(p.subject.city ?? ''), legal,
    incomeAnnual: income, otherDebtsMonthly: debts,
    taxAnnual: p.taxAnnual && p.taxAnnual > 100 ? p.taxAnnual : Math.round(price * 0.008),
    heatMonthly: 150, condoFeeMonthly: p.condoFee ?? 0,
    cashAvailable: cash, rentMonthly: rent, vacancyPct: vacancy, expensesMonthly: expenses,
  });
  const verdict = purchaseVerdict(est, f);
  const num = (set: (n: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => set(Math.max(0, Number(e.target.value) || 0));

  async function loadSold() {
    setBusy(true); setSoldMsg('');
    const { data } = await supabase.auth.getSession();
    if (!data.session) { setSoldMsg('Sign in with a free account first — sold data is registered-clients-only (VOW).'); setBusy(false); return; }
    if (!vowTerms) { setSoldMsg('Accept the VOW terms checkbox first.'); setBusy(false); return; }
    const qs = new URLSearchParams({ city: p.subject.city ?? '', type: p.subject.subType ?? '', region: p.subject.neighbourhood ?? '', ...(p.subject.lat&&p.subject.lng?{lat:String(p.subject.lat),lng:String(p.subject.lng)}:{}) });
    if (p.subject.beds) qs.set('beds', String(Math.max(1, p.subject.beds - 1)));
    const r = await fetch(`/api/mls/sold?${qs}`, {
      headers: { Authorization: `Bearer ${data.session.access_token}`, 'x-vow-terms': 'accepted' },
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setSoldMsg(d.error ?? 'Sold data unavailable.'); setBusy(false); return; }
    const rows = (d.listings ?? []) as Record<string, unknown>[];
    const comps: CompHome[] = rows
      .filter((x) => Number(x.ClosePrice) > 50000)
      .map((x) => ({
        key: String(x.ListingKey), price: Number(x.ClosePrice), sold: true,
        beds: x.BedroomsTotal as number, baths: x.BathroomsTotalInteger as number,
        sqft: x.LivingArea as number, lat: x.Latitude as number, lng: x.Longitude as number,
        address: x.UnparsedAddress as string, brokerage: x.ListOfficeName as string,
        mls: (x.ListingId as string) ?? String(x.ListingKey), closeDate: x.CloseDate as string, city:x.City as string, subType:x.PropertySubType as string, neighbourhood:x.CityRegion as string, postalCode:x.PostalCode as string, parking:x.ParkingTotal as number, yearBuilt:x.YearBuilt as number,
      }));
    setSoldComps(comps);
    setSoldMsg(comps.length ? `${comps.length} sold comparables added — estimate updated. Sold data is for your personal viewing only.` : 'No sold comparables returned for this area/type.');
    setBusy(false);
  }

  const [cma, setCma] = useState({ name: '', email: '', phone: '' });
  const [cmaConsent, setCmaConsent] = useState(false);
  const [cmaMsg, setCmaMsg] = useState('');
  async function submitCma(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setCmaMsg('');
    const r = await fetch('/api/home-evaluation', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: p.subject.address, city: p.subject.city, type: p.subject.subType,
        beds: p.subject.beds, baths: p.subject.baths, sqft: p.subject.sqft,
        condition: 'Good', timeline: '1-3 months', ...cma, consent: cmaConsent,
      }),
    });
    const d = await r.json().catch(() => ({}));
    setCmaMsg(r.ok ? 'Request received. Sales will prepare your free branded CMA for this home.' : (d.error ?? 'Could not send. Call Sales at 905-805-4955.'));
    setBusy(false);
  }

  const verdictColor = verdict.label === 'Buy' ? '#0B7A55' : verdict.label === 'Wait' ? '#B7791F' : '#B3261E';
  return (
    <section className={styles.panel} style={{ marginTop: 22 }} aria-label="Test my purchase">
      <p style={{ color: '#0A8EA3', fontWeight: 900, letterSpacing: '.08em', margin: '0 0 4px' }}>TEST MY PURCHASE</p>
      <h2 style={{ marginTop: 0 }}>Is this home worth it — for you?</h2>
      <p style={note}>Estimate, cash-to-close, stress test and a Buy / Wait / Walk Away score, computed live from this listing. Deterministic math, assumptions shown — no AI guess, no guaranteed returns.</p>

      <details open>
        <summary style={{ fontWeight: 900, fontSize: 18, cursor: 'pointer', padding: '10px 0' }}>1 · Findle Estimate (CMA)</summary>
        {est.ok ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'baseline' }}>
              <div><div style={{ fontSize: 13, color: '#52657D', fontWeight: 800 }}>MOST LIKELY</div>
                <div style={{ fontSize: 36, fontWeight: 900, color: '#0B1533' }}>{fmt(est.likely)}</div></div>
              <div><div style={{ fontSize: 13, color: '#52657D', fontWeight: 800 }}>RANGE</div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{fmt(est.low)} – {fmt(est.high)}</div></div>
              <div><div style={{ fontSize: 13, color: '#52657D', fontWeight: 800 }}>CONFIDENCE</div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{est.confidence}{est.confidenceScore!=null?` · ${est.confidenceScore}/100`:''}</div></div>
            </div>
            <p style={{ fontWeight: 800, color: est.verdict === 'above' ? '#B3261E' : est.verdict === 'below' ? '#0B7A55' : '#0B1533' }}>
              Asking {fmt(price)} is {est.verdict === 'in-line' ? 'inside' : est.verdict} the estimate range
              {est.gapPct != null ? ` (${est.gapPct > 0 ? '+' : ''}${est.gapPct}% vs midpoint)` : ''}.
            </p>
          </>
        ) : (
          <p style={{ fontWeight: 800 }}>No estimate shown for this home yet.</p>
        )}
        <p style={note}>{est.confidenceReason} <b>Estimate, not an appraisal.</b> Neighbourhood only — same area/type, beds/baths within 1. Adjustments: size, beds, baths, lot, parking, age; sold + closer + recent weigh more{soldComps.length ? '; sold homes weigh more than asking prices' : ''}.</p>
        {est.comps.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 520 }}>
              <thead><tr>{['Comparable', 'Price', 'Adjusted', 'Beds/Baths', 'Sq ft', 'Distance'].map((h) => (
                <th key={h} style={{ textAlign: 'left', padding: '8px 6px', borderBottom: '2px solid #E3EDF2', color: '#52657D' }}>{h}</th>))}</tr></thead>
              <tbody>{est.comps.map((c) => (
                <tr key={c.key}>
                  <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>
                    {c.sold ? <span>{c.address ?? 'Sold home'} <b>(sold{c.closeDate ? ` ${String(c.closeDate).slice(0, 10)}` : ''})</b></span>
                      : <Link href={`/mls/${encodeURIComponent(c.key)}`}>{c.address ?? 'Active listing'}</Link>}
                    <div style={{ color: '#7A8CA3', fontSize: 12 }}>Listed by {c.brokerage ?? 'listing brokerage'} · MLS® {c.mls ?? c.key}{c.adjustments.length ? ` · adj: ${c.adjustments.join(', ')}` : ''}</div>
                  </td>
                  <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>{fmt(c.price)}</td>
                  <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6', fontWeight: 800 }}>{fmt(c.adjustedPrice)}</td>
                  <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>{c.beds ?? '—'}/{c.baths ?? '—'}</td>
                  <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>{c.sqft?.toLocaleString('en-CA') ?? '—'}</td>
                  <td style={{ padding: '8px 6px', borderBottom: '1px solid #EEF3F6' }}>{c.distanceKm != null ? `${c.distanceKm.toFixed(1)} km` : 'same city'}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
        {!soldComps.length && (
          <div style={{ background: '#F6F8F9', borderRadius: 16, padding: 16, marginTop: 12 }}>
            <b>Add sold comparables (registered clients)</b>
            <p style={note}>Sold prices sharpen the estimate. Board rules: sold data is for registered VOW clients only — never public, never emailed.</p>
            <label style={{ display: 'flex', gap: 10, lineHeight: 1.5, color: '#40536B', fontSize: 14 }}>
              <input type="checkbox" checked={vowTerms} onChange={(e) => setVowTerms(e.target.checked)} style={{ width: 20, height: 20 }} />
              I accept the VOW terms and confirm a bona fide interest in buying, selling or leasing real estate.
            </label>
            <button type="button" className={styles.cta} disabled={busy} onClick={loadSold} style={{ border: 0, cursor: 'pointer', width: '100%' }}>
              {busy ? 'Loading…' : 'Load sold comparables'}
            </button>
            {soldMsg && <p role="status" style={note}>{soldMsg} {!soldComps.length && <Link href={`/sign-in?next=${encodeURIComponent(`/mls/${p.subject.key}`)}`}>Sign in / create free account →</Link>}</p>}
          </div>
        )}
        {soldMsg && soldComps.length > 0 && <p role="status" style={note}>{soldMsg}</p>}
        <form onSubmit={submitCma} style={{ display: 'grid', gap: 10, marginTop: 16 }}>
          <b>Get Sam&apos;s full CMA for this home — free</b>
          <div style={grid}>
            <input style={inp} required placeholder="Your name" autoComplete="name" value={cma.name} onChange={(e) => setCma({ ...cma, name: e.target.value })} />
            <input style={inp} required type="email" placeholder="Email" autoComplete="email" value={cma.email} onChange={(e) => setCma({ ...cma, email: e.target.value })} />
            <input style={inp} type="tel" placeholder="Phone (optional)" autoComplete="tel" value={cma.phone} onChange={(e) => setCma({ ...cma, phone: e.target.value })} />
          </div>
          <label style={{ display: 'flex', gap: 10, lineHeight: 1.5, color: '#40536B', fontSize: 14 }}>
            <input type="checkbox" required checked={cmaConsent} onChange={(e) => setCmaConsent(e.target.checked)} style={{ width: 20, height: 20 }} />
            Sam Sharma Realty may contact me with the CMA for this home.
          </label>
          {cmaMsg && <p role="status" style={note}>{cmaMsg}</p>}
          <button className={styles.cta} disabled={busy} type="submit" style={{ border: 0, cursor: 'pointer' }}>Request full CMA</button>
        </form>
      </details>

      <details open style={{ marginTop: 8 }}>
        <summary style={{ fontWeight: 900, fontSize: 18, cursor: 'pointer', padding: '10px 0' }}>2 · Finance test</summary>
        <div style={grid}>
          <label style={lbl}>Down payment ($) — minimum {fmt(f.minDown)}
            <input style={inp} inputMode="numeric" value={down || ''} onChange={num(setDown)} /></label>
          <label style={lbl}>Mortgage rate % (example — edit)
            <input style={inp} inputMode="decimal" value={rate || ''} onChange={(e) => setRate(Math.max(0, Number(e.target.value) || 0))} /></label>
          <label style={lbl}>Amortization (years)
            <input style={inp} inputMode="numeric" value={amort || ''} onChange={num(setAmort)} /></label>
          <label style={lbl}>Household income / yr ($)
            <input style={inp} inputMode="numeric" placeholder="e.g. 140000" value={income || ''} onChange={num(setIncome)} /></label>
          <label style={lbl}>Other debt payments / mo ($)
            <input style={inp} inputMode="numeric" value={debts || ''} onChange={num(setDebts)} /></label>
          <label style={lbl}>Cash available total ($)
            <input style={inp} inputMode="numeric" placeholder="down + closing + reserve" value={cash || ''} onChange={num(setCash)} /></label>
          <label style={lbl}>Legal + disbursements est. ($)
            <input style={inp} inputMode="numeric" value={legal || ''} onChange={num(setLegal)} /></label>
          <label style={{ ...lbl, alignContent: 'end' }}>
            <span><input type="checkbox" checked={ftb} onChange={(e) => setFtb(e.target.checked)} style={{ width: 18, height: 18, verticalAlign: -3 }} /> First-time buyer (Ontario LTT rebate up to $4,000)</span>
          </label>
        </div>
        {f.downShortfall > 0 && <p style={{ color: '#B3261E', fontWeight: 800 }}>Down payment is {fmt(f.downShortfall)} under the Canadian minimum ({fmt(f.minDown)}) for this price — a lender cannot approve below the minimum.</p>}
        <div style={{ marginTop: 12 }}>
          <div style={row}><span>Monthly mortgage payment</span><b>{fmt(f.payment)}/mo</b></div>
          <div style={row}><span>Mortgage incl. CMHC premium {f.cmhcPremium ? `(${fmt(f.cmhcPremium)}, down ${f.downPct.toFixed(1)}%)` : '(none — 20%+ down)'}</span><b>{fmt(f.mortgage)}</b></div>
          <div style={row}><span>Cash to close (down + land transfer{torontoNote(p.subject.city)} + legal{ftb ? ' − rebate' : ''})</span><b>{fmt(f.cashToClose)}</b></div>
          <div style={row}><span>Ontario land transfer tax{ftb ? ` − rebate ${fmt(f.lttRebate)}` : ''}</span><span>{fmt(f.ontarioLtt)}</span></div>
          {f.torontoLtt > 0 && <div style={row}><span>Toronto land transfer tax (additional)</span><span>{fmt(f.torontoLtt)}</span></div>}
          <div style={row}><span>Stress test: qualify at {f.qualifyingRate.toFixed(2)}% (contract + 2%, floor 5.25%)</span><b>{fmt(f.qualifyingPayment)}/mo</b></div>
          <div style={row}><span>Housing ratio GDS (limit 39%)</span><b>{f.gds != null ? `${f.gds.toFixed(1)}%` : 'enter income'}</b></div>
          <div style={row}><span>Total debt ratio TDS (limit 44%)</span><b>{f.tds != null ? `${f.tds.toFixed(1)}%` : 'enter income'}</b></div>
          <div style={row}><span>Monthly carry (mortgage + tax + heat + condo + expenses)</span><b>{fmt(f.monthlyCarry)}/mo</b></div>
          {f.reserveAfterClose != null && <div style={row}><span>Reserve left after closing</span><b>{fmt(f.reserveAfterClose)}</b></div>}
        </div>
        <p style={note}>Canadian semi-annual compounding. Minimum down: 5% of first $500k + 10% of the rest under $1.5M; 20% at $1.5M+. CMHC premium added to the mortgage when down is under 20% (4.00% / 3.10% / 2.80% bands). Tax {p.taxAnnual && p.taxAnnual > 100 ? 'from listing' : 'estimated at 0.8% of price — not in feed'}, heat $150/mo estimate, condo fee {p.condoFee ? 'from listing' : '$0 — not in feed'}. Confirm with your lender and lawyer.</p>

        <h3 style={{ marginBottom: 8 }}>Rent-vs-buy / investor test</h3>
        <div style={grid}>
          <label style={lbl}>Expected rent / mo ($)
            <input style={inp} inputMode="numeric" placeholder="e.g. 2800" value={rent || ''} onChange={num(setRent)} /></label>
          <label style={lbl}>Vacancy allowance %
            <input style={inp} inputMode="decimal" value={vacancy || ''} onChange={(e) => setVacancy(Math.min(50, Math.max(0, Number(e.target.value) || 0)))} /></label>
          <label style={lbl}>Other expenses / mo ($)
            <input style={inp} inputMode="numeric" value={expenses || ''} onChange={num(setExpenses)} /></label>
        </div>
        <div style={{ marginTop: 12 }}>
          <div style={row}><span>Break-even rent needed</span><b>{fmt(f.breakEvenRent)}/mo</b></div>
          {rent > 0 && <>
            <div style={row}><span>Monthly cash flow at {fmt(rent)} rent</span><b style={{ color: f.cashFlow >= 0 ? '#0B7A55' : '#B3261E' }}>{fmt(f.cashFlow)}/mo</b></div>
            <div style={row}><span>Cap rate (your rent + expense inputs)</span><b>{f.capRatePct != null ? `${f.capRatePct.toFixed(2)}%` : '—'}</b></div>
          </>}
        </div>
        <p style={note}>Investor math uses only the rent and expenses you enter — Findle does not invent rent. Negative cash flow is common at today&apos;s prices; the question is whether reserves and horizon support it.</p>
        <div style={{ background: '#F6F8F9', borderRadius: 16, padding: 16 }}>
          <b>Want a mortgage professional to check this?</b>
          <p style={note}>Findle Finance introduces you to Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance Company of Canada Inc., FSRA Brokerage Licence #10530. Introduction only — your contact details and this property reference, never your financial details. No fee or benefit to Findle for the introduction.</p>
          <a className={styles.cta} href={p.financeHref}>Continue in Findle Finance →</a>
          <a className={`${styles.cta} ${styles.ctaDark}`} href="tel:+14375800999">Call 437-580-0999</a>
        </div>
      </details>

      <details open style={{ marginTop: 8 }}>
        <summary style={{ fontWeight: 900, fontSize: 18, cursor: 'pointer', padding: '10px 0' }}>3 · Purchase verdict</summary>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ fontSize: 34, fontWeight: 900, color: verdictColor }}>{verdict.label}</div>
          <div style={{ fontWeight: 800, color: '#52657D' }}>Score {verdict.score}/100</div>
        </div>
        <ul style={{ lineHeight: 1.7, color: '#33465F', paddingLeft: 20 }}>
          {verdict.reasons.map((r) => <li key={r}>{r}</li>)}
        </ul>
        <p style={note}>Score blends estimate gap, stress-test ratios and reserve after closing. It is a decision aid from <i>Are You For Real?</i> — <Link href="/book#chapter-12">Chapter 12: Buy, Wait or Walk Away</Link> — not financial advice and not a promise of returns. Enter your income and cash above for a complete score.</p>
      </details>
    </section>
  );
}
function torontoNote(city?: string) { return /toronto/i.test(city ?? '') ? ' incl. Toronto' : ''; }
