'use client';
// Journeys: triggers, waits, conditions, email/WhatsApp/SMS/task steps,
// exit rules, dry-run simulator + run log, kill switch, approval inbox.
// SMS/WhatsApp steps are visibly gated and never send.
import React, { useState } from 'react';
import { useCrmData, cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, Gated } from '../shared';
import { JOURNEY_TRIGGERS, simulateJourney, hasMarketingConsent, isSuppressed, type JourneyStep } from '../../../../lib/crm-marketing';

const PRESETS: { name: string; trigger: string; steps: JourneyStep[] }[] = [
  { name: 'New lead welcome', trigger: 'new_lead', steps: [
    { kind: 'email', label: 'Welcome + matched projects' }, { kind: 'wait', label: 'Wait', waitDays: 2 },
    { kind: 'condition', label: 'Opened / replied?', condition: 'engaged = true' },
    { kind: 'task', label: 'Agent call task' }, { kind: 'whatsapp', label: 'WhatsApp check-in draft' }] },
  { name: 'Price / launch alert', trigger: 'price_alert', steps: [
    { kind: 'email', label: 'Price or incentive update' }, { kind: 'wait', label: 'Wait', waitDays: 3 },
    { kind: 'sms', label: 'SMS nudge' }, { kind: 'task', label: 'Follow-up task if clicked' }] },
  { name: 'Finance readiness nurture', trigger: 'finance_readiness', steps: [
    { kind: 'email', label: 'Readiness results + next step' }, { kind: 'wait', label: 'Wait', waitDays: 5 },
    { kind: 'email', label: 'Mortgage check-in (Nidhi)' }, { kind: 'task', label: 'Intro task (consent required)' }] },
  { name: 'Renewal / review', trigger: 'renewal_review', steps: [
    { kind: 'email', label: 'Renewal window heads-up' }, { kind: 'wait', label: 'Wait', waitDays: 7 },
    { kind: 'email', label: 'Review ask' }] },
];

export default function JourneysPage() {
  const d = useCrmData();
  const journeys = useMktTable('crm_mkt_journeys');
  const runs = useMktTable('crm_mkt_journey_runs');
  const approvals = useMktTable('crm_mkt_approvals');
  const [name, setName] = useState(PRESETS[0].name);
  const [trigger, setTrigger] = useState<string>(PRESETS[0].trigger);
  const [steps, setSteps] = useState<JourneyStep[]>(PRESETS[0].steps);
  const [exitRule, setExitRule] = useState('Exit on reply, unsubscribe, suppression, or stage = Closed');
  const [kill, setKill] = useState(false);
  const [sim, setSim] = useState<ReturnType<typeof simulateJourney> | null>(null);
  const [simContact, setSimContact] = useState<'consented' | 'unconsented' | 'suppressed'>('consented');

  function addStep(kind: JourneyStep['kind']) {
    setSteps((s) => [...s, { kind, label: kind === 'wait' ? 'Wait' : `${kind[0].toUpperCase()}${kind.slice(1)} step`, waitDays: kind === 'wait' ? 1 : undefined, condition: kind === 'condition' ? '' : undefined }]);
  }
  async function runSim() {
    const sample = d.realContacts[0];
    const result = simulateJourney(steps, {
      name: sample?.name,
      consented: simContact === 'consented' ? true : simContact === 'unconsented' ? false : hasMarketingConsent(sample ? d.byContact.co.get(sample.id) || [] : []),
      suppressed: simContact === 'suppressed' ? true : sample ? isSuppressed(sample) : false,
    }, { killSwitch: kill });
    setSim(result);
    await runs.create(name, { trigger, steps, log: result.log, queued: result.queued, simulatedAs: simContact, killSwitch: kill }, 'dry_run');
    if (result.queued > 0) await approvals.create(name, { kind: 'journey', trigger, queued: result.queued }, 'pending');
  }

  return (
    <div className="space-y-5">
      <MktHeader title="Journeys" sub="Approve a journey once and the runner auto-enrols on its trigger, waits, checks conditions and queues steps — email only to marketing-consented contacts, SMS/WhatsApp gated, live sending off until Sam opens the env gates." />
      <FallbackBanner show={journeys.fallback} />
      <Msg msg={journeys.msg} />

      <section className={cardCls} aria-label="Journey builder">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle index={0}>Journey builder</SectionTitle>
          <label className="ml-auto flex items-center gap-2 text-sm font-semibold text-[#7A5B12]">
            <input type="checkbox" checked={kill} onChange={(e) => setKill(e.target.checked)} /> Kill switch {kill ? 'ON — all journeys halted' : 'off'}
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((p) => <button key={p.name} className={btnGhost} onClick={() => { setName(p.name); setTrigger(p.trigger); setSteps(p.steps); }}>{p.name}</button>)}
        </div>
        <div className="mt-3 grid sm:grid-cols-2 gap-3">
          <Field label="Journey name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Trigger"><select className={inputCls} value={trigger} onChange={(e) => setTrigger(e.target.value)}>
            {JOURNEY_TRIGGERS.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}</select></Field>
        </div>

        <ol className="mt-4 space-y-2">
          {steps.map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
              <Chip label={s.kind} index={i} />
              {(s.kind === 'sms' || s.kind === 'whatsapp') && <Gated>{s.kind === 'sms' ? 'SMS blocked — Twilio last' : 'WhatsApp supervised draft, 24h window'}</Gated>}
              <input className={`${inputCls} max-w-xs`} value={s.label} aria-label={`Step ${i + 1} label`}
                onChange={(e) => setSteps(steps.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
              {s.kind === 'wait' && <label className="flex items-center gap-1">days
                <input type="number" min={0} className={`${inputCls} w-20`} value={s.waitDays ?? 1}
                  onChange={(e) => setSteps(steps.map((x, j) => j === i ? { ...x, waitDays: Number(e.target.value) } : x))} /></label>}
              {s.kind === 'condition' && <input className={`${inputCls} max-w-xs`} value={s.condition || ''} placeholder="e.g. stage = Qualified"
                onChange={(e) => setSteps(steps.map((x, j) => j === i ? { ...x, condition: e.target.value } : x))} />}
              <span className="ml-auto flex gap-1">
                <button className={btnGhost} disabled={i === 0} onClick={() => { const n = [...steps]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setSteps(n); }}>↑</button>
                <button className={btnGhost} disabled={i === steps.length - 1} onClick={() => { const n = [...steps]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setSteps(n); }}>↓</button>
                <button className={btnGhost} onClick={() => setSteps(steps.filter((_, j) => j !== i))}>Remove</button>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap gap-2">
          {(['email', 'whatsapp', 'sms', 'task', 'wait', 'condition'] as JourneyStep['kind'][]).map((k) => (
            <button key={k} className={btnGhost} onClick={() => addStep(k)}>+ {k}</button>
          ))}
        </div>
        <Field label="Exit rules"><input className={`${inputCls} mt-3`} value={exitRule} onChange={(e) => setExitRule(e.target.value)} /></Field>

        <div className="mt-4 flex flex-wrap gap-2 items-end">
          <button className={btnCls} onClick={() => journeys.create(name, { trigger, steps, exitRule, killSwitch: kill }, kill ? 'halted' : 'draft')}>Save journey</button>
          <Field label="Simulate as"><select className={inputCls} value={simContact} onChange={(e) => setSimContact(e.target.value as typeof simContact)}>
            <option value="consented">Marketing-consented contact</option>
            <option value="unconsented">No marketing consent</option>
            <option value="suppressed">Suppressed / do-not-contact</option></select></Field>
          <button className={btnCls} onClick={runSim}>Run dry-run simulator</button>
        </div>
        {sim && (
          <div className="mt-4 rounded-2xl bg-[#F7FAFC] p-4" aria-label="Simulation result">
            <p className="text-sm font-semibold text-[#060d36]">Dry-run result — {sim.queued} step(s) would queue for approval. Nothing sent.</p>
            <ul className="mt-2 space-y-1 text-sm text-[#5B6B8C]">
              {sim.log.map((l, i) => <li key={i}>• <strong className="text-[#060d36]">{l.step}</strong>: {l.outcome}</li>)}
            </ul>
          </div>
        )}
      </section>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className={cardCls} aria-label="Saved journeys">
          <SectionTitle index={1}>Saved journeys</SectionTitle>
          {journeys.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">None saved yet.</p>
            : <Capped items={journeys.rows} noun="journeys" listClassName="mt-3 space-y-2" render={(j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{j.name}</strong><Chip label={String(j.payload.trigger || '').replace(/_/g, ' ')} /><Chip label={j.status} />
                <span className="ml-auto flex gap-2">
                  <button className={btnGhost} onClick={() => { setName(j.name || ''); setTrigger(j.payload.trigger); setSteps(j.payload.steps || []); setExitRule(j.payload.exitRule || exitRule); }}>Load</button>
                  <button className={btnGhost} onClick={() => journeys.update(j.id, { status: j.status === 'halted' ? 'draft' : 'halted' })}>{j.status === 'halted' ? 'Resume (dry-run)' : 'Halt'}</button>
                  {j.status !== 'approved'
                    ? <button className={btnGhost} onClick={() => journeys.update(j.id, { status: 'approved', payload: { ...j.payload, mode: 'live', approvedAt: new Date().toISOString() } })}>Approve once → auto-run</button>
                    : <span className="text-xs font-semibold text-[#0e7490]">Approved — auto-runs when env gates open</span>}
                </span>
              </li>)} />}
        </section>
        <section className={cardCls} aria-label="Run log">
          <SectionTitle index={2}>Run log (dry-run)</SectionTitle>
          {runs.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No simulations yet.</p>
            : <Capped items={runs.rows} noun="runs" listClassName="mt-3 space-y-2" render={(r) => (
              <li key={r.id} className="rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{r.name}</strong> <Chip label={r.status} />
                <span className="text-[#5B6B8C]"> {r.payload.queued ?? 0} queued · as {r.payload.simulatedAs} · {new Date(r.created_at).toLocaleString('en-CA')}</span>
              </li>)} />}
        </section>
      </div>
    </div>
  );
}
