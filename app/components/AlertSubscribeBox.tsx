'use client';
// Signup Phase 2 inline alert box: project preselected / calculator
// result / comparison / HST reminder / weekly city. Never locks
// content. Alert consent required for that alert; marketing separate
// unticked, never required. Honest copy while sending gates are off.
import { useState } from 'react';
import { trackEvent } from '../../lib/analytics';
import { pageTypeForPath } from '../../lib/signup-phase2';
import { MARKETING_CONSENT_TEXT } from '../../lib/consent-capture';

export default function AlertSubscribeBox(props: {
  kind: 'project' | 'weekly_city' | 'hst_reminder' | 'calculator_result' | 'comparison';
  heading: string; projectSlug?: string; projectTitle?: string; city?: string;
  payload?: Record<string, unknown>; cta?: string;
}) {
  const [email, setEmail] = useState('');
  const [alertConsent, setAlertConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setState('error'); setMsg('Please enter a valid email.'); return; }
    if (!alertConsent) { setState('error'); setMsg('Please tick the box so we may email this alert.'); return; }
    setState('busy');
    try {
      const r = await fetch('/api/alert-subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), kind: props.kind, projectSlug: props.projectSlug,
          projectTitle: props.projectTitle, city: props.city, payload: props.payload,
          alertConsent, marketingConsent, page: window.location.pathname }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Please try again.');
      trackEvent('alert_created', { page_type: pageTypeForPath(window.location.pathname), method: props.kind });
      trackEvent('lead_form_submit', { page_type: pageTypeForPath(window.location.pathname), method: props.kind });
      setState('done');
      setMsg(d.recorded
        ? 'You’re on the list — we’ll email you when there’s an update. Unsubscribe anytime.'
        : 'Saved — alert emails switch on soon, and yours is first in line. Unsubscribe anytime.');
    } catch (err: any) { setState('error'); setMsg(err?.message || 'Please try again.'); }
  };
  if (state === 'done') return (
    <div role="status" style={{ background: '#ECFDF3', border: '1px solid #ABEFC6', borderRadius: 16, padding: '14px 16px', color: '#067647', fontSize: 14 }}>{msg}</div>
  );
  return (
    <form onSubmit={submit} noValidate style={{ background: '#fff', border: '1px solid #DCE8EE', borderRadius: 16, padding: 16, color: '#0B1533', maxWidth: 560 }}>
      <p style={{ margin: '0 0 10px', fontWeight: 700, fontSize: 15 }}>{props.heading}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com" aria-label="Email for alerts"
          style={{ flex: '1 1 200px', minHeight: 44, border: '1px solid #D0D5DD', borderRadius: 999, padding: '10px 16px', fontSize: 16 }} />
        <button type="submit" disabled={state === 'busy'}
          style={{ minHeight: 44, border: 0, borderRadius: 999, padding: '10px 20px', background: '#0B1533', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
          {state === 'busy' ? 'Saving…' : props.cta || 'Email me updates'}
        </button>
      </div>
      <label style={{ display: 'flex', gap: 8, marginTop: 10, fontSize: 13, color: '#475467', alignItems: 'flex-start' }}>
        <input type="checkbox" checked={alertConsent} onChange={(e) => setAlertConsent(e.target.checked)} style={{ marginTop: 2 }} />
        <span>Email me the alert I asked for above. I can unsubscribe anytime.</span>
      </label>
      <label style={{ display: 'flex', gap: 8, marginTop: 6, fontSize: 13, color: '#475467', alignItems: 'flex-start' }}>
        <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} style={{ marginTop: 2 }} />
        <span>Optional: {MARKETING_CONSENT_TEXT} (Not required.)</span>
      </label>
      {state === 'error' && <p role="alert" style={{ color: '#B42318', fontSize: 13, margin: '8px 0 0' }}>{msg}</p>}
    </form>
  );
}
