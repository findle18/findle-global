'use client';
// Events/RSVP: launch/open house/webinar, capacity, RSVP, attendees,
// reminder dry-run drafts, check-in, project/agent tied.
import React, { useState } from 'react';
import { useCrmData, cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, Gated } from '../shared';

export default function EventsPage() {
  const d = useCrmData();
  const events = useMktTable('crm_mkt_events');
  const rsvps = useMktTable('crm_mkt_rsvps');
  const queue = useMktTable('crm_mkt_queue');
  const [form, setForm] = useState({ title: '', type: 'launch', startsAt: '', location: '', capacity: '50', project: '', agent: '' });
  const [rsvpForm, setRsvpForm] = useState({ eventId: '', name: '', email: '', partySize: '1', service: false, marketing: false });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function addRsvp() {
    if (!rsvpForm.eventId) { events.setMsg('Pick an event first.'); return; }
    const res = await fetch('/api/crm/marketing', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'rsvp', eventId: rsvpForm.eventId, name: rsvpForm.name, email: rsvpForm.email, partySize: Number(rsvpForm.partySize), serviceConsent: rsvpForm.service, marketingConsent: rsvpForm.marketing, source: 'crm-event' }),
    });
    const j = await res.json().catch(() => ({}));
    events.setMsg(res.ok ? `RSVP saved: ${j.status}${j.spotsLeft != null ? ` (${j.spotsLeft} spots left)` : ''}.` : `RSVP rejected: ${j.error}`);
    rsvps.reload();
  }

  return (
    <div className="space-y-5">
      <MktHeader title="Events + RSVP" sub="Launches, open houses and webinars with capacity, waitlists and check-in. Reminders are dry-run drafts — nothing is emailed or texted automatically." />
      <FallbackBanner show={events.fallback} />
      <Msg msg={events.msg} />
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Create event">
          <SectionTitle index={0}>Create event</SectionTitle>
          <div className="mt-3 grid gap-3">
            <Field label="Title"><input className={inputCls} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. VIP launch night" /></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Type"><select className={inputCls} value={form.type} onChange={(e) => set('type', e.target.value)}>
                <option value="launch">Launch</option><option value="open_house">Open house</option><option value="webinar">Webinar</option></select></Field>
              <Field label="Starts"><input type="datetime-local" className={inputCls} value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} /></Field>
              <Field label="Location / link"><input className={inputCls} value={form.location} onChange={(e) => set('location', e.target.value)} /></Field>
              <Field label="Capacity (0 = unlimited)"><input type="number" className={inputCls} value={form.capacity} onChange={(e) => set('capacity', e.target.value)} /></Field>
              <Field label="Project"><input className={inputCls} value={form.project} onChange={(e) => set('project', e.target.value)} list="mkt-projects" /></Field>
              <Field label="Agent"><input className={inputCls} value={form.agent} onChange={(e) => set('agent', e.target.value)} placeholder="Agent name" /></Field>
            </div>
            <datalist id="mkt-projects">{d.projects.slice(0, 50).map((p) => <option key={p.id} value={p.title || ''} />)}</datalist>
            <button className={btnCls} onClick={() => form.title.trim()
              ? events.create(form.title, { ...form, capacity: Number(form.capacity) || 0 }, 'open')
              : events.setMsg('Event needs a title.')}>Create event</button>
          </div>
        </section>

        <section className={cardCls} aria-label="Add RSVP">
          <SectionTitle index={1}>Add RSVP (consent-checked)</SectionTitle>
          <div className="mt-3 grid gap-3">
            <Field label="Event"><select className={inputCls} value={rsvpForm.eventId} onChange={(e) => setRsvpForm({ ...rsvpForm, eventId: e.target.value })}>
              <option value="">Pick an event</option>
              {events.rows.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Name"><input className={inputCls} value={rsvpForm.name} onChange={(e) => setRsvpForm({ ...rsvpForm, name: e.target.value })} /></Field>
              <Field label="Email"><input className={inputCls} value={rsvpForm.email} onChange={(e) => setRsvpForm({ ...rsvpForm, email: e.target.value })} /></Field>
              <Field label="Party size"><input type="number" min={1} className={inputCls} value={rsvpForm.partySize} onChange={(e) => setRsvpForm({ ...rsvpForm, partySize: e.target.value })} /></Field>
            </div>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={rsvpForm.service} onChange={(e) => setRsvpForm({ ...rsvpForm, service: e.target.checked })} /> Service consent — contact about this event (required).</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={rsvpForm.marketing} onChange={(e) => setRsvpForm({ ...rsvpForm, marketing: e.target.checked })} /> Marketing consent — launches + updates (optional).</label>
            <button className={btnCls} onClick={addRsvp}>Save RSVP</button>
          </div>
        </section>
      </div>

      <section className={cardCls} aria-label="Events list">
        <SectionTitle index={2}>Events</SectionTitle>
        {events.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No events yet.</p>
          : <Capped items={events.rows} noun="events" listClassName="mt-3 space-y-3" render={(e) => {
            const attendees = rsvps.rows.filter((r) => r.payload.eventId === e.id);
            const confirmed = attendees.filter((r) => r.status === 'confirmed').reduce((s, r) => s + (Number(r.payload.partySize) || 1), 0);
            return (
              <li key={e.id} className="rounded-2xl bg-[#F7FAFC] p-4 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-[#060d36]">{e.name}</strong><Chip label={String(e.payload.type || '').replace('_', ' ')} /><Chip label={e.status} />
                  <span className="text-[#5B6B8C]">{e.payload.startsAt ? new Date(e.payload.startsAt).toLocaleString('en-CA') : ''} · {e.payload.location || ''} · {confirmed}{e.payload.capacity ? `/${e.payload.capacity}` : ''} confirmed</span>
                  <span className="ml-auto flex gap-2">
                    <button className={btnGhost} onClick={async () => {
                      await queue.create(`${e.name} reminder`, { kind: 'event_reminder', recipients: attendees.length, when: 'dry-run draft' }, 'dry_run_queued');
                      events.setMsg('Reminder drafted into the dry-run queue. Nothing sent.');
                    }}>Draft reminder (dry-run)</button>
                    <button className={btnGhost} onClick={() => events.update(e.id, { status: e.status === 'closed' ? 'open' : 'closed' })}>{e.status === 'closed' ? 'Reopen' : 'Close'}</button>
                  </span>
                </span>
                {attendees.length > 0 && (
                  <Capped items={attendees} noun="attendees" listClassName="mt-2 space-y-1" render={(r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2">
                      <span>{r.name || r.payload.email}</span><Chip label={r.status} />
                      <span className="text-[#5B6B8C]">party of {r.payload.partySize || 1}</span>
                      <button className={btnGhost} onClick={() => rsvps.update(r.id, { status: r.status === 'checked_in' ? 'confirmed' : 'checked_in' })}>
                        {r.status === 'checked_in' ? 'Undo check-in' : 'Check in'}</button>
                    </li>)} />
                )}
              </li>);
          }} />}
        <p className="mt-3"><Gated>Reminder send — dry-run drafts only</Gated></p>
      </section>
    </div>
  );
}
