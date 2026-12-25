'use client';

// Findle International — Phase 1 preview (Dec 25, 2026), branded-sleek
// design Sam approved ("Goood to go"). Isolated mock state only: no leads,
// emails or WhatsApp are sent, no ID documents collected, binding
// reservation/deposit steps disabled while the proposed new-home
// exemption is pending. Real constellation logo + Findle palette only:
// Electric Cyan #42E5F7 / Denim #466BA4 / Dusk #151C67 / Deep Navy #060D36
// on Futuristic White.

import { useMemo, useState } from 'react';
import {
  INTL_CURRENCIES,
  INTL_FX_LABEL,
  INTL_SCREENS,
  formatIntl,
  intlEligibility,
  intlNumbers,
  type IntlCurrency,
} from '../../../lib/international-preview';

const C = {
  cyan: '#42E5F7',
  denim: '#466BA4',
  dusk: '#151C67',
  navy: '#060D36',
  ink: '#101736',
  mut: '#68738c',
  line: '#e3e9f2',
  bg: '#f7fafc',
};

const HOMES = [
  { name: 'Harbourline Condos', city: 'Toronto, Ontario', price: 589_900, beds: '1–3 bed', occ: 'Occupancy 2028' },
  { name: 'Aurora Crown Towns', city: 'Brampton, Ontario', price: 749_990, beds: '3–4 bed', occ: 'Occupancy 2027' },
  { name: 'Lakeview Residences', city: 'Mississauga, Ontario', price: 649_900, beds: '1–2 bed', occ: 'Occupancy 2028' },
];

const ASSISTANT: Record<string, string> = {
  English:
    'Start with eligibility — the proposed new-home exemption is pending, so Findle reviews your case manually before any reservation. Then compare homes with full deposit, tax and cash-flow numbers in your currency.',
  Hindi:
    'Pehle eligibility check karein — proposed new-home exemption abhi pending hai, isliye koi bhi reservation se pehle Findle aapka case manually review karta hai.',
  Arabic:
    'ابدأ بالتحقق من الأهلية — الإعفاء المقترح للمنازل الجديدة ما زال قيد الانتظار، لذلك تراجع Findle حالتك يدويًا قبل أي حجز.',
  Mandarin:
    '先查看资格——拟议的新房豁免仍在等待中，因此在任何预订之前，Findle 会人工审核您的情况。',
};

export default function InternationalPreview() {
  const [tab, setTab] = useState(0);
  const [currency, setCurrency] = useState<IntlCurrency>('CAD');
  const [price, setPrice] = useState(589_900);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [toast, setToast] = useState('');
  const [elig, setElig] = useState({
    citizenship: 'India',
    immigrationStatus: 'No Canadian status',
    residenceCountry: 'UAE',
    taxResidency: 'UAE',
  });
  const [saved, setSaved] = useState<string[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [lang, setLang] = useState('English');
  const [admin, setAdmin] = useState<Record<string, boolean>>({
    'Federal restrictions': true,
    'New construction exemption (pending)': false,
    'Provincial taxes': true,
    'Municipal taxes': true,
    'Approved projects only': true,
    'Country availability': true,
    Currencies: true,
    Languages: true,
    Partners: false,
    'Lead assignment': false,
    'Compliance reviews': true,
    'Regulatory alerts': true,
    'Feature flag: INTL_PREVIEW': true,
  });
  const [pipeline, setPipeline] = useState<Record<string, string[]>>({
    New: ['Investor · UAE', 'Investor · India'],
    Reviewing: ['Investor · UK'],
    'Manual review': ['Investor · US'],
    'Virtual tour': [],
  });

  const numbers = useMemo(() => intlNumbers(price), [price]);
  const eligibility = useMemo(() => intlEligibility(elig), [elig]);
  const fmt = (n: number) => formatIntl(n, currency);

  const go = (i: number) => {
    setTab(i);
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  };
  const previewOnly = (what: string) =>
    setToast(`Preview only — ${what} is disabled until eligibility rules are verified. Nothing was sent.`);

  const toggleList = (
    list: string[],
    setList: (v: string[]) => void,
    name: string,
    max?: number,
  ) => {
    if (list.includes(name)) setList(list.filter((x) => x !== name));
    else if (!max || list.length < max) setList([...list, name]);
    else setToast(`Compare holds up to ${max} homes in this preview.`);
  };

  const moveLead = (stage: string, lead: string) => {
    const stages = Object.keys(pipeline);
    const next = stages[Math.min(stages.indexOf(stage) + 1, stages.length - 1)];
    if (next === stage) return;
    setPipeline({
      ...pipeline,
      [stage]: pipeline[stage].filter((x) => x !== lead),
      [next]: [...pipeline[next], lead],
    });
  };

  const s: Record<string, React.CSSProperties> = {
    page: {
      maxWidth: 430, margin: '0 auto', minHeight: '100vh', position: 'relative',
      background: `linear-gradient(180deg,#fff 0,${C.bg} 340px)`,
      padding: '18px 22px 110px', color: C.ink,
      fontFamily: 'Inter,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
    },
    eyebrow: { margin: '34px 0 14px', fontSize: 11, letterSpacing: '.18em', fontWeight: 600, color: C.denim },
    h1: { fontSize: 40, lineHeight: 1.12, fontWeight: 300, letterSpacing: '-.02em', margin: 0 },
    sub: { color: C.mut, fontSize: 15.5, lineHeight: 1.55, margin: '16px 0 22px' },
    btn: {
      flex: 1, textAlign: 'center' as const, padding: '14px 8px', borderRadius: 999,
      fontSize: 14, fontWeight: 600, cursor: 'pointer', border: `1px solid ${C.line}`,
      background: '#fff', color: C.navy,
    },
    primary: { background: C.navy, color: '#fff', borderColor: C.navy },
    card: { background: '#fff', border: `1px solid ${C.line}`, borderRadius: 24, padding: 18 },
    label: { display: 'block', color: C.mut, fontSize: 12.5, margin: '18px 0 7px' },
    select: {
      width: '100%', padding: '14px 15px', border: `1px solid ${C.line}`, borderRadius: 15,
      background: '#fff', fontSize: 15, color: C.ink,
    },
    row: {
      display: 'flex', justifyContent: 'space-between', gap: 18, padding: '15px 0',
      borderBottom: `1px solid ${C.line}`, fontSize: 14,
    },
    foot: { color: '#98a2b8', fontSize: 11.5, lineHeight: 1.55, marginTop: 18 },
    chip: {
      border: `1px solid ${C.line}`, background: '#fff', borderRadius: 999,
      padding: '8px 12px', fontSize: 12.5, cursor: 'pointer', color: C.mut,
    },
  };

  const currencyRow = (
    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 10 }}>
      {INTL_CURRENCIES.map((c) => (
        <button
          key={c}
          onClick={() => setCurrency(c)}
          style={{
            ...s.chip,
            ...(currency === c ? { background: C.navy, color: '#fff', borderColor: C.navy } : {}),
          }}
        >
          {c}
        </button>
      ))}
    </div>
  );

  const ledger = (
    <div>
      {[
        ['Deposits (staged)', numbers.depositsCad, 'Counted inside the down payment — never twice.'],
        ['Down payment (20%)', numbers.downPaymentCad, undefined],
        ['Down-payment balance at closing', numbers.downPaymentBalanceCad, undefined],
        ['Land transfer taxes', numbers.landTransferTaxCad, 'Ontario + Toronto, illustrative.'],
        ['Est. rent / month', numbers.rentMonthlyCad, undefined],
        ['Est. cash flow / month', numbers.cashFlowMonthlyCad, 'After vacancy, management, tax & maintenance.'],
        ['Break-even rent / month', numbers.breakEvenRentCad, undefined],
        ['Est. equity, year 5', numbers.equityYear5Cad, 'Illustrative 3%/yr value growth.'],
      ].map(([label, value, note]) => (
        <div key={label as string} style={s.row}>
          <span style={{ color: C.mut }}>
            {label as string}
            {note ? (
              <small style={{ display: 'block', marginTop: 3, fontSize: 12 }}>{note as string}</small>
            ) : null}
          </span>
          <b style={{ fontWeight: 600, color: C.navy, textAlign: 'right' }}>{fmt(value as number)}</b>
        </div>
      ))}
      <p style={s.foot}>
        Gross yield ≈ {numbers.grossYieldPct.toFixed(1)}% · Illustrative numbers only. Reservation
        and deposits stay disabled until eligibility rules are verified.
      </p>
    </div>
  );

  return (
    <main style={s.page}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        {/* Real constellation logo asset — never redrawn. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/findle-logo.webp"
          alt="Findle constellation logo"
          style={{ width: 52, height: 52, objectFit: 'contain', mixBlendMode: 'multiply' }}
        />
        <nav style={{ marginLeft: 'auto', display: 'flex', gap: 16, fontSize: 13.5, color: C.mut, whiteSpace: 'nowrap' }}>
          <span>Buy</span>
          <span>Rent</span>
          <span>Finance</span>
          <b style={{ color: C.navy, fontWeight: 600, borderBottom: `2px solid ${C.cyan}`, paddingBottom: 5 }}>
            🌐 International
          </b>
        </nav>
      </header>
      <div style={{ height: 1, background: C.line, marginTop: 14 }} />

      {toast ? (
        <div
          role="status"
          style={{
            marginTop: 14, background: '#eef7fb', border: '1px solid #d7edf5', color: '#24405f',
            borderRadius: 16, padding: '13px 15px', fontSize: 13.5, lineHeight: 1.5,
          }}
        >
          {toast}{' '}
          <button onClick={() => setToast('')} style={{ border: 0, background: 'none', cursor: 'pointer', color: C.denim }}>
            Dismiss
          </button>
        </div>
      ) : null}

      {tab === 0 && (
        <section>
          <div style={s.eyebrow}>● FINDLE INTERNATIONAL · PREVIEW</div>
          <h1 style={s.h1}>
            Discover Canadian real estate, <strong style={{ fontWeight: 600, color: C.navy }}>from anywhere.</strong>
          </h1>
          <p style={s.sub}>
            New homes across Canada, with the rules and the numbers explained plainly — before you
            commit to anything.
          </p>
          <div
            style={{
              display: 'flex', alignItems: 'center', background: '#fff', border: `1px solid ${C.line}`,
              borderRadius: 999, padding: '6px 6px 6px 18px', boxShadow: '0 10px 30px rgba(6,13,54,.06)',
            }}
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask Findle about investing in Canada…"
              aria-label="Ask Findle about investing in Canada"
              style={{ border: 0, outline: 0, flex: 1, fontSize: 14, background: 'transparent', minWidth: 0 }}
            />
            <button
              aria-label="Ask"
              onClick={() => setAnswer(ASSISTANT[lang])}
              style={{ width: 40, height: 40, border: 0, borderRadius: '50%', background: C.navy, color: '#fff', fontSize: 17, cursor: 'pointer' }}
            >
              ›
            </button>
          </div>
          {answer ? (
            <div style={{ marginTop: 12, background: '#eef7fb', border: '1px solid #d7edf5', color: '#24405f', borderRadius: 16, padding: '13px 15px', fontSize: 13.5, lineHeight: 1.5 }}>
              {answer}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 10, margin: '16px 0 24px' }}>
            <button style={{ ...s.btn, ...s.primary }} onClick={() => go(2)}>Explore new homes</button>
            <button style={s.btn} onClick={() => go(1)}>Check my eligibility</button>
          </div>
          <div style={s.card} aria-label="Constellation route to Canada">
            <svg viewBox="0 0 360 190" fill="none" style={{ width: '100%', height: 'auto', display: 'block' }}>
              <path d="M28 150 C110 55 235 38 326 78" stroke={C.cyan} strokeWidth="1.6" strokeDasharray="3 6" />
              <path d="M28 150 L112 104 L190 122 L326 78 M112 104 L168 62 L252 88 L326 78" stroke="#c9d8ea" strokeWidth="1.2" />
              <g fill="#fff" stroke={C.denim} strokeWidth="1.6">
                <circle cx="28" cy="150" r="6" /><circle cx="112" cy="104" r="5" />
                <circle cx="168" cy="62" r="4" /><circle cx="190" cy="122" r="4" /><circle cx="252" cy="88" r="5" />
              </g>
              <circle cx="326" cy="78" r="9" fill={C.navy} />
              <circle cx="326" cy="78" r="16" stroke={C.cyan} strokeWidth="1.4" />
              <g fontSize="12" fill={C.mut}>
                <text x="14" y="178">India</text><text x="96" y="88">UAE</text>
                <text x="236" y="72">UK</text>
                <text x="292" y="52" fill={C.navy} fontWeight="600">Canada</text>
              </g>
            </svg>
            <span style={{ ...s.chip, display: 'inline-flex', gap: 7, alignItems: 'center' }}>
              Toronto · new homes from <b>{fmt(589_900)}</b>
            </span>
          </div>
          <div style={{ display: 'flex', margin: '24px 0 4px' }}>
            {[['2,084', 'projects tracked'], ['7', 'currencies'], ['CAD', 'calculation base']].map(
              ([v, label], i) => (
                <div key={label} style={{ flex: 1, ...(i ? { borderLeft: `1px solid ${C.line}`, paddingLeft: 16 } : {}) }}>
                  <b style={{ fontSize: 27, fontWeight: 300, color: C.navy }}>{v}</b>
                  <span style={{ display: 'block', color: C.mut, fontSize: 12, marginTop: 3 }}>{label}</span>
                </div>
              ),
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, color: C.mut, fontSize: 13, lineHeight: 1.55, borderTop: `1px solid ${C.line}`, paddingTop: 16, marginTop: 18 }}>
            <i style={{ flex: 'none', width: 8, height: 8, borderRadius: '50%', background: C.cyan, marginTop: 6 }} />
            <span>
              Proposed new-home exemption: <b>pending</b>. Eligibility is reviewed manually — never
              promised.
            </span>
          </div>
          <label style={s.label}>Show prices in</label>
          {currencyRow}
          <p style={s.foot}>{INTL_FX_LABEL}</p>
        </section>
      )}

      {tab === 1 && (
        <section>
          <div style={s.eyebrow}>● STEP 1 · ELIGIBILITY</div>
          <h1 style={s.h1}>
            First, where do <strong style={{ fontWeight: 600, color: C.navy }}>you stand?</strong>
          </h1>
          <p style={s.sub}>Four separate questions. No assumptions, no instant yes.</p>
          {(
            [
              ['citizenship', 'Citizenship', ['India', 'UAE', 'United Kingdom', 'United States', 'Canada', 'Other']],
              ['immigrationStatus', 'Immigration status', ['No Canadian status', 'Work / study permit', 'Permanent resident', 'Canadian citizen']],
              ['residenceCountry', 'Country of residence', ['UAE', 'India', 'United Kingdom', 'Canada', 'Other']],
              ['taxResidency', 'Tax residency', ['UAE', 'India', 'United Kingdom', 'Canada', 'Other']],
            ] as const
          ).map(([key, label, options]) => (
            <div key={key}>
              <label style={s.label}>{label}</label>
              <select
                style={s.select}
                value={elig[key]}
                onChange={(e) => setElig({ ...elig, [key]: e.target.value })}
              >
                {options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </div>
          ))}
          <div style={{ marginTop: 22, background: 'linear-gradient(135deg,#f2fbfe,#fff)', border: '1px solid #d9eef6', borderRadius: 20, padding: 18 }}>
            <small style={{ color: C.denim, letterSpacing: '.14em', fontWeight: 600, fontSize: 11 }}>
              PRELIMINARY RESULT
            </small>
            <h2 style={{ margin: '7px 0 5px', fontWeight: 400, fontSize: 27, color: C.navy }}>
              {eligibility.headline}
            </h2>
            <p style={{ margin: 0, color: C.mut, fontSize: 13.5, lineHeight: 1.55 }}>{eligibility.body}</p>
          </div>
          <div style={{ display: 'flex', gap: 10, margin: '16px 0 24px' }}>
            <button style={{ ...s.btn, ...s.primary }} onClick={() => go(2)}>Continue to homes ›</button>
          </div>
          <label style={s.label}>Show prices in</label>
          {currencyRow}
          <p style={s.foot}>{INTL_FX_LABEL} No identification documents are collected in this preview.</p>
        </section>
      )}

      {tab === 2 && (
        <section>
          <div style={s.eyebrow}>● HOMES &amp; NUMBERS · ILLUSTRATIVE</div>
          <h1 style={{ ...s.h1, fontSize: 34 }}>New homes, full numbers</h1>
          <p style={s.sub}>Illustrative projects. Real project data connects read-only in production.</p>
          {HOMES.map((home) => (
            <div key={home.name} style={{ ...s.card, marginBottom: 12 }}>
              <b style={{ color: C.navy }}>{home.name}</b>
              <div style={{ color: C.mut, fontSize: 13, margin: '4px 0 10px' }}>
                {home.city} · {home.beds} · {home.occ}
              </div>
              <div style={{ fontSize: 24, fontWeight: 300, color: C.navy }}>{fmt(home.price)}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button style={s.chip} onClick={() => { setPrice(home.price); setToast(`${home.name} loaded in the calculator below.`); }}>
                  Numbers
                </button>
                <button style={s.chip} onClick={() => toggleList(saved, setSaved, home.name)}>
                  {saved.includes(home.name) ? '♥ Saved' : '♡ Save'}
                </button>
                <button style={s.chip} onClick={() => toggleList(compare, setCompare, home.name, 3)}>
                  {compare.includes(home.name) ? '✓ Comparing' : 'Compare'}
                </button>
              </div>
            </div>
          ))}
          {compare.length > 1 ? (
            <div style={{ ...s.card, marginBottom: 12 }}>
              <b style={{ color: C.navy }}>Comparing {compare.length} homes</b>
              {HOMES.filter((h) => compare.includes(h.name)).map((h) => {
                const n = intlNumbers(h.price);
                return (
                  <div key={h.name} style={s.row}>
                    <span style={{ color: C.mut }}>{h.name}</span>
                    <b style={{ color: C.navy, textAlign: 'right' }}>
                      {fmt(h.price)} · yield {n.grossYieldPct.toFixed(1)}%
                    </b>
                  </div>
                );
              })}
            </div>
          ) : null}
          <label style={s.label}>Purchase price (CAD)</label>
          <div style={{ fontSize: 38, fontWeight: 300, color: C.navy, margin: '8px 0 2px' }}>
            ${price.toLocaleString('en-CA')}
          </div>
          <div style={{ color: C.denim, fontSize: 14 }}>
            {currency === 'CAD' ? 'CAD is the calculation currency' : `approx. ${fmt(price)} · sample rate, preview only`}
          </div>
          <input
            type="range" min={400_000} max={1_200_000} step={10_000} value={price}
            onChange={(e) => setPrice(Number(e.target.value))}
            aria-label="Purchase price in CAD"
            style={{ width: '100%', accentColor: C.denim, margin: '18px 0 4px' }}
          />
          {ledger}
          <div style={{ display: 'flex', gap: 10, margin: '16px 0 24px' }}>
            <button style={{ ...s.btn, ...s.primary }} onClick={() => previewOnly('virtual tour booking')}>
              Book a virtual tour
            </button>
            <button style={s.btn} onClick={() => go(3)}>All 20 screens</button>
          </div>
        </section>
      )}

      {tab === 3 && (
        <section>
          <div style={s.eyebrow}>● PREVIEW SCREENS · MOCK STATE</div>
          <h1 style={{ ...s.h1, fontSize: 34 }}>
            The full journey, <strong style={{ fontWeight: 600, color: C.navy }}>behind the front door.</strong>
          </h1>
          <p style={s.sub}>
            All 20 screens from the approved preview, in isolated mock state. Nothing here sends,
            books, reserves or charges.
          </p>

          <div style={{ ...s.card, marginBottom: 12 }}>
            <b style={{ color: C.navy }}>Ask Findle — multilingual</b>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', margin: '12px 0' }}>
              {Object.keys(ASSISTANT).map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  style={{ ...s.chip, ...(lang === l ? { background: C.navy, color: '#fff', borderColor: C.navy } : {}) }}
                >
                  {l}
                </button>
              ))}
            </div>
            <p style={{ color: C.mut, fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>{ASSISTANT[lang]}</p>
            <p style={s.foot}>The assistant explains rules — it can never override the compliance result.</p>
          </div>

          <div style={{ ...s.card, marginBottom: 12 }}>
            <b style={{ color: C.navy }}>Investor dashboard · waitlist · mortgage · virtual appointment</b>
            <p style={{ color: C.mut, fontSize: 13.5, lineHeight: 1.55 }}>
              Saved homes: {saved.length ? saved.join(', ') : 'none yet — save one under Homes & numbers.'}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={s.chip} onClick={() => previewOnly('the investor waitlist')}>Join waitlist</button>
              <button style={s.chip} onClick={() => previewOnly('mortgage consultation booking')}>Mortgage consultation</button>
              <button style={s.chip} onClick={() => previewOnly('virtual appointment booking')}>Virtual appointment</button>
              <button style={s.chip} onClick={() => previewOnly('the channel partner portal')}>Partner portal</button>
            </div>
          </div>

          <div style={{ ...s.card, marginBottom: 12 }}>
            <b style={{ color: C.navy }}>Regulatory updates centre</b>
            {[
              ['Proposed new-home exemption', 'Pending — final regulations not verified'],
              ['Federal foreign-buyer restrictions', 'Active — manual review applies'],
              ['Ontario / Toronto land transfer tax', 'Illustrative tiers in calculator'],
            ].map(([title, status]) => (
              <div key={title} style={s.row}>
                <span style={{ color: C.mut }}>{title}</span>
                <b style={{ color: C.navy, textAlign: 'right' }}>{status}</b>
              </div>
            ))}
          </div>

          <div style={{ ...s.card, marginBottom: 12 }}>
            <b style={{ color: C.navy }}>Admin policy dashboard (mock toggles)</b>
            {Object.entries(admin).map(([key, on]) => (
              <div key={key} style={s.row}>
                <span style={{ color: C.mut }}>{key}</span>
                <button
                  style={{ ...s.chip, ...(on ? { background: C.navy, color: '#fff', borderColor: C.navy } : {}) }}
                  onClick={() => setAdmin({ ...admin, [key]: !on })}
                  aria-pressed={on}
                >
                  {on ? 'On' : 'Off'}
                </button>
              </div>
            ))}
            <p style={s.foot}>
              Production rules carry effective/expiry dates, source URLs, reviewer and approval
              history. Preview toggles change nothing outside this page.
            </p>
          </div>

          <div style={{ ...s.card, marginBottom: 12 }}>
            <b style={{ color: C.navy }}>SensAI CRM — international pipeline</b>
            <p style={{ color: C.mut, fontSize: 13 }}>Tap a lead to move it one stage (mock only).</p>
            {Object.entries(pipeline).map(([stage, leads]) => (
              <div key={stage} style={{ marginTop: 10 }}>
                <small style={{ color: C.denim, letterSpacing: '.12em', fontWeight: 600, fontSize: 11 }}>
                  {stage.toUpperCase()}
                </small>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 6 }}>
                  {leads.length ? (
                    leads.map((lead) => (
                      <button key={lead} style={s.chip} onClick={() => moveLead(stage, lead)}>
                        {lead} ›
                      </button>
                    ))
                  ) : (
                    <span style={{ color: C.mut, fontSize: 12.5 }}>Empty</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div style={{ ...s.card, marginBottom: 12 }}>
            <b style={{ color: C.navy }}>Analytics (illustrative)</b>
            {[['Preview sessions', '—'], ['Eligibility checks', '—'], ['Manual-review queue', '—']].map(
              ([label, value]) => (
                <div key={label} style={s.row}>
                  <span style={{ color: C.mut }}>{label}</span>
                  <b style={{ color: C.navy }}>{value}</b>
                </div>
              ),
            )}
            <p style={s.foot}>No real analytics are collected in this preview.</p>
          </div>

          <div style={s.card}>
            <b style={{ color: C.navy }}>All 20 screens</b>
            <ol style={{ color: C.mut, fontSize: 13.5, lineHeight: 1.9, paddingLeft: 20, margin: '10px 0 0' }}>
              {INTL_SCREENS.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ol>
          </div>
          <p style={s.foot}>
            Preview only — noindex, isolated mock state, illustrative data labelled, sample FX
            rates, CAD calculation base. Brokerage disclosure applies in production: Sam Sharma
            Realty · Century 21 Property Zone Realty Inc., Brokerage.
          </p>
        </section>
      )}

      <div
        style={{
          position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 16,
          width: 'min(386px,calc(100% - 32px))', display: 'flex',
          background: 'rgba(255,255,255,.92)', backdropFilter: 'blur(14px)',
          border: `1px solid ${C.line}`, borderRadius: 999, padding: 5,
          boxShadow: '0 14px 36px rgba(6,13,54,.12)', zIndex: 5,
        }}
      >
        {['Discover', 'Eligibility', 'Homes & numbers', 'All screens'].map((label, i) => (
          <button
            key={label}
            onClick={() => go(i)}
            style={{
              flex: 1, border: 0, padding: '11px 4px', borderRadius: 999, fontSize: 13,
              cursor: 'pointer',
              background: tab === i ? C.navy : 'transparent',
              color: tab === i ? '#fff' : C.mut,
              fontWeight: tab === i ? 600 : 400,
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </main>
  );
}
