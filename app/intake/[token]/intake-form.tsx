// app/intake/[token]/intake-form.tsx — the editable intake form.
//
// Single column, built for a phone: 16px inputs (no iOS auto-zoom),
// 48px touch targets, native dropdowns wherever the answer has fixed
// options. Prefilled from the file — the client corrects what changed
// and sends it back. Phase 2 (Dec 20, 2026): unticked service
// (required) + marketing (optional) consent boxes before send.
'use client';

import { useState } from 'react';
import {
  EMPLOYMENT_TYPE_LABELS,
  PROPERTY_TYPE_LABELS,
} from '../../../lib/mortgage-intake';
import { NovaButton } from '../../components/nova-kit/NovaKit';
import { MARKETING_CONSENT_TEXT } from '../../../lib/consent-capture';

export interface IntakeFormInitial {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  dateOfBirth: string;
  employmentType: string;
  employer: string;
  jobTitle: string;
  propertyType: string;
  propertyPrice: string;
  downPayment: string;
  annualIncome: string;
  monthlyDebts: string;
  firstTimeBuyer: string;
  closingDate: string;
  renewalDate: string;
}

// 16px text stops iOS Safari zooming the page on focus; 48px targets
// are thumb-sized. Same Nova palette as the CRM forms.
const INPUT: React.CSSProperties = {
  padding: '13px 14px',
  border: '1px solid #d7dce6',
  borderRadius: 10,
  fontSize: 16,
  lineHeight: 1.4,
  background: '#fff',
  color: '#0f1e3d',
  width: '100%',
  minHeight: 48,
  boxSizing: 'border-box',
};

const FIELD: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 14,
  fontWeight: 600,
  color: '#33415e',
};

const SECTION: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  color: '#5b6b80',
  margin: '24px 0 4px',
};

export default function IntakeForm({
  token,
  brokerName,
  initial,
}: {
  token: string;
  brokerName: string;
  initial: IntakeFormInitial;
}) {
  const [values, setValues] = useState<Record<keyof IntakeFormInitial, string>>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

  function set<K extends keyof IntakeFormInitial>(key: K, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/intake/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...values, contactConsent, marketingConsent }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Your details could not be sent. Please try again.');
      } else {
        setSent(true);
        window.scrollTo({ top: 0 });
      }
    } catch {
      setError('Your details could not be sent. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  if (sent) {
    return (
      <section className="nova-card" style={{ padding: 28, textAlign: 'center' }}>
        <h2 className="nova-page-title" style={{ margin: '0 0 8px' }}>
          Details sent
        </h2>
        <p style={{ color: '#5b6b80', fontSize: 15, margin: 0 }}>
          Thanks — your details have gone to {brokerName}. They&apos;ll be in
          touch if anything else is needed.
        </p>
        {/* D11 (navigation plan, 2026-11-28): a discreet way back, on the
            confirmation screen ONLY — never on the form itself, so the
            client is not distracted mid-form. */}
        <p style={{ margin: '20px 0 0' }}>
          <a href="/" style={{ color: '#5b6b80', fontSize: 13, textDecoration: 'underline' }}>
            ← Back to Findle
          </a>
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <section className="nova-card" style={{ padding: 20 }}>
        <p style={SECTION}>About you</p>
        <div style={{ display: 'grid', gap: 14 }}>
          <label style={FIELD}>
            First name *
            <input
              value={values.firstName}
              onChange={(e) => set('firstName', e.target.value)}
              autoComplete="given-name"
              required
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Last name *
            <input
              value={values.lastName}
              onChange={(e) => set('lastName', e.target.value)}
              autoComplete="family-name"
              required
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Email
            <input
              type="email"
              value={values.email}
              onChange={(e) => set('email', e.target.value)}
              autoComplete="email"
              inputMode="email"
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Phone
            <input
              type="tel"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
              autoComplete="tel"
              inputMode="tel"
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Home address
            <input
              value={values.address}
              onChange={(e) => set('address', e.target.value)}
              autoComplete="street-address"
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            City
            <input
              value={values.city}
              onChange={(e) => set('city', e.target.value)}
              autoComplete="address-level2"
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Date of birth
            <input
              type="date"
              value={values.dateOfBirth}
              onChange={(e) => set('dateOfBirth', e.target.value)}
              style={INPUT}
            />
          </label>
        </div>

        <p style={SECTION}>Work &amp; income</p>
        <div style={{ display: 'grid', gap: 14 }}>
          <label style={FIELD}>
            Employment type
            <select
              value={values.employmentType}
              onChange={(e) => set('employmentType', e.target.value)}
              style={INPUT}
            >
              <option value="">Select…</option>
              {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label style={FIELD}>
            Employer
            <input
              value={values.employer}
              onChange={(e) => set('employer', e.target.value)}
              autoComplete="organization"
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Job title
            <input
              value={values.jobTitle}
              onChange={(e) => set('jobTitle', e.target.value)}
              autoComplete="organization-title"
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Gross annual income ($)
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={values.annualIncome}
              onChange={(e) => set('annualIncome', e.target.value)}
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Monthly debts ($)
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={values.monthlyDebts}
              onChange={(e) => set('monthlyDebts', e.target.value)}
              style={INPUT}
            />
          </label>
        </div>

        <p style={SECTION}>The home</p>
        <div style={{ display: 'grid', gap: 14 }}>
          <label style={FIELD}>
            Property type
            <select
              value={values.propertyType}
              onChange={(e) => set('propertyType', e.target.value)}
              style={INPUT}
            >
              <option value="">Select…</option>
              {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label style={FIELD}>
            Property price ($)
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={values.propertyPrice}
              onChange={(e) => set('propertyPrice', e.target.value)}
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Down payment ($)
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={values.downPayment}
              onChange={(e) => set('downPayment', e.target.value)}
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            First-time buyer
            <select
              value={values.firstTimeBuyer}
              onChange={(e) => set('firstTimeBuyer', e.target.value)}
              style={INPUT}
            >
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
          <label style={FIELD}>
            Closing date
            <input
              type="date"
              value={values.closingDate}
              onChange={(e) => set('closingDate', e.target.value)}
              style={INPUT}
            />
          </label>
          <label style={FIELD}>
            Current mortgage renewal date (optional)
            <input
              type="date"
              value={values.renewalDate}
              onChange={(e) => set('renewalDate', e.target.value)}
              style={INPUT}
            />
          </label>
        </div>

        <div style={{ display: 'grid', gap: 10, marginTop: 22 }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 14, lineHeight: 1.45, color: '#33415e', fontWeight: 400 }}>
            <input type="checkbox" checked={contactConsent} onChange={(e) => setContactConsent(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0 }} />
            <span><strong>Required:</strong> I agree my mortgage broker may contact me about my mortgage file.</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 14, lineHeight: 1.45, color: '#33415e', fontWeight: 400 }}>
            <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0 }} />
            <span><strong>Optional:</strong> {MARKETING_CONSENT_TEXT} (Sending your details does not depend on this.)</span>
          </label>
        </div>

        {error ? (
          <p role="alert" style={{ fontSize: 14, color: '#dc2626', margin: '18px 0 0' }}>
            {error}
          </p>
        ) : null}
        <div style={{ marginTop: 22 }}>
          <NovaButton type="submit" disabled={saving}>
            {saving ? 'Sending…' : 'Send my details'}
          </NovaButton>
        </div>
        <p style={{ fontSize: 13, color: '#5b6b80', margin: '12px 0 0' }}>
          Your details go straight to {brokerName}.
        </p>
      </section>
    </form>
  );
}
