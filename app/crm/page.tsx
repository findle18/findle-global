'use client';
// Style 1 Command Centre + Phase 2 conversation-first (Sam Dec 17,
// 2026 preview): Today first —
// Clean Today queue (spam/internal/DNC/opted-out/test hidden, count
// shown), hot/overdue/new/appointments, one-tap call/WhatsApp/email,
// smart lists, Lead 360 panel with score reason + consent, pipeline
// and source graphs from real rows. Gated features are labelled Off,
// never fake buttons. Phase 2 conversation-first plugs into the
// Lead 360 unified WhatsApp/email/call thread, suggested drafts Sam
// approves (copy only, Send Off), consent/DNC guard, warm handoff alert.
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useCrmData, cardCls, labelCls, headingStyle, labelStyle } from './useCrmData';
import { Pager, ScorePill, SectionTitle, StagePill, tintFor, usePager } from './ui';
import {
  CRM_STAGES, crmStageOf, isLiveNow, lastContactAt, matchesSearch,
  nextBestAction, phoneDigits, sortCallQueue, type CrmContact,
} from '../../lib/crm-phase2';
import { breakdown, consentState, hiddenReason, isWorkable, qualifiedRate, GATED_OFF } from '../../lib/crm-command';
import { waMessagesForContact } from '../../lib/crm-phase4';
import { draftGuard, handoffAlert, needsReply, suggestedDrafts, unifiedThread, type ThreadChannel } from '../../lib/crm-conversation';
import { SyncStatusCard } from './WorkspaceWidgets';
import { askCrm, pursuitScore, staleInfo } from '../../lib/crm-phase1-ai';
import { rankWhoToCall } from '../../lib/crm-who-to-call';

type Filter = 'today' | 'hot' | 'overdue' | 'new' | 'appointments';
type Smart = 'reply' | 'hot' | 'untouched' | 'no-next' | 'new7' | 'preapproved' | 'noconsent' | null;

const torontoDay = (v: string | number) =>
  new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });

export default function CommandCentre() {
  const d = useCrmData();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('today');
  const [smart, setSmart] = useState<Smart>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [chan, setChan] = useState<'all' | ThreadChannel>('all');
  const [ask, setAsk] = useState('');
  const [askRun, setAskRun] = useState('');
  const [whoLimit, setWhoLimit] = useState<5 | 25>(5);
  const now = Date.now();
  const todayStr = torontoDay(now);

  const workable = useMemo(
    () => d.realContacts.filter((c) => isWorkable(c, d.byContact.co.get(c.id) || [])),
    [d.realContacts, d.byContact],
  );
  const hiddenCount = d.realContacts.length - d.realContacts.filter(
    (c) => !hiddenReason(c, d.byContact.co.get(c.id) || []),
  ).length;

  const openTasks = useMemo(() => d.tasks.filter((t) => !t.done), [d.tasks]);
  const contactById = useMemo(() => new Map(d.realContacts.map((c) => [c.id, c])), [d.realContacts]);
  const contactByLead = useMemo(
    () => new Map(d.realContacts.filter((c) => c.lead_id).map((c) => [c.lead_id as string, c])),
    [d.realContacts],
  );
  const taskContact = (t: (typeof openTasks)[number]) =>
    (t.contact_id ? contactById.get(t.contact_id) : undefined) ||
    (t.lead_id ? contactByLead.get(t.lead_id) : undefined);

  // Clean Today: due tasks joined to workable contacts only.
  const dueRows = useMemo(() => openTasks
    .filter((t) => t.due_date && t.due_date <= todayStr)
    .map((t) => ({ task: t, contact: taskContact(t) }))
    .filter((r): r is { task: typeof r.task; contact: CrmContact } =>
      !!r.contact && isWorkable(r.contact, d.byContact.co.get(r.contact.id) || []))
    .sort((a, b) => (a.task.due_date || '').localeCompare(b.task.due_date || '') ||
      d.scoreOf(b.contact).score - d.scoreOf(a.contact).score),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [openTasks, todayStr, contactById, contactByLead, d.byContact]);

  const queue = useMemo(() => sortCallQueue(workable.map((c) => ({
    contact: c,
    score: d.scoreOf(c),
    liveNow: isLiveNow(d.byContact.ev.get(c.id) || [], now),
    lastContact: lastContactAt(c, d.byContact.ac.get(c.id) || []),
  }))), [workable, d, now]);

  const hot = queue.filter((e) => e.score.band === 'Hot' || e.score.score >= 60);
  const newToday = workable.filter((c) => torontoDay(c.created_at) === todayStr);
  const overdue = dueRows.filter((r) => (r.task.due_date || '') < todayStr);
  const appointments = d.appointments.filter((a) => {
    const when = a.starts_at || a.scheduled_at || '';
    return when && torontoDay(when) === todayStr && (a.status || '').toLowerCase() !== 'cancelled';
  });

  const smartLists = useMemo(() => {
    const hasTask = new Set(openTasks.map((t) => taskContact(t)?.id).filter(Boolean));
    const weekAgo = now - 7 * 86_400_000;
    return {
      reply: workable.filter((c) => needsReply(unifiedThread(
        waMessagesForContact(c, d.waMessages), d.byContact.ac.get(c.id) || []))),
      hot: hot.map((e) => e.contact),
      untouched: workable.filter((c) => !(d.byContact.ac.get(c.id) || []).length),
      'no-next': workable.filter((c) => !hasTask.has(c.id)),
      new7: workable.filter((c) => Date.parse(c.created_at) >= weekAgo),
      preapproved: workable.filter((c) => c.pre_approved || /pre.?approved/i.test(c.mortgage_status || '')),
      noconsent: workable.filter((c) => !consentState(d.byContact.co.get(c.id) || []).granted),
    } as Record<Exclude<Smart, null>, CrmContact[]>;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workable, openTasks, d.byContact, d.waMessages, hot.length]);

  // Phase 1: pursuit score, stale alerts, briefing, Ask (read-only).
  const phase1Rows = useMemo(() => {
    const hasTask = new Set(openTasks.map((t) => taskContact(t)?.id).filter(Boolean));
    return workable.map((c) => {
      const last = lastContactAt(c, d.byContact.ac.get(c.id) || []);
      const lastTouchIso = last ? new Date(last).toISOString() : null;
      const replyWaiting = needsReply(unifiedThread(
        waMessagesForContact(c, d.waMessages), d.byContact.ac.get(c.id) || []));
      const baseScore = d.scoreOf(c).score;
      return {
        contact: c, baseScore, lastTouchIso, replyWaiting,
        hasOpenTask: hasTask.has(c.id),
        pursuit: pursuitScore(c, baseScore, lastTouchIso, replyWaiting, hasTask.has(c.id), now),
        stale: staleInfo(c, lastTouchIso, now),
      };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workable, openTasks, d.byContact, d.waMessages]);
  // Who to call today (Dec 22, 2026): deterministic Top 5 / Top 25,
  // recomputed on open. Inputs are already RLS-scoped by useCrmData.
  const whoToCall = useMemo(() => {
    const earliestDue = new Map<string, string>();
    for (const t of openTasks) {
      const c = taskContact(t);
      if (!c || !t.due_date) continue;
      const prev = earliestDue.get(c.id);
      if (!prev || t.due_date < prev) earliestDue.set(c.id, t.due_date);
    }
    return rankWhoToCall(phase1Rows.map((r) => ({
      contact: r.contact,
      consents: d.byContact.co.get(r.contact.id) || [],
      pursuit: r.pursuit.score,
      replyWaiting: r.replyWaiting,
      earliestDueDate: earliestDue.get(r.contact.id) || null,
      liveNow: isLiveNow(d.byContact.ev.get(r.contact.id) || [], now),
      stale: !!r.stale,
      lastTouchIso: r.lastTouchIso,
    })), now, 25);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase1Rows, openTasks, d.byContact]);
  const staleRows = phase1Rows.filter((r) => r.stale)
    .sort((a, b) => (b.stale?.days || 0) - (a.stale?.days || 0));
  const askResult = askRun ? askCrm(askRun, phase1Rows, now) : null;
  const pursuitOf = (id: string) => phase1Rows.find((r) => r.contact.id === id)?.pursuit;

  const searchResults = q.trim() ? workable.filter((c) => matchesSearch(c, q)) : null;
  const listContacts: CrmContact[] = searchResults ??
    (smart ? smartLists[smart]
      : filter === 'hot' ? hot.map((e) => e.contact)
      : filter === 'new' ? newToday
      : filter === 'overdue' ? [...new Map(overdue.map((r) => [r.contact.id, r.contact])).values()]
      : filter === 'today' ? (dueRows.length
          ? [...new Map(dueRows.map((r) => [r.contact.id, r.contact])).values()]
          : queue.map((e) => e.contact))
      : []);
  const pager = usePager(listContacts.length, `${filter}|${smart}|${q}`);
  const taskFor = (c: CrmContact) => dueRows.find((r) => r.contact.id === c.id)?.task;

  const selected = (selectedId ? contactById.get(selectedId) : undefined) || listContacts[0];
  const selScore = selected ? d.scoreOf(selected) : null;
  const selConsent = selected ? consentState(d.byContact.co.get(selected.id) || []) : null;
  const selThreadAll = selected
    ? unifiedThread(waMessagesForContact(selected, d.waMessages), d.byContact.ac.get(selected.id) || []) : [];
  const selThread = selThreadAll.filter((t) => chan === 'all' || t.channel === chan).slice(-12);
  const selNeedsReply = needsReply(selThreadAll);
  const selHandoff = handoffAlert(selThreadAll);
  const selGuard = selected ? draftGuard(selected, d.byContact.co.get(selected.id) || []) : null;
  const selDrafts = selected && selGuard && !selGuard.blocked ? suggestedDrafts(selected, selThreadAll) : [];
  const selSaved = selected
    ? (d.byContact.ev.get(selected.id) || []).filter((e) => e.event === 'project_saved').length : 0;

  const pipeline = CRM_STAGES.map((s) => ({
    stage: s, n: workable.filter((c) => crmStageOf(c.stage) === s).length,
  }));
  const maxPipe = Math.max(1, ...pipeline.map((p) => p.n));
  const sources = breakdown(workable.map((c) => c.source));
  const maxSource = Math.max(1, ...sources.map((s) => s.n));
  const areas = breakdown(workable.flatMap((c) => (c.areas || []).length ? c.areas || [] : [null]));
  const rate = qualifiedRate(workable);

  if (d.loading) return <p className="text-[#5B6B8C]">Loading Command Centre…</p>;
  if (d.error) return <p className="text-red-700">{d.error}</p>;

  const kpis: { label: string; value: number; f: Filter }[] = [
    { label: 'Workable today', value: dueRows.length, f: 'today' },
    { label: 'Hot', value: hot.length, f: 'hot' },
    { label: 'Overdue', value: overdue.length, f: 'overdue' },
    { label: 'New today', value: newToday.length, f: 'new' },
    { label: 'Appointments', value: appointments.length, f: 'appointments' },
  ];

  const actions = (c: CrmContact, phoneOnly = false) => {
    const phone = phoneDigits((c.phones || [])[0]);
    const email = (c.emails || [])[0];
    const btn = 'inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold';
    return (
      <span className="flex shrink-0 flex-wrap gap-1.5">
        {phone && <a href={`tel:+${phone}`} aria-label={`Call ${c.name || 'lead'}`} className={`${btn} bg-[#0b0f2a] text-white`}>Call</a>}
        {phone && !phoneOnly && <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${c.name || 'lead'}`} className={`${btn} bg-[#e4f8fb] text-[#0b7f9a] border border-[#34cee8]`}>WhatsApp</a>}
        {email && !phoneOnly && <a href={`mailto:${email}`} aria-label={`Email ${c.name || 'lead'}`} className={`${btn} bg-white text-[#0b1330] border border-[#e4e7ee]`}>Email</a>}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={labelCls} style={labelStyle}>COMMAND CENTRE · STYLE 1 · {todayStr}</p>
          <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Today</h1>
          <p className="mt-1 text-sm text-[#5B6B8C]">
            {workable.length} workable leads · {hiddenCount} spam / internal / do-not-contact hidden from Today
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search leads…"
            aria-label="Search leads"
            className="h-11 flex-1 rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-4 text-sm outline-none focus:border-[#0e7490] sm:w-64" />
          <Link href="/crm/leads/new" className="inline-flex h-11 items-center rounded-full bg-[#34cee8] px-4 text-sm font-bold text-[#031020]">+ Add a lead</Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Today numbers">
        {kpis.map((k) => (
          <button key={k.label} onClick={() => { setFilter(k.f); setSmart(null); setQ(''); }}
            aria-pressed={filter === k.f && !smart}
            className={`rounded-[18px] border p-4 text-left ${filter === k.f && !smart ? 'border-[#34cee8] bg-[#e4f8fb]' : 'border-[#e4e7ee] bg-white'}`}>
            <span className="block text-[30px] font-light leading-none text-[#0b1330]">{k.value}</span>
            <span className="mt-1 block text-[12px] font-bold uppercase tracking-[0.12em] text-[#5B6B8C]">{k.label}</span>
          </button>
        ))}
      </section>

      <SyncStatusCard compact />

      <section className={cardCls} aria-label="Ask Findle CRM and AI briefing">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle index={0}>Ask Findle CRM · AI briefing</SectionTitle>
          <span className="rounded-full bg-[#e4f8fb] px-3 py-1 text-[12px] font-bold text-[#0b7f9a]">Phase 1 preview · read-only · Send Off</span>
        </div>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setAskRun(ask); }}>
          <input value={ask} onChange={(e) => setAsk(e.target.value)}
            placeholder="Who is hot in Caledon under $1.5M?"
            aria-label="Ask Findle CRM in plain English"
            className="h-11 min-w-[220px] flex-1 rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-4 text-sm outline-none focus:border-[#0e7490]" />
          <button type="submit" className="h-11 rounded-full bg-[#0b0f2a] px-5 text-sm font-bold text-white">Ask</button>
          {askRun && (
            <button type="button" onClick={() => { setAsk(''); setAskRun(''); }}
              className="h-11 rounded-full border border-[#e4e7ee] bg-white px-4 text-sm font-semibold text-[#0b1330]">Clear</button>
          )}
        </form>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {['Who is hot?', 'Stale leads', 'Not touched in 14 days', 'Pre-approved', 'Needs reply', 'No next action'].map((ex) => (
            <button key={ex} onClick={() => { setAsk(ex); setAskRun(ex); }}
              className="h-9 rounded-full border border-[#34cee8] bg-[#e4f8fb] px-3 text-[13px] font-semibold text-[#0b7f9a]">{ex}</button>
          ))}
        </div>
        {askResult && (
          <div className="mt-3" aria-live="polite">
            <p className="text-sm font-semibold text-[#0b1330]">{askResult.summary}</p>
            <ul className="mt-2 divide-y divide-[rgba(6,13,54,0.06)]">
              {askResult.contacts.slice(0, 5).map((c) => {
                const p = pursuitOf(c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span className="rounded-full bg-[#0b0f2a] px-2.5 py-1 text-[12px] font-bold text-white">Pursuit {p?.score ?? '—'}</span>
                    <div className="min-w-[160px] flex-1">
                      <button onClick={() => { setSelectedId(c.id); setDraft(''); setCopied(false); }}
                        className="block max-w-full truncate text-left font-semibold text-[#060d36] hover:text-[#0e7490]">{c.name || 'Unnamed lead'}</button>
                      <div className="truncate text-[13px] text-[#5B6B8C]">{(c.areas || []).join(', ') || 'Area unknown'} · {p?.why.join(' · ') || crmStageOf(c.stage)}</div>
                    </div>
                    {actions(c)}
                  </li>
                );
              })}
              {askResult.contacts.length === 0 && <li className="py-3 text-sm text-[#5B6B8C]">No matches in workable leads. Try a city on file, “hot”, or “stale”.</li>}
            </ul>
            {askResult.contacts.length > 5 && <p className="mt-1 text-[13px] text-[#5B6B8C]">Showing top 5 of {askResult.contacts.length} by pursuit score.</p>}
          </div>
        )}

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#5B6B8C]">Who to call today · {todayStr}</p>
              <span className="flex gap-1.5" role="group" aria-label="Who to call list size">
                {([5, 25] as const).map((n) => (
                  <button key={n} onClick={() => setWhoLimit(n)} aria-pressed={whoLimit === n}
                    className={`h-9 rounded-full px-3 text-[13px] font-bold ${whoLimit === n ? 'bg-[#0b0f2a] text-white' : 'border border-[#e4e7ee] bg-white text-[#0b1330]'}`}>
                    Top {n}
                  </button>
                ))}
              </span>
            </div>
            <ul className="mt-2 space-y-2">
              {whoToCall.slice(0, whoLimit).map((r) => (
                <li key={r.contact.id} className={`rounded-2xl border px-4 py-3 ${r.rank <= 5 ? 'border-[#34cee8] bg-[#e4f8fb]' : 'border-[#e4e7ee] bg-white'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-bold text-[#5B6B8C]">{r.rank}</span>
                    <button onClick={() => { setSelectedId(r.contact.id); setDraft(''); setCopied(false); }}
                      className="font-semibold text-[#060d36] hover:text-[#0e7490]">{r.contact.name || 'Unnamed lead'}</button>
                    <span className="rounded-full bg-[#0b0f2a] px-2.5 py-1 text-[12px] font-bold text-white">Call score {r.callScore}</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-bold text-[#0b7f9a] border border-[#34cee8]">{r.window}</span>
                    {r.phoneOnly && <span className="rounded-full bg-[#fff3ec] px-2.5 py-1 text-[12px] font-bold text-[#9a3412] border border-[#fdd5bd]">Phone only</span>}
                  </div>
                  <p className="mt-1 text-[13px] text-[#5B6B8C]">{r.reasons.join(' · ')}</p>
                  <p className="mt-1 text-[13px] font-semibold text-[#0b1330]">Next: {r.nextAction}</p>
                  <div className="mt-2">{actions(r.contact, r.phoneOnly)}</div>
                </li>
              ))}
              {whoToCall.length === 0 && <li className="text-sm text-[#5B6B8C]">No callable leads to rank yet.</li>}
            </ul>
          </div>
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#5B6B8C]">
              Stale alerts · {staleRows.length} past SLA
            </p>
            <ul className="mt-2 space-y-2">
              {staleRows.slice(0, 5).map((r) => (
                <li key={r.contact.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#fdd5bd] bg-[#fff3ec] px-4 py-3">
                  <div className="min-w-[150px] flex-1">
                    <button onClick={() => { setSelectedId(r.contact.id); setDraft(''); setCopied(false); }}
                      className="block max-w-full truncate text-left font-semibold text-[#060d36] hover:text-[#0e7490]">{r.contact.name || 'Unnamed lead'}</button>
                    <div className="text-[13px] text-[#9a3412]">{r.stale?.reason} · Pursuit {r.pursuit.score}</div>
                  </div>
                  {actions(r.contact)}
                </li>
              ))}
              {staleRows.length === 0 && <li className="rounded-2xl bg-[#e4f8fb] px-4 py-3 text-sm font-semibold text-[#0b7f9a]">Nothing stale — every workable lead is inside SLA.</li>}
            </ul>
            {staleRows.length > 5 && (
              <button onClick={() => { setAsk('Stale leads'); setAskRun('Stale leads'); }}
                className="mt-2 h-11 rounded-full border border-[#fdd5bd] bg-white px-4 text-sm font-semibold text-[#c2410c]">
                View stale in Ask · {staleRows.length}
              </button>
            )}
            <p className="mt-3 text-[13px] text-[#5B6B8C]">
              Spam, opt-outs, internal and do-not-contact stay hidden. Drafts stay copy-only in Lead 360 — nothing sends.
            </p>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3 [&>*]:min-w-0">
        <section className={`${cardCls} lg:col-span-2`} aria-label="Clean Today queue">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle index={0}>
              {searchResults ? `Search · ${searchResults.length}` : smart ? 'Smart list' : filter === 'appointments' ? 'Appointments today' : 'Clean Today queue'}
            </SectionTitle>
            <span className="text-[13px] text-[#5B6B8C]">Score, live activity, longest since contact</span>
          </div>

          {filter === 'appointments' && !smart && !searchResults ? (
            appointments.length === 0
              ? <p className="mt-3 text-sm text-[#5B6B8C]">No appointments today.</p>
              : <ul className="mt-3 space-y-2 text-sm">{appointments.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <Link href="/crm/tasks" className="font-semibold text-[#060d36] hover:text-[#0e7490]">{a.title || a.type || 'Appointment'}</Link>
                    <span className="text-[#5B6B8C]">{new Date(a.starts_at || a.scheduled_at || '').toLocaleTimeString('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' })}</span>
                  </li>))}</ul>
          ) : (
            <>
              <ul className="mt-3 divide-y divide-[rgba(6,13,54,0.06)]">
                {listContacts.slice(pager.from, pager.to).map((c) => {
                  const score = d.scoreOf(c);
                  const consent = consentState(d.byContact.co.get(c.id) || []);
                  const task = taskFor(c);
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                      <ScorePill score={score.score} />
                      <div className="min-w-[180px] flex-1">
                        <button onClick={() => { setSelectedId(c.id); setDraft(''); setCopied(false); }}
                          className="block max-w-full truncate text-left font-semibold text-[#060d36] hover:text-[#0e7490]">
                          {c.name || 'Unnamed lead'}
                        </button>
                        <div className="truncate text-[13px] text-[#5B6B8C]">
                          {task ? `${task.title} · due ${task.due_date} · ` : ''}
                          {(c.areas || []).join(', ') || 'Area unknown'} · {c.timeframe || 'Timeframe unknown'} · {c.source || 'Source unknown'}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px]">
                          <StagePill stage={crmStageOf(c.stage)} />
                          <span className={consent.granted ? 'font-semibold text-[#0b7f9a]' : 'font-semibold text-[#c2410c]'}>{consent.label}</span>
                          {score.lines[0] && <span className="text-[#5B6B8C]">{score.lines[0].label} ({score.lines[0].points > 0 ? '+' : ''}{score.lines[0].points})</span>}
                        </div>
                      </div>
                      {actions(c)}
                    </li>
                  );
                })}
                {listContacts.length === 0 && (
                  <li className="py-4 text-sm text-[#5B6B8C]">
                    Nothing here — clean. {filter === 'today' && 'No workable tasks due today.'}
                  </li>
                )}
              </ul>
              <Pager state={pager} total={listContacts.length} />
            </>
          )}

          <div className="mt-4 border-t border-[rgba(6,13,54,0.06)] pt-4">
            <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#5B6B8C]">Smart lists</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {([
                ['reply', 'Needs reply'], ['hot', 'Hot'], ['untouched', 'Untouched'], ['no-next', 'No next action'],
                ['new7', 'New · 7 days'], ['preapproved', 'Pre-approved'], ['noconsent', 'No consent'],
              ] as [Exclude<Smart, null>, string][]).map(([key, label]) => (
                <button key={key} aria-pressed={smart === key}
                  onClick={() => { setSmart(smart === key ? null : key); setQ(''); }}
                  className={`h-11 rounded-full px-4 text-sm font-semibold ${smart === key ? 'bg-[#0b0f2a] text-white' : 'border border-[#e4e7ee] bg-white text-[#0b1330]'}`}>
                  {label} · {smartLists[key].length}
                </button>
              ))}
              <Link href="/crm/leads" className="inline-flex h-11 items-center rounded-full border border-[#e4e7ee] bg-white px-4 text-sm font-semibold text-[#0b7f9a]">All leads →</Link>
            </div>
          </div>
        </section>

        <section className={cardCls} aria-label="Lead 360">
          <SectionTitle index={1}>Lead 360</SectionTitle>
          {!selected || !selScore || !selConsent ? (
            <p className="mt-2 text-sm text-[#5B6B8C]">Pick a lead to see score, consent and next action.</p>
          ) : (
            <div className="mt-3 space-y-3 text-sm">
              <div>
                <Link href={`/crm/leads/${selected.id}`} className="text-[19px] font-semibold text-[#060d36] hover:text-[#0e7490]">
                  {selected.name || 'Unnamed lead'}
                </Link>
                <p className="text-[#5B6B8C]">
                  {(selected.areas || []).join(', ') || 'Area unknown'} · {selected.timeframe || 'Timeframe unknown'} · {selSaved} saved home{selSaved === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ScorePill score={selScore.score} />
                <StagePill stage={crmStageOf(selected.stage)} />
                <span className={selConsent.granted ? 'font-semibold text-[#0b7f9a]' : 'font-semibold text-[#c2410c]'}>{selConsent.label}</span>
              </div>
              {selScore.lines.length > 0 && (
                <ul className="space-y-1 text-[13px] text-[#5B6B8C]">
                  {selScore.lines.map((l) => (
                    <li key={l.label} className="flex justify-between gap-3">
                      <span>{l.label}</span><span className="font-semibold">{l.points > 0 ? '+' : ''}{l.points}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="rounded-2xl bg-[#e4f8fb] px-4 py-3 font-semibold text-[#0b1330]">
                Next: {nextBestAction(selected, selScore, d.byContact.ev.get(selected.id) || [], d.byContact.ac.get(selected.id) || [], now)}
              </p>
              {actions(selected)}

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#5B6B8C]">Conversation · Phase 2</p>
                  {selNeedsReply && <span className="rounded-full bg-[#fff3ec] px-2.5 py-1 text-[11px] font-bold text-[#c2410c]">Needs reply — lead wrote last</span>}
                </div>
                {selHandoff && (
                  <p role="alert" className="mt-2 rounded-2xl border border-[#fdd5bd] bg-[#fff3ec] px-4 py-3 font-semibold text-[#9a3412]">{selHandoff}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Conversation channel filter">
                  {([['all', 'All'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['call', 'Calls'], ['note', 'Notes']] as const).map(([key, label]) => (
                    <button key={key} aria-pressed={chan === key} onClick={() => setChan(key)}
                      className={`h-9 rounded-full px-3 text-[13px] font-semibold ${chan === key ? 'bg-[#0b0f2a] text-white' : 'border border-[#e4e7ee] bg-white text-[#0b1330]'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                {selThread.length === 0
                  ? <p className="mt-2 text-[13px] text-[#5B6B8C]">No {chan === 'all' ? 'conversation' : chan} on file yet for this lead.</p>
                  : <ul className="mt-2 space-y-1.5 text-[13px]" aria-label="Unified conversation thread">
                      {selThread.map((m) => (
                        <li key={m.id} className={`rounded-2xl px-3 py-2 ${m.direction === 'in' ? 'bg-[#e4f8fb]' : m.direction === 'out' ? 'bg-[#f3f4f6]' : 'bg-white text-[#5B6B8C]'}`}>
                          <span className="font-bold capitalize">{m.channel}</span>
                          <span className="text-[#5B6B8C]"> · {m.direction === 'in' ? 'Lead' : m.direction === 'out' ? 'Findle' : 'System'} · {torontoDay(m.at)}</span>
                          <span className="block">{m.body}</span>
                        </li>
                      ))}
                    </ul>}
                {selGuard && (
                  <p className={`mt-3 rounded-2xl px-4 py-2.5 text-[13px] font-semibold ${selGuard.blocked ? 'bg-[#fef2f2] text-[#b91c1c]' : 'bg-[#f3f4f6] text-[#374151]'}`}>{selGuard.note}</p>
                )}
                {selDrafts.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selDrafts.map((dr) => (
                      <button key={dr.label} onClick={() => { setDraft(dr.text); setCopied(false); }}
                        className="h-9 rounded-full border border-[#34cee8] bg-[#e4f8fb] px-3 text-[13px] font-semibold text-[#0b7f9a]">
                        Suggested: {dr.label}
                      </button>
                    ))}
                  </div>
                )}
                <textarea value={draft} onChange={(e) => { setDraft(e.target.value); setCopied(false); }} rows={3}
                  disabled={!!selGuard?.blocked}
                  aria-label="Draft reply, copy only"
                  placeholder={selGuard?.blocked ? 'Drafting blocked for this lead.' : 'Pick a suggested draft or write your own — copy only, nothing sends.'}
                  className="mt-2 w-full rounded-3xl border border-[#e4e7ee] bg-white px-4 py-3 text-sm outline-none focus:border-[#34cee8] disabled:opacity-50" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button disabled={!draft.trim() || !!selGuard?.blocked}
                    onClick={async () => { await navigator.clipboard.writeText(draft); setCopied(true); }}
                    className="h-11 rounded-full bg-[#0b0f2a] px-4 text-sm font-semibold text-white disabled:opacity-40">
                    {copied ? 'Copied ✓' : 'Copy draft'}
                  </button>
                  <span className="text-[12px] font-semibold text-[#c2410c]">Send · Off — Sam approves each message</span>
                  <Link href="/crm/whatsapp-team" className="text-sm font-semibold text-[#0b7f9a]">Team WhatsApp →</Link>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <section className={cardCls} aria-label="Pipeline graph">
          <div className="flex items-center justify-between">
            <SectionTitle index={2}>Pipeline</SectionTitle>
            <Link href="/crm/pipeline" className="text-sm font-semibold text-[#0e7490]">Open board →</Link>
          </div>
          <div className="mt-3 space-y-2">
            {pipeline.map((p) => (
              <Link key={p.stage} href="/crm/pipeline" className="flex items-center gap-3 text-sm hover:text-[#0e7490]">
                <span className="w-28 shrink-0">{p.stage}</span>
                <span className="h-3 rounded-full" style={{ width: `${Math.max(2, (p.n / maxPipe) * 55)}%`, background: tintFor(p.stage).dot }} />
                <span className="font-semibold">{p.n}</span>
              </Link>
            ))}
          </div>
          <p className="mt-3 text-sm text-[#5B6B8C]">
            Qualified or beyond: <strong className="text-[#0b1330]">{rate.qualified} of {rate.total} ({rate.pct}%)</strong>
          </p>
        </section>

        <section className={cardCls} aria-label="Reports graph">
          <div className="flex items-center justify-between">
            <SectionTitle index={3}>Leads by source</SectionTitle>
            <Link href="/crm/reports" className="text-sm font-semibold text-[#0e7490]">Reports →</Link>
          </div>
          <div className="mt-3 space-y-2">
            {sources.map((s) => (
              <div key={s.label} className="flex items-center gap-3 text-sm">
                <span className="w-36 shrink-0 truncate" title={s.label}>{s.label}</span>
                <span className="h-3 rounded-full bg-[#34cee8]" style={{ width: `${Math.max(2, (s.n / maxSource) * 50)}%` }} />
                <span className="font-semibold">{s.n}</span>
              </div>
            ))}
            {sources.length === 0 && <p className="text-sm text-[#5B6B8C]">No source data yet.</p>}
          </div>
          <p className="mt-3 text-sm text-[#5B6B8C]">
            Top areas: {areas.map((a) => `${a.label} ${a.n}`).join(' · ') || 'none on file'}
          </p>
        </section>
      </div>

      <section className={cardCls} aria-label="Gated features">
        <SectionTitle index={4}>Off until Sam says go</SectionTitle>
        <div className="mt-3 flex flex-wrap gap-2">
          {GATED_OFF.map((g) => (
            <span key={g.label} className="rounded-full border border-[#fdd5bd] bg-[#fff3ec] px-3.5 py-2 text-[13px] font-semibold text-[#c2410c]">
              {g.label} · {g.note}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[13px] text-[#5B6B8C]">
          Phase 2 conversation-first is in Lead 360 above — one unified thread per lead, suggested drafts Sam approves, Send Off until Sam says go.
        </p>
      </section>
    </div>
  );
}
