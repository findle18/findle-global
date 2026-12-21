// app/mortgage/nurture/nurture-ui.tsx — realtor nurture interactive
// pieces (client components). All mutations go through the nurture
// API routes; nothing here touches Supabase directly, and nothing
// here sends an edition — Approve marks a draft 'approved' and the
// nurture send script (backend agent) is the only sender. A draft
// that is not approved can never go out.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DripAudienceRow, DripEditionRow } from '../../../lib/mortgage-outreach';
import { NovaButton } from '../../components/nova-kit/NovaKit';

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

const FIELD: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 13,
  fontWeight: 600,
  color: '#33415e',
};

function formatDay(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  approved: 'Approved — waiting for the send run',
  sent: 'Sent',
};

const STATUS_COLOR: Record<string, string> = {
  draft: '#475569',
  approved: '#2563eb',
  sent: '#166534',
};

/* --------------------------------------------------- audience form */

export function NurtureAudienceForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !name.trim() || !email.trim() || !consent) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/mortgage/nurture/audience', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          // Explicit consent, confirmed in this form — never defaulted.
          marketingConsent: consent,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not enrol the realtor.');
      } else {
        setName('');
        setEmail('');
        setPhone('');
        setConsent(false);
        router.refresh();
      }
    } catch {
      setError('Could not enrol the realtor. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="nova-form-grid-2">
        <label style={FIELD}>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Realtor name" style={INPUT} required />
        </label>
        <label style={FIELD}>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@brokerage.ca" style={INPUT} required />
        </label>
        <label style={FIELD}>
          Phone (optional)
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="437-555-0100" style={INPUT} />
        </label>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: '#33415e' }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 2 }} />
        <span>
          This realtor agreed to receive nurture messages from Nidhi. Consent is recorded with today&apos;s
          date when you enrol them — never assumed.
        </span>
      </label>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626', margin: 0 }}>{error}</p> : null}
      <div>
        <NovaButton type="submit" disabled={saving || !name.trim() || !email.trim() || !consent}>
          {saving ? 'Enrolling…' : 'Enrol realtor'}
        </NovaButton>
      </div>
    </form>
  );
}

export function NurtureAudienceRow({ realtor }: { realtor: DripAudienceRow }) {
  return (
    <li className="nova-list__item">
      <div className="nova-list__body">
        <div className="nova-list__title">{realtor.name}</div>
        <div className="nova-list__sub">
          {realtor.email}
          {realtor.phone ? ` · ${realtor.phone}` : ''}
          {` · consented ${formatDay(realtor.consentAt)}`}
        </div>
      </div>
    </li>
  );
}

/* ---------------------------------------------------- edition form */

export function NurtureEditionCard({ edition }: { edition: DripEditionRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function approve() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/mortgage/nurture/editions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: edition.id, action: 'approve' }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not approve the edition.');
      } else {
        router.refresh();
      }
    } catch {
      setError('Could not approve the edition. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="nova-list__item" style={{ display: 'block' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span style={{ fontSize: 12, fontWeight: 700, color: STATUS_COLOR[edition.status] ?? '#475569' }}>
            {STATUS_LABEL[edition.status] ?? edition.status}
          </span>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            {edition.recipientCount !== null ? ` · ${edition.recipientCount} recipients` : ''}
            {edition.sentAt ? ` · sent ${formatDay(edition.sentAt)}` : ''}
          </span>
        </div>
        <span style={{ fontSize: 12, color: '#64748b' }}>{formatDay(edition.createdAt)}</span>
      </div>
      <p style={{ fontSize: 15, fontWeight: 700, margin: '8px 0 4px' }}>{edition.subject}</p>
      <p style={{ fontSize: 14, margin: '8px 0', whiteSpace: 'pre-wrap' }}>{edition.body}</p>
      {edition.status === 'approved' ? (
        <p style={{ fontSize: 12, color: '#2563eb', margin: '4px 0' }}>
          Approved{edition.approvedAt ? ` ${formatDay(edition.approvedAt)}` : ''} — the send run sends approved editions. Nothing sends itself.
        </p>
      ) : null}
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      {edition.status === 'draft' ? (
        <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
          <NovaButton size="sm" onClick={() => void approve()} disabled={busy}>
            {busy ? 'Working…' : 'Approve edition'}
          </NovaButton>
        </div>
      ) : null}
    </li>
  );
}

export function NurtureDraftForm() {
  const router = useRouter();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !subject.trim() || !body.trim()) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/mortgage/nurture/editions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ subject: subject.trim(), body: body.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not save the draft edition.');
      } else {
        setSubject('');
        setBody('');
        router.refresh();
      }
    } catch {
      setError('Could not save the draft edition. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label style={FIELD}>
        Subject
        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. One rate move that matters this month" style={INPUT} required />
      </label>
      <label style={FIELD}>
        Body — one rate move, one Findle launch for their buyers, one availability note
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} placeholder="Hi — it's Nidhi from Findle Finance…" style={{ ...INPUT, resize: 'vertical' }} required />
      </label>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626', margin: 0 }}>{error}</p> : null}
      <div>
        <NovaButton type="submit" disabled={saving || !subject.trim() || !body.trim()}>
          {saving ? 'Saving…' : 'Save draft edition'}
        </NovaButton>
      </div>
    </form>
  );
}
