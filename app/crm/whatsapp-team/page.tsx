'use client';
// Team WhatsApp Inbox — REAL conversations + supervised sends (Sam's go
// Dec 15, 2026). Default view is real data from /api/crm/whatsapp-team;
// sample chats remain behind a toggle. Every send needs an explicit
// per-message confirm; server enforces STOP/spam/window/consent gates.
// Assignment manual by Sam; agents own only; Nidhi finance-only.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { cardCls } from '../useCrmData';
import { MiniPager, PageHeader, Segmented, btnCyan, pressCls, usePager } from '../ui';
import {
  aiDraft, assignConversation, composeGate, filterConversations,
  responseStats, windowOpen,
  type WaActor, type WaConversation, type WaFilter,
} from '../../../lib/team-whatsapp';
import { INTAKE_STEPS, intakeStageLabel, runIntakeSimulation, triageQueue } from '../../../lib/team-whatsapp-intake';
import { WA_QUICK_REPLIES, WA_TEMPLATES, composeOptions, fillQuickReply, fillTemplate } from '../../../lib/team-whatsapp-templates';

async function api(method: string, body?: any) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again.');
  const res = await fetch('/api/crm/whatsapp-team', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Request failed');
  return j;
}
const SAMPLE_TEAM = [
  { id: 'sam', name: 'Sam', role: 'owner' as const, label: 'Sam · owner (all)' },
  { id: 'maya', name: 'Maya', role: 'agent' as const, label: 'Maya · agent (own only)' },
  { id: 'arjun', name: 'Arjun', role: 'agent' as const, label: 'Arjun · agent (own only)' },
  { id: 'nidhi', name: 'Nidhi', role: 'broker' as const, label: 'Nidhi · finance only' },
];
let TEAM: { id: string; name: string; role: 'owner'|'agent'|'broker'; label: string }[] = SAMPLE_TEAM;
const nameOf = (id: string | null) => TEAM.find((t) => t.id === id)?.name || (id ? 'Assigned' : 'Unassigned');
const hrsAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

type Sample = WaConversation & { name: string; preview: string; firstResponseMins: number | null };
const SAMPLE: Sample[] = [
  { id: 'c1', name: 'Priya S. (sample)', waId: '+1 416-555-0101', assignedAgentId: 'maya', status: 'open', vertical: 'realty', intakeStage: 'qualify', consent: true, optedOut: false, isSpam: false, lastInboundAt: hrsAgo(1), preview: '3 bed townhome in Brampton under $900k', firstResponseMins: 4 },
  { id: 'c2', name: 'Daniel R. (sample)', waId: '+1 647-555-0102', assignedAgentId: 'sam', status: 'open', vertical: 'realty', intakeStage: 'info', consent: true, optedOut: false, isSpam: false, lastInboundAt: hrsAgo(3), preview: 'Send me the Milton options please', firstResponseMins: 2 },
  { id: 'c3', name: 'Harpreet K. (sample)', waId: '+1 905-555-0103', assignedAgentId: null, status: 'unassigned', vertical: 'realty', intakeStage: 'greeting', consent: false, optedOut: false, isSpam: false, lastInboundAt: hrsAgo(0.5), preview: 'Hi, saw a project on Findle', firstResponseMins: null },
  { id: 'c4', name: 'Sofia M. (sample)', waId: '+1 437-555-0104', assignedAgentId: 'nidhi', status: 'open', vertical: 'finance', intakeStage: 'qualify', consent: true, optedOut: false, isSpam: false, lastInboundAt: hrsAgo(2), preview: 'Mortgage pre-approval question', firstResponseMins: 6 },
  { id: 'c5', name: 'Kevin T. (sample)', waId: '+1 416-555-0105', assignedAgentId: 'arjun', status: 'open', vertical: 'realty', intakeStage: 'capture', consent: false, optedOut: false, isSpam: false, lastInboundAt: hrsAgo(30), preview: 'Interested in Vaughan condos', firstResponseMins: 18 },
  { id: 'c6', name: 'Amara O. (sample)', waId: '+1 647-555-0106', assignedAgentId: 'maya', status: 'open', vertical: 'both', intakeStage: 'consent', consent: false, optedOut: false, isSpam: false, lastInboundAt: hrsAgo(5), preview: 'Buying + financing both', firstResponseMins: 9 },
  { id: 'c7', name: 'Opted out (sample)', waId: '+1 905-555-0107', assignedAgentId: 'sam', status: 'closed', vertical: 'realty', intakeStage: 'done', consent: false, optedOut: true, isSpam: false, lastInboundAt: hrsAgo(50), preview: 'STOP', firstResponseMins: 3 },
  { id: 'c8', name: 'Spam (sample)', waId: '+1 437-555-0108', assignedAgentId: null, status: 'unassigned', vertical: 'realty', intakeStage: 'greeting', consent: false, optedOut: false, isSpam: true, lastInboundAt: hrsAgo(1), preview: 'Spam — silent, no reply', firstResponseMins: null },
];

type Msg = { from: 'client' | 'team'; body: string; previewOnly?: boolean };
const THREADS: Record<string, Msg[]> = {
  c1: [{ from: 'client', body: 'Hi, looking for a 3 bed townhome in Brampton, budget under 900k' }, { from: 'team', body: 'Thanks Priya — beds and timeline confirmed, sending matches shortly.' }],
  c3: [{ from: 'client', body: 'Hi, saw a project on Findle' }],
  c4: [{ from: 'client', body: 'Can I ask about mortgage pre-approval?' }],
  c5: [{ from: 'client', body: 'Interested in Vaughan condos' }],
  c7: [{ from: 'client', body: 'STOP' }],
};

export default function TeamWhatsAppPage() {
  const [mode, setMode] = useState<'real' | 'sample'>('real');
  const [real, setReal] = useState<any>(null);
  const [loadErr, setLoadErr] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const load = useCallback(async () => {
    try { setReal(await api('GET')); setLoadErr(''); }
    catch (e: any) { setLoadErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const [actorId, setActorId] = useState('sam');
  const actor: WaActor = useMemo(() => {
    if (mode === 'real' && real?.me) return { userId: real.me.userId, role: real.me.role };
    const t = SAMPLE_TEAM.find((x) => x.id === actorId)!;
    return { userId: t.id, role: t.role };
  }, [actorId, mode, real]);
  const [sampleConvs, setConvs] = useState<Sample[]>(SAMPLE);
  const isReal = mode === 'real';
  TEAM = isReal && real ? real.team.map((t: any) => ({ id: t.id, name: (t.email || t.role).split('@')[0], role: t.role, label: `${(t.email || '').split('@')[0]} · ${t.role}` })) : SAMPLE_TEAM;
  const convs: Sample[] = isReal ? (real?.conversations || []) : sampleConvs;
  const [filter, setFilter] = useState<WaFilter>('all');
  const [q, setQ] = useState('');
  const [section, setSection] = useState<'inbox' | 'replies' | 'templates'>('inbox');
  const [selectedId, setSelectedId] = useState('c1');
  const [threads, setThreads] = useState(THREADS);
  const [notes, setNotes] = useState<Record<string, string[]>>({ c1: ['@sam budget firm, pre-approval pending — internal only'] });
  const [noteDraft, setNoteDraft] = useState('');
  const [compose, setCompose] = useState('');
  const [template, setTemplate] = useState('');
  const [templateVars, setTemplateVars] = useState<string[]>([]);
  const [toast, setToast] = useState('');
  const selectChat = (id: string) => { setSelectedId(id); setTemplate(''); setTemplateVars([]); setCompose(''); setConfirming(false); };

  const visible = filterConversations(actor, convs, filter, q.toLowerCase())
    .filter((c) => { const s = convs.find((x) => x.id === c.id)!; return !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.waId.includes(q); }) as Sample[];
  const chatPager = usePager(visible.length, `${filter}|${q}|${mode}|${actorId}`);
  const shown = visible.slice(chatPager.from, chatPager.to);
  const selected = convs.find((c) => c.id === selectedId && visible.some((v) => v.id === c.id)) || visible[0];
  const gate = selected ? composeGate(actor, selected) : null;
  const options = selected ? composeOptions(actor, selected) : { templates: [], quickReplies: [] };
  const chosenTemplate = WA_TEMPLATES.find((t) => t.name === template);
  const filled = chosenTemplate ? fillTemplate(chosenTemplate, templateVars) : null;
  const stats = responseStats(convs);
  const [showOlder, setShowOlder] = useState(false);
  const triageAll = triageQueue(actor, convs) as Sample[];
  const recentCutoff = Date.now() - 14*86400_000;
  const triage = showOlder ? triageAll : triageAll.filter((c:any) => c.hasRow || (c.lastInboundAt && new Date(c.lastInboundAt).getTime() >= recentCutoff));
  const olderCount = triageAll.length - triage.length;
  const [simLog, setSimLog] = useState<string[]>([]);
  const runSim = () => {
    const start = { ...SAMPLE[2], lastInboundAt: new Date().toISOString() };
    const r = runIntakeSimulation(start, [
      'Hi, saw a project on Findle',
      'My name is Harpreet Kaur, yes this number is best, yes I consent to contact',
      'Looking in Brampton, budget under 900k, 3 bed townhome',
    ]);
    setSimLog(r.audit.map((a) => `${a.stageFrom} → ${a.stageTo} · ${a.action} · info ${a.infoAllowed ? 'allowed' : 'blocked'} · outbound ${a.outboundSent}`));
    flash('Dry-run simulation complete — zero outbound sends.');
  };

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3500); };
  const sendPreview = async () => {
    if (!selected || !gate?.allowed) return;
    const body = gate.mode === 'template_only' ? (filled && !filled.missing.length ? filled.text : '') : compose.trim();
    if (!body) return;
    if (!isReal) {
      setThreads((t) => ({ ...t, [selected.id]: [...(t[selected.id] || []), { from: 'team', body, previewOnly: true }] }));
      setCompose(''); setTemplate(''); setTemplateVars([]);
      flash('Preview only — nothing was sent.');
      return;
    }
    if (!confirming) { setConfirming(true); return; }
    setSending(true);
    try {
      const payload = gate.mode === 'template_only'
        ? { kind: 'template', template, variables: templateVars }
        : { kind: 'text', body };
      await api('POST', { action: 'send', waId: selected.waId, approved: true, payload });
      setCompose(''); setTemplate(''); setTemplateVars([]); setConfirming(false);
      flash('Sent on WhatsApp ✓');
      await load();
    } catch (e: any) { flash(e.message); setConfirming(false); }
    finally { setSending(false); }
  };

  return (
    <div className="space-y-4 min-w-0">
      <PageHeader label="Team WhatsApp" title="One inbox. Every chat."
        sub="Findle +1 437-432-0003 · separate logins · every send needs your confirm tap."
        action={<span className="flex flex-wrap gap-2">
          <Segmented label="WhatsApp sections" value={section} onChange={setSection} options={[
            { value: 'inbox', label: 'Inbox' }, { value: 'replies', label: 'Saved replies' },
            { value: 'templates', label: 'Templates' }]} />
          <button onClick={() => setMode('real')} aria-pressed={isReal} className={`h-11 rounded-full px-4 text-xs font-bold border ${pressCls} ${isReal ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-[#0b1330] border-[#e4e7ee]'}`}>LIVE · REAL CHATS</button>
          <button onClick={() => setMode('sample')} aria-pressed={!isReal} className={`h-11 rounded-full px-4 text-xs font-bold border ${pressCls} ${!isReal ? 'bg-[#0b0f2a] text-white border-[#0b0f2a]' : 'bg-white text-[#0b1330] border-[#e4e7ee]'}`}>SAMPLE</button>
        </span>} />
      {section === 'replies' && (
        <div className={cardCls}>
          <h2 className="flex items-center gap-2 text-[17px] font-semibold text-[#0b1330]"><span className="h-2 w-2 rounded-full bg-[#34cee8]" />Saved replies</h2>
          <p className="mt-1 text-sm text-[#5e6880]">Tap one to drop it into the open chat — you still edit and confirm before anything sends.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {WA_QUICK_REPLIES.map((qr) => (
              <button key={qr.id} onClick={() => {
                if (selected) { setCompose(fillQuickReply(qr, selected.name)); setSection('inbox'); flash('Saved reply inserted — edit, then confirm send.'); }
                else flash('Open a chat first.');
              }} className={`h-11 rounded-full border border-[#e4e7ee] bg-white px-4 text-sm font-semibold text-[#0b1330] hover:border-[#34cee8] hover:text-[#0b7f9a] ${pressCls}`}>{qr.label}</button>
            ))}
          </div>
        </div>
      )}
      {section === 'templates' && (
        <div className={cardCls}>
          <h2 className="flex items-center gap-2 text-[17px] font-semibold text-[#0b1330]"><span className="h-2 w-2 rounded-full bg-[#34cee8]" />Approved templates</h2>
          <p className="mt-1 text-sm text-[#5e6880]">For chats outside the 24-hour window. Marketing templates need recorded consent — the inbox hides them without it.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {WA_TEMPLATES.map((t) => (
              <li key={t.name}>
                <button onClick={() => { setSection('inbox'); flash('Pick a chat with a closed 24h window to use a template.'); }}
                  className={`w-full rounded-[18px] border border-[#e4e7ee] bg-white p-4 text-left hover:border-[#34cee8] ${pressCls}`}>
                  <span className="font-semibold text-[#0b1330]">{t.label}</span>
                  <span className="ml-2 rounded-full bg-[#e4f8fb] px-2 py-0.5 text-[11px] font-bold uppercase text-[#0b7f9a]">{t.category}</span>
                  <span className="mt-1 block text-sm text-[#5e6880]">{t.body}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isReal && (
        <div className={cardCls}>
          <p className="text-sm text-[#060d36]">{loadErr ? `Could not load real chats: ${loadErr}` : real ? `Signed in as ${real.me.email} (${real.me.role}) · ${real.conversations.length} real conversation(s) in your view.` : 'Loading real conversations…'}</p>
          {real && !real.sendConfigured && <p className="mt-1 text-sm font-semibold text-amber-700">Send not configured yet — WhatsApp token missing in Vercel env. Chats, assignment and notes work; sending unlocks once the token is added. Nothing can send until then.</p>}
          <p className="mt-1 text-xs text-[#5B6B8C]">Assignment is manual by Sam. Agents see own chats only. Nidhi finance-only. Spam stays silent. Every send needs your confirm tap.</p>
        </div>
      )}
      {!isReal && (<div className={cardCls}>
        <label className="text-xs font-bold uppercase tracking-wide text-[#5B6B8C]">Viewing as (role preview)</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {TEAM.map((t) => (
            <button key={t.id} onClick={() => { setActorId(t.id); }}
              className={`h-11 rounded-full px-4 text-sm font-semibold border ${actorId === t.id ? 'bg-[#060d36] text-white border-[#060d36]' : 'bg-white text-[#060d36] border-[rgba(6,13,54,0.15)]'}`}>{t.label}</button>
          ))}
        </div>
        <p className="mt-2 text-xs text-[#5B6B8C]">Assignment is manual by Sam. Agents see own chats only. Nidhi finance-only. Spam stays silent.</p>
      </div>)}

      {actor.role === 'owner' && (
        <div className={cardCls}>
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#5B6B8C]">Triage queue · unassigned, waiting for Sam ({triage.length})</h2>
          {triage.length ? <ul className="mt-2 space-y-1 text-sm">{triage.slice(0, 20).map((c) => (
            <li key={c.id} className="flex flex-wrap justify-between gap-2">
              <button onClick={() => selectChat(c.id)} className="font-semibold text-[#060d36] underline decoration-[#42e5f7]">{c.name}</button>
              <span className="text-[#5B6B8C]">intake: {intakeStageLabel(c.intakeStage)} · assign manually in the chat →</span>
            </li>))}</ul>
          : <p className="mt-2 text-sm text-[#5B6B8C]">Queue clear for the last 14 days. New unassigned chats land here for Sam only — agents never see them.</p>}
          {olderCount > 0 && <button onClick={() => setShowOlder(true)} className="mt-2 text-sm font-semibold text-[#0e7490] underline">Show {olderCount} older chats</button>}
          {real?.meta?.messagesTruncated && <p className="mt-2 text-xs text-amber-700">Showing latest {real.meta.messagesLoaded} messages across {real.meta.threads} threads — older messages are not loaded here.</p>}
          <div className="mt-3 border-t border-[rgba(6,13,54,0.07)] pt-3">
            <button onClick={runSim} className="h-11 rounded-full bg-[#e4f8fb] border border-[#34cee8] px-4 text-sm font-semibold text-[#0b1330]">▶ Run intake simulation (dry-run)</button>
            <p className="mt-1 text-xs text-[#5B6B8C]">Synthetic new lead: greeting → name/number/consent → qualify → only then listings. Nothing sends.</p>
            {simLog.length > 0 && <ul className="mt-2 space-y-1 text-xs font-mono break-words">{simLog.map((l, i) => <li key={i}>{l}</li>)}</ul>}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section className={`${cardCls} min-w-0`} aria-label="Conversations">
          <div className="flex flex-wrap gap-2">
            {(['all', 'mine', 'unassigned'] as WaFilter[]).map((f) => (
              <button key={f} onClick={() => { setFilter(f); }}
                className={`h-11 rounded-full px-4 text-sm font-semibold capitalize ${filter === f ? 'bg-[#00BFDC] text-white' : 'bg-[#EEF4F8] text-[#060d36]'}`}>{f}</button>
            ))}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number"
            className="mt-3 w-full min-w-0 h-11 rounded-full border border-[#e4e7ee] px-4 text-sm outline-none focus:border-[#34cee8]" />
          <ul className="mt-3 divide-y divide-[rgba(6,13,54,0.07)]">
            {shown.map((c) => (
              <li key={c.id}>
                <button onClick={() => selectChat(c.id)} className={`min-h-11 w-full min-w-0 rounded-[14px] px-3 py-3 text-left ${pressCls} ${selected?.id === c.id ? 'bg-[#e4f8fb] ring-1 ring-[#34cee8]' : 'hover:bg-[#f3f4f6]'}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[#060d36] truncate">{c.name}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${c.assignedAgentId ? 'bg-[#E6F9FD] text-[#0A8EA3]' : 'bg-amber-50 text-amber-700'}`}>{nameOf(c.assignedAgentId)}</span>
                  </span>
                  <span className="block text-xs text-[#5B6B8C] truncate">{c.preview}</span>
                  <span className="mt-1 flex flex-wrap gap-1 text-[11px]">
                    <span className="rounded-full bg-[#EEF4F8] px-2 py-0.5">{c.vertical}</span>
                    <span className="rounded-full bg-[#E6F9FD] px-2 py-0.5 font-semibold text-[#0A8EA3]">intake: {intakeStageLabel(c.intakeStage)}</span>
                    <span className={`rounded-full px-2 py-0.5 ${windowOpen(c) ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{windowOpen(c) ? '24h open' : '24h closed'}</span>
                    {c.optedOut && <span className="rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 font-bold">STOP</span>}
                    {c.isSpam && <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 font-bold">spam · silent</span>}
                  </span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="py-6 text-sm text-[#5B6B8C]">No chats in this view.</li>}
          </ul>
          <MiniPager state={chatPager} total={visible.length} />
          <div className="mt-4 border-t border-[rgba(6,13,54,0.07)] pt-3">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[#5B6B8C]">Response time</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {stats.map((s) => (
                <li key={s.agentId} className="flex justify-between gap-2">
                  <span>{nameOf(s.agentId)}</span>
                  <span className="text-[#5B6B8C]">{s.chats} chats · avg first reply {s.avgFirstResponseMins ?? '—'} min</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={`${cardCls} min-w-0`} aria-label="Chat thread">
          {!selected ? <p className="text-sm text-[#5B6B8C]">Select a chat.</p> : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-bold text-[#060d36] break-words">{selected.name}</h2>
                  <p className="text-xs text-[#5B6B8C]">{selected.waId} · owner {nameOf(selected.assignedAgentId)} · intake {intakeStageLabel(selected.intakeStage)}</p>
                  <ol className="mt-2 flex flex-wrap gap-1 text-[11px]" aria-label="Intake progress">
                    {INTAKE_STEPS.map((st) => (
                      <li key={st.stage} className={`rounded-full px-2 py-0.5 font-semibold ${selected.intakeStage === st.stage ? 'bg-[#00BFDC] text-white' : 'bg-[#EEF4F8] text-[#5B6B8C]'}`}>{st.label}</li>
                    ))}
                    {selected.intakeStage === 'draft_alert' && <li className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">Draft + alert Sam · no info</li>}
                  </ol>
                </div>
                <label className="text-xs font-semibold text-[#5B6B8C]">Assign (Sam only)
                  <select disabled={actor.role !== 'owner'} value={selected.assignedAgentId || ''}
                    onChange={async (e) => {
                      if (isReal) {
                        try { await api('POST', { action: 'assign', waId: selected.waId, agentId: e.target.value }); flash(`Assigned to ${nameOf(e.target.value)}.`); await load(); }
                        catch (err: any) { flash(err.message); }
                        return;
                      }
                      const next = assignConversation(actor, selected, e.target.value);
                      setConvs((all) => all.map((c) => c.id === selected.id ? { ...c, ...next } : c));
                      flash(`Assigned to ${nameOf(e.target.value)} (preview).`);
                    }}
                    className="ml-2 h-11 rounded-full border border-[#e4e7ee] bg-white px-3 text-sm font-semibold text-[#0b1330] disabled:opacity-50">
                    <option value="" disabled>Unassigned</option>
                    {TEAM.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
              </div>

              <div className="mt-4 space-y-2">
                {((isReal ? (selected as any).messages : threads[selected.id]) || [{ from: 'client' as const, body: selected.preview }]).map((m: any, i: number) => (
                  <div key={i} className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm break-words ${m.from === 'team' ? 'ml-auto bg-[#060d36] text-white' : 'bg-[#EEF4F8] text-[#101828]'}`}>
                    {m.body}
                    {m.previewOnly && <span className="mt-1 block text-[10px] font-bold tracking-wide text-[#42e5f7]">PREVIEW ONLY — NOT SENT</span>}
                  </div>
                ))}
              </div>

              <div className="mt-4 rounded-2xl bg-amber-50 border border-amber-100 p-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800">Internal notes · client never sees these</h3>
                <ul className="mt-2 space-y-1 text-sm break-words">
                  {((isReal ? (selected as any).notes : notes[selected.id]) || []).map((n: string, i: number) => <li key={i}>📝 {n}</li>)}
                  {!(((isReal ? (selected as any).notes : notes[selected.id]) || []).length) && <li className="text-[#5B6B8C]">No notes yet. Use @name to mention a teammate.</li>}
                </ul>
                <div className="mt-2 flex gap-2">
                  <input value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} placeholder="@maya note for the team…"
                    className="min-w-0 flex-1 h-11 rounded-full border border-amber-200 bg-white px-4 text-sm outline-none focus:border-[#34cee8]" />
                  <button disabled={!noteDraft.trim()} onClick={async () => {
                    if (isReal) {
                      try { await api('POST', { action: 'note', waId: selected.waId, body: noteDraft.trim() }); setNoteDraft(''); flash('Internal note added.'); await load(); }
                      catch (err: any) { flash(err.message); }
                      return;
                    }
                    setNotes((n) => ({ ...n, [selected.id]: [...(n[selected.id] || []), noteDraft.trim()] }));
                    setNoteDraft(''); flash('Internal note added (preview).');
                  }} className={`h-11 shrink-0 rounded-full bg-[#0b0f2a] px-4 text-sm font-semibold text-white disabled:opacity-40 ${pressCls}`}>Add note</button>
                </div>
              </div>

              <div className="mt-4">
                {gate && gate.allowed === false ? (
                  <p className="rounded-xl bg-rose-50 border border-rose-100 px-3 py-2 text-sm font-semibold text-rose-800">
                    {gate.reason === 'opted_out' ? 'STOP / opted out — compose blocked. Never message again.'
                      : gate.reason === 'spam' ? 'Spam — silent. No reply, no alert.'
                      : 'No access to this chat.'}
                  </p>
                ) : gate && gate.allowed && gate.mode === 'template_only' ? (
                  <div className="rounded-xl bg-[#F0FBFE] border border-[#BDEFF8] p-3">
                    <p className="text-sm font-semibold text-[#060d36]">24-hour window closed — approved template only.</p>
                    <p className="text-xs text-[#5B6B8C]">All 5 templates are Meta-approved. Marketing templates need recorded consent.</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {options.templates.map((t) => (
                        <button key={t.name} onClick={() => {
                          setTemplate(t.name);
                          setTemplateVars(t.variables.map((_, i) => i === 0 ? selected.name.split(' ')[0] : ''));
                        }} className={`h-11 rounded-full px-4 text-sm font-semibold border ${template === t.name ? 'bg-[#060d36] text-white border-[#060d36]' : 'bg-white text-[#060d36] border-[rgba(6,13,54,0.15)]'}`}>
                          {t.label} · {t.category}
                        </button>
                      ))}
                    </div>
                    {!selected.consent && <p className="mt-2 text-xs font-semibold text-amber-700">No consent on file — marketing templates (price update, reactivation) stay hidden.</p>}
                    {chosenTemplate && filled && (
                      <div className="mt-3 space-y-2">
                        {chosenTemplate.variables.map((v, i) => (
                          <label key={v} className="block text-xs font-semibold text-[#5B6B8C]">{`{{${i + 1}}}`} {v}
                            <input value={templateVars[i] || ''} placeholder={v}
                              onChange={(e) => setTemplateVars((all) => chosenTemplate.variables.map((_, j) => j === i ? e.target.value : all[j] || ''))}
                              className="mt-1 w-full min-w-0 rounded-xl border border-[rgba(6,13,54,0.15)] bg-white px-3 py-2 text-sm text-[#060d36]" />
                          </label>
                        ))}
                        <p className="rounded-xl bg-white border border-[#BDEFF8] px-3 py-2 text-sm break-words">{filled.text}</p>
                        {filled.missing.length > 0 && <p className="text-xs font-semibold text-rose-700">Fill {filled.missing.join(', ')} before send.</p>}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-emerald-700">24-hour window open — free text allowed, human approves before send.</p>
                    <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Quick replies">
                      {options.quickReplies.map((q) => (
                        <button key={q.id} onClick={() => { setCompose(fillQuickReply(q, selected.name)); flash('Quick reply inserted — edit, then send.'); }}
                          className={`min-h-11 rounded-full bg-[#eef4f8] px-3.5 text-xs font-semibold text-[#0b1330] hover:bg-[#e4f8fb] ${pressCls}`}>{q.label}</button>
                      ))}
                    </div>
                    <textarea value={compose} onChange={(e) => setCompose(e.target.value)} rows={3}
                      placeholder={isReal ? "Type a reply… you confirm before it sends" : "Type a reply… (preview — will not send)"}
                      className="mt-2 w-full min-w-0 h-11 rounded-full border border-[#e4e7ee] px-4 text-sm outline-none focus:border-[#34cee8]" />
                  </>
                )}
                {gate?.allowed && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {gate.mode === 'free_text' && (
                      <button onClick={() => { setCompose(aiDraft(selected, selected.name)); flash('AI draft filled — review, edit, then send.'); }}
                        className="h-11 rounded-full bg-[#e4f8fb] border border-[#34cee8] px-4 text-sm font-semibold text-[#0b1330]">✦ AI draft</button>
                    )}
                    <button onClick={sendPreview}
                      disabled={gate.mode === 'template_only' ? !filled || filled.missing.length > 0 : !compose.trim()}
                      className={confirming && isReal ? `h-11 rounded-full bg-emerald-600 px-5 text-sm font-bold text-white disabled:opacity-40 ${pressCls}` : btnCyan + ' disabled:opacity-40'}>{!isReal ? 'Send (preview)' : sending ? 'Sending…' : confirming ? 'Confirm — send on WhatsApp' : 'Review & send'}</button>
                    {confirming && isReal && <button onClick={() => setConfirming(false)} className={`h-11 rounded-full bg-[#eef4f8] px-4 text-sm font-semibold text-[#0b1330] ${pressCls}`}>Cancel</button>}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
      {toast && <div role="status" className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] rounded-full bg-[#060d36] px-4 py-2 text-sm font-semibold text-white shadow-lg">{toast}</div>}
    </div>
  );
}
