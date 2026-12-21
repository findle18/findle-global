'use client';
// Dialer (Phase 4): session queue ranked score → live-on-site → longest
// since contact (DNC/test/no-phone/withdrawn excluded). One-tap tel: call
// on the agent's own phone + timer/disposition/notes/next-action logging.
// Recording/transcripts/AI call notes are gated — Twilio setup is last
// (Sam, Dec 3 2026). Talking points/objection prompts are rule-based and
// labelled; AI summary runs only on the agent's manual notes via the
// existing provider.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { useCrmData, cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, SectionTitle, ViewMore, tint, useViewMore } from '../ui';
import { crmStageOf, nextBestAction } from '../../../lib/crm-phase2';
import {
  CALL_DISPOSITIONS, DISPOSITION_LABELS, OBJECTION_PROMPTS, RECORDING_GATE_COPY,
  buildDialerQueue, talkingPoints, type CallDisposition,
} from '../../../lib/crm-phase4';

async function phase4(body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again.');
  const res = await fetch('/api/crm/phase4', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Request failed.');
  return j;
}

export default function DialerPage() {
  const d = useCrmData();
  const queue = useMemo(() => buildDialerQueue({
    contacts: d.contacts, scoreOf: d.scoreOf,
    eventsByContact: d.byContact.ev, activitiesByContact: d.byContact.ac,
    consentsByContact: d.byContact.co,
  }), [d.contacts, d.scoreOf, d.byContact]);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(0);
  const [disposition, setDisposition] = useState<CallDisposition | null>(null);
  const [notes, setNotes] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [timing, setTiming] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (timing) timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [timing]);

  const entry = queue[index] || null;
  const c = entry?.contact || null;
  const events = useMemo(() => (c ? d.byContact.ev.get(c.id) || [] : []), [d.byContact, c]);
  const activities = useMemo(() => (c ? d.byContact.ac.get(c.id) || [] : []), [d.byContact, c]);
  const matching = useMemo(() => {
    if (!c) return [];
    const areas = (c.areas || []).map((a) => a.toLowerCase());
    const max = c.budget_max_cents ? c.budget_max_cents / 100 : null;
    return d.projects.filter((p) => {
      const price = Number(String(p.price_text || '').replace(/[^0-9.]/g, ''));
      const areaOk = !areas.length || areas.some((a) => (p.city || '').toLowerCase().includes(a));
      const priceOk = !max || (price > 0 && price <= max);
      return areaOk && priceOk;
    }).slice(0, 3);
  }, [c, d.projects]);
  const points = useMemo(() => (c ? talkingPoints({
    contact: c, events, activities,
    matchingProjectTitles: matching.map((p) => p.title || p.slug || 'Project'),
    projectInterest: c.lead_id ? d.leadLiteById.get(c.lead_id)?.target_property : null,
  }) : []), [c, events, activities, matching, d.leadLiteById]);

  const pointsView = useViewMore(points.length, c?.id);
  const objectionsView = useViewMore(OBJECTION_PROMPTS.length);
  const queueView = useViewMore(Math.max(0, queue.length - index), index);
  function resetCard() {
    setDisposition(null); setNotes(''); setNextAction(''); setTaskDue('');
    setAiSummary(null); setSeconds(0); setTiming(false);
  }
  function advance() { resetCard(); setIndex((i) => i + 1); }

  async function logAndNext() {
    if (!c || !disposition) { setMsg('Pick a disposition first.'); return; }
    try {
      const j = await phase4({
        action: 'log_call', contact_id: c.id, disposition, notes,
        duration_seconds: seconds, next_action: nextAction, task_due_date: taskDue,
      });
      setMsg(`Logged ${DISPOSITION_LABELS[disposition]}${j.task_id ? ' + next-action task created' : ''}. Last contact updated.`);
      setDone((n) => n + 1);
      d.reload();
      advance();
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not log.'); }
  }

  async function summarize() {
    if (!c || !notes.trim()) { setMsg('Write manual notes first — the AI summary only uses your notes.'); return; }
    try {
      const j = await phase4({ action: 'ai_note_summary', contact_id: c.id, notes });
      setAiSummary(`${j.summary}\n(AI summary of your manual notes · ${j.provider})`);
    } catch (err) { setMsg(err instanceof Error ? err.message : 'AI summary unavailable.'); }
  }

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const actionCls = 'rounded-full bg-[#060d36] text-white px-4 py-2.5 text-sm font-semibold text-center';
  const ghostCls = 'rounded-full border border-[rgba(6,13,54,0.2)] bg-white text-[#060d36] px-4 py-2.5 text-sm font-semibold text-center';

  return (
    <div className="space-y-5">
      <div>
        <p className={labelCls} style={labelStyle}>Phase 4 · Calling · Twilio setup last</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Dialer</h1>
        <p className="mt-1 text-sm text-[#5B6B8C]">
          Session queue ranked by score, live-on-site, then longest since contact. Do-not-contact, test,
          withdrawn-consent and no-phone leads are excluded. Calls go out on your own phone (one-tap);
          this screen logs the outcome. Session progress: {done} logged · {Math.max(0, queue.length - index)} in queue.
        </p>
      </div>
      {msg && <p className="text-sm text-[#0e7490]" role="status">{msg}</p>}

      <section className={cardCls} aria-label="Recording gate">
        <p className={labelCls} style={labelStyle}>Recording · transcripts · AI call notes</p>
        <p className="mt-2 text-sm text-[#5B6B8C]">{RECORDING_GATE_COPY}</p>
      </section>

      {d.loading ? <p className="text-sm text-[#5B6B8C]">Loading queue…</p>
        : !entry || !c
          ? <section className={cardCls}><p className="text-sm text-[#5B6B8C]">Queue empty — every callable lead has been worked or excluded. {done > 0 ? `${done} call(s) logged this session.` : ''}</p>
              {queue.length > 0 && <button className={ghostCls + ' mt-3'} onClick={() => { resetCard(); setIndex(0); }}>Restart queue from the top</button>}
            </section>
          : (
            <div className="grid lg:grid-cols-3 gap-5 items-start [&>*]:min-w-0">
              <div className="space-y-5 lg:col-span-2">
                <section className={cardCls} aria-label="Lead card">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-[24px] font-semibold text-[#060d36]" style={headingStyle}>{c.name || 'Unnamed lead'}</h2>
                    <Chip label={`${entry.score.score} · ${entry.score.band}`} tintKey={entry.score.band} />
                    {entry.liveNow && <Chip label="Live now" index={1} />}
                    <Chip label={crmStageOf(c.stage)} />
                  </div>
                  <p className="mt-1 text-sm text-[#5B6B8C]">
                    {(c.phones || [])[0]} · {(c.emails || [])[0] || 'no email'} · {c.vertical} · {c.source || 'source unknown'}
                    {entry.lastContact ? ` · last contact ${new Date(entry.lastContact).toLocaleDateString('en-CA')}` : ' · never contacted'}
                  </p>
                  <p className="mt-2 text-sm"><span className="font-semibold">Next best action:</span> {nextBestAction(c, entry.score, events, activities)}</p>
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <a className={actionCls} href={`tel:+${entry.phone}`} onClick={() => setTiming(true)}>Call</a>
                    <a className={ghostCls} href={`sms:+${entry.phone}`}>Text</a>
                    <a className={ghostCls} href={`https://wa.me/${entry.phone}`} target="_blank" rel="noreferrer">WhatsApp</a>
                    {(c.emails || [])[0]
                      ? <a className={ghostCls} href={`mailto:${(c.emails || [])[0]}`}>Email</a>
                      : <span className={ghostCls + ' opacity-50'}>No email</span>}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <span className="text-[20px] font-semibold tabular-nums" aria-label="Call timer">{mmss}</span>
                    <button className={ghostCls} onClick={() => setTiming((t) => !t)}>{timing ? 'Pause timer' : 'Start timer'}</button>
                    <Link className="text-sm font-semibold text-[#0e7490]" href={`/crm/leads/${c.id}`}>Open lead profile</Link>
                    <button className={ghostCls} onClick={advance}>Skip / next</button>
                  </div>
                </section>

                <section className={cardCls} aria-label="Log outcome">
                  <SectionTitle index={1}>Log outcome</SectionTitle>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {CALL_DISPOSITIONS.map((disp, i) => (
                      <button key={disp} onClick={() => setDisposition(disp)}
                        style={{ background: tint(i).bg, color: tint(i).text, border: `1px solid ${disposition === disp ? tint(i).dot : tint(i).border}` }}
                        className="rounded-full px-3.5 py-2 text-[13px] font-semibold">
                        {DISPOSITION_LABELS[disp]}
                      </button>
                    ))}
                  </div>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4}
                    aria-label="Manual call notes" placeholder="Manual call notes — what they said, what you agreed. Nothing is recorded."
                    className="mt-3 w-full rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm outline-none focus:border-[#0e7490]" />
                  <div className="mt-3 grid sm:grid-cols-2 gap-2">
                    <input value={nextAction} onChange={(e) => setNextAction(e.target.value)}
                      aria-label="Next action" placeholder="Next action (creates a task)"
                      className="rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2.5 text-sm outline-none focus:border-[#0e7490]" />
                    <input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)}
                      aria-label="Task due date"
                      className="rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2.5 text-sm outline-none focus:border-[#0e7490]" />
                  </div>
                  {aiSummary && <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-[#F7FAFC] px-4 py-3 text-sm">{aiSummary}</p>}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button className={actionCls} onClick={logAndNext}>Log + next lead</button>
                    <button className={ghostCls} onClick={summarize}>AI summary of my notes</button>
                  </div>
                </section>
              </div>

              <div className="space-y-5">
                <section className={cardCls} aria-label="Talking points">
                  <p className={labelCls} style={labelStyle}>Talking points · rule-based</p>
                  <ul className="mt-3 space-y-3 text-sm">
                    {points.slice(0, pointsView.shown).map((p) => (
                      <li key={p.label}><span className="font-semibold">{p.label}:</span> {p.text}</li>
                    ))}
                  </ul>
                  <ViewMore state={pointsView} total={points.length} noun="talking points" />
                  {matching.length > 0 && (
                    <p className="mt-3 text-sm">Matching: {matching.map((mp, mi) => (
                      <span key={mp.id}>{mi > 0 ? ' · ' : ''}{mp.slug
                        ? <Link href={`/projects/${mp.slug}`} className="font-semibold text-[#0e7490]">{mp.title || mp.slug}</Link>
                        : <span className="font-semibold">{mp.title || 'Project'}</span>}</span>
                    ))}</p>
                  )}
                  <p className="mt-3 text-[12px] text-[#5B6B8C]">Rule-based prompts from this lead’s real profile and site activity. No prices or deposits are stated — confirm with the builder before quoting.</p>
                </section>
                <section className={cardCls} aria-label="Objection prompts">
                  <p className={labelCls} style={labelStyle}>Objection prompts · rule-based</p>
                  <ul className="mt-3 space-y-3 text-sm">
                    {OBJECTION_PROMPTS.slice(0, objectionsView.shown).map((p) => (
                      <li key={p.label}><span className="font-semibold">{p.label}</span> — {p.text}</li>
                    ))}
                  </ul>
                  <ViewMore state={objectionsView} total={OBJECTION_PROMPTS.length} noun="prompts" />
                </section>
                <section className={cardCls} aria-label="Queue">
                  <p className={labelCls} style={labelStyle}>Up next</p>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {queue.slice(index, index + queueView.shown).map((q, i) => (
                      <li key={q.contact.id}>
                        <button type="button" onClick={() => { resetCard(); setIndex(index + i); }}
                          aria-current={i === 0 ? 'true' : undefined}
                          className="flex w-full justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[#EEF4F8]">
                          <span className={i === 0 ? 'font-semibold' : ''}>{q.contact.name || 'Lead'}{q.liveNow ? ' · live' : ''}</span>
                          <span className="text-[#5B6B8C]">{q.score.score}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <ViewMore state={queueView} total={Math.max(0, queue.length - index)} noun="in queue" />
                </section>
              </div>
            </div>
          )}
    </div>
  );
}
