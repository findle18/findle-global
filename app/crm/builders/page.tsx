'use client';
// Builders (Phase 5): listing health per builder from real listing data,
// builder portal preview (updates land as PENDING review, never
// auto-publish), Sam's review queue, and the private commission tracker
// (CRM only — never on the public site; broker finance-only via RLS).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, KpiCard, SectionTitle, ViewMore, useViewMore } from '../ui';
import {
  BUILDER_UPDATE_FIELDS, builderHealth, commissionStatus, commissionTotals,
  formatCents, listingIssues, type BuilderRow, type CommissionRow, type ListingLite,
} from '../../../lib/crm-phase5';

type BuilderUpdate = {
  id: string; builder_id: string; listing_id: string | null; project_title: string | null;
  field: string; current_value: string | null; proposed_value: string;
  source: string; source_date: string; status: string; submitter_kind: string;
  review_note: string | null; created_at: string;
};
type DealLite = { id: string; project_title: string; unit: string | null; builder_id: string | null; vertical: string | null; status: string };

async function phase5(body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again.');
  const res = await fetch('/api/crm/phase5', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Request failed.');
  return j;
}
const dollarsToCents = (v: string) => {
  const n = Number(v.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};
const inputCls = 'w-full rounded-xl border border-[rgba(6,13,54,0.14)] bg-white px-3 py-2 text-sm text-[#101828]';
const btnCls = 'rounded-full bg-[#060d36] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const ghostCls = 'rounded-full border border-[rgba(6,13,54,0.2)] px-3 py-1.5 text-[13px] font-semibold text-[#060d36] disabled:opacity-50';

export default function BuildersPage() {
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selectedRef = useRef<HTMLDivElement | null>(null);
  const [builders, setBuilders] = useState<BuilderRow[]>([]);
  const [listings, setListings] = useState<ListingLite[]>([]);
  const [updates, setUpdates] = useState<BuilderUpdate[]>([]);
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [deals, setDeals] = useState<DealLite[]>([]);
  const [search, setSearch] = useState('');
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [portalForm, setPortalForm] = useState({
    builder: '', listing: '', field: 'price', current: '', proposed: '', source: '', sourceDate: '',
  });
  const [commissionForm, setCommissionForm] = useState({
    deal: '', rate: '', amount: '', schedule: '', due: '',
  });

  const reload = useCallback(async () => {
    setLoading(true);
    const [b, l, u, c, d] = await Promise.all([
      supabase.from('builders').select('id, name, contact_name, email, phone, website, portal_url, projects_count, with_deposit_count, last_verified_at, created_at')
        .order('name', { ascending: true }).limit(500),
      supabase.from('c21_portal_listings')
        .select('id, slug, title, developer, city, price_text, price_basis, deposit_list, image_url, selling_status, created_at')
        .limit(1000),
      supabase.from('crm_builder_updates').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('crm_commissions').select('*').order('due_date', { ascending: true, nullsFirst: false }).limit(200),
      supabase.from('deals').select('id, project_title, unit, builder_id, vertical, status').order('created_at', { ascending: false }).limit(200),
    ]);
    setBuilders(b.error ? [] : (b.data as BuilderRow[]));
    setListings(l.error ? [] : (l.data as ListingLite[]));
    setUpdates(u.error ? [] : (u.data as BuilderUpdate[]));
    setCommissions(c.error ? [] : (c.data as CommissionRow[]));
    setDeals(d.error ? [] : (d.data as DealLite[]));
    setLoading(false);
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const health = useMemo(() => builderHealth(builders, listings), [builders, listings]);
  const filtered = health.filter((h) => !search || h.developerName.toLowerCase().includes(search.toLowerCase()));
  const selected = health.find((h) => h.developerName === selectedName) || filtered.find((h) => h.projects > 0) || filtered[0] || null;
  const selectedListings = selected
    ? listings.filter((l) => (l.developer || '').trim().toLowerCase() === selected.developerName.trim().toLowerCase())
    : [];
  const pending = updates.filter((u) => u.status === 'pending');
  const totals = commissionTotals(commissions);
  const builderName = (id: string | null) => builders.find((b) => b.id === id)?.name || '—';
  const dealName = (id: string | null) => {
    const d = deals.find((x) => x.id === id);
    return d ? `${d.project_title}${d.unit ? ` · ${d.unit}` : ''}` : 'Deal';
  };
  const portalListings = portalForm.builder
    ? listings.filter((l) => (l.developer || '').trim().toLowerCase()
        === (builders.find((b) => b.id === portalForm.builder)?.name || '').trim().toLowerCase())
    : [];

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setMsg(null);
    try {
      const r = await fn();
      setMsg(typeof r === 'string' && r ? r : ok);
      await reload();
    }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Request failed.'); }
    finally { setBusy(false); }
  }

  const healthView = useViewMore(filtered.length, search);
  const listingsView = useViewMore(selectedListings.length, selected?.developerName);
  const updatesView = useViewMore(updates.length);
  const commissionsView = useViewMore(commissions.length);
  if (loading) return <p className="text-[#5B6B8C]">Loading builders…</p>;

  return (
    <div className="space-y-5">
      <header>
        <p className={labelCls} style={labelStyle}>Phase 5 · Deals and builders</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Builders</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#5B6B8C]">
          Listing health from real project data. Builder portal updates land as pending review with
          source and date — nothing auto-publishes to the public site, and figures are never invented.
        </p>
        {msg && <p className="mt-2 rounded-xl bg-[#EEF4F8] px-3 py-2 text-sm text-[#060d36]" role="status">{msg}</p>}
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Builder counts">
        {([
          ['Builders on file', builders.length, '#builder-health'],
          ['Projects tracked', listings.length, '#builder-health'],
          ['Pending builder updates', pending.length, '#portal-review'],
          ['Builders with portal URL', builders.filter((b) => b.portal_url).length, '#builder-health'],
        ] as const).map(([label, n, href], i) => (
          <KpiCard key={label} label={label} value={n} index={i} href={href} />
        ))}
      </section>

      <section className={cardCls} aria-label="Listing health" id="builder-health">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <SectionTitle index={0}>Listing health per builder</SectionTitle>
            <p className="text-sm text-[#5B6B8C]">Missing price/deposit/image/status counted from live project rows; stale = no builder verification on file or older than 90 days.</p>
          </div>
          <input aria-label="Search builders" placeholder="Search builder" value={search}
            onChange={(e) => setSearch(e.target.value)} className={`${inputCls} ml-auto w-56`} />
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead><tr className="border-b border-[rgba(6,13,54,0.1)] text-[#5B6B8C]">
              <th className="py-2 pr-3 font-semibold">Builder</th><th className="py-2 pr-3 font-semibold">Projects</th>
              <th className="py-2 pr-3 font-semibold">Missing price</th><th className="py-2 pr-3 font-semibold">Missing deposit</th>
              <th className="py-2 pr-3 font-semibold">Missing image</th><th className="py-2 pr-3 font-semibold">Missing status</th>
              <th className="py-2 pr-3 font-semibold">Stale</th><th className="py-2 font-semibold">Health</th>
            </tr></thead>
            <tbody>
              {filtered.slice(0, healthView.shown).map((h) => (
                <tr key={h.developerName} className="border-b border-[rgba(6,13,54,0.06)]">
                  <td className="py-2.5 pr-3">
                    <button type="button" aria-pressed={selected?.developerName === h.developerName}
                      className={`font-semibold underline-offset-2 hover:underline ${selected?.developerName === h.developerName ? 'text-[#0e7490] underline' : 'text-[#060d36]'}`}
                      onClick={() => { setSelectedName(h.developerName); requestAnimationFrame(() => selectedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); }}>{h.developerName}</button>
                    {!h.builder && <span className="ml-1 text-[#B45309]">no builder record</span>}
                  </td>
                  <td className="py-2.5 pr-3">{h.projects}</td>
                  <td className="py-2.5 pr-3">{h.missingPrice}</td>
                  <td className="py-2.5 pr-3">{h.missingDeposit}</td>
                  <td className="py-2.5 pr-3">{h.missingImage}</td>
                  <td className="py-2.5 pr-3">{h.missingStatus}</td>
                  <td className="py-2.5 pr-3">{h.stale ? 'Yes' : 'No'}</td>
                  <td className="py-2.5 font-semibold text-[#060d36]">{h.healthScore}%</td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[#5B6B8C]">No builders match.</td></tr>}
            </tbody>
          </table>
        </div>
        <ViewMore state={healthView} total={filtered.length} noun="builders (by project count)" />

        {selected && (
          <div ref={selectedRef} className="mt-5 border-t border-[rgba(6,13,54,0.08)] pt-4">
            <h3 className="font-semibold text-[#060d36]">{selected.developerName}</h3>
            <p className="mt-1 text-sm text-[#5B6B8C]">
              {selected.projects} project(s) · health {selected.healthScore}% · {selected.staleReason}
              {selected.builder?.contact_name ? ` · contact ${selected.builder.contact_name}` : ''}
              {selected.builder?.portal_url
                ? <> · <a className="font-semibold text-[#0e7490] underline" href={selected.builder.portal_url} target="_blank" rel="noopener noreferrer">Open broker portal</a></>
                : ' · broker portal URL not on file'}
            </p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {selectedListings.slice(0, listingsView.shown).map((l) => {
                const issues = listingIssues(l);
                return (
                  <li key={l.id}>{l.slug
                    ? <Link href={`/projects/${l.slug}`} className="font-semibold text-[#060d36] hover:text-[#0e7490]">{l.title || l.slug}</Link>
                    : <span className="font-semibold text-[#060d36]">{l.title || l.slug}</span>}
                    <span className="text-[#5B6B8C]"> · {l.city || '—'} · {l.selling_status || 'status missing'} · {l.price_text || 'Pricing TBA'}
                      {issues.length ? ` · issues: ${issues.join(', ')}` : ' · complete'}</span></li>
                );
              })}
              {selectedListings.length === 0 && <li className="text-[#5B6B8C]">No projects under this builder name in the catalogue.</li>}
            </ul>
            <ViewMore state={listingsView} total={selectedListings.length} noun="projects" />
          </div>
        )}
      </section>

      <section className={cardCls} aria-label="Builder portal preview">
        <SectionTitle index={1}>Builder portal preview</SectionTitle>
        <p className="text-sm text-[#5B6B8C]">
          Preview of what a builder login submits (price, deposits, incentives, files). Submissions are
          pending review only — a builder sees only its own projects, and no real builder accounts or
          invitations are created in Phase 5.
        </p>
        <form className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            const r = await phase5({
              action: 'builder_update_submit', builder_id: portalForm.builder,
              listing_id: portalForm.listing || undefined, field: portalForm.field,
              current_value: portalForm.current, proposed_value: portalForm.proposed,
              source: portalForm.source, source_date: portalForm.sourceDate,
            });
            return `Update ${r.update_id} is pending Sam review. Public site unchanged.`;
          }, 'Builder update submitted for review.');
        }}>
          <select aria-label="Portal builder" required value={portalForm.builder}
            onChange={(e) => setPortalForm({ ...portalForm, builder: e.target.value, listing: '' })} className={inputCls}>
            <option value="">Choose builder</option>
            {builders.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select aria-label="Portal project" value={portalForm.listing}
            onChange={(e) => setPortalForm({ ...portalForm, listing: e.target.value })} className={inputCls}>
            <option value="">Project (optional)</option>
            {portalListings.map((l) => <option key={l.id} value={l.id}>{l.title || l.slug}</option>)}
          </select>
          <select aria-label="Update field" value={portalForm.field}
            onChange={(e) => setPortalForm({ ...portalForm, field: e.target.value })} className={inputCls}>
            {BUILDER_UPDATE_FIELDS.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <input aria-label="Current value" placeholder="Current value (optional)" value={portalForm.current}
            onChange={(e) => setPortalForm({ ...portalForm, current: e.target.value })} className={inputCls} />
          <input aria-label="Proposed value" placeholder="Proposed value" required value={portalForm.proposed}
            onChange={(e) => setPortalForm({ ...portalForm, proposed: e.target.value })} className={inputCls} />
          <input aria-label="Update source" placeholder="Source (builder sheet…)" required value={portalForm.source}
            onChange={(e) => setPortalForm({ ...portalForm, source: e.target.value })} className={inputCls} />
          <input aria-label="Source date" type="date" required value={portalForm.sourceDate}
            onChange={(e) => setPortalForm({ ...portalForm, sourceDate: e.target.value })} className={inputCls} />
          <button type="submit" disabled={busy} className={btnCls}>Submit for review</button>
        </form>
      </section>

      <section className={cardCls} aria-label="Builder update review queue" id="portal-review">
        <SectionTitle index={2}>Review queue — pending builder updates</SectionTitle>
        <p className="text-sm text-[#5B6B8C]">Owner (Sam) approves or rejects. Approval records the decision with source/date; the public listing is never changed automatically.</p>
        <ul className="mt-3 space-y-3 text-sm">
          {updates.slice(0, updatesView.shown).map((u) => (
            <li key={u.id} className="rounded-2xl bg-[#F7FAFC] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#060d36]">{builderName(u.builder_id)}</span>
                <span>{u.project_title || 'Builder-level'} · {u.field}</span>
                <Chip label={u.status.replace(/_/g, ' ')} tintKey={u.status} />
                <span className="text-[#5B6B8C]">via {u.submitter_kind.replace(/_/g, ' ')} · {u.created_at.slice(0, 10)}</span>
                {u.status === 'pending' && (
                  <span className="ml-auto flex gap-2">
                    <button type="button" disabled={busy} className={ghostCls}
                      onClick={() => act(() => phase5({ action: 'builder_update_review', update_id: u.id, decision: 'approve' }),
                        'Approved and recorded. Public listing unchanged — apply manually when ready.')}>Approve</button>
                    <button type="button" disabled={busy} className={ghostCls}
                      onClick={() => act(() => phase5({ action: 'builder_update_review', update_id: u.id, decision: 'reject' }),
                        'Rejected. Public listing unchanged.')}>Reject</button>
                  </span>
                )}
              </div>
              <p className="mt-1 text-[#5B6B8C]">
                {u.current_value ? `Current: ${u.current_value} → ` : ''}Proposed: {u.proposed_value}
                {' '}· source {u.source} ({u.source_date})
                {u.review_note ? ` · note: ${u.review_note}` : ''}
              </p>
            </li>
          ))}
          {updates.length === 0 && <li className="text-[#5B6B8C]">No builder updates yet — submit one in the portal preview above.</li>}
        </ul>
        <ViewMore state={updatesView} total={updates.length} noun="builder updates" />
      </section>

      <section className={cardCls} aria-label="Commission tracker" id="commission">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <SectionTitle index={3}>Commission tracker (private)</SectionTitle>
            <p className="text-sm text-[#5B6B8C]">Private CRM only — never on the public site. Rates are entered per deal, never prefilled. Agent sees own deals, owner all, broker finance only.</p>
          </div>
          <button type="button" disabled={busy} className={`${ghostCls} ml-auto`}
            onClick={() => act(async () => {
              const r = await phase5({ action: 'commission_overdue_scan' });
              return `Overdue scan: ${r.overdue_flagged} flagged, ${r.tasks_created} task(s), ${r.drafts_created} drafted follow-up record(s). Nothing sent to builders.`;
            }, 'Overdue scan recorded.')}>Run overdue scan</button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {(['paid', 'due', 'overdue', 'scheduled'] as const).map((s, i) => (
            <KpiCard key={s} label={s} value={formatCents(totals[s].cents)} index={i} sub={`${totals[s].count} record(s)`} />
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b border-[rgba(6,13,54,0.1)] text-[#5B6B8C]">
              <th className="py-2 pr-3 font-semibold">Deal</th><th className="py-2 pr-3 font-semibold">Builder</th>
              <th className="py-2 pr-3 font-semibold">Rate</th><th className="py-2 pr-3 font-semibold">Amount</th>
              <th className="py-2 pr-3 font-semibold">Schedule</th><th className="py-2 pr-3 font-semibold">Due</th>
              <th className="py-2 pr-3 font-semibold">Status</th><th className="py-2 font-semibold">Action</th>
            </tr></thead>
            <tbody>
              {commissions.slice(0, commissionsView.shown).map((c) => {
                const status = commissionStatus(c);
                return (
                  <tr key={c.id} className="border-b border-[rgba(6,13,54,0.06)]">
                    <td className="py-2.5 pr-3 font-semibold text-[#060d36]">{dealName(c.deal_id)}</td>
                    <td className="py-2.5 pr-3">{builderName(c.builder_id)}</td>
                    <td className="py-2.5 pr-3">{c.rate_bps != null ? `${(c.rate_bps / 100).toFixed(2)}%` : '—'}</td>
                    <td className="py-2.5 pr-3">{formatCents(c.amount_cents)}</td>
                    <td className="py-2.5 pr-3">{c.schedule || '—'}</td>
                    <td className="py-2.5 pr-3">{c.due_date || '—'}</td>
                    <td className="py-2.5 pr-3">
                      <Chip label={`${status}${c.paid_date ? ` ${c.paid_date}` : ''}`} tintKey={status} />
                    </td>
                    <td className="py-2.5">
                      {!c.paid_date && (
                        <button type="button" disabled={busy} className={ghostCls}
                          onClick={() => act(() => phase5({ action: 'commission_mark_paid', commission_id: c.id }), 'Commission marked paid.')}>
                          Mark paid</button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {commissions.length === 0 && (
                <tr><td colSpan={8} className="py-6 text-center text-[#5B6B8C]">No commission records in your scope. Add one per deal below — rate/amount entered by you.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <ViewMore state={commissionsView} total={commissions.length} noun="commission records" />
        <form className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6" onSubmit={(e) => {
          e.preventDefault();
          const rate = Number(commissionForm.rate);
          act(() => phase5({
            action: 'commission_add', deal_id: commissionForm.deal,
            rate_bps: Number.isFinite(rate) && rate > 0 ? Math.round(rate * 100) : undefined,
            amount_cents: dollarsToCents(commissionForm.amount) || undefined,
            schedule: commissionForm.schedule, due_date: commissionForm.due || undefined,
          }), 'Commission recorded (private CRM only).');
        }}>
          <select aria-label="Commission deal" required value={commissionForm.deal}
            onChange={(e) => setCommissionForm({ ...commissionForm, deal: e.target.value })} className={inputCls}>
            <option value="">Choose deal</option>
            {deals.map((d) => <option key={d.id} value={d.id}>{d.project_title}{d.unit ? ` · ${d.unit}` : ''} ({d.vertical || 'realty'})</option>)}
          </select>
          <input aria-label="Commission rate percent" placeholder="Rate % (entered)" value={commissionForm.rate}
            onChange={(e) => setCommissionForm({ ...commissionForm, rate: e.target.value })} className={inputCls} />
          <input aria-label="Commission amount dollars" placeholder="Amount $ (or from rate)" value={commissionForm.amount}
            onChange={(e) => setCommissionForm({ ...commissionForm, amount: e.target.value })} className={inputCls} />
          <input aria-label="Commission schedule" placeholder="Schedule (e.g. 50% at firm)" value={commissionForm.schedule}
            onChange={(e) => setCommissionForm({ ...commissionForm, schedule: e.target.value })} className={inputCls} />
          <input aria-label="Commission due date" type="date" value={commissionForm.due}
            onChange={(e) => setCommissionForm({ ...commissionForm, due: e.target.value })} className={inputCls} />
          <button type="submit" disabled={busy} className={btnCls}>Add commission</button>
        </form>
      </section>
    </div>
  );
}
