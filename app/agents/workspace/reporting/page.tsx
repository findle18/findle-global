// Findle Experts — /agents/workspace/reporting, CRM item 3 (2026-11-26).
// The agent's own pipeline + reporting: where their leads are, what
// is moving, and what needs them today. Numbers come from
// GET /api/agent/reporting — the agent sees only their own rows.
// One question per panel, plain-English headings, big numbers, no
// paragraphs. Pipeline rows link to the agent's pipeline list,
// filtered to that stage where the pipeline supports it.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import type { AgentReport } from '../../../../lib/agent-reporting';
import {
  AMBER,
  ConversionList,
  CYAN,
  GREEN,
  Panel,
  PipelineBars,
  RED,
  SpeedValue,
  StatCard,
  VIOLET,
} from '../../../components/reporting/ReportingPanels';

// Stages the agent pipeline list can filter on (lib/agent-side
// AGENT_LEAD_STAGES). Other CRM stages link to the unfiltered list —
// the stage filter there is one tap away.
const PIPELINE_FILTERABLE = new Set(['New', 'Contacted', 'Qualified', 'Closed']);

function pipelineHref(stage: string): string | null {
  if (PIPELINE_FILTERABLE.has(stage)) {
    return `/agents/workspace/pipeline?stage=${encodeURIComponent(stage)}`;
  }
  return '/agents/workspace/pipeline';
}

type ReportingData = {
  agent_profile_id: string;
  report: AgentReport;
  generatedAt: string;
};

export default function AgentReportingPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [data, setData] = useState<ReportingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const token = await agentAccessToken();
    if (!token) return;
    const res = await fetch('/api/agent/reporting', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json()) as ReportingData & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load reporting.');
    setData(json);
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const g = await loadAgentGate();
        setGate(g);
        if (g.kind === 'signin') {
          router.push('/agents/login?next=/agents/workspace/reporting');
          return;
        }
        if (g.kind === 'ok') await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load reporting.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [load, router]);

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Reporting</h1>
        <p className="mt-2 text-white/70">{error || 'Loading your numbers…'}</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Reporting</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation — your numbers will appear here once active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">
            Request an agent profile →
          </Link>
        </p>
      </div>
    );
  }

  const r = data?.report;
  if (!r) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Reporting</h1>
        <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">
          {error || 'Could not load reporting.'}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-8">
      <div>
        <h1 className="text-[26px] font-bold">Reporting</h1>
        <p className="mt-1 text-[14px] text-white/70">Your pipeline, in numbers. Only your leads.</p>
      </div>
      {error ? (
        <p className="rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p>
      ) : null}

      {/* ── Where are my leads? ─────────────────────────────────────── */}
      <section aria-label="Where are my leads">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard label="Total leads" value={String(r.totalLeads)} caption="All time" accent={CYAN} href="/agents/workspace/pipeline" />
          <StatCard label="Qualified" value={String(r.qualified)} caption="In the pipeline" accent={AMBER} href={pipelineHref('Qualified')} />
          <StatCard label="Closed" value={String(r.closed)} caption="All time" accent={GREEN} href={pipelineHref('Closed')} />
          <StatCard label="Lead → Closed" value={`${r.leadToClosedPct}%`} caption="Closed of all leads" accent={VIOLET} />
        </div>
        <Panel title="Where are my leads?" accent={CYAN} className="mt-4">
          <PipelineBars pipeline={r.pipeline} hrefForStage={pipelineHref} />
        </Panel>
      </section>

      {/* ── What is moving? ─────────────────────────────────────────── */}
      <Panel title="What is moving?" accent={VIOLET}>
        <ConversionList conversions={r.conversions} leadToClosedPct={r.leadToClosedPct} />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-5">
          <div className="bg-[#060D36] rounded-xl px-4 py-3">
            <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{r.touchesThisWeek}</div>
            <div className="text-[12px] text-[#9A9CA8] mt-1">Touches · last 7 days</div>
          </div>
          <div className="bg-[#060D36] rounded-xl px-4 py-3">
            <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{r.leadsTouchedThisWeek}</div>
            <div className="text-[12px] text-[#9A9CA8] mt-1">Leads touched · 7 days</div>
          </div>
          <div className="bg-[#060D36] rounded-xl px-4 py-3">
            <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{r.dealsInProgress}</div>
            <div className="text-[12px] text-[#9A9CA8] mt-1">Deals in progress</div>
          </div>
          <div className="bg-[#060D36] rounded-xl px-4 py-3">
            <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">
              <SpeedValue days={r.medianDaysToFirstTouch} />
            </div>
            <div className="text-[12px] text-[#9A9CA8] mt-1">
              Median days to first touch{r.medianDaysToFirstTouch === null ? ' · no data yet' : ''}
            </div>
          </div>
          <div className="bg-[#060D36] rounded-xl px-4 py-3">
            <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">
              <SpeedValue days={r.medianDaysToQualified} />
            </div>
            <div className="text-[12px] text-[#9A9CA8] mt-1">
              Median days to Qualified{r.medianDaysToQualified === null ? ' · no data yet' : ''}
            </div>
          </div>
          <div className="bg-[#060D36] rounded-xl px-4 py-3">
            <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{r.enrolmentsActive}</div>
            <div className="text-[12px] text-[#9A9CA8] mt-1">Leads in follow-up</div>
          </div>
        </div>
        <div className="mt-4 text-[12px] text-[#9A9CA8]">
          Appointments: <span className="font-bold text-[#FFFFFF]">{r.appointments}</span>
          {r.appointments > 0 ? ` · ${r.appointmentsCompleted} completed (${r.appointmentsCompletionPct}%)` : ' · none booked yet'}.{' '}
          <Link href="/agents/workspace/appointments" className="text-[#42E5F7] underline">Appointments →</Link>{' '}
          <Link href="/agents/workspace/sequences" className="text-[#42E5F7] underline">Follow-up sequences →</Link>
        </div>
      </Panel>

      {/* ── What needs me today? ────────────────────────────────────── */}
      <Panel title="What needs me today?" accent={RED}>
        <div className="grid grid-cols-2 gap-4 mt-5">
          <StatCard
            label="Tasks due"
            value={String(r.tasksDue)}
            caption="Due today or earlier"
            accent={r.tasksDue > 0 ? RED : GREEN}
            href="/agents/workspace/tasks"
          />
          <StatCard
            label="Tasks overdue"
            value={String(r.tasksOverdue)}
            caption="Due before today"
            accent={r.tasksOverdue > 0 ? RED : GREEN}
            href="/agents/workspace/tasks"
          />
        </div>
        {r.tasksDue === 0 && (
          <div className="mt-4 text-[15px] text-[#D9D9D9]">
            <span className="text-[22px] font-bold text-[#7EE2A8]">✓ Nothing waiting</span>
            <span className="block text-[13px] text-[#9A9CA8] mt-1">No task is due.</span>
          </div>
        )}
        {r.enrolmentsPaused > 0 && (
          <div className="mt-4 text-[13px] text-[#9A9CA8]">
            {r.enrolmentsPaused} follow-up{r.enrolmentsPaused === 1 ? '' : 's'} paused.{' '}
            <Link href="/agents/workspace/sequences" className="text-[#42E5F7] underline">
              Review →
            </Link>
          </div>
        )}
      </Panel>

      <div className="text-[12px] text-[#9A9CA8]">
        Counts cover consented leads only. Median days show “—” until a lead has both an assignment and a
        first touch.
      </div>
    </div>
  );
}
