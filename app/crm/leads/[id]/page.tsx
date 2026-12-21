'use client';
// Lead profile (Phase 2): score + breakdown, stage bar, one-tap contact
// actions (open dialer/chat/mail only — nothing sends itself), fields,
// unified timeline, site activity, next best action, matching projects,
// consent. Note logging writes crm_activities.
import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../../lib/supabase';
import { useCrmData, cardCls, headingStyle, labelCls, labelStyle } from '../../useCrmData';
import { Capped, Chip, SectionTitle, ViewMore, tintFor, useViewMore } from '../../ui';
import {
  CRM_STAGES, crmStageOf, isDoNotContact, isLiveNow, nextBestAction, phoneDigits,
} from '../../../../lib/crm-phase2';
import { videoProgress, waMessagesForContact, whatsappWindow } from '../../../../lib/crm-phase4';
import { formatSiteEventLabel } from '../../../../lib/search-tracking';
import { leadFormOf } from '../../../../lib/crm-lead-form';
import { workspaceApi } from '../../WorkspaceWidgets';

export default function LeadProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const d = useCrmData();
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const c = d.contacts.find((x) => x.id === id);
  const events = useMemo(() => d.byContact.ev.get(id) || [], [d.byContact, id]);
  const activities = useMemo(() => d.byContact.ac.get(id) || [], [d.byContact, id]);
  const consents = useMemo(() => d.byContact.co.get(id) || [], [d.byContact, id]);

  const timelineView = useViewMore(activities.length + events.length + 1, id);
  const eventsView = useViewMore(events.length, id);
  const consentsView = useViewMore(consents.length, id);
  if (d.loading) return <p className="text-[#5B6B8C]">Loading lead…</p>;
  if (d.error) return <p className="text-red-700">{d.error}</p>;
  if (!c) return <p className="text-[#5B6B8C]">Contact not found, or not visible to your role. <Link href="/crm/leads" className="text-[#0e7490] font-semibold">Back to leads</Link></p>;

  const score = d.scoreOf(c);
  const stage = crmStageOf(c.stage);
  const phone = phoneDigits((c.phones || [])[0]);
  const email = (c.emails || [])[0];
  const leadLite = c.lead_id ? d.leadLiteById.get(c.lead_id) : null;
  const leadForm = leadFormOf(c.source, leadLite);
  const live = isLiveNow(events);
  const watch = videoProgress(events);
  const waWin = whatsappWindow(waMessagesForContact(c, d.waMessages));

  const timeline = [
    ...activities.map((a) => ({ at: a.occurred_at, kind: a.kind || 'activity', text: a.body || a.outcome || '' })),
    ...events.map((e) => ({ at: e.occurred_at, kind: 'site', text: `${formatSiteEventLabel(e)}${e.page ? ` · ${e.page}` : ''}` })),
    { at: c.created_at, kind: 'landed', text: `Lead landed${c.source ? ` via ${c.source}` : ''}` },
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const areas = (c.areas || []).map((a) => a.toLowerCase());
  const maxBudget = c.budget_max_cents ? c.budget_max_cents / 100 : null;
  const matching = d.projects.filter((p) => {
    const price = Number(String(p.price_text || '').replace(/[^0-9.]/g, ''));
    const areaOk = !areas.length || areas.some((a) => (p.city || '').toLowerCase().includes(a));
    const priceOk = !maxBudget || (price > 0 && price <= maxBudget);
    return areaOk && priceOk;
  });

  async function setStage(to: string) {
    if (to === stage) { setMsg(`Already at ${stage}.`); return; }
    const { error } = await supabase.from('crm_contacts').update({ stage: to, updated_at: new Date().toISOString() }).eq('id', c!.id);
    if (!error && c!.lead_id) await supabase.from('leads').update({ stage: to }).eq('id', c!.lead_id); // A3 both tables
    if (error) { setMsg(error.message); return; }
    await supabase.from('crm_activities').insert({
      team_id: c!.team_id, contact_id: c!.id, kind: 'stage_change', direction: 'system',
      body: `Stage ${stage} → ${to}`, occurred_at: new Date().toISOString(),
    });
    setMsg(`Stage set to ${to}.`);
    d.reload();
  }

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    const { error } = await supabase.from('crm_activities').insert({
      team_id: c!.team_id, contact_id: c!.id, kind: 'note', direction: 'internal',
      body: note.trim(), occurred_at: new Date().toISOString(),
    });
    if (error) { setMsg(error.message); return; }
    setNote('');
    setMsg('Note logged.');
    d.reload();
  }

  const actionCls = 'rounded-full bg-[#060d36] text-white px-4 py-2.5 text-sm font-semibold text-center';
  const ghostCls = 'rounded-full border border-[rgba(6,13,54,0.2)] bg-white text-[#060d36] px-4 py-2.5 text-sm font-semibold text-center';

  return (
    <div className="space-y-5">
      <div>
        <Link href="/crm/leads" className="text-sm font-semibold text-[#0e7490]">← Leads</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>{c.name || 'Unnamed contact'}</h1>
          <Chip label={`${score.score} · ${score.band}`} tintKey={score.band} />
          {live && <Chip label="Live now" index={1} />}
          {c.is_test && <span className="rounded-full bg-amber-100 px-3 py-1 text-[12px] font-bold">Test lead</span>}
          {isDoNotContact(c) && <span className="rounded-full bg-red-100 px-3 py-1 text-[12px] font-bold text-red-800">Do not contact</span>}
        </div>
        <p className="text-sm text-[#5B6B8C] mt-1">
          {c.vertical} · {c.source || 'Source unknown'}{c.campaign ? ` · ${c.campaign}` : ''} · landed {new Date(c.created_at).toLocaleDateString('en-CA')}
          {leadForm && <> · Lead form: <span className="font-semibold text-[#060d36]">{leadForm}</span></>}
        </p>
      </div>

      {/* Stage bar */}
      <section className={cardCls} aria-label="Stage">
        <p className={labelCls} style={labelStyle}>Stage</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CRM_STAGES.map((s) => (
            <button key={s} onClick={() => setStage(s)}
              style={{ background: tintFor(s).bg, color: tintFor(s).text, border: `1px solid ${s === stage ? tintFor(s).dot : tintFor(s).border}` }}
              aria-pressed={s === stage}
              className="rounded-full px-3.5 py-2 text-[13px] font-semibold">
              {s}
            </button>
          ))}
        </div>
        {c.stage && c.stage !== stage && <p className="mt-2 text-[12px] text-[#5B6B8C]">Legacy stage on file: {c.stage}</p>}
      </section>

      {/* One-tap actions — open only, never send */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-2" aria-label="Contact actions">
        {phone ? <a className={actionCls} href={`tel:+${phone}`}>Call</a> : <span className={ghostCls + ' opacity-50'}>No phone</span>}
        {phone ? <a className={ghostCls} href={`sms:+${phone}`}>Text</a> : <span className={ghostCls + ' opacity-50'} aria-disabled="true">No phone for text</span>}
        {phone ? <a className={ghostCls} href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">WhatsApp (personal, unlogged)</a> : <span className={ghostCls + ' opacity-50'} aria-disabled="true">No phone for WhatsApp</span>}
        {email ? <a className={ghostCls} href={`mailto:${email}`}>Email</a> : <span className={ghostCls + ' opacity-50'}>No email</span>}
        <Link className={ghostCls} href={`/crm/tasks?contact=${c.id}`}>Book visit / task</Link>
      </section>
      {msg && <p className="text-sm text-[#0e7490]" role="status">{msg}</p>}

      <div className="grid lg:grid-cols-3 gap-5 items-start [&>*]:min-w-0">
        <div className="space-y-5 lg:col-span-2">
          <section className={cardCls} aria-label="Next best action">
            <p className={labelCls} style={labelStyle}>Next best action</p>
            <p className="mt-2 text-[17px] font-semibold text-[#060d36]" style={headingStyle}>
              {nextBestAction(c, score, events, activities)}
            </p>
          </section>

          <section className={cardCls} aria-label="Timeline">
            <SectionTitle index={0}>Timeline</SectionTitle>
            <ul className="mt-3 space-y-3">
              {timeline.slice(0, timelineView.shown).map((t, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="shrink-0 rounded-full bg-[#EEF4F8] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#0e7490] h-fit">{t.kind}</span>
                  <div>
                    <div>{t.text || '—'}</div>
                    <div className="text-[12px] text-[#5B6B8C]">{new Date(t.at).toLocaleString('en-CA', { timeZone: 'America/Toronto' })}</div>
                  </div>
                </li>
              ))}
            </ul>
            <ViewMore state={timelineView} total={timeline.length} noun="timeline entries" />
            <form onSubmit={addNote} className="mt-4 flex gap-2">
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Log a note…"
                aria-label="Log a note"
                className="flex-1 rounded-full border border-[rgba(6,13,54,0.15)] px-4 py-2.5 text-sm outline-none focus:border-[#0e7490]" />
              <button className={actionCls} type="submit">Log</button>
            </form>
          </section>

          <section className={cardCls} aria-label="Video and WhatsApp status">
            <SectionTitle index={1}>Video + WhatsApp</SectionTitle>
            <p className="mt-2 text-sm text-[#5B6B8C]">
              Video drafts: watch (team preview) {watch.plays} play(s), up to {watch.maxPercent}% watched.
              Drafts are attached from the Inbox; nothing is sent to the lead in Phase 4.
            </p>
            <p className="mt-2 text-sm text-[#5B6B8C]">WhatsApp 24h window: <span className="font-bold">{waWin.state}</span> — {waWin.detail}</p>
          </section>

          <section className={cardCls} aria-label="Site activity">
            <SectionTitle index={2}>Site activity</SectionTitle>
            {events.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No tracked site activity for this contact yet.</p>
              : <ul className="mt-2 space-y-1.5 text-sm">{events.slice(0, eventsView.shown).map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span className="truncate" title={formatSiteEventLabel(e)}>{formatSiteEventLabel(e)}</span>
                    <span className="text-[#5B6B8C] shrink-0">{new Date(e.occurred_at).toLocaleDateString('en-CA')}</span>
                  </li>))}</ul>}
            <ViewMore state={eventsView} total={events.length} noun="site events" />
          </section>
        </div>

        <div className="space-y-5">
          <section className={cardCls} aria-label="Profile">
            <SectionTitle index={3}>Profile</SectionTitle>
            <Capped noun="profile fields" listClassName="mt-3 space-y-2 text-sm" items={[
                ['Email', (c.emails || []).join(', ') || '—'],
                ['Phone', (c.phones || []).join(', ') || '—'],
                ['Type', c.contact_type || '—'],
                ['Areas', (c.areas || []).join(', ') || '—'],
                ['Timeframe', c.timeframe || '—'],
                ['Budget', leadLite?.budget || (maxBudget ? `Up to $${maxBudget.toLocaleString()}` : '—')],
                ['Project interest', leadLite?.target_property || '—'],
                ['Lead form', leadForm || 'Other source'],
                ['Source sheet', leadLite?.source_sheet || '—'],
                ['Mortgage', c.mortgage_status || (c.pre_approved ? 'Pre-approved' : '—')],
                ['First-time buyer', c.first_time_buyer == null ? '—' : c.first_time_buyer ? 'Yes' : 'No'],
                ['Renewal date', c.renewal_date || '—'],
                ['Owner', c.owner_id ? (d.members.find((m) => m.user_id === c.owner_id)?.email || 'Assigned') : 'Unassigned'],
              ]} render={([k, v]) => (
                <li key={k} className="flex justify-between gap-3">
                  <span className="text-[#5B6B8C]">{k}</span><span className="font-medium text-right">{v}</span>
                </li>
              )} />
          </section>


          <section className={cardCls} aria-label="Edit contact">
            <SectionTitle index={3}>Edit contact</SectionTitle>
            <form key={c.id} className="mt-3 space-y-2 text-sm"
              onSubmit={async (e) => { e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  await workspaceApi('POST', { action: 'edit_contact', contactId: c.id, fields: {
                    name: f.get('name'), email: f.get('email'), phone: f.get('phone'),
                    areas: f.get('areas'), budgetMax: f.get('budgetMax'),
                    timeframe: f.get('timeframe'), contactType: f.get('contactType'),
                  } });
                  setMsg('Contact saved.'); d.reload();
                } catch (err: any) { setMsg(err.message); }
              }}>
              {[['name', 'Name', c.name || ''], ['email', 'Email', email || ''],
                ['phone', 'Phone', (c.phones || [])[0] || ''],
                ['areas', 'City / areas (comma separated)', (c.areas || []).join(', ')],
                ['budgetMax', 'Budget max ($)', maxBudget ? String(maxBudget) : ''],
                ['timeframe', 'Timeframe', c.timeframe || ''],
                ['contactType', 'Type (buyer/seller/investor)', c.contact_type || '']].map(([k, label, v]) => (
                <label key={k} className="block">
                  <span className="text-[13px] text-[#5B6B8C]">{label}</span>
                  <input name={k} defaultValue={v} aria-label={label}
                    className="mt-0.5 w-full rounded-2xl border border-[rgba(6,13,54,0.15)] px-3.5 py-2 text-sm outline-none focus:border-[#0e7490]" />
                </label>))}
              <button type="submit" className="rounded-full bg-[#060d36] text-white px-5 py-2.5 text-sm font-semibold">Save contact</button>
              <p className="text-[13px] text-[#5B6B8C]">Owner edits any contact; agents own only; broker finance only — checked on the server.</p>
            </form>
          </section>

          <section className={cardCls} aria-label="Assign owner">
            <SectionTitle index={3}>Assign (manual, Sam)</SectionTitle>
            <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">Owner
              <select defaultValue={c.owner_id || ''} aria-label="Assign owner" className="rounded-full border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm max-w-full"
                onChange={async (e) => { const uid = e.target.value || null; const m = d.members.find((x:any)=>x.user_id===uid);
                  const { error } = await supabase.from('crm_contacts').update({ owner_id: uid }).eq('id', c.id);
                  if (!error && c.lead_id) await supabase.from('leads').update({ assigned_agent: m?.email || null, agent_id: uid }).eq('id', c.lead_id);
                  setMsg(error ? error.message : 'Owner saved.'); }}>
                <option value="">Unassigned</option>
                {d.members.map((m:any) => <option key={m.user_id} value={m.user_id}>{m.email} ({m.role})</option>)}
              </select></label>
            <p className="mt-1 text-[13px] text-[#5B6B8C]">Agents see own only. Set the next action in Unified Customer 360.</p>
          </section>

          <section className={cardCls} aria-label="Score breakdown">
            <SectionTitle index={4}>Score breakdown</SectionTitle>
            {score.lines.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No scoring signals yet.</p>
              : <Capped noun="score lines" listClassName="mt-2 space-y-1.5 text-sm" items={score.lines} render={(l, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{l.label}</span>
                    <span className={`font-bold ${l.points >= 0 ? 'text-[#0e7490]' : 'text-red-700'}`}>{l.points > 0 ? `+${l.points}` : l.points}</span>
                  </li>)} />}
          </section>

          <section className={cardCls} aria-label="Consent">
            <SectionTitle index={5}>Consent</SectionTitle>
            {consents.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No marketing consent on record. Service contact only.</p>
              : <ul className="mt-2 space-y-1.5 text-sm">{consents.slice(0, consentsView.shown).map((x) => (
                  <li key={x.id}>
                    {x.channel}: {x.withdrawn_at ? `withdrawn ${new Date(x.withdrawn_at).toLocaleDateString('en-CA')}`
                      : `granted ${x.granted_at ? new Date(x.granted_at).toLocaleDateString('en-CA') : ''}${x.method ? ` via ${x.method}` : ''}${x.form_version ? ` (${x.form_version})` : ''}`}
                  </li>))}</ul>}
            <ViewMore state={consentsView} total={consents.length} noun="consent records" />
          </section>

          <section className={cardCls} aria-label="Matching projects">
            <SectionTitle index={6}>Matching projects</SectionTitle>
            {matching.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No matches from area/budget on file.</p>
              : <Capped noun="matching projects" listClassName="mt-2 space-y-2 text-sm" items={matching} render={(p) => (
                  <li key={p.id}>
                    {p.slug
                      ? <Link href={`/projects/${p.slug}`} className="font-semibold text-[#0e7490]">{p.title || p.slug}</Link>
                      : <span className="font-semibold">{p.title || 'Project'}</span>}
                    <span className="text-[#5B6B8C]"> · {p.city || ''}{p.price_text ? ` · ${p.price_text}` : ''}</span>
                  </li>)} />}
          </section>
        </div>
      </div>
    </div>
  );
}
