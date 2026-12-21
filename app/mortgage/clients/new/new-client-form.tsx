// New-client form (client component). Posts to /api/mortgage/clients
// and redirects to the new client file on success. Money is entered in
// dollars and sent as integer cents; the rate is entered as % and sent
// as basis points.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { NovaButton } from '../../../components/nova-kit/NovaKit';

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

function dollarsToCents(v: string): number | null {
  if (!v.trim()) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export default function NewClientForm() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setSaving(true);
    const form = new FormData(e.currentTarget);
    const str = (k: string) => String(form.get(k) ?? '').trim();
    const ratePct = Number(str('rate')) || 0;
    const payload = {
      firstName: str('firstName'),
      lastName: str('lastName'),
      email: str('email') || null,
      phone: str('phone') || null,
      source: str('source') || null,
      stage: 'lead',
      propertyPriceCents: dollarsToCents(str('propertyPrice')),
      downPaymentCents: dollarsToCents(str('downPayment')),
      contractRateBps: ratePct > 0 ? Math.round(ratePct * 100) : null,
      amortizationYears: str('amortization') ? Number(str('amortization')) : null,
      annualIncomeCents: dollarsToCents(str('income')),
      monthlyDebtsCents: dollarsToCents(str('debts')),
      isFirstTimeBuyer: form.get('firstTime') === 'on',
      isSelfEmployed: form.get('selfEmployed') === 'on',
      closingDate: str('closingDate') || null,
      rateHoldExpiry: str('rateHoldExpiry') || null,
    };
    try {
      const res = await fetch('/api/mortgage/clients', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { client?: { id: string }; error?: string };
      if (!res.ok || !data.client?.id) {
        setError(data.error ?? 'Could not create the client file.');
        setSaving(false);
        return;
      }
      router.push(`/mortgage/clients/${data.client.id}`);
      router.refresh();
    } catch {
      setError('Could not create the client file. Check your connection and try again.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 16 }}>Client</h2>
        <div style={GRID}>
          <label style={FIELD}>
            First name *
            <input name="firstName" required style={INPUT} autoComplete="given-name" />
          </label>
          <label style={FIELD}>
            Last name *
            <input name="lastName" required style={INPUT} autoComplete="family-name" />
          </label>
          <label style={FIELD}>
            Email
            <input name="email" type="email" style={INPUT} autoComplete="email" />
          </label>
          <label style={FIELD}>
            Phone
            <input name="phone" type="tel" style={INPUT} autoComplete="tel" />
          </label>
          <label style={FIELD}>
            Source
            <input name="source" placeholder="e.g. Referral, Website, Walk-in" style={INPUT} />
          </label>
        </div>
      </section>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 16 }}>Property &amp; mortgage</h2>
        <div style={GRID}>
          <label style={FIELD}>
            Property price ($)
            <input name="propertyPrice" type="number" min="0" step="1000" style={INPUT} />
          </label>
          <label style={FIELD}>
            Down payment ($)
            <input name="downPayment" type="number" min="0" step="1000" style={INPUT} />
          </label>
          <label style={FIELD}>
            Contract rate (% per year)
            <input name="rate" type="number" min="0" step="0.01" placeholder="e.g. 4.79" style={INPUT} />
          </label>
          <label style={FIELD}>
            Amortization (years)
            <input name="amortization" type="number" min="1" max="30" defaultValue={25} style={INPUT} />
          </label>
          <label style={FIELD}>
            Gross annual income ($)
            <input name="income" type="number" min="0" step="1000" style={INPUT} />
          </label>
          <label style={FIELD}>
            Monthly debts ($)
            <input name="debts" type="number" min="0" step="10" style={INPUT} />
          </label>
          <label style={FIELD}>
            Closing date
            <input name="closingDate" type="date" style={INPUT} />
          </label>
          <label style={FIELD}>
            Rate-hold expiry
            <input name="rateHoldExpiry" type="date" style={INPUT} />
          </label>
        </div>
        <div style={{ display: 'flex', gap: 24, marginTop: 16, fontSize: 14, color: '#33415e' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input name="firstTime" type="checkbox" /> First-time buyer
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input name="selfEmployed" type="checkbox" /> Self-employed
          </label>
        </div>
      </section>

      {error ? (
        <p role="alert" style={{ color: '#dc2626', fontSize: 14, margin: '0 0 12px' }}>
          {error}
        </p>
      ) : null}
      <div style={{ display: 'flex', gap: 12 }}>
        <NovaButton type="submit" icon={<span aria-hidden="true">+</span>}>
          {saving ? 'Creating…' : 'Create client file'}
        </NovaButton>
        <NovaButton variant="secondary" href="/mortgage/clients">
          Cancel
        </NovaButton>
      </div>
      <p style={{ fontSize: 12, color: '#64748b', marginTop: 12 }}>
        Estimate only — nothing entered here is an approval or a pre-approval.
      </p>
    </form>
  );
}
