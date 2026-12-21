// app/mortgage/messages-ui.tsx — Outbox + thread interactive pieces
// (client components, Phase 1). All mutations go through the mortgage
// messages API routes; nothing here touches Supabase directly, and
// nothing here sends a message — Approve marks a draft 'approved'
// and the delivery script (mortgage_message_delivery.py) is the only
// sender. A draft that is not approved can never go out.
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { NovaButton } from '../components/nova-kit/NovaKit';
import type { MortgageMessageRow } from '../../lib/mortgage-messages';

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

function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function formatDay(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  approved: 'Approved — waiting for delivery',
  sent: 'Sent',
  failed: 'Failed to send',
  superseded: 'Taken over',
};

const STATUS_COLOR: Record<string, string> = {
  draft: '#475569',
  approved: '#2563eb',
  sent: '#166534',
  failed: '#991b1b',
  superseded: '#64748b',
};

const KIND_LABEL: Record<string, string> = {
  first_reply: 'First reply',
  qualification: 'Qualification follow-up',
  renewal_120: 'Renewal — 120 days out',
  renewal_90: 'Renewal — 90 days out',
  renewal_60: 'Renewal — 60 days out',
  renewal_30: 'Renewal — 30 days out',
  // Phase 2/3 kinds (spec §5/§6): the draft generators live with the
  // backend agent; the Outbox only needs the labels + channel badge.
  review: 'Google review ask',
  birthday: 'Birthday',
  annual: 'Annual check-in',
  manual: 'Manual',
  template: 'Reactivation template',
};

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
};

/* ------------------------------------------------------- message card */

export function MessageCard({
  message,
  clientId,
  clientName,
}: {
  message: MortgageMessageRow;
  clientId: string;
  clientName?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(message.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /**
   * Take-over: supersede this row (it can never send) and save a
   * fresh manual draft with the same text, for the broker to edit
   * in their own words. The copy is a new draft — it still needs
   * approval before anything can send.
   */
  async function takeOver() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const sup = await fetch(`/api/mortgage/messages/${message.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'supersede' }),
      });
      if (!sup.ok) {
        const data = (await sup.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not take over this message.');
        return;
      }
      const copy = await fetch(`/api/mortgage/clients/${clientId}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'manual', body: message.body }),
      });
      if (!copy.ok) {
        const data = (await copy.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Taken over, but the editable copy could not be saved.');
        return;
      }
      router.refresh();
    } catch {
      setError('Could not take over this message. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function act(action: 'approve' | 'edit') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/messages/${message.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(action === 'edit' ? { action, body: editBody } : { action }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not update the message.');
      } else {
        if (action === 'edit') setEditing(false);
        router.refresh();
      }
    } catch {
      setError('Could not update the message. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="nova-list__item" style={{ display: 'block' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span style={{ fontSize: 12, fontWeight: 700, color: STATUS_COLOR[message.status] ?? '#475569' }}>
            {STATUS_LABEL[message.status] ?? titleCase(message.status)}
          </span>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            {' · '}
            {KIND_LABEL[message.kind] ?? titleCase(message.kind)}
            {' · '}
            {CHANNEL_LABEL[message.channel] ?? titleCase(message.channel ?? 'whatsapp')}
            {clientName ? ` · ${clientName}` : ''}
          </span>
        </div>
        <span style={{ fontSize: 12, color: '#64748b' }}>{formatDay(message.createdAt)}</span>
      </div>
      {editing ? (
        <div style={{ marginTop: 10 }}>
          <textarea
            value={editBody}
            onChange={(e) => setEditBody(e.target.value)}
            rows={5}
            style={{ ...INPUT, resize: 'vertical' }}
          />
          <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <NovaButton onClick={() => void act('edit')} disabled={busy || !editBody.trim()}>
              {busy ? 'Saving…' : 'Save draft'}
            </NovaButton>
            <NovaButton variant="secondary" onClick={() => { setEditBody(message.body); setEditing(false); }}>
              Cancel
            </NovaButton>
          </div>
        </div>
      ) : (
        <p style={{ fontSize: 14, margin: '8px 0', whiteSpace: 'pre-wrap' }}>{message.body}</p>
      )}
      {message.kind === 'template' ? (
        <p style={{ fontSize: 12, color: '#64748b', margin: '4px 0' }}>
          Approved template “{message.templateName}” — the text above is exactly what Meta will send; it cannot be edited.
        </p>
      ) : null}
      {message.deliveryError ? (
        <p role="alert" style={{ fontSize: 13, color: '#991b1b', margin: '4px 0' }}>
          Delivery failed: {message.deliveryError}
        </p>
      ) : null}
      {message.status === 'sent' ? (
        <p style={{ fontSize: 12, color: '#64748b', margin: '4px 0' }}>
          Sent {message.sentAt ? formatDay(message.sentAt) : ''} · Nidhi approved this exact text.
        </p>
      ) : null}
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      {!editing ? (
        <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
          {message.status === 'draft' ? (
            <>
              <NovaButton size="sm" onClick={() => void act('approve')} disabled={busy}>
                {busy ? 'Working…' : 'Approve & queue to send'}
              </NovaButton>
              <NovaButton size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                Edit draft
              </NovaButton>
            </>
          ) : null}
          {message.status === 'approved' ? (
            <p style={{ fontSize: 12, color: '#2563eb', margin: 0 }}>
              Approved{message.approvedAt ? ` ${formatDay(message.approvedAt)}` : ''} — the delivery run sends approved messages. Nothing sends itself.
            </p>
          ) : null}
          {(message.status === 'draft' || message.status === 'approved') ? (
            <NovaButton size="sm" variant="secondary" onClick={() => void takeOver()} disabled={busy}>
              Take over — write it myself
            </NovaButton>
          ) : null}
          {clientId ? (
            <Link href={`/mortgage/clients/${clientId}?tab=messages`} style={{ color: '#2563eb', fontSize: 13, fontWeight: 700, alignSelf: 'center' }}>
              Open thread →
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/* -------------------------------------------------------- draft buttons */

const GENERATE_OPTIONS: { kind: string; label: string }[] = [
  { kind: 'first_reply', label: 'Draft first reply' },
  { kind: 'qualification', label: 'Draft qualification follow-up' },
  { kind: 'renewal_120', label: 'Draft renewal — 120 days' },
  { kind: 'renewal_90', label: 'Draft renewal — 90 days' },
  { kind: 'renewal_60', label: 'Draft renewal — 60 days' },
  { kind: 'renewal_30', label: 'Draft renewal — 30 days' },
  { kind: 'template', label: 'Draft reactivation template' },
];

export function DraftGenerator({
  clientId,
  hasRenewalDate,
  onDrafted,
}: {
  clientId: string;
  hasRenewalDate: boolean;
  onDrafted?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function generate(kind: string) {
    if (busy) return;
    setBusy(kind);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}/messages/draft`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not draft the message.');
      } else {
        onDrafted?.();
        router.refresh();
      }
    } catch {
      setError('Could not draft the message. Check your connection and try again.');
    } finally {
      setBusy('');
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {GENERATE_OPTIONS.map((o) => {
          const isRenewal = o.kind.startsWith('renewal_');
          const disabled = busy !== '' || (isRenewal && !hasRenewalDate);
          return (
            <NovaButton
              key={o.kind}
              size="sm"
              variant="secondary"
              onClick={() => void generate(o.kind)}
              disabled={disabled}
            >
              {busy === o.kind ? 'Drafting…' : o.label}
            </NovaButton>
          );
        })}
      </div>
      {!hasRenewalDate ? (
        <p style={{ fontSize: 12, color: '#64748b', margin: '8px 0 0' }}>
          Renewal drafts need a renewal date on the file — enter one in Details first. The engine never guesses a date.
        </p>
      ) : null}
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------ composer */

export function MessageComposer({
  clientId,
  initialBody,
  onComposed,
}: {
  clientId: string;
  initialBody?: string;
  onComposed?: () => void;
}) {
  const router = useRouter();
  const [body, setBody] = useState(initialBody ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!body.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'manual', body: body.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not save the draft.');
      } else {
        setBody('');
        onComposed?.();
        router.refresh();
      }
    } catch {
      setError('Could not save the draft. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ marginTop: 16 }}>
      <label style={FIELD}>
        Write your own message (saved as a draft — nothing sends until you approve it)
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          placeholder="Hi — it's Nidhi from Findle Finance…"
          style={{ ...INPUT, resize: 'vertical' }}
        />
      </label>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      <div style={{ marginTop: 10 }}>
        <NovaButton onClick={() => void save()} disabled={saving || !body.trim()}>
          {saving ? 'Saving…' : 'Save as draft'}
        </NovaButton>
      </div>
    </div>
  );
}

/* ---------------------------------------------- google review link */

/**
 * Google review link (Phase 2, spec §5). The URL lives on the broker
 * row (mortgage_brokers.review_url) and is EMPTY until Nidhi supplies
 * her Google Business Profile review URL — never invented. The form
 * loads its current value from GET /api/mortgage/broker (the server
 * Outbox data comes from lib/mortgage-messages, which the backend
 * agent owns, so it cannot carry the new column yet).
 */
export function ReviewLinkForm() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/mortgage/broker')
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          broker?: { reviewUrl?: string | null };
          error?: string;
        };
        if (cancelled) return;
        if (res.ok && data.broker) {
          setUrl(data.broker.reviewUrl ?? '');
          setLoaded(true);
        } else {
          setUnavailable(true);
        }
      })
      .catch(() => {
        if (!cancelled) setUnavailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const res = await fetch('/api/mortgage/broker', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reviewUrl: url.trim() === '' ? null : url.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not save the review link.');
      } else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setError('Could not save the review link. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  if (unavailable) {
    return (
      <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
        The review link cannot be loaded right now — the broker settings could not be read. Try again later.
      </p>
    );
  }

  return (
    <div>
      <label style={FIELD}>
        Google review link — paste Nidhi&apos;s Google Business Profile review URL; empty until supplied
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://g.page/r/…"
          disabled={!loaded}
          style={INPUT}
        />
      </label>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      {saved ? <p role="status" style={{ fontSize: 13, color: '#166534' }}>Review link saved — new review drafts will use it.</p> : null}
      <div style={{ marginTop: 10 }}>
        <NovaButton onClick={() => void save()} disabled={saving || !loaded}>
          {saving ? 'Saving…' : 'Save review link'}
        </NovaButton>
      </div>
    </div>
  );
}

export function BookingLinkForm({ initialUrl }: { initialUrl: string | null }) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const res = await fetch('/api/mortgage/broker', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bookingUrl: url.trim() === '' ? null : url.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not save the booking link.');
      } else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setError('Could not save the booking link. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <label style={FIELD}>
        Booking link (Calendly — leave blank until Nidhi supplies hers)
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://calendly.com/…"
          style={INPUT}
        />
      </label>
      {error ? <p role="alert" style={{ fontSize: 13, color: '#dc2626' }}>{error}</p> : null}
      {saved ? <p role="status" style={{ fontSize: 13, color: '#166534' }}>Booking link saved — new drafts will offer it.</p> : null}
      <div style={{ marginTop: 10 }}>
        <NovaButton onClick={() => void save()} disabled={saving}>
          {saving ? 'Saving…' : 'Save booking link'}
        </NovaButton>
      </div>
    </div>
  );
}
