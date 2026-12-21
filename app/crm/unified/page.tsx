'use client';
// Unified CRM (Dec 14, 2026): one inbox across every lead source,
// Customer 360 timeline, pipeline stages, tasks/reminders, routing
// dry-run, gated automation drafts, reporting. Max 5 rows + View more.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, ViewMore, useViewMore } from '../ui';
import { DuplicatesPanel } from '../WorkspaceWidgets';

type Cust = any;
async function api(method: string, body?: any) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again.');
  const res = await fetch('/api/crm/unified', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Request failed');
  return j;
}

export default function UnifiedCrmPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState(''); const [source, setSource] = useState(''); const [stage, setStage] = useState('');
  const [sel, setSel] = useState<Cust | null>(null);
  const [taskTitle, setTaskTitle] = useState(''); const [due, setDue] = useState('');
  const [draft, setDraft] = useState({ name: '', trigger: 'new_lead', template: '' });
  const [nextAction, setNextAction] = useState(''); const [taskPreview, setTaskPreview] = useState<any>(null);

  const load = useCallback(async () => { try { setData(await api('GET')); } catch (e: any) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);

  const rows: Cust[] = useMemo(() => (data?.customers || []).filter((c: Cust) =>
    (!q || `${c.name} ${c.email || ''} ${c.phone || ''}`.toLowerCase().includes(q.toLowerCase())) &&
    (!source || c.sources.includes(source)) && (!stage || c.stage === stage)), [data, q, source, stage]);
  const view = useViewMore(rows.length, `${q}|${source}|${stage}`);
  const tlView = useViewMore(sel?.timeline?.length || 0, sel?.key || '');

  if (err) return <p className="text-red-700">{err}</p>;
  if (!data) return <p className="text-[#5B6B8C]">Loading unified CRM…</p>;
  const s = data.summary;

  const act = async (body: any, ok: string) => {
    try { const r = await api('POST', body); setMsg(r.note ? `${ok} ${r.note}` : ok); await load(); }
    catch (e: any) { setMsg(e.message); }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className={labelCls} style={labelStyle}>Dedicated CRM integration · {data.role} · {data.vertical}</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Unified Inbox + Customer 360</h1>
        <p className="text-sm text-[#5B6B8C] mt-1">Every source deduped by email/phone. Routing dry-run only. Automation drafts disabled — no live sends without Sam go. Spam silent.</p>
      </div>
      {s.truncated && <p className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm">Showing newest loaded rows only — totals exceed the load cap. Filters apply to loaded rows.</p>}
      {s.orphanLeads > 0 && <p className="rounded-2xl bg-[#EEF7FA] border border-[#BFE3EE] px-4 py-3 text-sm">{s.orphanLeads} leads have no CRM contact row — they appear here in Unified, not on contact screens.</p>}
      {msg && <p className="rounded-2xl bg-[#EEF7FA] border border-[#BFE3EE] px-4 py-3 text-sm text-[#060d36]">{msg}</p>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['Customers', s.customers], ['Leads', s.leads], ['Open tasks', s.openTasks], ['Alerts', s.alerts],
          ['Saved (consent-visible)', s.savedVisible], ['Spam silent', s.spamSilent], ['Contacts', s.contacts], ['Drafts gated', data.drafts.length]
        ].map(([k, v]) => (
          <div key={String(k)} className={cardCls}><p className={labelCls} style={labelStyle}>{k}</p>
            <p className="text-[26px] font-semibold text-[#060d36]" style={headingStyle}>{v}</p></div>
        ))}
      </div>


      {data.professional && (
        <div className="grid md:grid-cols-3 gap-3">
          <div className={cardCls}><p className={labelCls} style={labelStyle}>Today queue · overdue / hot / due</p>
            <p className="text-[13px] text-[#5B6B8C] mt-1">{data.professional.gaps.noNextAction} no next action · {data.professional.gaps.unassigned} unassigned</p>
            <ul className="mt-2 space-y-1.5 text-sm">{data.professional.today.slice(0,5).map((r:any)=>(
              <li key={r.id} className="flex justify-between gap-2"><span className="truncate">{r.name||'Lead'} · {r.stage}</span>
              <b>{r.overdue?'OVERDUE':r.speedMinutes!=null?r.speedMinutes+'m':r.ageHours+'h'}</b></li>))}</ul>
            {!taskPreview ? <button className="mt-3 rounded-full bg-[#060d36] text-white px-4 py-2 text-sm font-semibold"
              onClick={async()=>{ try{ setTaskPreview(await api('POST',{action:'ensure_tasks',preview:true,cap:25})); }catch(e:any){ setMsg(e.message); } }}>Preview auto-tasks</button>
            : <div className="mt-3 text-sm"><p>{taskPreview.eligible} eligible · creates at most {taskPreview.cap} · {taskPreview.skippedOld} old New skipped</p>
              <button className="mt-2 rounded-full bg-[#060d36] text-white px-4 py-2 text-sm font-semibold"
                onClick={async()=>{ await act({action:'ensure_tasks',cap:25},'Auto-tasks created.'); setTaskPreview(null); }}>Confirm create (max {taskPreview.cap})</button></div>}</div>
          <div className={cardCls}><p className={labelCls} style={labelStyle}>Pipeline SLA · aging</p>
            <ul className="mt-2 space-y-1.5 text-sm">{Object.entries(data.professional.sla).map(([k,v]:any)=>(
              <li key={k} className="flex justify-between gap-2"><span>{k} · avg {v.avgAgeDays}d</span><b>{v.count}{v.breached?` · ${v.breached} breached`:''}</b></li>))}</ul>
            <p className="text-[13px] text-[#5B6B8C] mt-2">Lost requires a reason: {data.professional.lostReasons.join(', ')}</p></div>
          <div className={cardCls}><p className={labelCls} style={labelStyle}>Reports · conversion / response / source</p>
            <p className="mt-2 text-sm">Conversion <b>{data.professional.reports.conversionPct}%</b> · Closed {data.professional.reports.closed}/{data.professional.reports.total}</p>
            <p className="text-sm">Avg response {data.professional.reports.avgResponseMinutes ?? '—'} min · within 5m {data.professional.reports.within5MinPct ?? '—'}%</p>
            <ul className="mt-2 space-y-1.5 text-sm">{Object.entries(data.professional.reports.bySource).sort((a:any,b:any)=>b[1].leads-a[1].leads).slice(0,5).map(([k,v]:any)=>(
              <li key={k} className="flex justify-between gap-2"><span className="truncate">{k}</span><b>{v.leads} · {v.conversionPct}%</b></li>))}</ul></div>
        </div>
      )}
      <DuplicatesPanel role={data.role} />
      <div className="grid md:grid-cols-2 gap-3">
        <div className={cardCls}><p className={labelCls} style={labelStyle}>Reporting · by source</p>
          <ul className="mt-2 space-y-1.5 text-sm">{Object.entries(data.bySource).sort((a: any, b: any) => b[1] - a[1]).slice(0, 5).map(([k, v]: any) => (
            <li key={k} className="flex justify-between gap-3"><span className="truncate">{k}</span><b>{v}</b></li>))}</ul></div>
        <div className={cardCls}><p className={labelCls} style={labelStyle}>Pipeline · by stage</p>
          <ul className="mt-2 space-y-1.5 text-sm">{data.stages.map((st: string) => (
            <li key={st} className="flex justify-between gap-3"><span>{st}</span><b>{data.byStage[st] || 0}</b></li>))}</ul></div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone…" aria-label="Search customers"
          className="flex-1 min-w-[220px] rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#0e7490]" />
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Filter source" className="rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-3.5 py-2.5 text-sm max-w-full">
          <option value="">All sources</option>{Object.keys(data.bySource).map((k) => <option key={k}>{k}</option>)}
        </select>
        <select value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Filter stage" className="rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-3.5 py-2.5 text-sm">
          <option value="">All stages</option>{data.stages.map((k: string) => <option key={k}>{k}</option>)}
        </select>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className={cardCls}>
          <p className={labelCls} style={labelStyle}>Unified inbox · {rows.length} customers</p>
          <ul className="divide-y divide-[rgba(6,13,54,0.06)] mt-1">
            {rows.slice(0, view.shown).map((c) => (
              <li key={c.key} className="py-3">
                <button onClick={() => setSel(c)} className="w-full text-left">
                  <span className="flex items-center gap-2 flex-wrap"><b className="text-[#060d36]">{c.name}</b>
                    <Chip label={c.stage} />{c.owner ? <Chip label={`Owner: ${c.owner}`} /> : <Chip label="Unassigned" />}{c.nextAction ? <Chip label={`Next: ${c.nextAction}`} /> : <Chip label="No next action" />}{c.spam && <Chip label="spam silent" />}
                    {c.alerts?.length > 0 && <Chip label={`${c.alerts.length} alert`} />}</span>
                  <span className="block text-[13px] text-[#5B6B8C] truncate mt-0.5">{c.email || c.phone || ''} · {c.sources.join(' · ')}</span>
                  <span className="block text-[13px] truncate mt-0.5">{c.timeline[0]?.text || ''}</span>
                </button>
                <span className="flex gap-2 mt-2 flex-wrap">
                  {c.phone && <a className="rounded-full bg-[#060d36] text-white px-3.5 py-1.5 text-xs font-semibold" href={`tel:${c.phone}`}>Call</a>}
                  {c.phone && <a className="rounded-full border border-[rgba(6,13,54,0.2)] px-3.5 py-1.5 text-xs font-semibold" href={`https://wa.me/${String(c.phone).replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp (personal, unlogged)</a>}
                  <a className="rounded-full border border-[rgba(6,13,54,0.2)] px-3.5 py-1.5 text-xs font-semibold" href="/crm/whatsapp-team">Team WhatsApp (supervised, logged)</a>
                  {c.email && <a className="rounded-full border border-[rgba(6,13,54,0.2)] px-3.5 py-1.5 text-xs font-semibold" href={`mailto:${c.email}`}>Email</a>}
                </span>
              </li>
            ))}
          </ul>
          <ViewMore state={view} total={rows.length} noun="customers" />
        </div>

        <div className="space-y-4">
          <div className={cardCls}>
            <p className={labelCls} style={labelStyle}>Customer 360</p>
            {!sel ? <p className="text-sm text-[#5B6B8C] mt-2">Tap a customer — saved, searches, alerts, showing, evaluation and tasks in one timeline.</p> : (
              <div className="mt-2 space-y-3 text-sm">
                <div><b className="text-[#060d36] text-lg">{sel.name}</b>
                  <p className="text-[#5B6B8C]">{sel.email || ''} {sel.phone || ''} · {sel.vertical}</p>
                  <p className="mt-1 flex gap-1.5 flex-wrap">{sel.sources.map((x: string) => <Chip key={x} label={x} />)}</p>
                  <p className="mt-2 text-[13px]">Automation: {sel.automation.ok ? 'eligible (draft only)' : sel.automation.reason}</p></div>
                <div className="flex flex-wrap gap-2">
                  <select defaultValue={sel.stage} aria-label="Pipeline stage" className="rounded-full border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm"
                    onChange={(e) => { const v=e.target.value; const lostReason = v==='Lost' ? (prompt('Lost reason: '+(data.professional?.lostReasons||[]).join(', '))||'') : undefined; act({ action: 'stage', stage: v, lostReason, leadIds: sel.leadIds, contactId: sel.contactId }, 'Stage updated.'); }}>
                    {data.stages.map((k: string) => <option key={k}>{k}</option>)}
                  </select>
                  <button className="rounded-full bg-[#0A8EA3] text-white px-4 py-2 text-sm font-semibold"
                    onClick={() => act({ action: 'route_dry_run', key: sel.key, vertical: sel.vertical, leadIds: sel.leadIds }, 'Routing dry-run logged.')}>Route (dry-run)</button>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <label className="text-[13px] font-semibold">Assign to
                    <select defaultValue={sel.owner || ''} aria-label="Assign to" className="ml-2 rounded-full border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm"
                      onChange={(e) => act({ action: 'assign', owner: e.target.value, leadIds: sel.leadIds, contactId: sel.contactId }, 'Assigned.')}>
                      <option value="">Unassigned</option>
                      {(data.team || []).map((m: any) => <option key={m.id} value={m.email}>{m.email} ({m.role})</option>)}
                    </select></label>
                  <span className="text-[13px] text-[#5B6B8C]">Manual assignment by Sam. Agents see own only.</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input value={nextAction} onChange={(e) => setNextAction(e.target.value)} placeholder={sel.nextAction || 'Next action…'} aria-label="Next action"
                    className="flex-1 min-w-[180px] rounded-full border border-[rgba(6,13,54,0.15)] px-4 py-2 text-sm" />
                  <button className="rounded-full bg-[#060d36] text-white px-4 py-2 text-sm font-semibold"
                    onClick={() => { if (nextAction) { act({ action: 'next_action', nextAction, leadIds: sel.leadIds }, 'Next action saved.'); setNextAction(''); } }}>Save next action</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Reminder / task…" aria-label="Task title"
                    className="flex-1 min-w-[180px] rounded-full border border-[rgba(6,13,54,0.15)] px-4 py-2 text-sm" />
                  <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date"
                    className="rounded-full border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm" />
                  <button className="rounded-full bg-[#060d36] text-white px-4 py-2 text-sm font-semibold"
                    onClick={() => { if (taskTitle) { act({ action: 'task', title: taskTitle, dueDate: due || null, leadIds: sel.leadIds, contactId: sel.contactId }, 'Task created.'); setTaskTitle(''); } }}>Add task</button>
                </div>
                <ul className="divide-y divide-[rgba(6,13,54,0.06)]">
                  {sel.timeline.slice(0, tlView.shown).map((t: any, i: number) => (
                    <li key={i} className="py-2"><Chip label={t.kind} /> <span className="text-[#5B6B8C] text-xs">{String(t.at || '').slice(0, 10)}</span>
                      <span className="block mt-0.5">{t.text}</span></li>
                  ))}
                </ul>
                <ViewMore state={tlView} total={sel.timeline.length} noun="timeline events" />
              </div>
            )}
          </div>

          <div className={cardCls}>
            <p className={labelCls} style={labelStyle}>Automation rules · draft / gated</p>
            <div className="mt-2 space-y-2 text-sm">
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Rule name" aria-label="Rule name" className="w-full rounded-2xl border border-[rgba(6,13,54,0.15)] px-4 py-2.5" />
              <select value={draft.trigger} onChange={(e) => setDraft({ ...draft, trigger: e.target.value })} aria-label="Trigger" className="w-full rounded-2xl border border-[rgba(6,13,54,0.15)] px-4 py-2.5">
                <option value="new_lead">New lead</option><option value="showing_request">Showing request</option>
                <option value="home_evaluation">Home evaluation</option><option value="saved_home">Saved home</option><option value="no_reply_3d">No reply 3 days</option>
              </select>
              <textarea value={draft.template} onChange={(e) => setDraft({ ...draft, template: e.target.value })} placeholder="Draft message — never sends until Sam enables" aria-label="Draft template" className="w-full rounded-2xl border border-[rgba(6,13,54,0.15)] px-4 py-2.5" rows={3} />
              <button className="rounded-full bg-[#060d36] text-white px-4 py-2 text-sm font-semibold"
                onClick={() => act({ action: 'automation_draft', ...draft }, 'Automation draft saved disabled.')}>Save draft (disabled)</button>
              <ul className="divide-y divide-[rgba(6,13,54,0.06)]">
                {data.drafts.slice(0, 5).map((d: any) => <li key={d.id} className="py-2 flex justify-between gap-3"><span className="truncate">{d.name} · {d.trigger}</span><Chip label="disabled" /></li>)}
              </ul>
            </div>
          </div>

          <div className={cardCls}>
            <p className={labelCls} style={labelStyle}>Routing dry-runs</p>
            <ul className="mt-2 divide-y divide-[rgba(6,13,54,0.06)] text-sm">
              {data.dryRuns.slice(0, 5).map((r: any) => <li key={r.id} className="py-2">{r.suggested_email || 'Unassigned'} — {r.reason}</li>)}
              {!data.dryRuns.length && <li className="py-2 text-[#5B6B8C]">No dry-runs yet.</li>}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
