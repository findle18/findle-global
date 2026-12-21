// Findle Experts — Shared reporting panels, CRM item 3 (2026-11-26).
// Presentational only: no fetching, no hooks. The agent reporting
// page and the admin reporting page both render these, so the two
// views cannot drift apart. Visual language copied from the HQ CRM
// dashboard (app/admin/crm/Dashboard.tsx): same navy panels, same
// stage colours, same big-number cards, plain-English headings, one
// question per panel, no paragraphs.
import React from 'react';
import type { AgentReport, ConversionRow, PipelineRow } from '../../../lib/agent-reporting';

export const CYAN = '#42E5F7';
export const GREEN = '#7EE2A8';
export const RED = '#FF6B6B';
export const AMBER = '#F2C14E';
export const MUTED = '#8B93B8';
export const VIOLET = '#A78BFA';

// One colour per pipeline stage — the same map as the HQ dashboard.
export const STAGE_COLORS: Record<string, string> = {
  New: '#42E5F7',
  'Contact requested': '#60A5FA',
  Contacted: '#2DD4BF',
  'Consultation scheduled': '#A78BFA',
  Qualified: '#F2C14E',
  'Actively searching': '#FB923C',
  'Offer preparation': '#FB7185',
  'Under contract': '#E879F9',
  Closed: '#7EE2A8',
  Nurture: '#8B93B8',
};

export function Panel({
  title,
  accent = CYAN,
  right,
  children,
  className = '',
}: {
  title: string;
  accent?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 sm:p-6 shadow-[0_12px_32px_rgba(2,6,32,0.45)] ${className}`}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h3 className="flex items-center gap-2.5 text-[19px] leading-6 font-bold text-[#FFFFFF]">
          <span className="inline-block h-3 w-3 rounded-[4px] shrink-0" style={{ background: accent }} />
          {title}
        </h3>
        {right}
      </div>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  caption,
  accent,
  href,
}: {
  label: string;
  value: string;
  caption?: string;
  accent: string;
  href?: string | null;
}) {
  const inner = (
    <>
      <div className="flex items-center gap-2 text-[14px] font-bold text-[#FFFFFF]">
        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: accent }} />
        {label}
      </div>
      <div className="text-[48px] leading-none font-bold text-[#FFFFFF] mt-3">{value}</div>
      {caption && <div className="text-[12px] leading-4 text-[#9A9CA8] mt-2">{caption}</div>}
    </>
  );
  const cls =
    'block w-full text-left bg-[#0E144E] border border-[#263C6D] rounded-2xl px-5 py-5 shadow-[0_12px_32px_rgba(2,6,32,0.45)]';
  const style = { borderTop: `4px solid ${accent}` };
  if (href) {
    return (
      <a href={href} className={`${cls} hover:border-[#42E5F7] transition-colors`} style={style}>
        {inner}
      </a>
    );
  }
  return (
    <div className={cls} style={style}>
      {inner}
    </div>
  );
}

/** Pipeline bars: one row per stage, count + share of pipeline. Each
 *  row links to the underlying leads when hrefForStage returns a URL. */
export function PipelineBars({
  pipeline,
  hrefForStage,
}: {
  pipeline: PipelineRow[];
  hrefForStage?: (stage: string) => string | null;
}) {
  const max = Math.max(...pipeline.map((r) => r.count), 1);
  return (
    <div className="space-y-4 mt-5">
      {pipeline.map((row) => {
        const href = hrefForStage ? hrefForStage(row.stage) : null;
        const color = STAGE_COLORS[row.stage] || CYAN;
        const body = (
          <>
            <div className="flex justify-between items-baseline gap-2 text-[14px]">
              <span className="flex items-center gap-2 font-semibold text-[#FFFFFF] min-w-0">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: color }} />
                <span className="truncate group-hover:underline">{row.stage}</span>
                {row.stage === 'Nurture' && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#060D36] text-[#9A9CA8] shrink-0">
                    parked
                  </span>
                )}
              </span>
              <span className="text-[#D9D9D9] shrink-0">
                <span className="font-bold text-[#FFFFFF]">{row.count}</span>
                {' · '}
                <span>{row.sharePct}% of all</span>
              </span>
            </div>
            <div className="h-5 bg-[#060D36] rounded-full mt-2 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(row.count > 0 ? 1.5 : 0, (row.count / max) * 100)}%`,
                  background: color,
                  opacity: row.stage === 'Nurture' ? 0.55 : 1,
                }}
              />
            </div>
          </>
        );
        if (href) {
          return (
            <a key={row.stage} href={href} className="block w-full text-left group cursor-pointer">
              {body}
            </a>
          );
        }
        return (
          <div key={row.stage} className="w-full text-left">
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** Conversion: cumulative reach between funnel milestones, plus the
 *  overall lead-to-closed rate. Zero denominators show 0%, never a
 *  placeholder. */
export function ConversionList({
  conversions,
  leadToClosedPct,
}: {
  conversions: ConversionRow[];
  leadToClosedPct: number;
}) {
  return (
    <div className="space-y-3 mt-5">
      {conversions.map((c) => (
        <div
          key={`${c.from}-${c.to}`}
          className="flex items-center justify-between gap-3 bg-[#060D36] rounded-xl px-4 py-3"
        >
          <span className="text-[14px] font-semibold text-[#FFFFFF] min-w-0">
            {c.from} <span className="text-[#8B93B8]">→</span> {c.to}
            <span className="block text-[12px] font-normal text-[#9A9CA8] mt-0.5">
              {c.reachedTo} of {c.reachedFrom} reached {c.to}
            </span>
          </span>
          <span
            className="text-[22px] leading-none font-bold shrink-0"
            style={{ color: c.pct > 0 ? GREEN : MUTED }}
          >
            {c.pct}%
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between gap-3 bg-[#060D36] rounded-xl px-4 py-3 border border-[#42E5F7]/40">
        <span className="text-[14px] font-bold text-[#FFFFFF] min-w-0">Lead → Closed</span>
        <span
          className="text-[22px] leading-none font-bold shrink-0"
          style={{ color: leadToClosedPct > 0 ? GREEN : MUTED }}
        >
          {leadToClosedPct}%
        </span>
      </div>
    </div>
  );
}

/** Speed: median days, or an honest "no data yet" when null. */
export function SpeedValue({ days }: { days: number | null }) {
  if (days === null) return <span className="text-[#8B93B8]">—</span>;
  return <span>{days}d</span>;
}

/** One agent's report as a card (admin view). Links to the CRM list
 *  filtered to that agent's stage when hrefForStage is given. */
export function AgentReportCard({
  report,
  hrefForStage,
  hrefAll,
}: {
  report: AgentReport;
  hrefForStage?: (stage: string) => string | null;
  hrefAll?: string;
}) {
  return (
    <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 sm:p-6 shadow-[0_12px_32px_rgba(2,6,32,0.45)]">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h3 className="text-[19px] leading-6 font-bold text-[#FFFFFF] min-w-0 truncate">
          {report.agent_label}
        </h3>
        {hrefAll && (
          <a
            href={hrefAll}
            className="shrink-0 px-3 py-1.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[12px] font-bold"
          >
            See leads
          </a>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3 mt-4">
        <div>
          <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{report.totalLeads}</div>
          <div className="text-[12px] text-[#9A9CA8] mt-1">Leads</div>
        </div>
        <div>
          <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{report.qualified}</div>
          <div className="text-[12px] text-[#9A9CA8] mt-1">Qualified</div>
        </div>
        <div>
          <div className="text-[28px] leading-none font-bold" style={{ color: report.closed > 0 ? GREEN : '#FFFFFF' }}>
            {report.closed}
          </div>
          <div className="text-[12px] text-[#9A9CA8] mt-1">Closed</div>
        </div>
        <div>
          <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{report.leadToClosedPct}%</div>
          <div className="text-[12px] text-[#9A9CA8] mt-1">Lead → Closed</div>
        </div>
        <div>
          <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">{report.touchesThisWeek}</div>
          <div className="text-[12px] text-[#9A9CA8] mt-1">Touches · 7 days</div>
        </div>
        <div>
          <div className="text-[28px] leading-none font-bold text-[#FFFFFF]">
            <SpeedValue days={report.medianDaysToFirstTouch} />
          </div>
          <div className="text-[12px] text-[#9A9CA8] mt-1">Median days to first touch</div>
        </div>
      </div>
      <PipelineBars pipeline={report.pipeline} hrefForStage={hrefForStage} />
      <div className="flex flex-wrap gap-x-5 gap-y-1 mt-4 text-[12px] text-[#9A9CA8]">
        <span>
          Tasks due: <span className="font-bold text-[#FFFFFF]">{report.tasksDue}</span>
          {report.tasksOverdue > 0 && (
            <span className="font-bold" style={{ color: RED }}>
              {' '}
              ({report.tasksOverdue} overdue)
            </span>
          )}
        </span>
        <span>
          In follow-up: <span className="font-bold text-[#FFFFFF]">{report.enrolmentsActive}</span>
        </span>
        <span>
          Deals in progress: <span className="font-bold text-[#FFFFFF]">{report.dealsInProgress}</span>
        </span>
      </div>
    </div>
  );
}
