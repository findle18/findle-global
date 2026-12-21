'use client';
// Inbox (Phase 4): unified per-lead threads — email/SMS drafts (Phase 3
// dry-run lock retained, SMS still blocked without Twilio), WhatsApp
// threads from whatsapp_messages with 24h-window state and supervised
// draft-only compose (no send path), Instagram gated OFF (Meta
// automation stopped Sep 22, 2026), video drafts with watch progress.
// Suggested replies are labelled templates — no AI replies.
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { useCrmData, cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { inboxThreads, INBOX_TEMPLATES } from '../../../lib/crm-phase3';
import {
  APPROVED_WA_TEMPLATES, videoProgress, waMessagesForContact, whatsappWindow,
} from '../../../lib/crm-phase4';
import ChannelStatus from '../ChannelStatus';
import { Chip, ViewMore, tint, useViewMore } from '../ui';
import VideoDraft from '../VideoDraft';

type Channel = 'email' | 'sms' | 'whatsapp' | 'instagram';

async function post(path: string, body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again to draft.');
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Could not draft.');
  return j;
}

export default function InboxPage() {
  const d = useCrmData();
  const [selected, setSelected] = useState<string | null>(null);
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [body, setBody] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const contactById = useMemo(() => new Map(d.contacts.map((c) => [c.id, c])), [d.contacts]);

  const threads = useMemo(() => {
    const byId = new Map<string, { contactId: string; lastAt: string; count: number }>();
    for (const t of inboxThreads(d.activities)) {
      byId.set(t.contactId, { contactId: t.contactId, lastAt: t.lastAt, count: t.entries.length });
    }
    for (const c of d.contacts) {
      const wa = waMessagesForContact(c, d.waMessages);
      if (!wa.length) continue;
      const lastAt = String(wa.at(-1)?.wa_timestamp || wa.at(-1)?.created_at || '');
      const prev = byId.get(c.id);
      byId.set(c.id, {
        contactId: c.id,
        lastAt: prev && prev.lastAt > lastAt ? prev.lastAt : lastAt,
        count: (prev?.count || 0) + wa.length,
      });
    }
    return [...byId.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }, [d.activities, d.contacts, d.waMessages]);

  const active = threads.find((t) => t.contactId === selected) || threads[0] || null;
  const activeContact = active ? contactById.get(active.contactId) : null;
  const waThread = useMemo(
    () => (activeContact ? waMessagesForContact(activeContact, d.waMessages) : []),
    [activeContact, d.waMessages],
  );
  const win = useMemo(() => whatsappWindow(waThread), [waThread]);
  const timeline = useMemo(() => {
    if (!active) return [];
    const acts = (d.byContact.ac.get(active.contactId) || [])
      .filter((a) => /email|sms|whatsapp|ig|message|call|video/i.test(a.kind || ''))
      .map((a) => ({
        at: a.occurred_at, label: `${a.kind} · ${a.direction || ''}${a.outcome ? ` · ${a.outcome}` : ''}`,
        text: a.body || '', inbound: a.direction === 'inbound',
      }));
    const wa = waThread.map((m) => ({
      at: m.wa_timestamp || m.created_at,
      label: `whatsapp · ${m.direction === 'in' ? 'inbound' : 'outbound'}${m.status ? ` · ${m.status}` : ''}`,
      text: m.body || `(${m.message_type || 'message'})`, inbound: m.direction === 'in',
    }));
    return [...acts, ...wa].sort((a, b) => a.at.localeCompare(b.at));
  }, [active, d.byContact, waThread]);
  const watch = useMemo(
    () => (active ? videoProgress(d.byContact.ev.get(active.contactId) || []) : { plays: 0, maxPercent: 0 }),
    [active, d.byContact],
  );

  const threadsView = useViewMore(threads.length);
  const timelineView = useViewMore(timeline.length, active?.contactId);
  async function compose() {
    if (!active) return;
    if (!body.trim()) { setMsg('Write a draft message first — the box is empty, so nothing was saved.'); return; }
    try {
      if (channel === 'whatsapp') {
        const j = await post('/api/crm/phase4', { action: 'whatsapp_draft', contact_id: active.contactId, body });
        setMsg(`WhatsApp draft saved (not sent). Window: ${j.window.state}. ${j.sendable_when_unlocked ? '' : 'Free-form is NOT sendable outside the window — use the approved template.'}`);
      } else {
        await post('/api/crm/automations', { action: 'compose', contact_id: active.contactId, channel, body });
        setMsg('Draft logged (dry-run — not sent).');
      }
      setBody('');
      d.reload();
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not draft.'); }
  }

  async function templateDraft() {
    if (!active) return;
    try {
      const j = await post('/api/crm/phase4', {
        action: 'whatsapp_draft', contact_id: active.contactId,
        template_name: APPROVED_WA_TEMPLATES[0].name,
        template_hook: activeContact?.source || 'your inquiry',
      });
      setMsg(`Approved-template draft saved (not sent). Window: ${j.window.state}.`);
      d.reload();
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not draft.'); }
  }

  const tabCls = (ch: Channel) => 'rounded-full px-4 py-2 text-sm font-semibold border';
  const tabStyle = (ch: Channel) => {
    const t = tint(['whatsapp', 'email', 'sms', 'instagram'].indexOf(ch));
    return channel === ch
      ? { background: t.bg, color: t.text, borderColor: t.dot }
      : { background: '#FFFFFF', color: '#060d36', borderColor: 'rgba(6,13,54,0.2)' };
  };

  return (
    <div className="space-y-5">
      <div>
        <p className={labelCls} style={labelStyle}>Phase 4 · Email · SMS · WhatsApp draft-only · Instagram stopped</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Inbox</h1>
<p className="mt-2 rounded-2xl bg-[#EEF7FA] border border-[#BFE3EE] px-4 py-3 text-sm">Drafts inbox — drafts only, nothing sends from here. Live chats are in <a className="font-semibold underline" href="/crm/whatsapp-team">Team WhatsApp (supervised, logged)</a>.</p>
        <p className="mt-1 text-sm text-[#5B6B8C]">
          One unified thread per lead. Compose saves a logged draft only — nothing sends from the CRM (WhatsApp stays supervised draft-only).
          WhatsApp business number +1 437-432-0003 is API-only (never sign it into a WhatsApp app).
        </p>
      </div>
      {msg && <p className="text-sm text-[#0e7490]" role="status">{msg}</p>}
      {d.loading ? <p className="text-sm text-[#5B6B8C]">Loading threads…</p>
        : threads.length === 0
          ? <section className={cardCls}><p className="text-sm text-[#5B6B8C]">No message threads yet. WhatsApp conversations and logged drafts will appear here.</p></section>
          : (
            <div className="grid md:grid-cols-[280px_1fr] gap-4 items-start">
              <section className={cardCls} aria-label="Threads">
                <ul className="space-y-1">
                  {threads.slice(0, threadsView.shown).map((t) => {
                    const c = contactById.get(t.contactId);
                    return (
                      <li key={t.contactId}>
                        <button onClick={() => setSelected(t.contactId)}
                          className={`w-full text-left rounded-xl px-3 py-2 text-sm ${active?.contactId === t.contactId ? 'bg-[#EEF4F8] font-semibold' : ''}`}>
                          {c?.name || (c?.emails || [])[0] || 'Lead'}
                          <span className="block text-[12px] text-[#5B6B8C]">{t.count} messages · {t.lastAt ? new Date(t.lastAt).toLocaleString() : ''}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <ViewMore state={threadsView} total={threads.length} noun="threads" />
              </section>
              <div className="space-y-4 min-w-0">
                <section className={cardCls} aria-label="Thread">
                  <h2 className="text-[18px] font-semibold text-[#060d36]" style={headingStyle}>
                    {activeContact
                      ? <Link href={`/crm/leads/${activeContact.id}`} className="hover:text-[#0e7490]">{activeContact.name || 'Lead'}</Link>
                      : 'Lead'}
                  </h2>
                  <p className="mt-1 text-[13px] text-[#5B6B8C]">
                    WhatsApp 24h window: <Chip label={win.state} index={win.state === 'open' ? 1 : win.state === 'closed' ? 3 : 6} /> {win.detail}
                  </p>
                  {watch.plays > 0 && (
                    <p className="mt-1 text-[13px] text-[#5B6B8C]">Video watch (team preview): {watch.plays} play(s), up to {watch.maxPercent}% watched.</p>
                  )}
                  <ul className="mt-3 space-y-3">
                    {timeline.slice(-timelineView.shown).map((e, i) => (
                      <li key={i} className={`rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap break-words ${e.inbound ? 'bg-[#F7FAFC]' : 'bg-[#EEF4F8]'}`}>
                        <span className="block text-[11px] uppercase tracking-[0.12em] text-[#5B6B8C]" style={labelStyle}>
                          {e.label} · {new Date(e.at).toLocaleString()}
                        </span>
                        {e.text}
                      </li>
                    ))}
                  </ul>
                  <ViewMore state={timelineView} total={timeline.length} noun="messages (latest shown)" />
                  <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Channel">
                    <button className={tabCls('whatsapp')} style={tabStyle('whatsapp')} onClick={() => setChannel('whatsapp')}>WhatsApp draft</button>
                    <button className={tabCls('email')} style={tabStyle('email')} onClick={() => setChannel('email')}>Email draft</button>
                    <button className={tabCls('sms')} style={tabStyle('sms')} onClick={() => setChannel('sms')}>SMS draft</button>
                    <button className={tabCls('instagram')} style={tabStyle('instagram')} onClick={() => setChannel('instagram')}>Instagram</button>
                  </div>
                  {channel === 'instagram' ? (
                    <div className="mt-3 rounded-2xl bg-[#F7FAFC] px-4 py-3 text-sm text-[#5B6B8C]" aria-label="Instagram gated">
                      <span className="font-semibold text-[#060d36]">Instagram is gated off.</span> Meta automation
                      stopped Sep 22, 2026 and stays stopped — no account connection, no scraping, no sending.
                      No Instagram threads exist in the CRM database. This channel unlocks only if Sam reverses
                      that decision in a future phase.
                    </div>
                  ) : (
                    <>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {INBOX_TEMPLATES.map((t) => (
                          <button key={t.key}
                            onClick={() => setBody(t.body.replaceAll('{{name}}', (activeContact?.name || 'there').split(' ')[0]))}
                            className="rounded-full border border-[rgba(6,13,54,0.2)] bg-white px-3 py-1.5 text-[13px] font-semibold">
                            {t.label}
                          </button>
                        ))}
                        {channel === 'whatsapp' && (
                          <button onClick={templateDraft}
                            className="rounded-full border border-[rgba(6,13,54,0.2)] bg-white px-3 py-1.5 text-[13px] font-semibold">
                            {APPROVED_WA_TEMPLATES[0].label} draft
                          </button>
                        )}
                      </div>
                      {channel === 'whatsapp' && (
                        <p className="mt-2 text-[12px] text-[#5B6B8C]">
                          Only verifiable approved template in code/records: {APPROVED_WA_TEMPLATES[0].name} ({APPROVED_WA_TEMPLATES[0].source}).
                          {win.state !== 'open' && ' Window is not open — free-form drafts are saved but labelled not sendable; use the approved template or ask the lead to message the business number first.'}
                        </p>
                      )}
                      {channel === 'sms' && (
                        <p className="mt-2 text-[12px] text-[#5B6B8C]">SMS is blocked until Twilio setup (last). Drafting returns the SMS-BLOCKED state — never a fake send.</p>
                      )}
                      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4}
                        aria-label="Draft message" placeholder="Write a draft — it is saved/logged, not sent."
                        className="mt-3 w-full rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm outline-none focus:border-[#0e7490]" />
                      <button onClick={compose} className="mt-3 rounded-full bg-[#060d36] text-white px-5 py-2.5 text-sm font-semibold">
                        Save draft (not sent)
                      </button>
                    </>
                  )}
                </section>
                {active && (
                  <VideoDraft key={active.contactId} contactId={active.contactId} contactName={activeContact?.name || 'this lead'} onSaved={d.reload} />
                )}
              </div>
            </div>
          )}
      <ChannelStatus />
    </div>
  );
}
