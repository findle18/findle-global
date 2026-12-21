'use client';
// Reports (Phase 6): 12-month commission forecast (entered figures only,
// private CRM), conversion funnel/rates, team leaderboard (owner all,
// agent own row, broker finance-only), source performance, daily-brief
// settings (retained, preview only — no send scheduled). Light soothing
// colours; every data table/list max 5 rows + View more.
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, KpiCard, SectionTitle, ViewMore, tint, useViewMore } from '../ui';
import { PHASE6_MARKER } from '../../../lib/crm-phase6';
import { formatCents } from '../../../lib/crm-phase5';

type Summary = {
  role: string; from: string; to: string; spend_visible: boolean;
  forecast: { months: { month: string; cents: number; count: number; overdueCents: number }[]; totalCents: number; assumptions: string[] };
  conversion: { total: number; counts: { stage: string; count: number }[]; qualifiedPlus: number; closed: number; qualifiedRate: number | null; closedRate: number | null };
  source_performance: { rows: { key: string; source: string; campaign: string; spendCents: number; leads: number; deals: number; closed: number; cplCents: number | null; cpdCents: number | null }[] };
  leaderboard: { userId: string; email: string; role: string; vertical: string; contacts: number; qualifiedPlus: number; closed: number; deals: number; commissionCents: number }[];
  leaderboard_scope: string;
  daily_brief: { enabled: boolean; time: string; weekdays: string[]; send_state: string };
};
const inputCls = 'rounded-xl border border-[rgba(6,13,54,0.14)] bg-white px-3 py-2 text-sm text-[#101828]';
const btnCls = 'rounded-full bg-[#060d36] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

async function phase6(body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again.');
  const res = await fetch('/api/crm/phase6', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Request failed.');
  return j;
}

export default function ReportsPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [brief, setBrief] = useState({ time: '07:30', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], enabled: false });

  const reload = useCallback(async () => {
    try {
      const j = await phase6({ action: 'reports_summary' });
      setData(j); setBrief(j.daily_brief); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load reports.'); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  async function saveBrief() {
    setBusy(true); setMsg(null);
    try {
      await phase6({ action: 'daily_brief_settings', ...brief });
      setMsg('Daily-brief settings saved. Preview only — no send is scheduled.');
      await reload();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Request failed.'); }
    finally { setBusy(false); }
  }

  const months = data?.forecast.months || [];
  const monthView = useViewMore(months.length);
  const funnel = data?.conversion.counts || [];
  const funnelView = useViewMore(funnel.length);
  const board = data?.leaderboard || [];
  const boardView = useViewMore(board.length);
  const sources = data?.source_performance.rows || [];
  const sourceView = useViewMore(sources.length);
  const maxMonth = Math.max(1, ...months.map((m) => m.cents));
  const maxStage = Math.max(1, ...funnel.map((f) => f.count));

  return (
    <div className="space-y-5" data-marker={PHASE6_MARKER}>
      <div>
        <p className={labelCls} style={labelStyle}>Phase 6 · Reports · private CRM only</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Reports</h1>
        <p className="mt-1 text-sm text-[#5B6B8C]">Forecast uses entered commission figures only — no invented pipeline. Test contacts excluded.</p>
      </div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      {msg && <p className="text-sm text-[#0e7490]" role="status">{msg}</p>}
      {!data && !error && <p className="text-sm text-[#5B6B8C]">Loading reports…</p>}

      {data && (
        <>
          <section aria-label="Report totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="12-mo forecast" index={1} href="#forecast" value={formatCents(data.forecast.totalCents)} sub="Entered, unpaid only" />
            <KpiCard label="Contacts" index={6} href="/crm/leads" value={data.conversion.total} sub="Test excluded" />
            <KpiCard label="Qualified+" index={7} href="/crm/pipeline" value={data.conversion.qualifiedRate != null ? `${data.conversion.qualifiedRate}%` : '—'} sub={`${data.conversion.qualifiedPlus} contacts`} />
            <KpiCard label="Closed" index={5} href="/crm/pipeline" value={data.conversion.closedRate != null ? `${data.conversion.closedRate}%` : '—'} sub={`${data.conversion.closed} contacts`} />
          </section>

          <section className={cardCls} aria-label="Commission forecast" id="forecast">
            <SectionTitle index={1}>12-month commission forecast</SectionTitle>
            <div className="mt-4 flex h-36 items-end gap-1.5" role="img"
              aria-label={`Forecast total ${formatCents(data.forecast.totalCents)} over 12 months`}>
              {months.map((m, i) => (
                <div key={m.month} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-t-lg" title={`${m.month}: ${formatCents(m.cents)}`}
                    style={{ height: `${Math.max(3, (m.cents / maxMonth) * 110)}px`, background: tint(i).dot, opacity: 0.75 }} />
                  <span className="text-[10px] text-[#5B6B8C]">{m.month.slice(5)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 max-w-full overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead><tr className="text-[#5B6B8C]">
                  <th className="py-1 pr-2 font-semibold">Month</th>
                  <th className="py-1 pr-2 font-semibold">Forecast</th>
                  <th className="py-1 pr-2 font-semibold">Items</th>
                  <th className="py-1 font-semibold">Of which overdue</th>
                </tr></thead>
                <tbody>
                  {months.slice(0, monthView.shown).map((m, i) => (
                    <tr key={m.month} className="border-t border-[rgba(6,13,54,0.06)]" style={{ background: i % 2 ? tint(i).bg + '55' : undefined }}>
                      <td className="py-2 pr-2 font-semibold text-[#060d36]">{m.month}</td>
                      <td className="py-2 pr-2">{formatCents(m.cents)}</td>
                      <td className="py-2 pr-2">{m.count}</td>
                      <td className="py-2">{m.overdueCents ? formatCents(m.overdueCents) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ViewMore state={monthView} total={months.length} noun="months" />
            <ul className="mt-3 space-y-1 text-[13px] text-[#5B6B8C]">
              {data.forecast.assumptions.map((a) => <li key={a}>• {a}</li>)}
            </ul>
          </section>

          <section className={cardCls} aria-label="Conversion funnel">
            <SectionTitle index={2}>Conversion funnel</SectionTitle>
            <ul className="mt-3 space-y-2 text-sm">
              {funnel.slice(0, funnelView.shown).map((f, i) => (
                <li key={f.stage}>
                  <div className="flex items-center justify-between gap-2">
                    <Link href="/crm/pipeline" className="flex items-center gap-2" aria-label={`Open pipeline (${f.stage})`}><Chip label={f.stage} index={i} /></Link>
                    <span className="font-semibold text-[#060d36]">{f.count}
                      <span className="ml-1 font-normal text-[#5B6B8C]">
                        {data.conversion.total ? `${Math.round((f.count / data.conversion.total) * 1000) / 10}%` : ''}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 h-2.5 rounded-full" style={{ background: tint(i).bg }}>
                    <div className="h-2.5 rounded-full" style={{ width: `${(f.count / maxStage) * 100}%`, background: tint(i).dot, opacity: 0.8 }} />
                  </div>
                </li>
              ))}
            </ul>
            <ViewMore state={funnelView} total={funnel.length} noun="stages" />
          </section>

          <section className={cardCls} aria-label="Team leaderboard">
            <SectionTitle index={4}>Team leaderboard</SectionTitle>
            <p className="mt-1 text-[13px] text-[#5B6B8C]">Scope: {data.leaderboard_scope}. Commission shown is entered amounts for that member.</p>
            {board.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No leaderboard rows in your scope.</p>
              : (
                <div className="mt-3 max-w-full overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead><tr className="text-[#5B6B8C]">
                      <th className="py-1 pr-2 font-semibold">Member</th>
                      <th className="py-1 pr-2 font-semibold">Contacts</th>
                      <th className="py-1 pr-2 font-semibold">Qualified+</th>
                      <th className="py-1 pr-2 font-semibold">Closed</th>
                      <th className="py-1 pr-2 font-semibold">Deals</th>
                      <th className="py-1 font-semibold">Commission (entered)</th>
                    </tr></thead>
                    <tbody>
                      {board.slice(0, boardView.shown).map((r, i) => (
                        <tr key={r.userId} className="border-t border-[rgba(6,13,54,0.06)]" style={{ background: i % 2 ? tint(i).bg + '55' : undefined }}>
                          <td className="py-2 pr-2"><span className="font-semibold text-[#060d36]">{r.email}</span>
                            <span className="block text-[12px] text-[#5B6B8C]">{r.role} · {r.vertical}</span></td>
                          <td className="py-2 pr-2">{r.contacts}</td>
                          <td className="py-2 pr-2">{r.qualifiedPlus}</td>
                          <td className="py-2 pr-2">{r.closed}</td>
                          <td className="py-2 pr-2">{r.deals}</td>
                          <td className="py-2">{formatCents(r.commissionCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            <ViewMore state={boardView} total={board.length} noun="members" />
          </section>

          <section className={cardCls} aria-label="Source performance">
            <SectionTitle index={0}>Source performance ({data.from} to {data.to})</SectionTitle>
            {sources.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No source data in range.</p>
              : (
                <div className="mt-3 max-w-full overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead><tr className="text-[#5B6B8C]">
                      <th className="py-1 pr-2 font-semibold">Source / campaign</th>
                      <th className="py-1 pr-2 font-semibold">Leads</th>
                      <th className="py-1 pr-2 font-semibold">Deals</th>
                      <th className="py-1 pr-2 font-semibold">Closed</th>
                      <th className="py-1 pr-2 font-semibold">Spend</th>
                      <th className="py-1 font-semibold">CPL / CPD</th>
                    </tr></thead>
                    <tbody>
                      {sources.slice(0, sourceView.shown).map((r, i) => (
                        <tr key={r.key} className="border-t border-[rgba(6,13,54,0.06)]" style={{ background: i % 2 ? tint(i).bg + '55' : undefined }}>
                          <td className="py-2 pr-2 font-semibold text-[#060d36]">{r.campaign || r.source}</td>
                          <td className="py-2 pr-2">{r.leads}</td>
                          <td className="py-2 pr-2">{r.deals}</td>
                          <td className="py-2 pr-2">{r.closed}</td>
                          <td className="py-2 pr-2">{data.spend_visible ? formatCents(r.spendCents) : 'Owner only'}</td>
                          <td className="py-2">{r.cplCents != null ? formatCents(r.cplCents) : '—'} / {r.cpdCents != null ? formatCents(r.cpdCents) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            <ViewMore state={sourceView} total={sources.length} noun="sources" />
          </section>

          <section className={cardCls} aria-label="Daily brief settings">
            <SectionTitle index={6}>Daily brief settings</SectionTitle>
            <p className="mt-1 text-[13px] text-[#5B6B8C]">
              Retained from Phase 3: preview only, no send scheduled
              ({data.daily_brief.send_state.replaceAll('_', ' ')}).
              {data.role !== 'owner' ? ' Settings are owner-only.' : ''}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <label>Time <input type="time" aria-label="Daily brief time" value={brief.time}
                disabled={data.role !== 'owner'}
                onChange={(e) => setBrief({ ...brief, time: e.target.value })} className={inputCls} /></label>
              {DAYS.map((d) => (
                <label key={d} className="flex items-center gap-1">
                  <input type="checkbox" aria-label={`Brief on ${d}`} disabled={data.role !== 'owner'}
                    checked={brief.weekdays.includes(d)}
                    onChange={(e) => setBrief({ ...brief, weekdays: e.target.checked ? [...brief.weekdays, d] : brief.weekdays.filter((x) => x !== d) })} />
                  {d}
                </label>
              ))}
              <label className="flex items-center gap-1">
                <input type="checkbox" aria-label="Daily brief enabled" disabled={data.role !== 'owner'}
                  checked={brief.enabled} onChange={(e) => setBrief({ ...brief, enabled: e.target.checked })} />
                Enabled (dry-run)
              </label>
            </div>
            {data.role === 'owner' && (
              <button className={`${btnCls} mt-3`} disabled={busy} onClick={saveBrief}>Save daily-brief settings</button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
