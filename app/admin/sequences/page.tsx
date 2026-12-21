// Findle Experts — /admin/sequences, CRM item 2 (2026-11-26).
// Admin-only (proxy.ts gates /admin/* on a session cookie; this page
// also checks app_metadata.role === 'admin' like the other admin
// pages). Mobile-first: stacked cards, big numbers, no tables, no
// horizontal overflow at 390px — the same layout as /admin/routing.
// Dry-run first, always: the dry-run button plans enrolments and
// reminder tasks and writes nothing. The live button stays disabled
// until a dry-run has been viewed, and asks for confirmation — a live
// run needs Sam's go per run. Live runs write enrolment rows and
// crm_tasks reminder rows only. They never send a message or an email.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

type StepRow = {
  id: string;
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
};

type Summary = {
  generated_at: string;
  hq_sequence: SequenceRow | null;
  sequences: SequenceRow[];
  total_enrolments: number;
  active_enrolments: number;
  paused_enrolments: number;
  due_now: number;
  tasks_created: number;
  enrolments: Array<{
    id: string;
    lead_id: string;
    sequence_id: string;
    sequence_name: string | null;
    agent_profile_id: string;
    current_step: number;
    step_count: number;
    next_due_at: string | null;
    status: string;
    enrolled_at: string;
  }>;
};

type RunResult = {
  dry_run: boolean;
  enrolments_created: Array<{ lead_id: string; enrolment_id: string | null; sequence_id: string; sequence_name: string }>;
  enrolments_skipped: Array<{ lead_id: string; reason: string }>;
  tasks_created: Array<{ lead_id: string; step_index: number; channel: string; title: string; due_date: string }>;
  tasks_skipped_already_open: string[];
  advanced: Array<{ enrolment_id: string; next_step: number; next_due_at: string }>;
  marked_done: string[];
  errors: Array<{ lead_id: string | null; error: string }>;
};

const CHANNEL_LABELS: Record<string, string> = { call: 'Call', whatsapp: 'WhatsApp', text: 'Text', email: 'Email' };

export default function AdminSequencesPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [run, setRun] = useState<RunResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [enrolLeadId, setEnrolLeadId] = useState('');
  const [enrolling, setEnrolling] = useState(false);

  const authHeaders = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    return { Authorization: `Bearer ${session.access_token}` };
  }, []);

  const load = useCallback(async () => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/sequences/run', { headers });
    const json = (await res.json()) as Summary & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load sequences.');
    setSummary(json);
  }, [authHeaders]);

  useEffect(() => {
    async function init() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || !isAdmin(user)) {
          router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load sequences.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [load, router]);

  async function doRun(live: boolean) {
    setError('');
    setNotice('');
    setRunning(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/sequences/run', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ live }),
      });
      const json = (await res.json()) as RunResult & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Sequences run failed.');
      setRun(json);
      if (json.dry_run) {
        setNotice(
          `Dry-run ready: ${json.enrolments_created.length} lead(s) would be enrolled, ${json.tasks_created.length} reminder task(s) would be created. Nothing was changed.`,
        );
      } else {
        setNotice(
          `Live run applied: ${json.enrolments_created.length} enrolment(s), ${json.tasks_created.length} reminder task(s).`,
        );
        await load();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sequences run failed.');
    } finally {
      setRunning(false);
    }
  }

  function confirmLive() {
    if (!run || run.dry_run === false) return;
    if (run.enrolments_created.length === 0 && run.tasks_created.length === 0 && run.advanced.length === 0) return;
    if (
      window.confirm(
        `Apply this run live? It enrols ${run.enrolments_created.length} lead(s) and creates ${run.tasks_created.length} reminder task(s). It never sends a message or an email. Only continue if Sam has given the go for this run.`,
      )
    ) {
      void doRun(true);
    }
  }

  async function enrolLead(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setEnrolling(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/sequences/enrol', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: enrolLeadId.trim() }),
      });
      const json = (await res.json()) as { error?: string; sequence_name?: string; existing?: boolean };
      if (!res.ok) throw new Error(json.error || 'Enrolment failed.');
      setNotice(
        json.existing
          ? 'This lead already has an active follow-up enrolment.'
          : `Lead enrolled in “${json.sequence_name || 'follow-up'}”.`,
      );
      setEnrolLeadId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enrol the lead.');
    } finally {
      setEnrolling(false);
    }
  }

  if (loading || !summary) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 text-white">
        <h1 className="text-[26px] font-bold">Follow-up sequences</h1>
        <p className="mt-2 text-white/70">{error || 'Loading sequences…'}</p>
        {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">Follow-up sequences</h1>
      <p className="mt-2 text-[15px] text-white/70">
        Reminders, not messages. A due step creates a task for the agent — nothing is ever sent automatically.
        Only leads with service-contact consent are enrolled.
      </p>
      <p className="mt-2 text-[14px]">
        <a href="/admin/reporting" className="text-[#42E5F7] underline">
          Per-agent reporting →
        </a>
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice ? (
        <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p>
      ) : null}

      <section className="mt-6 grid grid-cols-3 gap-2" aria-label="Follow-up numbers">
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{summary.active_enrolments}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Leads in follow-up</p>
        </div>
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{summary.due_now}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Reminders due now</p>
        </div>
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{summary.tasks_created}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Reminder tasks created</p>
        </div>
      </section>
      <p className="mt-3 text-[13px] text-white/60">
        {summary.sequences.length} sequence(s) · {summary.paused_enrolments} paused enrolment(s) ·{' '}
        {summary.total_enrolments} enrolment(s) in total (not finished).
      </p>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Sequences</h2>
        {summary.sequences.length === 0 ? (
          <p className="mt-2 text-[14px] text-white/80">No sequences yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {summary.sequences.map((seq) => (
              <li key={seq.id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
                <p className="text-[15px] font-semibold">
                  {seq.name}{' '}
                  <span className="font-normal text-white/60">
                    {seq.agent_profile_id === null ? '· House sequence' : '· Agent sequence'}
                  </span>
                </p>
                <p className="mt-1 text-[13px] text-white/60">{seq.is_active ? 'Active' : 'Inactive'}</p>
                <ul className="mt-2 space-y-1">
                  {seq.steps.map((s) => (
                    <li key={s.id} className="text-[14px] text-white/80">
                      Day {s.day_offset} · {CHANNEL_LABELS[s.channel] || s.channel} — {s.suggested_text}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Preview the run</h2>
        <p className="mt-1 text-[14px] text-white/70">
          A dry-run plans enrolments and reminder tasks. It writes nothing. It also enrols consenting leads
          that have an agent (or are house leads) and have no follow-up yet.
        </p>
        <button
          type="button"
          onClick={() => void doRun(false)}
          disabled={running}
          className="mt-4 w-full rounded-xl bg-[#42E5F7] px-4 py-3 text-[15px] font-bold text-[#060D36] disabled:opacity-50"
        >
          {running ? 'Running…' : 'Preview the run (dry-run)'}
        </button>
        {run ? (
          <div className="mt-4">
            <p className="text-[14px] font-semibold">
              {run.dry_run ? 'Dry-run plan' : 'Live run'}: {run.enrolments_created.length} enrolment(s) ·{' '}
              {run.tasks_created.length} reminder task(s) · {run.advanced.length} advanced ·{' '}
              {run.marked_done.length} finished
            </p>
            {run.enrolments_created.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {run.enrolments_created.map((e) => (
                  <li key={e.lead_id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-3">
                    <p className="text-[14px] font-semibold">Enrol → “{e.sequence_name}”</p>
                  </li>
                ))}
              </ul>
            ) : null}
            {run.tasks_created.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {run.tasks_created.map((t) => (
                  <li key={`${t.lead_id}-${t.step_index}`} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-3">
                    <p className="text-[14px] font-semibold">
                      {CHANNEL_LABELS[t.channel] || t.channel} reminder · due {t.due_date}
                    </p>
                    <p className="mt-1 text-[13px] text-white/70">{t.title}</p>
                  </li>
                ))}
              </ul>
            ) : null}
            {run.enrolments_skipped.length > 0 ? (
              <p className="mt-3 text-[13px] text-white/60">
                {run.enrolments_skipped.length} lead(s) skipped — {run.enrolments_skipped[0].reason}
              </p>
            ) : null}
            {run.errors.length > 0 ? (
              <p className="mt-3 text-[14px] text-red-300">{run.errors.length} error(s) — see the run result.</p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Apply the run live</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Only after a dry-run, and only with Sam&apos;s go for this run. This writes enrolments and reminder
          tasks. It never sends a message or an email.
        </p>
        <button
          type="button"
          onClick={confirmLive}
          disabled={
            running ||
            !run ||
            run.dry_run === false ||
            (run.enrolments_created.length === 0 && run.tasks_created.length === 0 && run.advanced.length === 0)
          }
          className="mt-4 w-full rounded-xl border border-[#42E5F7] px-4 py-3 text-[15px] font-bold text-[#42E5F7] disabled:opacity-40"
        >
          Apply the run live
        </button>
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Enrol one lead</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Enrol a lead by its lead ID. The lead joins its agent&apos;s active sequence, or the house sequence.
          Consent-false leads are refused.
        </p>
        <form onSubmit={enrolLead} className="mt-4 flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-xl border border-[#263C6D] bg-[#060D36] px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]"
            value={enrolLeadId}
            onChange={(e) => setEnrolLeadId(e.target.value)}
            placeholder="Lead ID"
            required
          />
          <button
            type="submit"
            disabled={enrolling}
            className="shrink-0 rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36] disabled:opacity-50"
          >
            {enrolling ? 'Enrolling…' : 'Enrol'}
          </button>
        </form>
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Leads in follow-up</h2>
        {summary.enrolments.length === 0 ? (
          <p className="mt-2 text-[14px] text-white/80">No enrolments yet. Run a dry-run to see who would join.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {summary.enrolments.map((e) => (
              <li key={e.id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-3">
                <p className="text-[14px] font-semibold">
                  {e.sequence_name || 'Follow-up'} · Step {e.current_step + 1} of {e.step_count} · {e.status}
                </p>
                <p className="mt-1 text-[13px] text-white/70">
                  Next reminder:{' '}
                  {e.next_due_at
                    ? new Date(e.next_due_at).toLocaleString('en-CA', { timeZone: 'America/Toronto' })
                    : '—'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
