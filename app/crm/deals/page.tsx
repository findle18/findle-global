'use client';
// Deals (Phase 5): allocation tracker (units/status/buyers watching),
// release alerts (dry-run records only), worksheets + private documents
// (e-sign gated OFF — no provider connected), deposit schedules with
// 7d/1d/late reminder records. Nothing is sent to buyers or builders.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, KpiCard, SectionTitle, ViewMore, useViewMore } from '../ui';
import {
  ALERT_GATE_COPY, DOC_TYPES, DOC_TYPE_LABELS, ESIGN_GATE_COPY, UNIT_STATUSES,
  UNIT_STATUS_LABELS, WORKSHEET_STATUSES, WORKSHEET_LABELS, depositSummary,
  formatCents, normalizeUnitStatus, normalizeWorksheetStatus, reminderWindow,
  watcherContactIds, type DealDeposit, type ProjectUnit, type SavedProject, type UnitWatch,
} from '../../../lib/crm-phase5';

type Listing = { id: string; slug: string | null; title: string | null; developer: string | null; city: string | null };
type ContactLite = { id: string; name: string | null; is_test: boolean | null; vertical: string | null; stage: string | null };
type Deal = {
  id: string; contact_id: string | null; project_title: string; unit: string | null;
  unit_id: string | null; builder_id: string | null; purchase_price_cents: number | null;
  price_basis: string | null; deposit_total_cents: number | null; status: string;
  worksheet_status: string | null; aps_date: string | null; firm_date: string | null;
  occupancy_date: string | null; closing_date: string | null; vertical: string | null;
  created_at: string;
};
type Doc = {
  id: string; deal_id: string; name: string; doc_type: string | null;
  status: string | null; size_bytes: number | null; uploaded_at: string;
};
type Notif = {
  id: string; kind: string; contact_id: string | null; channel: string | null;
  status: string | null; dedupe_key: string | null; detail: Record<string, unknown> | null;
  created_at: string;
};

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

export default function DealsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [units, setUnits] = useState<ProjectUnit[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [watches, setWatches] = useState<UnitWatch[]>([]);
  const [saved, setSaved] = useState<SavedProject[]>([]);
  const [contacts, setContacts] = useState<ContactLite[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [deposits, setDeposits] = useState<DealDeposit[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [builders, setBuilders] = useState<{ id: string; name: string }[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dealSearch, setDealSearch] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [priceForm, setPriceForm] = useState({ price: '', basis: '', source: '' });
  const [watchContactSearch, setWatchContactSearch] = useState('');
  const [watchContactId, setWatchContactId] = useState('');
  const [depositForm, setDepositForm] = useState({ label: '', due: '', amount: '' });
  const [docType, setDocType] = useState('worksheet');
  const [dealForm, setDealForm] = useState({ contact: '', project: '', unit: '', price: '', depositTotal: '' });
  const [busy, setBusy] = useState(false);
  const unitPanelRef = useRef<HTMLDivElement | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    const [u, l, w, s, c, d, dep, doc, n, b] = await Promise.all([
      supabase.from('project_units').select('*').order('created_at', { ascending: true }).limit(500),
      supabase.from('c21_portal_listings').select('id, slug, title, developer, city').limit(1000),
      supabase.from('crm_unit_watches').select('*').limit(1000),
      supabase.from('crm_saved_projects').select('*').limit(1000),
      supabase.from('crm_contacts').select('id, name, is_test, vertical, stage').order('created_at', { ascending: false }).limit(1000),
      supabase.from('deals').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('deal_deposits').select('*').order('due_date', { ascending: true }).limit(500),
      supabase.from('deal_documents').select('id, deal_id, name, doc_type, status, size_bytes, uploaded_at').order('uploaded_at', { ascending: false }).limit(200),
      supabase.from('crm_notifications').select('id, kind, contact_id, channel, status, dedupe_key, detail, created_at')
        .in('kind', ['unit_release', 'price_change', 'deposit_reminder']).order('created_at', { ascending: false }).limit(100),
      supabase.from('builders').select('id, name').order('name', { ascending: true }).limit(500),
    ]);
    setUnits(u.error ? [] : (u.data as ProjectUnit[]));
    setListings(l.error ? [] : (l.data as Listing[]));
    setWatches(w.error ? [] : (w.data as UnitWatch[]));
    setSaved(s.error ? [] : (s.data as SavedProject[]));
    setContacts(c.error ? [] : (c.data as ContactLite[]));
    setDeals(d.error ? [] : (d.data as Deal[]));
    setDeposits(dep.error ? [] : (dep.data as DealDeposit[]));
    setDocs(doc.error ? [] : (doc.data as Doc[]));
    setNotifs(n.error ? [] : (n.data as Notif[]));
    setBuilders(b.error ? [] : (b.data as { id: string; name: string }[]));
    setError(u.error ? u.error.message : null);
    setLoading(false);
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const listingById = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings]);
  const contactById = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const builderById = useMemo(() => new Map(builders.map((b) => [b.id, b.name])), [builders]);
  const watchersOf = useCallback((unit: ProjectUnit) =>
    watcherContactIds(unit, unit.project_id ? listingById.get(unit.project_id)?.slug || null : null, watches, saved),
  [listingById, watches, saved]);

  const filteredUnits = units.filter((u) => {
    const listing = u.project_id ? listingById.get(u.project_id) : null;
    const hay = `${listing?.title || ''} ${u.unit_label || ''} ${u.floor_plan_name || ''} ${listing?.developer || ''}`.toLowerCase();
    if (search && !hay.includes(search.toLowerCase())) return false;
    if (statusFilter !== 'all' && normalizeUnitStatus(u.status) !== statusFilter) return false;
    return true;
  });
  const selectedUnit = units.find((u) => u.id === selectedUnitId) || null;
  const selectedDeal = deals.find((d) => d.id === selectedDealId) || deals[0] || null;
  const dealDeposits = selectedDeal ? deposits.filter((x) => x.deal_id === selectedDeal.id) : [];
  const dealDocs = selectedDeal ? docs.filter((x) => x.deal_id === selectedDeal.id) : [];
  const summary = selectedDeal ? depositSummary(dealDeposits, selectedDeal.deposit_total_cents) : null;
  const unitCounts = UNIT_STATUSES.map((s) => ({
    status: s, n: units.filter((u) => normalizeUnitStatus(u.status) === s).length,
  }));
  const watchingRows = [
    ...watches.map((w) => ({
      key: `w-${w.id}`, contactId: w.contact_id,
      what: w.unit_id ? (units.find((u) => u.id === w.unit_id)?.unit_label || 'Unit watch') : (w.project_slug || 'Project watch'),
      kind: w.unit_id ? 'Unit watch' : 'Project watch',
    })),
    ...saved.map((s) => ({ key: `s-${s.id}`, contactId: s.contact_id, what: s.project_slug || 'Saved project', kind: 'Saved project' })),
  ];

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setMsg(null);
    try {
      const r = await fn();
      // A detailed message returned by fn wins; the generic ok text must
      // not overwrite it (release/price/scan counts were being lost).
      setMsg(typeof r === 'string' && r ? r : ok);
      await reload();
    }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Request failed.'); }
    finally { setBusy(false); }
  }

  const unitsView = useViewMore(filteredUnits.length, `${search}|${statusFilter}`);
  const watchingView = useViewMore(watchingRows.length);
  const filteredDeals = deals.filter((d) => !dealSearch
    || `${d.project_title} ${d.contact_id ? contactById.get(d.contact_id)?.name || '' : ''}`.toLowerCase().includes(dealSearch.toLowerCase()));
  const dealsView = useViewMore(filteredDeals.length, dealSearch);
  const docsView = useViewMore(dealDocs.length, selectedDeal?.id);
  const depositsView = useViewMore(dealDeposits.length, selectedDeal?.id);
  const notifsView = useViewMore(notifs.length);
  if (loading) return <p className="text-[#5B6B8C]">Loading deals…</p>;

  return (
    <div className="space-y-5">
      <header>
        <p className={labelCls} style={labelStyle}>Phase 5 · Deals and builders</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Deals &amp; allocation</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#5B6B8C]">{ALERT_GATE_COPY}</p>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        {msg && <p className="mt-2 rounded-xl bg-[#EEF4F8] px-3 py-2 text-sm text-[#060d36]" role="status">{msg}</p>}
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5" aria-label="Unit counts">
        {unitCounts.map(({ status, n }, i) => (
          <KpiCard key={status} label={UNIT_STATUS_LABELS[status]} value={n} index={i}
            sub={statusFilter === status ? 'Filtering tracker — tap to clear' : 'Tap to filter tracker'}
            onClick={() => setStatusFilter(statusFilter === status ? 'all' : status)} />
        ))}
      </section>
      <p className="text-sm text-[#5B6B8C]">
        {units.length} units tracked · {watchingRows.length} buyers watching (saved + watches) ·{' '}
        {deals.length} deals in your scope · test contacts are flagged and excluded from live alerts.
      </p>

      <section className={cardCls} aria-label="Allocation tracker">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <SectionTitle index={0}>Allocation tracker</SectionTitle>
            <p className="text-sm text-[#5B6B8C]">Units by project with plan, size, price and status. Release logs dry-run alerts for matched watchers only.</p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <input aria-label="Search units" placeholder="Search project, plan, builder" value={search}
              onChange={(e) => setSearch(e.target.value)} className={`${inputCls} w-56`} />
            <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputCls} w-44`}>
              <option value="all">All statuses</option>
              {UNIT_STATUSES.map((s) => <option key={s} value={s}>{UNIT_STATUS_LABELS[s]}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead><tr className="border-b border-[rgba(6,13,54,0.1)] text-[#5B6B8C]">
              <th className="py-2 pr-3 font-semibold">Project / unit</th><th className="py-2 pr-3 font-semibold">Plan · size</th>
              <th className="py-2 pr-3 font-semibold">Price</th><th className="py-2 pr-3 font-semibold">Status</th>
              <th className="py-2 pr-3 font-semibold">Released</th><th className="py-2 pr-3 font-semibold">Watching</th>
              <th className="py-2 font-semibold">Actions</th>
            </tr></thead>
            <tbody>
              {filteredUnits.slice(0, unitsView.shown).map((u) => {
                const listing = u.project_id ? listingById.get(u.project_id) : null;
                const status = normalizeUnitStatus(u.status);
                return (
                  <tr key={u.id} className="border-b border-[rgba(6,13,54,0.06)] align-top">
                    <td className="py-2.5 pr-3">
                      <button type="button" aria-pressed={selectedUnitId === u.id}
                        className={`font-semibold underline-offset-2 hover:underline ${selectedUnitId === u.id ? 'text-[#0e7490] underline' : 'text-[#060d36]'}`}
                        onClick={() => { setSelectedUnitId(u.id); requestAnimationFrame(() => unitPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); }}>{listing?.title || 'Project'}</button>
                      <div className="text-[#5B6B8C]">{u.unit_label || '—'}{listing?.developer ? ` · ${listing.developer}` : ''}</div>
                    </td>
                    <td className="py-2.5 pr-3">{u.floor_plan_name || '—'}
                      <div className="text-[#5B6B8C]">
                        {[u.beds ? `${u.beds} bed` : null, u.baths ? `${u.baths} bath` : null,
                          u.sqft_min ? `${u.sqft_min}${u.sqft_max && u.sqft_max !== u.sqft_min ? `–${u.sqft_max}` : ''} sq ft` : null]
                          .filter(Boolean).join(' · ') || 'Size not on file'}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">{u.price_cents ? formatCents(u.price_cents) : 'Pricing TBA'}
                      <div className="text-[#5B6B8C]">{u.price_basis || 'Basis not recorded'}{u.verification_state ? ` · ${u.verification_state}` : ''}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <select aria-label={`Status for ${u.unit_label || 'unit'}`} value={status || 'available'} disabled={busy}
                        onChange={(e) => act(() => phase5({ action: 'unit_status', unit_id: u.id, status: e.target.value }), 'Unit status updated.')}
                        className="rounded-lg border border-[rgba(6,13,54,0.14)] px-2 py-1.5 text-sm">
                        {UNIT_STATUSES.map((s) => <option key={s} value={s}>{UNIT_STATUS_LABELS[s]}</option>)}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3">{u.released_at ? u.released_at.slice(0, 10) : '—'}</td>
                    <td className="py-2.5 pr-3">{watchersOf(u).length}</td>
                    <td className="py-2.5">
                      <button type="button" disabled={busy} className={ghostCls}
                        onClick={() => act(async () => {
                          const r = await phase5({ action: 'unit_release', unit_id: u.id });
                          return `Released. ${r.watchers} watcher(s), ${r.alerts_created} dry-run alert record(s), ${r.alerts_deduped} deduped. Nothing sent.`;
                        }, 'Release recorded.')}>Release + alert watchers</button>
                    </td>
                  </tr>
                );
              })}
              {filteredUnits.length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-[#5B6B8C]">No units match. Units appear here from project_units — none are invented.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <ViewMore state={unitsView} total={filteredUnits.length} noun="units" />

        {selectedUnit && (
          <div ref={unitPanelRef} className="mt-5 grid gap-4 border-t border-[rgba(6,13,54,0.08)] pt-4 md:grid-cols-2">
            <div>
              <h3 className="font-semibold text-[#060d36]">{selectedUnit.unit_label || 'Selected unit'}</h3>
              <p className="mt-1 text-sm text-[#5B6B8C]">
                Watching: {watchersOf(selectedUnit).slice(0, 5).map((id) => {
                  const c = contactById.get(id);
                  return `${c?.name || 'Contact'}${c?.is_test ? ' (test)' : ''}`;
                }).join(', ') || 'no buyers yet'}
                {watchersOf(selectedUnit).length > 5 ? ` +${watchersOf(selectedUnit).length - 5} more` : ''}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <input aria-label="Search contact to watch" placeholder="Search contact" value={watchContactSearch}
                  onChange={(e) => setWatchContactSearch(e.target.value)} className={`${inputCls} w-44`} />
                <select aria-label="Contact" value={watchContactId} onChange={(e) => setWatchContactId(e.target.value)} className={`${inputCls} w-52`}>
                  <option value="">Choose contact</option>
                  {contacts.filter((c) => !watchContactSearch || (c.name || '').toLowerCase().includes(watchContactSearch.toLowerCase()))
                    .slice(0, 25).map((c) => <option key={c.id} value={c.id}>{c.name || 'Unnamed'}{c.is_test ? ' (test)' : ''}</option>)}
                </select>
                <button type="button" disabled={busy || !watchContactId} className={ghostCls}
                  onClick={() => act(() => phase5({ action: 'watch_add', contact_id: watchContactId, unit_id: selectedUnit.id }), 'Watch added.')}>
                  Add watch</button>
                {!watchContactId && <span className="text-[13px] text-[#5B6B8C]">Pick a contact to enable Add watch.</span>}
              </div>
            </div>
            <form onSubmit={(e) => {
              e.preventDefault();
              const cents = dollarsToCents(priceForm.price);
              if (!cents) { setMsg('Enter the new price from the builder source — prices are never invented.'); return; }
              act(async () => {
                const r = await phase5({
                  action: 'unit_price_change', unit_id: selectedUnit.id, new_price_cents: cents,
                  price_basis: priceForm.basis, source: priceForm.source,
                });
                return `Price updated from source. ${r.alerts_created} dry-run alert record(s) for watchers, ${r.alerts_deduped} deduped. Nothing sent.`;
              }, 'Price change recorded.');
            }}>
              <h3 className="font-semibold text-[#060d36]">Price change (source required)</h3>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input aria-label="New price dollars" placeholder="New price $" value={priceForm.price}
                  onChange={(e) => setPriceForm({ ...priceForm, price: e.target.value })} className={inputCls} />
                <input aria-label="Price basis" placeholder="Basis (list/net)" value={priceForm.basis}
                  onChange={(e) => setPriceForm({ ...priceForm, basis: e.target.value })} className={inputCls} />
                <input aria-label="Price source" placeholder="Source (builder sheet…)" value={priceForm.source}
                  onChange={(e) => setPriceForm({ ...priceForm, source: e.target.value })} className={inputCls} />
              </div>
              <button type="submit" disabled={busy} className={`${btnCls} mt-2`}>Record price + alert watchers</button>
            </form>
          </div>
        )}
      </section>

      <section className={cardCls} aria-label="Buyers watching">
        <SectionTitle index={1}>Buyers watching</SectionTitle>
        {watchingRows.length === 0
          ? <p className="mt-2 text-sm text-[#5B6B8C]">No saved projects or unit watches yet. Release alerts reach only buyers who saved or watched.</p>
          : <ul className="mt-2 space-y-1.5 text-sm">
              {watchingRows.slice(0, watchingView.shown).map((r) => {
                const c = r.contactId ? contactById.get(r.contactId) : null;
                return <li key={r.key}>{r.contactId
                  ? <Link href={`/crm/leads/${r.contactId}`} className="font-semibold text-[#060d36] hover:text-[#0e7490]">{c?.name || 'Contact'}{c?.is_test ? ' (test)' : ''}</Link>
                  : <span className="font-semibold text-[#060d36]">{c?.name || 'Contact'}{c?.is_test ? ' (test)' : ''}</span>}
                  <span className="text-[#5B6B8C]"> · {r.kind} · {r.what}</span></li>;
              })}
            </ul>}
        <ViewMore state={watchingView} total={watchingRows.length} noun="watchers" />
      </section>

      <section className={cardCls} aria-label="Deals">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <SectionTitle index={2}>Deals</SectionTitle>
            <p className="text-sm text-[#5B6B8C]">Owner sees all, agents their own, broker finance only (RLS + server scope).</p>
          </div>
          <input aria-label="Search deals" placeholder="Search project or buyer" value={dealSearch}
            onChange={(e) => setDealSearch(e.target.value)} className={`${inputCls} ml-auto w-56`} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {filteredDeals.slice(0, dealsView.shown).map((d) => (
              <button key={d.id} type="button" onClick={() => setSelectedDealId(d.id)}
                className={`rounded-full px-4 py-2 text-sm font-semibold ${selectedDeal?.id === d.id ? 'bg-[#060d36] text-white' : 'bg-[#EEF4F8] text-[#060d36]'}`}>
                {d.project_title}{d.unit ? ` · ${d.unit}` : ''} · {d.status}
              </button>
            ))}
          {deals.length === 0 && <p className="text-sm text-[#5B6B8C]">No deals in your scope yet.</p>}
          {deals.length > 0 && filteredDeals.length === 0 && <p className="text-sm text-[#5B6B8C]">No deals match “{dealSearch}”.</p>}
        </div>
        <ViewMore state={dealsView} total={filteredDeals.length} noun="deals" />

        <form className="mt-4 grid gap-2 border-t border-[rgba(6,13,54,0.08)] pt-4 sm:grid-cols-2 lg:grid-cols-6"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => phase5({
              action: 'deal_create', contact_id: dealForm.contact || undefined,
              project_title: dealForm.project, unit: dealForm.unit,
              purchase_price_cents: dollarsToCents(dealForm.price) || undefined,
              deposit_total_cents: dollarsToCents(dealForm.depositTotal) || undefined,
            }), 'Deal created.');
          }}>
          <select aria-label="Deal contact" value={dealForm.contact} onChange={(e) => setDealForm({ ...dealForm, contact: e.target.value })} className={inputCls}>
            <option value="">Contact (optional)</option>
            {contacts.slice(0, 100).map((c) => <option key={c.id} value={c.id}>{c.name || 'Unnamed'}{c.is_test ? ' (test)' : ''}</option>)}
          </select>
          <input aria-label="Deal project" placeholder="Project" required value={dealForm.project}
            onChange={(e) => setDealForm({ ...dealForm, project: e.target.value })} className={inputCls} />
          <input aria-label="Deal unit" placeholder="Unit" value={dealForm.unit}
            onChange={(e) => setDealForm({ ...dealForm, unit: e.target.value })} className={inputCls} />
          <input aria-label="Purchase price dollars" placeholder="Price $" value={dealForm.price}
            onChange={(e) => setDealForm({ ...dealForm, price: e.target.value })} className={inputCls} />
          <input aria-label="Deposit total dollars" placeholder="Deposit total $" value={dealForm.depositTotal}
            onChange={(e) => setDealForm({ ...dealForm, depositTotal: e.target.value })} className={inputCls} />
          <button type="submit" disabled={busy} className={btnCls}>New deal</button>
        </form>

        {selectedDeal && summary && (
          <div className="mt-5 space-y-5 border-t border-[rgba(6,13,54,0.08)] pt-4">
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><p className={labelCls} style={labelStyle}>Buyer</p>
                <p className="font-semibold text-[#060d36]">{selectedDeal.contact_id
                  ? <Link href={`/crm/leads/${selectedDeal.contact_id}`} className="hover:text-[#0e7490]">{contactById.get(selectedDeal.contact_id)?.name || 'Contact'}</Link>
                  : '—'}</p></div>
              <div><p className={labelCls} style={labelStyle}>Project / unit</p>
                <p className="font-semibold text-[#060d36]">{selectedDeal.project_title}{selectedDeal.unit ? ` · ${selectedDeal.unit}` : ''}</p>
                <p className="text-[#5B6B8C]">{selectedDeal.builder_id ? builderById.get(selectedDeal.builder_id) || 'Builder on file' : 'Builder not recorded'}</p></div>
              <div><p className={labelCls} style={labelStyle}>Price · stage</p>
                <p className="font-semibold text-[#060d36]">{formatCents(selectedDeal.purchase_price_cents)} · {selectedDeal.status}</p>
                <p className="text-[#5B6B8C]">{selectedDeal.price_basis || 'Basis as recorded'}</p></div>
              <div><p className={labelCls} style={labelStyle}>Dates</p>
                <p className="text-[#060d36]">APS {selectedDeal.aps_date || '—'} · Firm {selectedDeal.firm_date || '—'}</p>
                <p className="text-[#5B6B8C]">Occupancy {selectedDeal.occupancy_date || '—'} · Closing {selectedDeal.closing_date || '—'}</p></div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-semibold text-[#060d36]" htmlFor="worksheet-status">Worksheet status</label>
              <select id="worksheet-status" value={normalizeWorksheetStatus(selectedDeal.worksheet_status)} disabled={busy}
                onChange={(e) => act(() => phase5({ action: 'worksheet_status', deal_id: selectedDeal.id, status: e.target.value }),
                  e.target.value === 'submitted' ? 'Worksheet submitted — 48h builder-reply follow-up task created.' : 'Worksheet status updated.')}
                className="rounded-lg border border-[rgba(6,13,54,0.14)] px-2 py-1.5 text-sm">
                {WORKSHEET_STATUSES.map((s) => <option key={s} value={s}>{WORKSHEET_LABELS[s]}</option>)}
              </select>
            </div>

            <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <div className="rounded-2xl bg-[#F7FAFC] p-4">
                <h3 className="font-semibold text-[#060d36]">Documents (private)</h3>
                <p className="mt-1 text-sm text-[#5B6B8C]">{ESIGN_GATE_COPY}</p>
                <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e) => {
                  e.preventDefault();
                  const fileInput = e.currentTarget.elements.namedItem('document') as HTMLInputElement;
                  const file = fileInput.files?.[0];
                  if (!file) { setMsg('Choose a document file.'); return; }
                  const { data: { session } } = await supabase.auth.getSession();
                  if (!session) { setMsg('Sign in again.'); return; }
                  const form = new FormData();
                  form.set('deal_id', selectedDeal.id); form.set('doc_type', docType); form.set('document', file);
                  setBusy(true);
                  try {
                    const res = await fetch('/api/crm/phase5', {
                      method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` }, body: form,
                    });
                    const j = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(j.error || 'Upload failed.');
                    setMsg('Document uploaded to private storage. E-sign gated OFF — nothing sent for signature.');
                    await reload();
                  } catch (err) { setMsg(err instanceof Error ? err.message : 'Upload failed.'); }
                  finally { setBusy(false); }
                }}>
                  <select aria-label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)} className={`${inputCls} w-40`}>
                    {DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>)}
                  </select>
                  <input aria-label="Document file" name="document" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx" className="text-sm" />
                  <button type="submit" disabled={busy} className={btnCls}>Upload</button>
                </form>
                <ul className="mt-3 space-y-2 text-sm">
                  {dealDocs.slice(0, docsView.shown).map((doc) => (
                    <li key={doc.id} className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#060d36]">{doc.name}</span>
                      <span className="text-[#5B6B8C]">{doc.doc_type ? DOC_TYPE_LABELS[doc.doc_type as keyof typeof DOC_TYPE_LABELS] || doc.doc_type : 'Document'} · {doc.status || 'uploaded'} · {doc.uploaded_at.slice(0, 10)}</span>
                      <button type="button" disabled={busy} className={ghostCls} onClick={() => {
                        const tab = window.open('', '_blank');
                        act(async () => {
                          const r = await phase5({ action: 'document_signed_url', document_id: doc.id });
                          if (tab) tab.location.href = r.signed_url;
                          else window.open(r.signed_url, '_blank', 'noopener');
                          return 'Signed link opened (1 hour). If the tab was blocked, allow pop-ups for Findle and tap Open again.';
                        }, 'Signed link opened (1 hour).');
                      }}>Open</button>
                      <button type="button" disabled={busy} className={ghostCls}
                        onClick={() => act(() => phase5({ action: 'document_delete', document_id: doc.id }), 'Document deleted.')}>Delete</button>
                    </li>
                  ))}
                  {dealDocs.length === 0 && <li className="text-[#5B6B8C]">No documents on this deal yet.</li>}
                </ul>
                <ViewMore state={docsView} total={dealDocs.length} noun="documents" />
              </div>

              <div className="rounded-2xl bg-[#F7FAFC] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-[#060d36]">Deposit schedule</h3>
                  <button type="button" disabled={busy} className={`${ghostCls} ml-auto`}
                    onClick={() => act(async () => {
                      const r = await phase5({ action: 'deposit_reminders_scan' });
                      return `Reminder scan: ${r.in_window} instalment(s) in 7d/1d/late window, ${r.records_created} dry-run record(s), ${r.records_deduped} deduped. Nothing sent.`;
                    }, 'Reminder scan recorded.')}>Run reminder scan (dry-run)</button>
                </div>
                <p className="mt-1 text-sm text-[#5B6B8C]">
                  Instalments {formatCents(summary.instalmentsCents)} · paid {formatCents(summary.paidCents)} ·
                  outstanding {formatCents(summary.outstandingCents)}
                  {summary.dealTotalCents != null
                    ? summary.matchesDealTotal
                      ? ` · matches deal deposit total ${formatCents(summary.dealTotalCents)} exactly`
                      : ` · differs from deal deposit total ${formatCents(summary.dealTotalCents)} by ${formatCents(summary.differenceCents)}`
                    : ' · no deal deposit total recorded'}
                  {summary.lateCount ? ` · ${summary.lateCount} late` : ''}
                </p>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead><tr className="text-[#5B6B8C]"><th className="py-1 pr-2 font-semibold">Instalment</th>
                      <th className="py-1 pr-2 font-semibold">Due</th><th className="py-1 pr-2 font-semibold">Amount</th>
                      <th className="py-1 pr-2 font-semibold">Paid</th><th className="py-1 font-semibold">Reminder</th></tr></thead>
                    <tbody>
                      {dealDeposits.slice(0, depositsView.shown).map((dep) => {
                        const win = reminderWindow(dep);
                        return (
                          <tr key={dep.id} className="border-t border-[rgba(6,13,54,0.06)]">
                            <td className="py-2 pr-2 font-semibold text-[#060d36]">{dep.label}</td>
                            <td className="py-2 pr-2">{dep.due_date}{win === 'late' ? <span className="ml-1 font-semibold text-red-700">late</span> : null}</td>
                            <td className="py-2 pr-2">{formatCents(dep.amount_cents)}</td>
                            <td className="py-2 pr-2">{dep.paid_on
                              ? <>{dep.paid_on} <button type="button" disabled={busy} className="underline" onClick={() =>
                                  act(() => phase5({ action: 'deposit_mark_paid', deposit_id: dep.id, unmark: true }), 'Deposit unmarked.')}>undo</button></>
                              : <button type="button" disabled={busy} className={ghostCls} onClick={() =>
                                  act(() => phase5({ action: 'deposit_mark_paid', deposit_id: dep.id }), 'Deposit marked paid.')}>Mark paid</button>}
                            </td>
                            <td className="py-2">{dep.reminder_status || (win ? `${win} window` : '—')}</td>
                          </tr>
                        );
                      })}
                      {dealDeposits.length === 0 && <tr><td colSpan={5} className="py-3 text-[#5B6B8C]">No instalments recorded — add the builder-confirmed schedule; never estimate.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <ViewMore state={depositsView} total={dealDeposits.length} noun="instalments" />
                <form className="mt-3 grid gap-2 sm:grid-cols-4" onSubmit={(e) => {
                  e.preventDefault();
                  const cents = dollarsToCents(depositForm.amount);
                  if (!cents) { setMsg('Enter the instalment amount from the agreement.'); return; }
                  act(() => phase5({
                    action: 'deposit_add', deal_id: selectedDeal.id, label: depositForm.label,
                    due_date: depositForm.due, amount_cents: cents,
                  }), 'Instalment added.');
                }}>
                  <input aria-label="Instalment label" placeholder="Label" required value={depositForm.label}
                    onChange={(e) => setDepositForm({ ...depositForm, label: e.target.value })} className={inputCls} />
                  <input aria-label="Instalment due date" type="date" required value={depositForm.due}
                    onChange={(e) => setDepositForm({ ...depositForm, due: e.target.value })} className={inputCls} />
                  <input aria-label="Instalment amount dollars" placeholder="Amount $" required value={depositForm.amount}
                    onChange={(e) => setDepositForm({ ...depositForm, amount: e.target.value })} className={inputCls} />
                  <button type="submit" disabled={busy} className={btnCls}>Add instalment</button>
                </form>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className={cardCls} aria-label="Alert records">
        <SectionTitle index={3}>Alert &amp; reminder records (dry-run)</SectionTitle>
        <p className="text-sm text-[#5B6B8C]">Deduped records with consent/channel state. Sent stays empty — nothing leaves Findle in Phase 5.</p>
        <ul className="mt-3 space-y-2 text-sm">
          {notifs.slice(0, notifsView.shown).map((n) => (
            <li key={n.id} className="flex flex-wrap gap-x-2">
              <span className="font-semibold text-[#060d36]">{n.kind.replace(/_/g, ' ')}</span>
              <span>{n.status || 'recorded'} · {n.channel || 'no channel'}</span>
              <span className="text-[#5B6B8C]">
                {n.contact_id ? contactById.get(n.contact_id)?.name || 'Contact' : 'No contact'} · {n.created_at.slice(0, 10)}
                {typeof n.detail?.reason === 'string' ? ` · ${n.detail.reason}` : ''}
              </span>
            </li>
          ))}
          {notifs.length === 0 && <li className="text-[#5B6B8C]">No alert records yet — release a unit or run the deposit reminder scan.</li>}
        </ul>
        <ViewMore state={notifsView} total={notifs.length} noun="records" />
      </section>
    </div>
  );
}
