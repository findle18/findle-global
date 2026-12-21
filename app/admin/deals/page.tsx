'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import {
  DEAL_STATUSES,
  ACTIVE_DEAL_STATUSES,
  formatMoney,
  parseMoneyToCents,
  depositTotals,
  dealObligations,
  taskObligations,
  daysUntil,
  torontoToday,
  type Deal,
  type DealDeposit,
  type CrmTask,
} from '../../../lib/deals';

// Phase 0 — Deals HQ. Sam's deal pipeline on the CRM that replaces NovaCRM.
// Reads/writes public.deals / deal_deposits / crm_tasks with the authed
// admin client; RLS is admin-only (public.is_admin()), no service role here.
// The CRM tracks contracts and their dates — it never drafts them.

type LeadLite = { id: string; full_name: string | null; email: string | null; phone: string | null };
type ListingLite = { id: string; title: string; city: string | null };

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';

export default function AdminDealsPage() {
  const router = useRouter();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [deposits, setDeposits] = useState<DealDeposit[]>([]);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [leads, setLeads] = useState<LeadLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Create-deal form
  const [showCreate, setShowCreate] = useState(false);
  const [leadQuery, setLeadQuery] = useState('');
  const [pickedLead, setPickedLead] = useState<LeadLite | null>(null);
  const [projectQuery, setProjectQuery] = useState('');
  const [listingHits, setListingHits] = useState<ListingLite[]>([]);
  const [pickedListing, setPickedListing] = useState<ListingLite | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newStatus, setNewStatus] = useState<string>('Offer submitted');
  const [newClosing, setNewClosing] = useState('');
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<string | null>(null);

  useEffect(() => {
    async function guardAndLoad() {
      try {
        setLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !isAdmin(user)) {
          router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        await loadAll();
      } catch (err: any) {
        setLoadError(err?.message || 'Could not load deals.');
      } finally {
        setLoading(false);
      }
    }
    guardAndLoad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function loadAll() {
    const [d, dep, t, l] = await Promise.all([
      supabase.from('deals').select('*').order('created_at', { ascending: false }),
      supabase.from('deal_deposits').select('*').order('due_date', { ascending: true }),
      supabase.from('crm_tasks').select('*').order('due_date', { ascending: true }),
      supabase.from('leads').select('id, full_name, email, phone').order('created_at', { ascending: false }),
    ]);
    if (d.error) throw d.error;
    if (dep.error) throw dep.error;
    if (t.error) throw t.error;
    if (l.error) throw l.error;
    setDeals((d.data || []) as Deal[]);
    setDeposits((dep.data || []) as DealDeposit[]);
    setTasks((t.data || []) as CrmTask[]);
    setLeads((l.data || []) as LeadLite[]);
  }

  // Project picker: live search over Findle listings.
  useEffect(() => {
    const q = projectQuery.trim();
    if (q.length < 2 || pickedListing) {
      setListingHits([]);
      return;
    }
    const h = setTimeout(async () => {
      const { data } = await supabase
        .from('c21_portal_listings')
        .select('id, title, city')
        .ilike('title', `%${q}%`)
        .limit(8);
      setListingHits((data || []) as ListingLite[]);
    }, 250);
    return () => clearTimeout(h);
  }, [projectQuery, pickedListing]);

  const today = torontoToday();
  const leadName = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of leads) m.set(l.id, l.full_name || l.email || 'Unnamed lead');
    return m;
  }, [leads]);

  const obligations = useMemo(() => {
    const dealTitles = new Map(deals.map((d) => [d.id, d.project_title]));
    const all = deals.flatMap((d) => dealObligations(d, deposits, today));
    all.push(...taskObligations(tasks, dealTitles, today));
    return all.sort((a, b) => a.daysUntil - b.daysUntil);
  }, [deals, deposits, tasks, today]);

  const hq = useMemo(() => {
    const active = deals.filter((d) => ACTIVE_DEAL_STATUSES.includes(d.status));
    const due30 = deposits.filter((dep) => {
      const deal = deals.find((d) => d.id === dep.deal_id);
      if (!deal || !ACTIVE_DEAL_STATUSES.includes(deal.status)) return false;
      const days = daysUntil(dep.due_date, today);
      return days >= 0 && days <= 30;
    });
    const due30Cents = due30.reduce((s, dep) => {
      const paid = dep.paid_amount_cents ?? (dep.paid_on ? dep.amount_cents : 0);
      return s + Math.max(0, dep.amount_cents - paid);
    }, 0);
    const closings30 = active.filter(
      (d) => d.closing_date && daysUntil(d.closing_date, today) >= 0 && daysUntil(d.closing_date, today) <= 30,
    ).length;
    return {
      activeCount: active.length,
      due30Count: due30.length,
      due30Cents,
      closings30,
      overdueCount: obligations.filter((o) => o.overdue).length,
    };
  }, [deals, deposits, obligations, today]);

  const filteredDeals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return deals;
    return deals.filter((d) =>
      [d.project_title, d.unit, d.status, d.lead_id ? leadName.get(d.lead_id) : '']
        .some((v) => (v || '').toLowerCase().includes(q)),
    );
  }, [deals, searchTerm, leadName]);

  const leadHits = useMemo(() => {
    const q = leadQuery.trim().toLowerCase();
    if (q.length < 2 || pickedLead) return [];
    return leads
      .filter((l) => [l.full_name, l.email, l.phone].some((v) => (v || '').toLowerCase().includes(q)))
      .slice(0, 8);
  }, [leads, leadQuery, pickedLead]);

  async function createDeal(e: React.FormEvent) {
    e.preventDefault();
    const title = (pickedListing?.title || newTitle).trim();
    if (!title) {
      setCreateMsg('Pick a project from Findle listings or type the project name.');
      return;
    }
    setCreating(true);
    setCreateMsg(null);
    const { data, error } = await supabase
      .from('deals')
      .insert({
        lead_id: pickedLead?.id ?? null,
        listing_id: pickedListing?.id ?? null,
        project_title: title,
        unit: newUnit.trim() || null,
        purchase_price_cents: newPrice ? parseMoneyToCents(newPrice) : null,
        status: newStatus,
        closing_date: newClosing || null,
      })
      .select('id')
      .single();
    setCreating(false);
    if (error) {
      setCreateMsg(error.message);
      return;
    }
    router.push(`/admin/deals/${data.id}`);
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <header className="bg-[#151C67] text-white px-4 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">Findle · Admin</p>
            <h1 className="text-2xl font-bold">Deals — HQ</h1>
            <p className="text-[13px] text-white/70 mt-0.5">Phase 0 · Deal files, deposits and closing dates · Sam Sharma Realty</p>
          </div>
          <div className="flex gap-2">
            <a href="/crm" className="px-3 py-2 rounded-full bg-[#0E144E]/10 hover:bg-[#0E144E]/20 text-[13px] font-semibold">CRM — Leads</a>
            <a href="/admin/tasks" className="px-3 py-2 rounded-full bg-[#0E144E]/10 hover:bg-[#0E144E]/20 text-[13px] font-semibold">Tasks</a>
            <button onClick={() => setShowCreate((v) => !v)} className="px-3 py-2 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer">New deal</button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {/* HQ strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            ['Active deals', hq.activeCount],
            ['Deposits due ≤ 30 days', hq.due30Count],
            ['Unpaid due ≤ 30 days', formatMoney(hq.due30Cents)],
            ['Closings ≤ 30 days', hq.closings30],
            ['Overdue items', hq.overdueCount],
          ].map(([label, value]) => (
            <div key={label as string} className="bg-[#0E144E] border border-[#263C6D] rounded-2xl px-4 py-3">
              <div className="text-[11px] uppercase tracking-wide text-[#9A9CA8]">{label}</div>
              <div className="text-2xl font-bold text-[#FFFFFF] mt-0.5">{value}</div>
            </div>
          ))}
        </div>

        {loadError && <p className="text-[13px] text-red-400">{loadError}</p>}

        {/* Due soon — the reminder engine, in one place */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
          <h2 className="text-[15px] font-bold mb-1">Due soon &amp; overdue</h2>
          <p className="text-[12px] text-[#9A9CA8] mb-3">Deposits, condition and irrevocable deadlines, closings and tasks — next 7 days plus anything overdue. The same items land in the 9 AM reminder email.</p>
          {loading ? (
            <p className="text-[13px] text-[#9A9CA8]">Loading…</p>
          ) : obligations.length === 0 ? (
            <p className="text-[13px] text-[#D9D9D9]">Nothing due in the next 7 days. Clear desk.</p>
          ) : (
            <ul className="divide-y divide-[#263C6D]">
              {obligations.map((o, i) => (
                <li key={`${o.kind}-${o.depositId || o.taskId || o.dealId}-${i}`} className="py-2 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${o.overdue ? 'bg-red-500/20 text-red-300 border border-red-400' : 'bg-[#42E5F7]/15 text-[#42E5F7] border border-[#42E5F7]/50'}`}>
                    {o.overdue ? `${Math.abs(o.daysUntil)}d overdue` : o.daysUntil === 0 ? 'Today' : `In ${o.daysUntil}d`}
                  </span>
                  <span className="font-semibold capitalize">{o.kind}</span>
                  <span className="text-[#D9D9D9]">{o.label}</span>
                  {o.dealTitle && (
                    <a href={o.dealId ? `/admin/deals/${o.dealId}` : '#'} className="underline text-[#42E5F7]">{o.dealTitle}</a>
                  )}
                  <span className="text-[#9A9CA8]">{o.date}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Create deal */}
        {showCreate && (
          <form onSubmit={createDeal} className="bg-[#0E144E] border border-[#42E5F7]/60 rounded-2xl p-4 space-y-3">
            <h2 className="text-[15px] font-bold">New deal file</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="relative">
                <label className={labelCls}>Client (lead)</label>
                {pickedLead ? (
                  <div className="flex items-center justify-between bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]">
                    <span>{pickedLead.full_name || pickedLead.email || 'Unnamed lead'}</span>
                    <button type="button" onClick={() => { setPickedLead(null); setLeadQuery(''); }} className="text-[#42E5F7] text-[12px] font-semibold cursor-pointer">Change</button>
                  </div>
                ) : (
                  <>
                    <input className={inputCls} placeholder="Search name, email or phone…" value={leadQuery} onChange={(e) => setLeadQuery(e.target.value)} />
                    {leadHits.length > 0 && (
                      <ul className="absolute z-10 mt-1 w-full bg-[#151C67] border border-[#263C6D] rounded-xl overflow-hidden">
                        {leadHits.map((l) => (
                          <li key={l.id}>
                            <button type="button" onClick={() => setPickedLead(l)} className="w-full text-left px-3 py-2 text-[13px] hover:bg-[#263C6D] cursor-pointer">
                              {l.full_name || 'Unnamed'} <span className="text-[#9A9CA8]">{l.email || l.phone || ''}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
              <div className="relative">
                <label className={labelCls}>Project (Findle listing)</label>
                {pickedListing ? (
                  <div className="flex items-center justify-between bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]">
                    <span>{pickedListing.title}</span>
                    <button type="button" onClick={() => { setPickedListing(null); setProjectQuery(''); }} className="text-[#42E5F7] text-[12px] font-semibold cursor-pointer">Change</button>
                  </div>
                ) : (
                  <>
                    <input className={inputCls} placeholder="Search projects…" value={projectQuery} onChange={(e) => { setProjectQuery(e.target.value); setNewTitle(e.target.value); }} />
                    {listingHits.length > 0 && (
                      <ul className="absolute z-10 mt-1 w-full bg-[#151C67] border border-[#263C6D] rounded-xl overflow-hidden">
                        {listingHits.map((l) => (
                          <li key={l.id}>
                            <button type="button" onClick={() => { setPickedListing(l); setNewTitle(l.title); }} className="w-full text-left px-3 py-2 text-[13px] hover:bg-[#263C6D] cursor-pointer">
                              {l.title} <span className="text-[#9A9CA8]">{l.city || ''}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
              <div>
                <label className={labelCls}>Unit / lot (optional)</label>
                <input className={inputCls} value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="e.g. Lot 32" />
              </div>
              <div>
                <label className={labelCls}>Purchase price — as recorded on the agreement</label>
                <input className={inputCls} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="e.g. 619,990" inputMode="decimal" />
              </div>
              <div>
                <label className={labelCls}>Status</label>
                <select className={inputCls} value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                  {DEAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Closing date (optional)</label>
                <input type="date" className={inputCls} value={newClosing} onChange={(e) => setNewClosing(e.target.value)} />
              </div>
            </div>
            {createMsg && <p className="text-[13px] text-red-400">{createMsg}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={creating} className="px-4 py-2 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer disabled:opacity-50">
                {creating ? 'Creating…' : 'Create deal file'}
              </button>
              <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-full border border-[#263C6D] text-[13px] font-semibold cursor-pointer">Cancel</button>
            </div>
            <p className="text-[12px] text-[#9A9CA8]">Deposit schedule, key dates and documents are added inside the deal file. Agreements are drafted in WebForms — the CRM only tracks them.</p>
          </form>
        )}

        {/* Deals table */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-[15px] font-bold">All deals</h2>
            <input className="bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2 text-[13px] outline-none focus:border-[#42E5F7] w-64" placeholder="Search deals…" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          </div>
          {loading ? (
            <p className="text-[13px] text-[#9A9CA8]">Loading deals…</p>
          ) : filteredDeals.length === 0 ? (
            <p className="text-[13px] text-[#D9D9D9]">{deals.length === 0 ? 'No deal files yet. Create the first one with “New deal”.' : 'No deals match that search.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[#9A9CA8] border-b border-[#263C6D]">
                    <th className="py-2 pr-3 font-semibold">Project</th>
                    <th className="py-2 pr-3 font-semibold">Client</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 pr-3 font-semibold">Price</th>
                    <th className="py-2 pr-3 font-semibold">Deposits outstanding</th>
                    <th className="py-2 font-semibold">Closing</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDeals.map((d) => {
                    const totals = depositTotals(deposits.filter((x) => x.deal_id === d.id), d.deposit_total_cents);
                    return (
                      <tr key={d.id} className="border-b border-[#263C6D]/50 hover:bg-[#151C67]/40">
                        <td className="py-2 pr-3">
                          <a href={`/admin/deals/${d.id}`} className="font-semibold text-[#42E5F7] hover:underline">{d.project_title}</a>
                          {d.unit && <span className="text-[#9A9CA8]"> · {d.unit}</span>}
                        </td>
                        <td className="py-2 pr-3 text-[#D9D9D9]">{d.lead_id ? (leadName.get(d.lead_id) ?? '—') : '—'}</td>
                        <td className="py-2 pr-3">{d.status}</td>
                        <td className="py-2 pr-3">{formatMoney(d.purchase_price_cents)}</td>
                        <td className="py-2 pr-3">{totals.scheduledCents > 0 ? formatMoney(totals.outstandingCents) : '—'}</td>
                        <td className="py-2">{d.closing_date || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
