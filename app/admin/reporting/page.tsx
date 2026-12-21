// Findle Experts — /admin/reporting, CRM item 3 (2026-11-26).
// Admin-only (proxy.ts gates /admin/* on a session cookie; this page
// also checks app_metadata.role === 'admin' like the other admin
// pages). HQ roll-up + one card per agent, on one page. Numbers come
// from GET /api/admin/reporting. Agent cards link to the CRM list,
// filtered to that stage; the HQ card links to the unfiltered list.
// Mobile-first: stacked cards, big numbers, no tables, no horizontal
// overflow at 390px — the same layout as /admin/sequences.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import type { AgentReport } from '../../../lib/agent-reporting';
import type { ImportLogRow } from '../../../lib/agent-lead-import';
import { ImportLogTable } from '../../components/import/ImportPanels';
import {
  AgentReportCard,
  AMBER,
  CYAN,
  GREEN,
  Panel,
  StatCard,
  VIOLET,
} from '../../components/reporting/ReportingPanels';

type ReportingData = {
  scope: 'admin';
  agents: AgentReport[];
  hq: AgentReport;
  generatedAt: string;
};

export default function AdminReportingPage() {
  const router = useRouter();
  const [data, setData] = useState<ReportingData | null>(null);
  const [imports, setImports] = useState<ImportLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    const res = await fetch('/api/admin/reporting', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as ReportingData & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load reporting.');
    setData(json);
    // Lead imports (item 5): HQ sees every agent's import log. A
    // failure here never blocks the reporting numbers.
    try {
      const impRes = await fetch('/api/admin/imports', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const impJson = (await impRes.json()) as { imports?: ImportLogRow[] };
      if (impRes.ok) setImports(impJson.imports || []);
    } catch {
      // Leave the log empty; the numbers above still stand.
    }
  }, []);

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
        setError(err instanceof Error ? err.message : 'Could not load reporting.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [load, router]);

  if (loading || !data) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 text-white">
        <h1 className="text-[26px] font-bold">Reporting</h1>
        <p className="mt-2 text-white/70">{error || 'Loading the numbers…'}</p>
      </main>
    );
  }

  const hq = data.hq;
  const crmStageHref = (stage: string) =>
    `/crm/pipeline?stage=${encodeURIComponent(stage)}`;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-white">
      <div className="space-y-8">
        <div>
          <h1 className="text-[26px] font-bold">Reporting</h1>
          <p className="mt-1 text-[14px] text-white/70">Every agent, on one page. HQ first.</p>
        </div>
        {error ? (
          <p className="rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p>
        ) : null}

        {/* ── HQ roll-up ──────────────────────────────────────────── */}
        <section aria-label="All agents">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <StatCard label="Total leads" value={String(hq.totalLeads)} caption="All agents" accent={CYAN} href="/crm" />
            <StatCard label="Qualified" value={String(hq.qualified)} caption="In the pipeline" accent={AMBER} href={crmStageHref('Qualified')} />
            <StatCard label="Closed" value={String(hq.closed)} caption="All time" accent={GREEN} href={crmStageHref('Closed')} />
            <StatCard label="Lead → Closed" value={`${hq.leadToClosedPct}%`} caption="Closed of all leads" accent={VIOLET} />
          </div>
          <Panel title="All agents" accent={CYAN} className="mt-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-5">
              <div className="bg-[#060D36] rounded-xl px-4 py-3">
                <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{hq.touchesThisWeek}</div>
                <div className="text-[12px] text-[#9A9CA8] mt-1">Touches · last 7 days</div>
              </div>
              <div className="bg-[#060D36] rounded-xl px-4 py-3">
                <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{hq.dealsInProgress}</div>
                <div className="text-[12px] text-[#9A9CA8] mt-1">Deals in progress</div>
              </div>
              <div className="bg-[#060D36] rounded-xl px-4 py-3">
                <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{hq.enrolmentsActive}</div>
                <div className="text-[12px] text-[#9A9CA8] mt-1">Leads in follow-up</div>
              </div>
              <div className="bg-[#060D36] rounded-xl px-4 py-3">
                <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">
                  {hq.medianDaysToFirstTouch === null ? '—' : `${hq.medianDaysToFirstTouch}d`}
                </div>
                <div className="text-[12px] text-[#9A9CA8] mt-1">
                  Median days to first touch{hq.medianDaysToFirstTouch === null ? ' · no data yet' : ''}
                </div>
              </div>
              <div className="bg-[#060D36] rounded-xl px-4 py-3">
                <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">
                  {hq.medianDaysToQualified === null ? '—' : `${hq.medianDaysToQualified}d`}
                </div>
                <div className="text-[12px] text-[#9A9CA8] mt-1">
                  Median days to Qualified{hq.medianDaysToQualified === null ? ' · no data yet' : ''}
                </div>
              </div>
              <div className="bg-[#060D36] rounded-xl px-4 py-3">
                <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{hq.tasksDue}</div>
                <div className="text-[12px] text-[#9A9CA8] mt-1">
                  Tasks due{hq.tasksOverdue > 0 ? ` · ${hq.tasksOverdue} overdue` : ''}
                </div>
              </div>
            </div>
            <div className="mt-4 text-[12px] text-[#9A9CA8]">
              Appointments: <span className="font-bold text-[#FFFFFF]">{hq.appointments}</span>
              {hq.appointments > 0 ? ` · ${hq.appointmentsCompleted} completed (${hq.appointmentsCompletionPct}%)` : ' · none booked yet'}.{' '}
              <a href="/admin/appointments" className="text-[#42E5F7] underline">Appointments →</a>
            </div>
          </Panel>
        </section>

        {/* ── Per-agent cards ─────────────────────────────────────── */}
        <section aria-label="Per agent">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8B93B8]">Per agent</h2>
          {data.agents.length === 0 ? (
            <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl px-5 py-6 mt-3 text-[15px] text-[#D9D9D9]">
              No agents with leads yet. Founding pilot agents are still to be named.
            </div>
          ) : (
            <div className="space-y-4 mt-3">
              {data.agents.map((a) => (
                <AgentReportCard
                  key={a.agent_profile_id ?? 'unassigned'}
                  report={a}
                  hrefForStage={crmStageHref}
                  hrefAll="/crm"
                />
              ))}
            </div>
          )}
        </section>

        {/* ── Lead imports (item 5) ─────────────────────────────────── */}
        <section aria-label="Lead imports">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8B93B8]">Lead imports</h2>
          <div className="mt-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
            <p className="text-[14px] text-white/70">
              Every confirmed CSV import, all agents. Only consented rows ever import.
            </p>
            <ImportLogTable imports={imports} />
          </div>
        </section>

        <div className="text-[12px] text-[#9A9CA8]">
          Counts cover consented leads only. Conversion is cumulative reach — of the leads that got as far
          as one stage, how many got as far as the next. Median days show “—” until leads have both an
          assignment and a first touch; days to Qualified need stage history, which is not recorded yet.
          {' '}<a href="/admin/appointments" className="text-[#42E5F7] underline">Appointments →</a>
        </div>
      </div>
    </main>
  );
}
