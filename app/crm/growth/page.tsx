'use client';
// Growth (Phase 6): spend/leads/CPL/CPD by source+campaign+date range,
// Meta/Google sync GATED OFF (Meta automation stopped Sep 22, 2026 — no
// account connected), owner-only manual/CSV spend + lead-source import,
// routing summary, re-engagement scanner and referral engine (dry-run
// tasks/drafts only, nothing sent). Light soothing colours, max 5 rows.
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, KpiCard, SectionTitle, ViewMore, tint, useViewMore } from '../ui';
import { DRY_RUN_COPY, PHASE6_MARKER, SYNC_GATE_COPY } from '../../../lib/crm-phase6';
import { formatCents } from '../../../lib/crm-phase5';

type Perf = { key: string; source: string; campaign: string; spendCents: number; leads: number; deals: number; closed: number; cplCents: number | null; cpdCents: number | null };
type Hit = { contactId: string; name: string; kind: string; reason: string; score?: number; dueDate?: string; draft: string };
type Summary = {
  role: string; from: string; to: string; spend_visible: boolean; spend_note: string | null;
  performance: { rows: Perf[]; totals: Perf };
  routing: { rules: { id: string; name: string; enabled: boolean; vertical: string; source: string | null; area: string | null; assignees: number; timeout_seconds: number }[]; fallback: string };
  scanner: { hits: Hit[]; excluded: number };
  referral: { hits: Hit[]; excluded: number; sources: { source: string; count: number }[] };
  drafts: { id: string; kind: string; status: string | null; detail: Record<string, unknown> | null; created_at: string }[];
  finance_funnel: null | {
    totals: { financeViews?: number; projectViews: number; ctaClicks: number; readinessStarts: number; readinessCompletes: number; intros: number; bookedClicks: number; applications: number; funded: number };
    bySource: { key: string; label: string; ctaClicks: number; readinessStarts: number; readinessCompletes: number; intros: number; bookedClicks: number }[];
    byProject: { key: string; label: string; projectViews: number; ctaClicks: number; readinessCompletes: number; intros: number; applications: number; funded: number }[];
  };
  finance_funnel_note?: string;
};
const inputCls = 'w-full rounded-xl border border-[rgba(6,13,54,0.14)] bg-white px-3 py-2 text-sm text-[#101828]';
const btnCls = 'rounded-full bg-[#060d36] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';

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

export default function GrowthPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [spendCsv, setSpendCsv] = useState('date,source,campaign,amount\n');
  const [leadCsv, setLeadCsv] = useState('name,email,phone,source,campaign,consent_service,consent_marketing\n');
  const [manual, setManual] = useState({ date: '', source: '', campaign: '', amount: '' });
  const [contactSearch, setContactSearch] = useState('');
  const [contactResults, setContactResults] = useState<{ id: string; name: string | null }[]>([]);
  const [referralForm, setReferralForm] = useState({ contactId: '', source: '' });

  const reload = useCallback(async (f?: string, t?: string) => {
    try {
      const j = await phase6({ action: 'growth_summary', from: f || undefined, to: t || undefined });
      setData(j); setFrom(j.from); setTo(j.to); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load growth data.'); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true); setMsg(null);
    try {
      const j = await phase6(body);
      setMsg(`${done} ${JSON.stringify({ imported: j.imported, deduped: j.deduped, created: j.created, hits: j.hits, excluded: j.excluded, excluded_test: j.excluded_test, errors: j.errors?.length ? j.errors : undefined })}`);
      await reload(from, to);
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Request failed.'); }
    finally { setBusy(false); }
  }
  async function searchContacts(q: string) {
    setContactSearch(q);
    if (q.trim().length < 2) { setContactResults([]); return; }
    const { data: rows } = await supabase.from('crm_contacts')
      .select('id, name').ilike('name', `%${q.trim()}%`).limit(20);
    setContactResults(rows || []);
  }

  const perfRows = data?.performance.rows || [];
  const perfView = useViewMore(perfRows.length, `${from}-${to}`);
  const scanView = useViewMore(data?.scanner.hits.length || 0);
  const refView = useViewMore(data?.referral.hits.length || 0);
  const refSrcView = useViewMore(data?.referral.sources.length || 0);
  const ruleView = useViewMore(data?.routing.rules.length || 0);
  const draftView = useViewMore(data?.drafts.length || 0);
  const contactView = useViewMore(contactResults.length, contactSearch);
  const funnelSrcView = useViewMore(data?.finance_funnel?.bySource.length || 0);
  const funnelProjView = useViewMore(data?.finance_funnel?.byProject.length || 0);
  const totals = data?.performance.totals;
  const isOwner = data?.role === 'owner';

  return (
    <div className="space-y-5" data-marker={PHASE6_MARKER}>
      <div>
        <p className={labelCls} style={labelStyle}>Phase 6 · Growth · gated sync, dry-run actions</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Growth</h1>
        <p className="mt-1 text-sm text-[#5B6B8C]">{DRY_RUN_COPY}</p>
      </div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      {msg && <p className="break-words text-sm text-[#0e7490]" role="status">{msg}</p>}
      {!data && !error && <p className="text-sm text-[#5B6B8C]">Loading growth data…</p>}

      {data && totals && (
        <>
          <section aria-label="Date range" className={cardCls}>
            <SectionTitle index={0}>Date range</SectionTitle>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-sm">From<input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
              <label className="text-sm">To<input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></label>
              <button className={btnCls} disabled={busy} onClick={() => reload(from, to)}>Apply range</button>
            </div>
            <p className="mt-2 text-[13px] text-[#5B6B8C]">Spend, leads and deals below all use this same range ({data.from} to {data.to}). Test contacts excluded.</p>
          </section>

          <section aria-label="Growth totals" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <KpiCard label="Spend (entered)" index={0} href="#growth-import" value={data.spend_visible ? formatCents(totals.spendCents) : 'Owner only'} />
            <KpiCard label="Leads" index={1} href="/crm/leads" value={totals.leads} />
            <KpiCard label="Deals" index={2} href="/crm/deals" value={totals.deals} />
            <KpiCard label="Cost / lead" index={3} value={totals.cplCents != null ? formatCents(totals.cplCents) : '—'} sub="Needs entered spend + leads" />
            <KpiCard label="Cost / deal" index={4} value={totals.cpdCents != null ? formatCents(totals.cpdCents) : '—'} sub="Needs entered spend + deals" />
          </section>
          {data.spend_note && <p className="text-sm text-[#5B6B8C]">{data.spend_note}</p>}

          <section className={cardCls} aria-label="Findle Finance funnel">
            <SectionTitle index={2}>Findle Finance funnel</SectionTitle>
            <p className="mt-1 text-[13px] text-[#5B6B8C]">
              {data.finance_funnel_note || 'Counts only — no financial values.'}{' '}
              <Link href="/finance/readiness" className="font-semibold text-[#0e7490] underline">Readiness check</Link>
              {' · '}
              <Link href="/admin/finance" className="font-semibold text-[#0e7490] underline">Delivery queue</Link>
            </p>
            {!data.finance_funnel ? (
              <p className="mt-3 text-sm text-[#5B6B8C]">Finance funnel is owner/broker only.</p>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {([
                    ['Finance views', data.finance_funnel.totals.financeViews ?? 0],
                    ['Project views', data.finance_funnel.totals.projectViews],
                    ['CTA clicks', data.finance_funnel.totals.ctaClicks],
                    ['Readiness starts', data.finance_funnel.totals.readinessStarts],
                    ['Readiness completes', data.finance_funnel.totals.readinessCompletes],
                    ['Intros', data.finance_funnel.totals.intros],
                    ['Booked clicks*', data.finance_funnel.totals.bookedClicks],
                    ['Applications', data.finance_funnel.totals.applications],
                    ['Funded', data.finance_funnel.totals.funded],
                  ] as [string, number][]).map(([label, value], i) => (
                    <div key={label} className="rounded-2xl border border-[rgba(6,13,54,0.08)] p-3" style={{ background: tint(i).bg }}>
                      <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: tint(i).text }}>{label}</div>
                      <div className="mt-1 text-[24px] font-bold text-[#060d36]">{value}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[12px] text-[#5B6B8C]">*Calendly click only — bookings are not confirmed back to Findle yet. Zeros are honest: tracking starts with this upgrade.</p>
                <h3 className="mt-5 text-sm font-bold text-[#060d36]">By source</h3>
                {data.finance_funnel.bySource.length === 0
                  ? <p className="mt-1 text-sm text-[#5B6B8C]">No finance funnel activity in this range.</p>
                  : (
                    <div className="mt-2 max-w-full overflow-x-auto">
                      <table className="w-full min-w-[560px] text-left text-sm">
                        <thead><tr className="text-[#5B6B8C]"><th className="py-1 pr-2">Source</th><th className="py-1 pr-2">CTA</th><th className="py-1 pr-2">Starts</th><th className="py-1 pr-2">Completes</th><th className="py-1 pr-2">Intros</th><th className="py-1">Booked clicks</th></tr></thead>
                        <tbody>
                          {data.finance_funnel.bySource.slice(0, funnelSrcView.shown).map((r, i) => (
                            <tr key={r.key} className="border-t border-[rgba(6,13,54,0.06)]" style={{ background: i % 2 ? tint(i).bg + '55' : undefined }}>
                              <td className="py-2 pr-2 font-semibold text-[#060d36]">{r.label}</td>
                              <td className="py-2 pr-2">{r.ctaClicks}</td><td className="py-2 pr-2">{r.readinessStarts}</td>
                              <td className="py-2 pr-2">{r.readinessCompletes}</td><td className="py-2 pr-2">{r.intros}</td>
                              <td className="py-2">{r.bookedClicks}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <ViewMore state={funnelSrcView} total={data.finance_funnel.bySource.length} noun="sources" />
                    </div>
                  )}
                <h3 className="mt-5 text-sm font-bold text-[#060d36]">By project</h3>
                {data.finance_funnel.byProject.length === 0
                  ? <p className="mt-1 text-sm text-[#5B6B8C]">No project-attributed finance activity in this range.</p>
                  : (
                    <div className="mt-2 max-w-full overflow-x-auto">
                      <table className="w-full min-w-[560px] text-left text-sm">
                        <thead><tr className="text-[#5B6B8C]"><th className="py-1 pr-2">Project</th><th className="py-1 pr-2">Views</th><th className="py-1 pr-2">CTA</th><th className="py-1 pr-2">Completes</th><th className="py-1 pr-2">Intros</th><th className="py-1 pr-2">Applications</th><th className="py-1">Funded</th></tr></thead>
                        <tbody>
                          {data.finance_funnel.byProject.slice(0, funnelProjView.shown).map((r, i) => (
                            <tr key={r.key} className="border-t border-[rgba(6,13,54,0.06)]" style={{ background: i % 2 ? tint(i).bg + '55' : undefined }}>
                              <td className="py-2 pr-2 font-semibold text-[#060d36]">{r.label}</td>
                              <td className="py-2 pr-2">{r.projectViews}</td><td className="py-2 pr-2">{r.ctaClicks}</td>
                              <td className="py-2 pr-2">{r.readinessCompletes}</td><td className="py-2 pr-2">{r.intros}</td>
                              <td className="py-2 pr-2">{r.applications}</td><td className="py-2">{r.funded}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <ViewMore state={funnelProjView} total={data.finance_funnel.byProject.length} noun="projects" />
                    </div>
                  )}
              </>
            )}
          </section>

          <section className={cardCls} aria-label="Source and campaign performance">
            <SectionTitle index={1}>Spend, leads and cost by source / campaign</SectionTitle>
            {perfRows.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No leads, deals or entered spend in this range.</p>
              : (
                <div className="mt-3 max-w-full overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead><tr className="text-[#5B6B8C]">
                      <th className="py-1 pr-2 font-semibold">Source / campaign</th>
                      <th className="py-1 pr-2 font-semibold">Spend</th>
                      <th className="py-1 pr-2 font-semibold">Leads</th>
                      <th className="py-1 pr-2 font-semibold">Deals</th>
                      <th className="py-1 pr-2 font-semibold">CPL</th>
                      <th className="py-1 font-semibold">CPD</th>
                    </tr></thead>
                    <tbody>
                      {perfRows.slice(0, perfView.shown).map((r, i) => (
                        <tr key={r.key} className="border-t border-[rgba(6,13,54,0.06)]" style={{ background: i % 2 ? tint(i).bg + '55' : undefined }}>
                          <td className="py-2 pr-2"><span className="font-semibold text-[#060d36]">{r.campaign || r.source}</span>
                            {r.campaign && <span className="block text-[12px] text-[#5B6B8C]">{r.source}</span>}</td>
                          <td className="py-2 pr-2">{data.spend_visible ? formatCents(r.spendCents) : '—'}</td>
                          <td className="py-2 pr-2">{r.leads}</td>
                          <td className="py-2 pr-2">{r.deals}</td>
                          <td className="py-2 pr-2">{r.cplCents != null ? formatCents(r.cplCents) : '—'}</td>
                          <td className="py-2">{r.cpdCents != null ? formatCents(r.cpdCents) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            <ViewMore state={perfView} total={perfRows.length} noun="sources" />
          </section>

          <section className={cardCls} aria-label="Meta and Google sync">
            <SectionTitle index={3}>Meta + Google lead sync</SectionTitle>
            <div className="mt-2 flex flex-wrap gap-2">
              <Chip label="Meta: gated OFF" index={3} />
              <Chip label="Google: gated OFF" index={6} />
              <Chip label="Webhook: disabled, signature required" index={2} />
              <Chip label="Offline conversions: OFF" index={5} />
            </div>
            <p className="mt-2 text-sm text-[#5B6B8C]">{SYNC_GATE_COPY}</p>
          </section>

          <section className={cardCls} aria-label="Spend and lead import" id="growth-import">
            <SectionTitle index={4}>Enter / import spend and lead sources (owner only)</SectionTitle>
            {!isOwner
              ? <p className="mt-2 text-sm text-[#5B6B8C]">Imports are owner-only. Ask Sam to enter spend so CPL/CPD can compute.</p>
              : (
                <div className="mt-3 space-y-5">
                  <div>
                    <h3 className="text-sm font-semibold text-[#060d36]">Manual spend entry</h3>
                    <div className="mt-2 grid gap-2 sm:grid-cols-4">
                      <input type="date" aria-label="Spend date" value={manual.date} onChange={(e) => setManual({ ...manual, date: e.target.value })} className={inputCls} />
                      <input aria-label="Spend source" placeholder="Source (e.g. Meta Ads)" value={manual.source} onChange={(e) => setManual({ ...manual, source: e.target.value })} className={inputCls} />
                      <input aria-label="Spend campaign" placeholder="Campaign" value={manual.campaign} onChange={(e) => setManual({ ...manual, campaign: e.target.value })} className={inputCls} />
                      <input aria-label="Spend amount dollars" placeholder="Amount $" inputMode="decimal" value={manual.amount} onChange={(e) => setManual({ ...manual, amount: e.target.value })} className={inputCls} />
                    </div>
                    <button className={`${btnCls} mt-2`} disabled={busy}
                      onClick={() => act({ action: 'spend_manual', ...manual }, 'Manual spend saved.')}>Save spend</button>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#060d36]">Spend CSV import</h3>
                    <p className="text-[13px] text-[#5B6B8C]">Header: date,source,campaign,amount (optional external_ref, note). Re-importing the same file dedupes — nothing double-counts.</p>
                    <textarea aria-label="Spend CSV" value={spendCsv} onChange={(e) => setSpendCsv(e.target.value)} rows={5} className={`${inputCls} mt-2 font-mono text-[13px]`} />
                    <button className={`${btnCls} mt-2`} disabled={busy}
                      onClick={() => act({ action: 'spend_import_csv', csv: spendCsv }, 'Spend import done.')}>Import spend CSV</button>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#060d36]">Lead-source CSV import</h3>
                    <p className="text-[13px] text-[#5B6B8C]">Header: name,email,phone,source,campaign,consent_service,consent_marketing. Consent columns required; no service consent = row rejected; test-flagged rows excluded; duplicates deduped.</p>
                    <textarea aria-label="Lead CSV" value={leadCsv} onChange={(e) => setLeadCsv(e.target.value)} rows={5} className={`${inputCls} mt-2 font-mono text-[13px]`} />
                    <button className={`${btnCls} mt-2`} disabled={busy}
                      onClick={() => act({ action: 'lead_import_csv', csv: leadCsv }, 'Lead import done.')}>Import lead CSV</button>
                  </div>
                </div>
              )}
          </section>

          <section className={cardCls} aria-label="Routing rules summary">
            <SectionTitle index={5}>Lead routing</SectionTitle>
            {data.routing.rules.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No routing rules yet. {data.routing.fallback}</p>
              : <ul className="mt-2 space-y-2 text-sm">
                  {data.routing.rules.slice(0, ruleView.shown).map((r, i) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2">
                      <Chip label={r.enabled ? 'Enabled' : 'Disabled'} index={i} />
                      <span>{r.name} · {r.vertical}{r.source ? ` · source ${r.source}` : ''}{r.area ? ` · ${r.area}` : ''} · {r.assignees} assignee(s) · {r.timeout_seconds}s timeout</span>
                    </li>
                  ))}
                </ul>}
            <ViewMore state={ruleView} total={data.routing.rules.length} noun="rules" />
            <Link href="/crm/automations" className="mt-2 inline-block text-sm font-semibold text-[#0E7490] underline-offset-2 hover:underline">
              Manage routing rules in Automations
            </Link>
          </section>

          <section className={cardCls} aria-label="Re-engagement scanner">
            <SectionTitle index={6}>Re-engagement scanner</SectionTitle>
            <p className="mt-1 text-[13px] text-[#5B6B8C]">
              Dormant-returned (back after 30+ days away), dormant 30d+ (no event/activity),
              hot back on site (score 80+, event within 3 days). Test, do-not-contact,
              withdrawn and no-service-consent contacts are excluded ({data.scanner.excluded} excluded).
              Running the scan creates dry-run tasks + drafts only.
            </p>
            {data.scanner.hits.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No eligible re-engagement hits right now.</p>
              : <ul className="mt-3 space-y-2 text-sm">
                  {data.scanner.hits.slice(0, scanView.shown).map((h, i) => (
                    <li key={h.contactId + h.kind} className="rounded-2xl border p-3" style={{ background: tint(i).bg, borderColor: tint(i).border }}>
                      <Link href={`/crm/leads/${h.contactId}`} className="font-semibold text-[#060d36] hover:text-[#0e7490]">{h.name}</Link>{' '}
                      <Chip label={h.kind.replaceAll('_', ' ')} index={i} />
                      <span className="block text-[13px] text-[#5B6B8C]">{h.reason}{h.score != null ? ` · score ${h.score}` : ''}</span>
                    </li>
                  ))}
                </ul>}
            <ViewMore state={scanView} total={data.scanner.hits.length} noun="hits" />
            <button className={`${btnCls} mt-3`} disabled={busy}
              onClick={() => act({ action: 'reengagement_scan' }, 'Scanner dry-run done — nothing sent.')}>
              Run scanner (dry-run tasks + drafts)
            </button>
          </section>

          <section className={cardCls} aria-label="Referral engine">
            <SectionTitle index={7}>Referral engine</SectionTitle>
            <p className="mt-1 text-[13px] text-[#5B6B8C]">
              Closed+30d referral ask, anniversary/birthday touches (next 30 days) and annual
              home-value touch. Drafts only, nothing sent ({data.referral.excluded} excluded for
              consent/test/do-not-contact).
            </p>
            {data.referral.hits.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No referral touches due right now.</p>
              : <ul className="mt-3 space-y-2 text-sm">
                  {data.referral.hits.slice(0, refView.shown).map((h, i) => (
                    <li key={h.contactId + h.kind} className="rounded-2xl border p-3" style={{ background: tint(i + 2).bg, borderColor: tint(i + 2).border }}>
                      <Link href={`/crm/leads/${h.contactId}`} className="font-semibold text-[#060d36] hover:text-[#0e7490]">{h.name}</Link>{' '}
                      <Chip label={h.kind.replaceAll('_', ' ')} index={i + 2} />
                      <span className="block text-[13px] text-[#5B6B8C]">{h.reason}{h.dueDate ? ` · due ${h.dueDate}` : ''}</span>
                    </li>
                  ))}
                </ul>}
            <ViewMore state={refView} total={data.referral.hits.length} noun="touches" />
            <button className={`${btnCls} mt-3`} disabled={busy}
              onClick={() => act({ action: 'referral_scan' }, 'Referral dry-run done — nothing sent.')}>
              Create referral drafts (dry-run)
            </button>

            <h3 className="mt-5 text-sm font-semibold text-[#060d36]">Referral source tracking</h3>
            {data.referral.sources.length === 0
              ? <p className="mt-1 text-[13px] text-[#5B6B8C]">No referral sources recorded yet.</p>
              : <ul className="mt-2 space-y-1.5 text-sm">
                  {data.referral.sources.slice(0, refSrcView.shown).map((s, i) => (
                    <li key={s.source} className="flex items-center gap-2"><Chip label={`${s.count}`} index={i} />{s.source}</li>
                  ))}
                </ul>}
            <ViewMore state={refSrcView} total={data.referral.sources.length} noun="referral sources" />
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <input aria-label="Search contact for referral source" placeholder="Search contact by name"
                value={contactSearch} onChange={(e) => searchContacts(e.target.value)} className={inputCls} />
              <input aria-label="Referral source" placeholder="Referral source (e.g. past client)"
                value={referralForm.source} onChange={(e) => setReferralForm({ ...referralForm, source: e.target.value })} className={inputCls} />
            </div>
            {contactResults.length > 0 && (
              <>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {contactResults.slice(0, contactView.shown).map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => setReferralForm({ ...referralForm, contactId: c.id })}
                        className={`rounded-full border px-3 py-1.5 font-semibold ${referralForm.contactId === c.id ? 'bg-[#060d36] text-white' : 'bg-white text-[#060d36]'}`}>
                        {c.name || 'Contact'}
                      </button>
                    </li>
                  ))}
                </ul>
                <ViewMore state={contactView} total={contactResults.length} noun="contacts" />
              </>
            )}
            <button className={`${btnCls} mt-2`} disabled={busy || !referralForm.contactId}
              onClick={() => act({ action: 'referral_source_set', contact_id: referralForm.contactId, referral_source: referralForm.source }, 'Referral source saved.')}>
              Save referral source
            </button>
            {!referralForm.contactId && <span className="ml-2 text-[13px] text-[#5B6B8C]">Search and pick a contact above to enable saving.</span>}
          </section>

          <section className={cardCls} aria-label="Dry-run draft log">
            <SectionTitle index={2}>Dry-run draft log</SectionTitle>
            {data.drafts.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No scanner/referral drafts yet.</p>
              : <ul className="mt-2 space-y-2 text-[13px]">
                  {data.drafts.slice(0, draftView.shown).map((d, i) => (
                    <li key={d.id} className="break-words">
                      <Chip label={d.kind.replaceAll('_', ' ')} index={i} />{' '}
                      <span>{String(d.detail?.reason || '')} · {d.status} · not sent · {new Date(d.created_at).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>}
            <ViewMore state={draftView} total={data.drafts.length} noun="drafts" />
          </section>
        </>
      )}
    </div>
  );
}
