// Findle Experts — /admin/routing, CRM item 1 (2026-11-26).
// Admin-only (proxy.ts gates /admin/* on a session cookie; this page
// also checks app_metadata.role === 'admin' like the other admin
// pages). Mobile-first: stacked cards, big numbers, no tables, no
// horizontal overflow at 390px — the same layout as the CRM Start-here
// cards, and the same API the future app will call.
// Dry-run first, always: the dry-run button plans assignments and
// writes nothing. The live button stays disabled until a dry-run has
// been viewed, and asks for confirmation — a live run needs Sam's
// explicit go per run.
// No broker-compensation wording in this layer.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

type AgentRow = {
  agent_profile_id: string;
  handle: string;
  display_name: string | null;
  status: string;
  territories: string[];
  price_min_cents: number | null;
  price_max_cents: number | null;
  monthly_capacity: number | null;
  is_active: boolean;
  has_prefs_row: boolean;
};

type Summary = {
  generated_at: string;
  total_leads: number;
  unassigned_leads: number;
  eligible_leads: number;
  agents: AgentRow[];
  recycle_candidates: Array<{
    lead_id: string;
    agent_profile_id: string;
    assigned_at: string;
    hours_since_assigned: number;
  }>;
  recent_log: Array<{
    lead_id: string;
    agent_profile_id: string;
    agent_handle: string | null;
    assigned_at: string;
    outcome: string;
    dry_run: boolean;
  }>;
};

type RunResult = {
  dry_run: boolean;
  eligible_leads: number;
  assignments: Array<{
    lead_id: string;
    target_property: string | null;
    agent_handle: string;
    agent_display_name: string | null;
    territory: string | null;
    reason: string;
  }>;
  skipped: Array<{ lead_id: string; target_property: string | null; reason: string }>;
  recycle_candidates: Summary['recycle_candidates'];
  applied: Array<{ lead_id: string; agent_profile_id: string }>;
  errors: Array<{ lead_id: string; error: string }>;
};

function dollars(cents: number | null): string {
  if (cents === null) return 'No limit';
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

function band(a: AgentRow): string {
  if (a.price_min_cents === null && a.price_max_cents === null) return 'Any price';
  return `${dollars(a.price_min_cents)} – ${dollars(a.price_max_cents)}`;
}

export default function AdminRoutingPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [run, setRun] = useState<RunResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const authHeaders = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    return { Authorization: `Bearer ${session.access_token}` };
  }, []);

  const load = useCallback(async () => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/routing/run', { headers });
    const json = (await res.json()) as Summary & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load routing.');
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
        setError(err instanceof Error ? err.message : 'Could not load routing.');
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
      const res = await fetch('/api/admin/routing/run', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ live }),
      });
      const json = (await res.json()) as RunResult & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Routing run failed.');
      setRun(json);
      if (json.dry_run) {
        setNotice(`Dry-run ready: ${json.assignments.length} lead(s) would be assigned. Nothing was changed.`);
      } else {
        setNotice(`Live run applied: ${json.applied.length} lead(s) assigned.`);
        await load();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Routing run failed.');
    } finally {
      setRunning(false);
    }
  }

  function confirmLive() {
    if (!run || run.dry_run === false) return;
    if (run.assignments.length === 0) return;
    if (
      window.confirm(
        `Apply ${run.assignments.length} live assignment(s)? This writes to the routing log and assigns the leads. Only continue if Sam has given the go for this run.`,
      )
    ) {
      void doRun(true);
    }
  }

  if (loading || !summary) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 text-white">
        <h1 className="text-[26px] font-bold">Lead routing</h1>
        <p className="mt-2 text-white/70">{error || 'Loading routing…'}</p>
        {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">Lead routing</h1>
      <p className="mt-2 text-[15px] text-white/70">
        Who gets the next new lead? Dry-run first — a preview changes nothing. Live assignments need Sam&apos;s go
        for that run.
      </p>
      <p className="mt-2 text-[14px]">
        <Link href="/admin/sequences" className="text-[#42E5F7] underline">
          Follow-up sequences →
        </Link>{' '}
        <span className="text-white/60">reminders for assigned leads — enrolments, due steps, dry-run.</span>
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice ? (
        <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p>
      ) : null}

      <section className="mt-6 grid grid-cols-3 gap-2" aria-label="Routing numbers">
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{summary.eligible_leads}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Leads ready to route</p>
        </div>
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{summary.agents.length}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Agents</p>
        </div>
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 text-center">
          <p className="text-[26px] font-bold leading-none">{summary.recycle_candidates.length}</p>
          <p className="mt-2 text-[12px] leading-tight text-white/70">Ready to recycle</p>
        </div>
      </section>
      <p className="mt-3 text-[13px] text-white/60">
        {summary.total_leads} leads in total · {summary.unassigned_leads} unassigned · only leads with
        service-contact consent can be routed.
      </p>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Who gets new leads?</h2>
        <p className="mt-1 text-[14px] text-white/70">One question per agent: where do they work, and at what price?</p>
        <ul className="mt-4 space-y-3">
          {summary.agents.map((a) => (
            <li key={a.agent_profile_id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
              <p className="text-[15px] font-semibold">
                {a.display_name || a.handle} <span className="font-normal text-white/60">@{a.handle}</span>
              </p>
              <p className="mt-1 text-[14px] text-white/80">
                {a.territories.length === 0 ? 'All territories' : a.territories.join(', ')}
                {' · '}
                {band(a)}
                {' · '}
                {a.monthly_capacity === null ? 'Unlimited per month' : `${a.monthly_capacity} per month`}
              </p>
              <p className="mt-1 text-[13px] text-white/60">
                {a.status}
                {a.is_active ? ' · Routing on' : ' · Routing paused'}
                {!a.has_prefs_row ? ' · No prefs saved yet (defaults shown)' : ''}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Preview assignments</h2>
        <p className="mt-1 text-[14px] text-white/70">A dry-run plans the assignments. It writes nothing.</p>
        <button
          type="button"
          onClick={() => void doRun(false)}
          disabled={running}
          className="mt-4 w-full rounded-xl bg-[#42E5F7] px-4 py-3 text-[15px] font-bold text-[#060D36] disabled:opacity-50"
        >
          {running ? 'Running…' : 'Preview assignments (dry-run)'}
        </button>
        {run ? (
          <div className="mt-4">
            <p className="text-[14px] font-semibold">
              {run.dry_run ? 'Dry-run plan' : 'Live run'}: {run.assignments.length} assigned ·{' '}
              {run.skipped.length} skipped
            </p>
            <ul className="mt-3 space-y-2">
              {run.assignments.map((a) => (
                <li key={a.lead_id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-3">
                  <p className="text-[14px] font-semibold">
                    {a.target_property || 'Lead'} → @{a.agent_handle}
                  </p>
                  <p className="mt-1 text-[13px] text-white/70">{a.reason}</p>
                </li>
              ))}
              {run.skipped.map((s) => (
                <li key={s.lead_id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-3">
                  <p className="text-[14px] font-semibold">{s.target_property || 'Lead'} — not assigned</p>
                  <p className="mt-1 text-[13px] text-white/70">{s.reason}</p>
                </li>
              ))}
            </ul>
            {run.errors.length > 0 ? (
              <p className="mt-3 text-[14px] text-red-300">{run.errors.length} error(s) — see the run result.</p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Apply live assignments</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Only after a dry-run, and only with Sam&apos;s go for this run. This writes to the routing log and
          assigns the leads.
        </p>
        <button
          type="button"
          onClick={confirmLive}
          disabled={running || !run || run.dry_run === false || run.assignments.length === 0}
          className="mt-4 w-full rounded-xl border border-[#42E5F7] px-4 py-3 text-[15px] font-bold text-[#42E5F7] disabled:opacity-40"
        >
          Apply live assignments
        </button>
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Ready to recycle?</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Leads assigned over 24 hours ago, never claimed, never touched. Candidates only — nothing is
          unassigned automatically.
        </p>
        {summary.recycle_candidates.length === 0 ? (
          <p className="mt-3 text-[14px] text-white/80">No leads are ready to recycle right now.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {summary.recycle_candidates.map((c) => (
              <li key={c.lead_id} className="rounded-xl border border-[#263C6D] bg-[#060D36] p-3">
                <p className="text-[14px]">
                  Assigned {c.hours_since_assigned} hour{c.hours_since_assigned === 1 ? '' : 's'} ago ·{' '}
                  {new Date(c.assigned_at).toLocaleString('en-CA', { timeZone: 'America/Toronto' })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Recent routing</h2>
        {summary.recent_log.length === 0 ? (
          <p className="mt-2 text-[14px] text-white/80">No assignments yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {summary.recent_log.map((r) => (
              <li key={`${r.lead_id}-${r.assigned_at}`} className="text-[14px] text-white/80">
                @{r.agent_handle || 'unknown'} · {r.outcome} ·{' '}
                {new Date(r.assigned_at).toLocaleString('en-CA', { timeZone: 'America/Toronto' })}
                {r.dry_run ? ' · dry-run' : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
