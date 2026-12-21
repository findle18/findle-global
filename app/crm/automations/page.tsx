'use client';
// Automations (Phase 3 — Speed to lead). Routing rules, automation
// switches (default OFF), daily-brief preview, runs + notifications log.
// DRY-RUN LOCKED: nothing here sends to a real lead; every would-send is
// logged and labelled dry-run. SMS shows SMS-BLOCKED until Twilio env is
// added by Sam in Vercel.
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useCrmData, cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, SectionTitle, ViewMore, useViewMore } from '../ui';
import {
  AUTOMATION_DEFS, buildDailyBrief, evaluateRouting, PHASE3_MARKER,
  type RoutingRule,
} from '../../../lib/crm-phase3';

type AutomationRow = { id: string; name: string; trigger: string; enabled: boolean };
type RunRow = { id: string; contact_id: string | null; status: string; detail: Record<string, unknown>; created_at: string };
type NotifRow = { id: string; kind: string; channel: string; dedupe_key: string; sent_at: string | null; created_at: string };

const inputCls = 'w-full rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm outline-none focus:border-[#0e7490] bg-white';

export default function AutomationsPage() {
  const d = useCrmData();
  const [rules, setRules] = useState<RoutingRule[]>([]);
  const [automations, setAutomations] = useState<AutomationRow[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [notifs, setNotifs] = useState<NotifRow[]>([]);
  const [sms, setSms] = useState<string>('Checking SMS status…');
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', vertical: 'realty', area: '', source: '', project: '', budgetMin: '', budgetMax: '', timeout: '300' });
  const [assignees, setAssignees] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [r, a, ru, n] = await Promise.all([
      supabase.from('crm_routing_rules').select('*').order('created_at'),
      supabase.from('crm_automations').select('*').order('created_at'),
      supabase.from('crm_automation_runs').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('crm_notifications').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    setRules((r.data || []) as RoutingRule[]);
    setAutomations((a.data || []) as AutomationRow[]);
    setRuns((ru.data || []) as RunRow[]);
    setNotifs((n.data || []) as NotifRow[]);
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      const res = await fetch('/api/crm/automations', { headers: { Authorization: `Bearer ${session.access_token}` } });
      const j = await res.json().catch(() => null);
      setSms(j?.sms?.detail || 'SMS status unavailable.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function toggleAutomation(def: (typeof AUTOMATION_DEFS)[number]) {
    const existing = automations.find((a) => a.trigger === def.trigger);
    const { error } = existing
      ? await supabase.from('crm_automations').update({ enabled: !existing.enabled }).eq('id', existing.id)
      : await supabase.from('crm_automations').insert({
          team_id: d.contacts[0]?.team_id ?? null, name: def.name, trigger: def.trigger,
          conditions: { dry_run_locked: true }, steps: [], enabled: true,
        });
    if (error) { setMsg(`Could not save switch: ${error.message}`); return; }
    setMsg('Saved. Automations stay dry-run locked — switching on records would-sends only and never sends live.');
    load();
  }

  async function addRule() {
    if (!form.name.trim() || assignees.length === 0) { setMsg('Rule needs a name and at least one assignee.'); return; }
    const conditions: Record<string, unknown> = { vertical: form.vertical };
    if (form.area) conditions.area = form.area;
    if (form.source) conditions.source = form.source;
    if (form.project) conditions.project = form.project;
    if (form.budgetMin) conditions.budget_min_cents = Math.round(Number(form.budgetMin) * 100);
    if (form.budgetMax) conditions.budget_max_cents = Math.round(Number(form.budgetMax) * 100);
    const { error } = await supabase.from('crm_routing_rules').insert({
      team_id: d.contacts[0]?.team_id ?? null, name: form.name.trim(), conditions,
      assignees, round_robin_pointer: 0,
      response_timeout_seconds: Number(form.timeout) || 300, enabled: false,
    });
    setMsg(error ? `Could not save rule: ${error.message}` : 'Routing rule saved (disabled until you enable it).');
    load();
  }

  async function toggleRule(rule: RoutingRule) {
    const { error } = await supabase.from('crm_routing_rules').update({ enabled: !rule.enabled }).eq('id', rule.id);
    setMsg(error ? `Could not ${rule.enabled ? 'disable' : 'enable'} rule: ${error.message}`
      : `Rule ${rule.enabled ? 'disabled' : 'enabled'} (dry-run routing — nothing is sent).`);
    load();
  }

  const brief = buildDailyBrief({
    nowMs: Date.now(), contacts: d.realContacts,
    scores: new Map(d.realContacts.map((c) => [c.id, d.scoreOf(c).score])),
    tasks: d.tasks, activities: d.activities,
  });
  const rulesView = useViewMore(rules.length);
  const runsView = useViewMore(runs.length);
  const notifsView = useViewMore(notifs.length);
  const briefView = useViewMore(brief.lines.length);
  const sample = d.realContacts[0];
  const dryDecision = sample ? evaluateRouting(sample, rules, d.members) : null;

  return (
    <div className="space-y-5" data-marker={PHASE3_MARKER}>
      <div>
        <p className={labelCls} style={labelStyle}>Phase 3 · Speed to lead · dry-run</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Automations</h1>
        <p className="mt-1 text-sm text-[#5B6B8C]">Dry-run locked. Every would-send is logged as dry-run — nothing is sent to a real lead.</p>
      </div>
      {msg && <p className="text-sm text-[#0e7490]" role="status">{msg}</p>}

      <section className={cardCls} aria-label="SMS status">
        <SectionTitle index={3}>SMS</SectionTitle>
        <p className="mt-1 text-sm text-[#5B6B8C]">{sms}</p>
      </section>

      <section className={cardCls} aria-label="Automation switches">
        <SectionTitle index={0}>Automation switches</SectionTitle>
        <ul className="mt-3 space-y-3">
          {AUTOMATION_DEFS.map((def, i) => {
            const row = automations.find((a) => a.trigger === def.trigger);
            const on = Boolean(row?.enabled);
            return (
              <li key={def.key} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2"><Chip label={on ? 'On · dry-run' : 'Off'} index={i} />{def.name}</span>
                <button onClick={() => toggleAutomation(def)}
                  className={`rounded-full px-4 py-2 text-sm font-semibold ${on ? 'bg-[#060d36] text-white' : 'border border-[rgba(6,13,54,0.2)] bg-white'}`}>
                  {on ? 'Switch off' : 'Switch on (dry-run)'}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={cardCls} aria-label="Routing rules">
        <SectionTitle index={1}>Lead routing</SectionTitle>
        <p className="mt-1 text-[13px] text-[#5B6B8C]">Finance leads route to broker/owner only; realty to agents/owner. Round-robin over assignees; no match falls back to the owner.</p>
        {rules.length === 0
          ? <p className="mt-2 text-sm text-[#5B6B8C]">No routing rules yet — new leads fall back to the owner.</p>
          : <ul className="mt-3 space-y-2 text-sm">{rules.slice(0, rulesView.shown).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{r.name} · {(r.conditions?.vertical || 'any')} · pointer {r.round_robin_pointer ?? 0} · timeout {r.response_timeout_seconds ?? 300}s</span>
                <button onClick={() => toggleRule(r)} className="rounded-full border border-[rgba(6,13,54,0.2)] bg-white px-3 py-1.5 text-[13px] font-semibold">
                  {r.enabled ? 'Disable' : 'Enable'}
                </button>
              </li>))}</ul>}
        <ViewMore state={rulesView} total={rules.length} noun="rules" />
        {dryDecision && <p className="mt-3 text-[13px] text-[#5B6B8C]">Dry-run evaluation on the newest lead: {dryDecision.reason} → {dryDecision.assigneeEmail || 'unassigned'}.</p>}
        <div className="mt-4 grid sm:grid-cols-2 gap-3">
          <input className={inputCls} placeholder="Rule name" aria-label="Rule name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className={inputCls} aria-label="Vertical" value={form.vertical} onChange={(e) => setForm({ ...form, vertical: e.target.value })}>
            <option value="realty">Realty</option><option value="finance">Finance</option><option value="both">Both</option>
          </select>
          <input className={inputCls} placeholder="Area (optional)" aria-label="Area" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
          <input className={inputCls} placeholder="Source contains (optional)" aria-label="Source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
          <input className={inputCls} placeholder="Project contains (optional)" aria-label="Project" value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })} />
          <input className={inputCls} placeholder="Response timeout seconds" aria-label="Response timeout seconds" type="number" value={form.timeout} onChange={(e) => setForm({ ...form, timeout: e.target.value })} />
          <input className={inputCls} placeholder="Budget min $" aria-label="Budget min" type="number" value={form.budgetMin} onChange={(e) => setForm({ ...form, budgetMin: e.target.value })} />
          <input className={inputCls} placeholder="Budget max $" aria-label="Budget max" type="number" value={form.budgetMax} onChange={(e) => setForm({ ...form, budgetMax: e.target.value })} />
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          {d.members.map((m) => (
            <label key={m.user_id} className="flex items-center gap-1.5">
              <input type="checkbox" checked={assignees.includes(m.user_id)}
                onChange={(e) => setAssignees(e.target.checked ? [...assignees, m.user_id] : assignees.filter((x) => x !== m.user_id))} />
              {m.email || m.role} ({m.role})
            </label>
          ))}
        </div>
        <button onClick={addRule} className="mt-4 rounded-full bg-[#060d36] text-white px-5 py-2.5 text-sm font-semibold">Add routing rule</button>
      </section>

      <section className={cardCls} aria-label="Daily brief preview">
        <SectionTitle index={2}>Daily brief preview</SectionTitle>
        <p className="mt-1 text-[13px] text-[#5B6B8C]">Config: weekdays 7:30 a.m. No cron or send is enabled — preview only.</p>
        <pre className="mt-3 whitespace-pre-wrap text-sm text-[#101828]">{brief.lines.slice(0, briefView.shown).join('\n')}</pre>
        <ViewMore state={briefView} total={brief.lines.length} noun="brief lines" />
      </section>

      <section className={cardCls} aria-label="Automation runs log">
        <SectionTitle index={4}>Automation runs</SectionTitle>
        {runs.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No runs logged yet.</p>
          : <ul className="mt-3 space-y-2 text-[13px]">{runs.slice(0, runsView.shown).map((r) => (
              <li key={r.id} className="break-words">
                <strong>{String(r.detail?.trigger || 'run')}</strong> · {r.status} · dry-run · {new Date(r.created_at).toLocaleString()}
                {r.detail?.dedupe_key ? <span className="block text-[#5B6B8C]">dedupe: {String(r.detail.dedupe_key)}</span> : null}
              </li>))}</ul>}
        <ViewMore state={runsView} total={runs.length} noun="runs" />
      </section>

      <section className={cardCls} aria-label="Notifications log">
        <SectionTitle index={5}>Notifications (would-sends)</SectionTitle>
        {notifs.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No notifications logged yet.</p>
          : <ul className="mt-3 space-y-2 text-[13px]">{notifs.slice(0, notifsView.shown).map((n) => (
              <li key={n.id} className="break-words">
                <strong>{n.kind}</strong> · {n.channel} · {n.sent_at ? 'sent' : 'dry-run (not sent)'} · {new Date(n.created_at).toLocaleString()}
                <span className="block text-[#5B6B8C]">dedupe: {n.dedupe_key}</span>
              </li>))}</ul>}
        <ViewMore state={notifsView} total={notifs.length} noun="notifications" />
      </section>
    </div>
  );
}
