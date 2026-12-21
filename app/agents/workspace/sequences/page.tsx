// Findle Experts — /agents/workspace/sequences, CRM item 2 (2026-11-26).
// The agent's follow-up sequences: their own sequences (create/edit
// steps), the HQ default (read-only), and their enrolments with the
// next reminder due. Sequences NEVER send anything — a due step
// creates a task (a reminder). The agent writes and sends in their
// own words. One question per panel, plain-English headings,
// mobile-first.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import {
  SEQUENCE_TEMPLATES,
  channelGateNote,
  personalizeSequenceText,
  templateToSequenceInput,
  type SequenceTemplate,
} from '../../../../lib/crm-sequence-templates';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';
const CHANNELS = ['call', 'whatsapp', 'text', 'email'] as const;
const CHANNEL_LABELS: Record<string, string> = { call: 'Call', whatsapp: 'WhatsApp', text: 'Text', email: 'Email' };

type StepRow = {
  id?: string;
  day_offset: number;
  channel: string;
  suggested_text: string;
  sort_order: number;
};

type SequenceRow = {
  id: string;
  agent_profile_id: string | null;
  name: string;
  is_active: boolean;
  steps: StepRow[];
  is_hq_default: boolean;
};

type EnrolmentRow = {
  id: string;
  lead_id: string;
  sequence_id: string;
  sequence_name: string | null;
  current_step: number;
  step_count: number;
  next_due_at: string | null;
  status: string;
  enrolled_at: string;
};

type SequencesData = {
  agent_profile_id: string;
  sequences: SequenceRow[];
  enrolments: EnrolmentRow[];
};

function blankStep(day: number): StepRow {
  return { day_offset: day, channel: 'call', suggested_text: '', sort_order: 0 };
}

export default function AgentSequencesPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [data, setData] = useState<SequencesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formSteps, setFormSteps] = useState<StepRow[]>([blankStep(1), blankStep(3), blankStep(7)]);
  const [saving, setSaving] = useState(false);

  const [previewTemplateId, setPreviewTemplateId] = useState<string | null>(SEQUENCE_TEMPLATES[0].id);

  const [enrolLeadId, setEnrolLeadId] = useState('');
  const [enrolSequenceId, setEnrolSequenceId] = useState('');
  const [enrolling, setEnrolling] = useState(false);

  const load = useCallback(async () => {
    const token = await agentAccessToken();
    if (!token) throw new Error('Not signed in.');
    const res = await fetch('/api/agent/sequences', { headers: { Authorization: `Bearer ${token}` } });
    const json = (await res.json()) as SequencesData & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load sequences.');
    setData(json);
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const g = await loadAgentGate();
        setGate(g);
        if (g.kind === 'signin') {
          router.push('/agents/login?next=/agents/workspace/sequences');
          return;
        }
        if (g.kind === 'ok') await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load sequences.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [load, router]);

  async function callApi(payload: Record<string, unknown>) {
    const token = await agentAccessToken();
    if (!token) throw new Error('Not signed in.');
    const res = await fetch('/api/agent/sequences', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(json.error || 'Request failed.');
    return json;
  }

  function startCreate() {
    setEditingId(null);
    setFormName('');
    setFormActive(true);
    setFormSteps([blankStep(1), blankStep(3), blankStep(7)]);
    setError('');
    setNotice('');
  }

  // Copy a library template into the editor, INACTIVE. Nothing is
  // saved, activated, enrolled or sent until the agent reviews the
  // steps below and saves deliberately.
  function useTemplate(template: SequenceTemplate) {
    const input = templateToSequenceInput(template);
    setEditingId(null);
    setFormName(input.name);
    setFormActive(false);
    setFormSteps(input.steps.map((s) => ({
      day_offset: s.dayOffset,
      channel: s.channel,
      suggested_text: s.suggestedText,
      sort_order: 0,
    })));
    setError('');
    setNotice(`Template loaded below as an inactive draft — review the steps, then save. Nothing has been sent or enrolled.`);
    document.getElementById('sequence-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function startEdit(seq: SequenceRow) {
    setEditingId(seq.id);
    setFormName(seq.name);
    setFormActive(seq.is_active);
    setFormSteps(seq.steps.length > 0 ? seq.steps : [blankStep(1)]);
    setError('');
    setNotice('');
  }

  async function saveSequence(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await callApi({
        action: editingId ? 'update_sequence' : 'create_sequence',
        sequenceId: editingId || undefined,
        name: formName,
        isActive: formActive,
        steps: formSteps.map((s) => ({
          dayOffset: Number(s.day_offset),
          channel: s.channel,
          suggestedText: s.suggested_text,
        })),
      });
      setNotice(editingId ? 'Sequence updated.' : 'Sequence created.');
      setEditingId(null);
      setFormName('');
      setFormSteps([blankStep(1), blankStep(3), blankStep(7)]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the sequence.');
    } finally {
      setSaving(false);
    }
  }

  async function enrolLead(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setEnrolling(true);
    try {
      const json = (await callApi({
        action: 'enrol',
        leadId: enrolLeadId.trim(),
        sequenceId: enrolSequenceId || undefined,
      })) as { existing?: boolean; sequence_name?: string };
      setNotice(
        json.existing
          ? 'This lead is already in a follow-up sequence.'
          : `Lead enrolled${json.sequence_name ? ` in “${json.sequence_name}”` : ''}. The first reminder appears as a task when it is due.`,
      );
      setEnrolLeadId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enrol the lead.');
    } finally {
      setEnrolling(false);
    }
  }

  async function pauseResume(enr: EnrolmentRow) {
    setError('');
    setNotice('');
    try {
      await callApi({ action: enr.status === 'paused' ? 'resume' : 'pause', enrolmentId: enr.id });
      setNotice(enr.status === 'paused' ? 'Follow-up resumed.' : 'Follow-up paused — no reminders until you resume it.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the follow-up.');
    }
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Follow-up sequences</h1>
        <p className="mt-2 text-white/70">{error || 'Loading your sequences…'}</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Follow-up sequences</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation — your sequences will appear here once active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">Request an agent profile →</Link>
        </p>
      </div>
    );
  }

  const sequences = data?.sequences || [];
  const enrolments = data?.enrolments || [];
  const hqDefault = sequences.find((s) => s.is_hq_default) || null;
  const ownSequences = sequences.filter((s) => !s.is_hq_default);
  const activeEnrolments = enrolments.filter((e) => e.status === 'active');
  const dueNow = activeEnrolments.filter((e) => e.next_due_at && new Date(e.next_due_at).getTime() <= Date.now()).length;

  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Follow-up sequences</h1>
      <p className="mt-1 text-[14px] text-white/70">
        A sequence is a list of reminders — call, message or email — on set days after a lead joins. Nothing is
        ever sent for you: when a step is due, it appears as a task, and you write and send in your own words.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}

      <section className="mt-6 grid grid-cols-3 gap-2" aria-label="Follow-up numbers">
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{ownSequences.length}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Your sequences</p>
        </div>
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{activeEnrolments.length}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Leads in follow-up</p>
        </div>
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{dueNow}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Reminders due now</p>
        </div>
      </section>

      {hqDefault ? (
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">The house sequence</h2>
          <p className="mt-1 text-[14px] text-white/70">
            Used when you have no active sequence of your own. You can read it, but only the Findle team can
            change it.
          </p>
          <p className="mt-3 text-[15px] font-semibold">{hqDefault.name}</p>
          <ul className="mt-2 space-y-2">
            {hqDefault.steps.map((s) => (
              <li key={s.id || `${s.day_offset}-${s.channel}`} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-3">
                <p className="text-[14px] font-semibold">
                  Day {s.day_offset} · {CHANNEL_LABELS[s.channel] || s.channel}
                </p>
                <p className="mt-1 text-[13px] text-white/70">{s.suggested_text}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5" aria-label="Sequence template library">
        <h2 className="text-[18px] font-bold">Template library</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Ready-made follow-up sequences for Findle leads. Preview one, then load it into the editor as an
          inactive draft. Templates never send anything and never enrol anyone — due steps become reminder
          tasks, and only consented leads can be enrolled.
        </p>
        <ul className="mt-4 space-y-3">
          {SEQUENCE_TEMPLATES.map((t) => {
            const open = previewTemplateId === t.id;
            const lastDay = t.steps[t.steps.length - 1].dayOffset;
            return (
              <li key={t.id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold">{t.name}</p>
                    <p className="mt-1 text-[13px] text-white/60">
                      {t.steps.length} steps · Day 0–{lastDay} · starts on: {t.trigger.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setPreviewTemplateId(open ? null : t.id)}
                    className="shrink-0 rounded-lg border border-[#42E5F7] px-3 py-1.5 text-[13px] font-semibold text-[#42E5F7]"
                  >
                    {open ? 'Hide' : 'Preview'}
                  </button>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-white/70">{t.description}</p>
                {open ? (
                  <>
                    <ol className="mt-3 space-y-2">
                      {t.steps.map((s, i) => (
                        <li key={i} className="rounded-lg border border-[#263C6D] p-3">
                          <p className="text-[13px] font-semibold">
                            Day {s.dayOffset} · {CHANNEL_LABELS[s.channel]} — {s.title}
                          </p>
                          <p className="mt-1 text-[13px] leading-relaxed text-white/75">
                            {personalizeSequenceText(s.suggestedText, { first_name: 'Alex', city: 'Brampton', project: 'Example Project' })}
                          </p>
                          <p className="mt-1 text-[12px] text-[#42E5F7]">{channelGateNote(s.channel)}</p>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      onClick={() => useTemplate(t)}
                      className="mt-3 w-full rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]"
                    >
                      Use this template (inactive draft)
                    </button>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Your sequences</h2>
        <p className="mt-1 text-[14px] text-white/70">
          One active sequence at a time — new leads join that one. Your other sequences stay saved, inactive.
        </p>
        {ownSequences.length === 0 ? (
          <p className="mt-3 text-[14px] text-white/80">
            You have no sequence yet — new leads use the house sequence above. Create your own below.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {ownSequences.map((seq) => (
              <li key={seq.id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-semibold">{seq.name}</p>
                    <p className="mt-1 text-[13px] text-white/60">{seq.is_active ? 'Active — new leads join this one' : 'Inactive'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEdit(seq)}
                    className="shrink-0 rounded-lg border border-[#42E5F7] px-3 py-1.5 text-[13px] font-semibold text-[#42E5F7]"
                  >
                    Edit
                  </button>
                </div>
                <ul className="mt-3 space-y-2">
                  {seq.steps.map((s) => (
                    <li key={s.id || `${s.day_offset}-${s.channel}`} className="text-[14px] text-white/80">
                      Day {s.day_offset} · {CHANNEL_LABELS[s.channel] || s.channel} — {s.suggested_text}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={startCreate}
          className="mt-4 w-full rounded-xl border border-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#42E5F7]"
        >
          {editingId ? 'Cancel editing — start a new sequence' : 'Create a sequence'}
        </button>
      </section>

      <section id="sequence-editor" className="mt-6 scroll-mt-24 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">{editingId ? 'Edit sequence' : 'New sequence'}</h2>
        <p className="mt-1 text-[14px] text-white/70">
          One question per step: on which day, by which channel, and what should the reminder say? The wording
          is a suggestion — you rewrite it when you reach out.
        </p>
        <form onSubmit={saveSequence} className="mt-4 space-y-4">
          <div>
            <label className={labelCls} htmlFor="seq-name">Sequence name</label>
            <input
              id="seq-name"
              className={inputCls}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. First-week follow-up"
              required
            />
          </div>
          {formSteps.map((s, i) => (
            <div key={i} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
              <p className="text-[14px] font-semibold">Step {i + 1}</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} htmlFor={`step-day-${i}`}>Day (after joining)</label>
                  <input
                    id={`step-day-${i}`}
                    type="number"
                    min={0}
                    max={90}
                    className={inputCls}
                    value={s.day_offset}
                    onChange={(e) => {
                      const next = [...formSteps];
                      next[i] = { ...next[i], day_offset: Number(e.target.value) };
                      setFormSteps(next);
                    }}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor={`step-channel-${i}`}>Channel</label>
                  <select
                    id={`step-channel-${i}`}
                    className={inputCls}
                    value={s.channel}
                    onChange={(e) => {
                      const next = [...formSteps];
                      next[i] = { ...next[i], channel: e.target.value };
                      setFormSteps(next);
                    }}
                  >
                    {CHANNELS.map((c) => (
                      <option key={c} value={c}>{CHANNEL_LABELS[c]}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mt-3">
                <label className={labelCls} htmlFor={`step-text-${i}`}>Suggested wording</label>
                <textarea
                  id={`step-text-${i}`}
                  className={inputCls}
                  rows={2}
                  value={s.suggested_text}
                  onChange={(e) => {
                    const next = [...formSteps];
                    next[i] = { ...next[i], suggested_text: e.target.value };
                    setFormSteps(next);
                  }}
                  required
                />
              </div>
              {formSteps.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setFormSteps(formSteps.filter((_, j) => j !== i))}
                  className="mt-3 text-[13px] text-red-300 underline"
                >
                  Remove this step
                </button>
              ) : null}
            </div>
          ))}
          {formSteps.length < 10 ? (
            <button
              type="button"
              onClick={() => {
                const lastDay = formSteps.length > 0 ? formSteps[formSteps.length - 1].day_offset : 0;
                setFormSteps([...formSteps, blankStep(lastDay + 1)]);
              }}
              className="w-full rounded-xl border border-[#263C6D] px-4 py-2.5 text-[14px] font-semibold text-white/85"
            >
              Add a step
            </button>
          ) : null}
          <label className="flex items-start gap-2 text-[14px] text-white/85">
            <input
              type="checkbox"
              checked={formActive}
              onChange={(e) => setFormActive(e.target.checked)}
              className="mt-1"
            />
            <span>Active — new leads join this sequence (your other sequences switch off).</span>
          </label>
          <button type="submit" disabled={saving} className={btnCls}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create sequence'}</button>
        </form>
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Leads in follow-up</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Completing a reminder task moves the lead to the next step. Pausing stops reminders until you resume.
        </p>
        {enrolments.length === 0 ? (
          <p className="mt-3 text-[14px] text-white/80">
            No leads in follow-up yet. Enrol one below, or from your pipeline — new leads join automatically when
            they get assigned to you.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {enrolments.map((enr) => (
              <li key={enr.id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
                <p className="text-[14px] font-semibold">
                  {enr.sequence_name || 'Follow-up'} · Step {enr.current_step + 1} of {enr.step_count}
                </p>
                <p className="mt-1 text-[13px] text-white/70">
                  {enr.status === 'active'
                    ? `Next reminder: ${enr.next_due_at ? new Date(enr.next_due_at).toLocaleString('en-CA', { timeZone: 'America/Toronto' }) : '—'}`
                    : enr.status === 'paused'
                      ? 'Paused — no reminders until resumed.'
                      : 'Finished.'}
                </p>
                {enr.status !== 'done' ? (
                  <button
                    type="button"
                    onClick={() => void pauseResume(enr)}
                    className="mt-3 rounded-lg border border-[#42E5F7] px-3 py-1.5 text-[13px] font-semibold text-[#42E5F7]"
                  >
                    {enr.status === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Enrol a lead</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Enrol one of your pipeline leads by its lead ID (shown on the pipeline page). Only leads who gave
          service-contact consent can be enrolled.
        </p>
        <form onSubmit={enrolLead} className="mt-4 space-y-3">
          <div>
            <label className={labelCls} htmlFor="enrol-lead">Lead ID</label>
            <input
              id="enrol-lead"
              className={inputCls}
              value={enrolLeadId}
              onChange={(e) => setEnrolLeadId(e.target.value)}
              placeholder="Paste the lead ID from your pipeline"
              required
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="enrol-sequence">Sequence (leave blank for your active one)</label>
            <select
              id="enrol-sequence"
              className={inputCls}
              value={enrolSequenceId}
              onChange={(e) => setEnrolSequenceId(e.target.value)}
            >
              <option value="">My active sequence</option>
              {sequences.filter((s) => s.is_active).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.is_hq_default ? ' (house sequence)' : ''}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={enrolling} className={btnCls}>{enrolling ? 'Enrolling…' : 'Enrol lead'}</button>
        </form>
        <p className="mt-3 text-[13px] text-white/60">
          Or enrol straight from your <Link href="/agents/workspace/pipeline" className="text-[#42E5F7] underline">pipeline</Link> — each lead has a “Start follow-up” button.
        </p>
      </section>
    </div>
  );
}
