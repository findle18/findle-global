'use client';
// Phase 2 Bayut-style shared pieces (preview). Sales, not Sam, in
// public copy. WhatsApp alert opt-in records consent locally only —
// sends stay OFF until Sam approves a live send path ($0, no sends).
import { useState } from 'react';
import Link from 'next/link';
import { money, monthlyBreakdown } from '../../lib/phase2-bayut';

const pill: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 4, borderRadius: 999,
  padding: '3px 9px', fontSize: 11, fontWeight: 700, lineHeight: 1.4,
};

export function VerifiedBadge({ verifiedDate }: { verifiedDate?: string | null }) {
  return verifiedDate ? (
    <span style={{ ...pill, background: '#E6F4EA', color: '#137333', border: '1px solid #A3D9B1' }}
      title={`Price verified ${verifiedDate}`}>
      ✓ Verified
    </span>
  ) : (
    <span style={{ ...pill, background: '#FFF7E6', color: '#8A5A00', border: '1px solid #F2D492' }}>
      Confirm price with builder
    </span>
  );
}

export function GoodDealBadge({ label }: { label?: string | null }) {
  if (!label) return null;
  return (
    <span style={{ ...pill, background: '#0B1533', color: '#7CF2C8', border: '1px solid #0B1533' }}>
      ★ {label}
    </span>
  );
}

export function MediaBadge({ videoUrl, virtualTourUrl }: { videoUrl?: string | null; virtualTourUrl?: string | null }) {
  if (!videoUrl && !virtualTourUrl) return null;
  return (
    <span style={{ ...pill, background: 'rgba(0,0,0,.72)', color: '#fff' }}>
      ▶ {virtualTourUrl ? 'Virtual tour' : 'Video'}
    </span>
  );
}

export function MonthlyLine({ price }: { price?: number | null }) {
  const b = price ? monthlyBreakdown(price) : null;
  if (!b) return null;
  return (
    <div style={{ fontSize: 12.5, color: '#40536B', marginTop: 4 }}>
      <strong style={{ color: '#0B1533' }}>{money(b.payment)}/mo</strong> est. mortgage
      {' '}· {b.downPct}% down · {b.ratePct}% example rate
    </div>
  );
}

export function MonthlyBreakdownPanel({ price, condoFee, taxAnnual, title }: {
  price?: number | null; condoFee?: number | null; taxAnnual?: number | null; title?: string;
}) {
  const b = price ? monthlyBreakdown(price, { condoFee, taxAnnual }) : null;
  if (!b) return null;
  const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderTop: '1px solid #E4EBF0', fontSize: 14 };
  return (
    <section aria-label="Monthly payment breakdown" style={{ background: '#fff', border: '1px solid #DCE8EE', borderRadius: 18, padding: 18, color: '#0B1533' }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20, letterSpacing: '-.02em' }}>Monthly breakdown{title ? ` — ${title}` : ''}</h2>
      <p style={{ margin: '0 0 8px', fontSize: 13, color: '#52657D', lineHeight: 1.55 }}>
        Planning estimate only — {b.downPct}% down, {b.ratePct}% example rate (editable, not a live
        rate or lender quote), {b.amortYears}-year amortization. Taxes/condo fee included only where listed.
      </p>
      <div style={row}><span>Price</span><strong>{money(b.price)}</strong></div>
      <div style={row}><span>Down payment ({b.downPct}%)</span><strong>{money(b.down)}</strong></div>
      <div style={row}><span>Mortgage amount</span><strong>{money(b.mortgage)}</strong></div>
      <div style={row}><span>Mortgage payment</span><strong>{money(b.payment)}/mo</strong></div>
      {b.taxMonthly > 0 && <div style={row}><span>Property tax (listed, /12)</span><strong>{money(b.taxMonthly)}/mo</strong></div>}
      {b.condoFee > 0 && <div style={row}><span>Condo fee (listed)</span><strong>{money(b.condoFee)}/mo</strong></div>}
      <div style={{ ...row, fontSize: 16 }}><span><strong>Estimated monthly total</strong></span><strong>{money(b.total)}/mo</strong></div>
      <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: 1.6, color: '#40536B' }}>
        Want real numbers? <Link href="/finance/mortgages">Talk to Finance</Link> — mortgage
        introductions to Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance
        (FSRA Brokerage Licence #10530) · <a href="tel:+14375800999">437-580-0999</a>.
        Findle is an introduction service only and does not quote rates.
      </p>
    </section>
  );
}

/** Saved-search / price-drop WhatsApp alert option. Consent-gated;
 *  preference saved on this device only, sends OFF (no network call). */
export function WhatsAppAlertOptIn({ label, context }: { label: string; context: string }) {
  const [consent, setConsent] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <section aria-label={label} style={{ background: '#F2FBF6', border: '1px solid #BFE6D2', borderRadius: 18, padding: 18, color: '#0B1533' }}>
      <h2 style={{ margin: '0 0 6px', fontSize: 18, letterSpacing: '-.02em' }}>{label}</h2>
      <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#40536B', lineHeight: 1.6 }}>
        Get {context} on WhatsApp instead of email. WhatsApp alerts are not sending yet —
        tick consent and we will only message you once this is switched on, and you can stop anytime.
      </p>
      <label style={{ display: 'flex', gap: 8, fontSize: 13.5, alignItems: 'flex-start', color: '#33465F' }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 2 }} />
        Yes, Findle may send me these alerts on WhatsApp. (Consent-gated — no messages are sent today.)
      </label>
      <button type="button" disabled={!consent || saved}
        onClick={() => {
          try { localStorage.setItem('findle_wa_alert_optin', JSON.stringify({ label, at: new Date().toISOString() })); } catch { /* device-only */ }
          setSaved(true);
        }}
        style={{ marginTop: 12, border: 'none', borderRadius: 999, padding: '11px 18px', fontWeight: 700, fontSize: 14, cursor: consent && !saved ? 'pointer' : 'not-allowed', background: consent ? '#128C4B' : '#C9D4DE', color: '#fff' }}>
        {saved ? 'Preference saved ✓' : 'Save WhatsApp alert preference'}
      </button>
      {saved && <p role="status" style={{ fontSize: 13, color: '#137333', margin: '10px 0 0' }}>Saved on this device. Nothing has been sent.</p>}
    </section>
  );
}
