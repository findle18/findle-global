// Instant-score form (client component). Computes live with
// lib/mortgage-score.ts qualifyScore as the broker types — the same
// engine the server uses, never a duplicated copy of the math.
// Heating is optional: left blank, GDS/TDS show "needs heat figure"
// and no heating number is ever invented. Every figure is labelled
// "Estimate only — not an approval or pre-approval". Optional save:
// POST the inputs + score to a chosen client via
// /api/mortgage/clients/[id]/score.
'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { qualifyScore } from '../../../lib/mortgage-score';
import { NovaButton } from '../../components/nova-kit/NovaKit';

const FIELD: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 13,
  fontWeight: 600,
  color: '#33415e',
};

const INPUT: React.CSSProperties = {
  padding: '9px 12px',
  border: '1px solid #d7dce6',
  borderRadius: 8,
  fontSize: 14,
  background: '#fff',
  color: '#0f1e3d',
  width: '100%',
  boxSizing: 'border-box',
};

const GRID: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: 16,
};

const DOWN_PAYMENT_RULE =
  '$500,000 or less: 5%; above $500,000 and below $1.5 million: 5% of the first $500,000 plus 10% of the remainder; $1.5 million or more: 20%. First-time AND repeat buyers.';

function money(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

function pct(v: number | null): string {
  return v === null ? 'Needs heat figure' : `${v.toFixed(1)}%`;
}

export interface ScoreClientOption {
  id: string;
  name: string;
}

export default function ScoreForm({ clients }: { clients: ScoreClientOption[] }) {
  const router = useRouter();
  const [income, setIncome] = useState('');
  const [debts, setDebts] = useState('');
  const [price, setPrice] = useState('');
  const [down, setDown] = useState('');
  const [rate, setRate] = useState('');
  const [amortization, setAmortization] = useState('25');
  const [tax, setTax] = useState('');
  const [heat, setHeat] = useState('');
  const [firstTime, setFirstTime] = useState(false);
  const [saveClientId, setSaveClientId] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const dollars = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  };

  const score = useMemo(() => {
    const amort = Number(amortization) || 25;
    return qualifyScore({
      priceCents: dollars(price),
      downPaymentCents: dollars(down),
      contractRateBps: Math.round((Number(rate) || 0) * 100),
      amortizationYears: amort,
      annualIncomeCents: dollars(income),
      monthlyDebtsCents: dollars(debts),
      propertyTaxMonthlyCents: dollars(tax),
      heatMonthlyCents: heat.trim() === '' ? null : dollars(heat),
      eligible30yrSurcharge: firstTime && amort === 30,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [income, debts, price, down, rate, amortization, tax, heat, firstTime]);

  const hasInputs = price.trim() !== '' || income.trim() !== '';
  const verdictLabel =
    score.verdict === 'strong' ? 'Strong' : score.verdict === 'borderline' ? 'Borderline' : 'Needs work';
  const verdictColor =
    score.verdict === 'strong' ? '#166534' : score.verdict === 'borderline' ? '#92400e' : '#991b1b';
  const verdictBg =
    score.verdict === 'strong' ? '#dcfce7' : score.verdict === 'borderline' ? '#fef3c7' : '#fee2e2';

  async function saveToClient() {
    if (!saveClientId || saving) return;
    setSaving(true);
    setError('');
    setMessage('');
    const amort = Number(amortization) || 25;
    try {
      const res = await fetch(`/api/mortgage/clients/${saveClientId}/score`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          priceCents: dollars(price),
          downPaymentCents: dollars(down),
          contractRateBps: Math.round((Number(rate) || 0) * 100),
          amortizationYears: amort,
          annualIncomeCents: dollars(income),
          monthlyDebtsCents: dollars(debts),
          propertyTaxMonthlyCents: dollars(tax),
          heatMonthlyCents: heat.trim() === '' ? null : dollars(heat),
          eligible30yrSurcharge: firstTime && amort === 30,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not save the score.');
      } else {
        setMessage('Score saved to the client file.');
        router.refresh();
      }
    } catch {
      setError('Could not save the score. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <div style={GRID}>
          <label style={FIELD}>
            Gross annual income ($)
            <input type="number" min="0" step="1000" value={income} onChange={(e) => setIncome(e.target.value)} style={INPUT} />
          </label>
          <label style={FIELD}>
            Monthly debts ($)
            <input type="number" min="0" step="10" value={debts} onChange={(e) => setDebts(e.target.value)} style={INPUT} />
          </label>
          <label style={FIELD}>
            Property price ($)
            <input type="number" min="0" step="1000" value={price} onChange={(e) => setPrice(e.target.value)} style={INPUT} />
          </label>
          <label style={FIELD}>
            Down payment ($)
            <input type="number" min="0" step="1000" value={down} onChange={(e) => setDown(e.target.value)} style={INPUT} />
          </label>
          <label style={FIELD}>
            Contract rate (% per year)
            <input type="number" min="0" step="0.01" placeholder="e.g. 4.79" value={rate} onChange={(e) => setRate(e.target.value)} style={INPUT} />
          </label>
          <label style={FIELD}>
            Amortization (years)
            <input type="number" min="1" max="30" value={amortization} onChange={(e) => setAmortization(e.target.value)} style={INPUT} />
          </label>
          <label style={FIELD}>
            Property tax / month ($)
            <input type="number" min="0" step="10" value={tax} onChange={(e) => setTax(e.target.value)} style={INPUT} />
          </label>
          <label style={FIELD}>
            Heating / month ($) — optional
            <input type="number" min="0" step="10" value={heat} onChange={(e) => setHeat(e.target.value)} style={INPUT} placeholder="Leave blank if unknown" />
          </label>
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, color: '#33415e', marginTop: 16 }}>
          <input type="checkbox" checked={firstTime} onChange={(e) => setFirstTime(e.target.checked)} />
          Eligible first-time buyer / new-build purchaser (30-year CMHC +0.20% surcharge applies at 30 years)
        </label>
      </section>

      {!hasInputs ? (
        <p style={{ fontSize: 14, color: '#64748b' }}>
          Enter the figures above — the estimate updates as you type. Heating is optional; without it the GDS/TDS
          ratios and maximum mortgage show “needs heat figure” instead of a guessed number.
        </p>
      ) : (
        <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <h2 className="nova-card__title" style={{ margin: 0 }}>Estimate</h2>
            <span style={{ background: verdictBg, color: verdictColor, padding: '4px 12px', borderRadius: 999, fontSize: 13, fontWeight: 700 }}>
              {verdictLabel}
            </span>
          </div>
          <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, margin: 0, fontSize: 14 }}>
            <div><dt style={{ color: '#64748b', fontSize: 12 }}>Minimum down payment</dt><dd style={{ margin: 0, fontWeight: 700 }}>{money(score.minDownPaymentCents)}</dd></div>
            <div><dt style={{ color: '#64748b', fontSize: 12 }}>GDS (limit 39%)</dt><dd style={{ margin: 0, fontWeight: 700 }}>{pct(score.gds)}</dd></div>
            <div><dt style={{ color: '#64748b', fontSize: 12 }}>TDS (limit 44%)</dt><dd style={{ margin: 0, fontWeight: 700 }}>{pct(score.tds)}</dd></div>
            <div><dt style={{ color: '#64748b', fontSize: 12 }}>Stress-test rate</dt><dd style={{ margin: 0, fontWeight: 700 }}>{(score.stressRateBps / 100).toFixed(2)}% (max of contract + 2%, 5.25% floor)</dd></div>
            <div><dt style={{ color: '#64748b', fontSize: 12 }}>Maximum mortgage</dt><dd style={{ margin: 0, fontWeight: 700 }}>{score.maxMortgageCents > 0 ? money(score.maxMortgageCents) : 'Needs heat figure'}</dd></div>
            <div><dt style={{ color: '#64748b', fontSize: 12 }}>CMHC premium</dt><dd style={{ margin: 0, fontWeight: 700 }}>{money(score.cmhcPremiumCents)}</dd></div>
            <div><dt style={{ color: '#64748b', fontSize: 12 }}>Monthly payment (contract rate)</dt><dd style={{ margin: 0, fontWeight: 700 }}>{money(score.monthlyPaymentCents)}</dd></div>
          </dl>
          <p style={{ fontSize: 13, color: '#475569', marginTop: 16, marginBottom: 4 }}>
            <strong>Minimum down payment rule:</strong> {DOWN_PAYMENT_RULE}
          </p>
          <ul style={{ fontSize: 13, color: '#475569', paddingLeft: 18, marginTop: 8 }}>
            {score.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#0f1e3d', marginTop: 12 }}>
            Estimate only — not an approval or pre-approval.
          </p>
        </section>
      )}

      {clients.length > 0 ? (
        <section className="nova-card" style={{ padding: 20 }}>
          <h2 className="nova-card__title" style={{ marginBottom: 12 }}>Save this estimate to a client</h2>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label style={{ ...FIELD, minWidth: 260 }}>
              Client
              <select value={saveClientId} onChange={(e) => setSaveClientId(e.target.value)} style={INPUT}>
                <option value="">Choose a client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <NovaButton onClick={() => void saveToClient()} disabled={saving || !saveClientId}>
              {saving ? 'Saving…' : 'Save score to client'}
            </NovaButton>
          </div>
          {message ? <p role="status" style={{ fontSize: 13, color: '#166534', marginTop: 10 }}>{message}</p> : null}
          {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626', marginTop: 10 }}>{error}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
