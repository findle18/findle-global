// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /agents/workspace/deals — the agent's deal files. Reads run under
// RLS (only this agent's deals ever return); creates go through
// /api/agents/deals, which sets agent_id server-side and records the
// price with its basis. The deal file itself never drafts
// agreements — that stays in WebForms with the brokerage/lawyer.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import { DEAL_STATUSES, depositTotals, formatMoney, type Deal, type DealDeposit } from '../../../../lib/deals';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

type ListingHit = { id: string; slug: string; title: string; city: string | null };
type LeadLite = { id: string; full_name: string | null; email: string | null };

export default function AgentDealsPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [deposits, setDeposits] = useState<DealDeposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [projectQuery, setProjectQuery] = useState('');
  const [listingHits, setListingHits] = useState<ListingHit[]>([]);
  const [pickedListing, setPickedListing] = useState<ListingHit | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newPriceBasis, setNewPriceBasis] = useState('As recorded on the agreement');
  const [newStatus, setNewStatus] = useState<string>('Offer submitted');
  const [newClosing, setNewClosing] = useState('');
  const [leadQuery, setLeadQuery] = useState('');
  const [leadHits, setLeadHits] = useState<LeadLite[]>([]);
  const [pickedLead, setPickedLead] = useState<LeadLite | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (agentId: string) => {
    const { data: dealRows } = await supabase
      .from('deals')
      .select('*')
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false });
    setDeals((dealRows || []) as Deal[]);
    const ids = ((dealRows || []) as Deal[]).map((d) => d.id);
    if (ids.length > 0) {
      const { data: depRows } = await supabase.from('deal_deposits').select('*').in('deal_id', ids);
      setDeposits((depRows || []) as DealDeposit[]);
    } else {
      setDeposits([]);
    }
  }, []);

  useEffect(() => {
    async function init() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace/deals');
        return;
      }
      if (g.kind === 'ok') await load(g.profile.id);
    }
    init()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load deals.'))
      .finally(() => setLoading(false));
  }, [load, router]);

  async function searchListings(q: string) {
    setProjectQuery(q);
    if (q.trim().length < 2) {
      setListingHits([]);
      return;
    }
    const { data } = await supabase
      .from('c21_portal_listings')
      .select('id, slug, title, city')
      .ilike('title', `%${q.trim()}%`)
      .order('title', { ascending: true })
      .limit(8);
    setListingHits((data || []) as ListingHit[]);
  }

  async function searchLeads(q: string) {
    setLeadQuery(q);
    if (!gate || gate.kind !== 'ok') return;
    if (q.trim().length < 2) {
      setLeadHits([]);
      return;
    }
    const { data } = await supabase
      .from('leads')
      .select('id, full_name, email')
      .eq('agent_id', gate.profile.id)
      .or(`full_name.ilike.%${q.trim()}%,email.ilike.%${q.trim()}%`)
      .order('created_at', { ascending: false })
      .limit(8);
    setLeadHits((data || []) as LeadLite[]);
  }

  async function createDeal(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError('');
    setCreating(true);
    try {
      const token = await agentAccessToken();
      if (!token) throw new Error('Not signed in.');
      const res = await fetch('/api/agents/deals', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle: pickedListing?.title || newTitle,
          listingId: pickedListing?.id || null,
          leadId: pickedLead?.id || null,
          unit: newUnit,
          purchasePrice: newPrice,
          priceBasis: newPriceBasis,
          status: newStatus,
          closingDate: newClosing || null,
        }),
      });
      const json = (await res.json()) as { error?: string; deal?: { id: string } };
      if (!res.ok) throw new Error(json.error || 'Could not open the deal.');
      setShowCreate(false);
      setNewTitle('');
      setNewUnit('');
      setNewPrice('');
      setNewClosing('');
      setPickedListing(null);
      setPickedLead(null);
      setNotice('Deal file opened.');
      if (gate && gate.kind === 'ok') await load(gate.profile.id);
      if (json.deal) router.push(`/agents/workspace/deals/${json.deal.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the deal.');
    } finally {
      setCreating(false);
    }
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Deals</h1>
        <p className="mt-2 text-white/70">Loading your deals…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Deals</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation — your deals will appear here once active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">Request an agent profile →</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold">Deals</h1>
          <p className="mt-1 text-[14px] text-white/70">
            {deals.length} deal file{deals.length === 1 ? '' : 's'} — yours only.
          </p>
        </div>
        <button type="button" onClick={() => setShowCreate((v) => !v)} className={btnCls}>
          {showCreate ? 'Close' : 'New deal'}
        </button>
      </div>
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      {showCreate ? (
        <form onSubmit={createDeal} className="mt-4 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <div>
            <label className={labelCls} htmlFor="deal-project">Project (search live listings)</label>
            <input
              id="deal-project"
              className={inputCls}
              value={projectQuery}
              onChange={(e) => searchListings(e.target.value)}
              placeholder="Type a project name…"
            />
            {listingHits.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {listingHits.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      className="w-full rounded-lg border border-[#263C6D] px-3 py-2 text-left text-[14px] hover:border-[#42E5F7]"
                      onClick={() => {
                        setPickedListing(h);
                        setProjectQuery(h.title);
                        setListingHits([]);
                      }}
                    >
                      {h.title}{h.city ? ` · ${h.city}` : ''}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {pickedListing ? <p className="mt-1 text-[13px] text-[#42E5F7]">Picked: {pickedListing.title}</p> : null}
          </div>
          {!pickedListing ? (
            <div>
              <label className={labelCls} htmlFor="deal-title">Or project title</label>
              <input id="deal-title" className={inputCls} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required={!pickedListing} />
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="deal-unit">Unit (optional)</label>
              <input id="deal-unit" className={inputCls} value={newUnit} onChange={(e) => setNewUnit(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} htmlFor="deal-closing">Closing date (optional)</label>
              <input id="deal-closing" type="date" className={inputCls} value={newClosing} onChange={(e) => setNewClosing(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="deal-price">Purchase price (optional)</label>
              <input id="deal-price" className={inputCls} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="e.g. 899900" />
            </div>
            <div>
              <label className={labelCls} htmlFor="deal-status">Status</label>
              <select id="deal-status" className={inputCls} value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                {DEAL_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="deal-basis">Price basis</label>
            <input id="deal-basis" className={inputCls} value={newPriceBasis} onChange={(e) => setNewPriceBasis(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="deal-lead">Client (search your leads, optional)</label>
            <input
              id="deal-lead"
              className={inputCls}
              value={leadQuery}
              onChange={(e) => searchLeads(e.target.value)}
              placeholder="Type a client name or email…"
            />
            {leadHits.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {leadHits.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      className="w-full rounded-lg border border-[#263C6D] px-3 py-2 text-left text-[14px] hover:border-[#42E5F7]"
                      onClick={() => {
                        setPickedLead(h);
                        setLeadQuery(h.full_name || h.email || '');
                        setLeadHits([]);
                      }}
                    >
                      {h.full_name || h.email}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="text-[13px] text-white/60">
            Findle tracks the agreement and its dates. It does not draft agreements — that stays in
            WebForms and with the brokerage / lawyer.
          </p>
          <button type="submit" disabled={creating} className={btnCls}>{creating ? 'Opening…' : 'Open deal file'}</button>
        </form>
      ) : null}

      {deals.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
          No deal files yet. Open one when a buyer purchases.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {deals.map((d) => {
            const deps = deposits.filter((x) => x.deal_id === d.id);
            const totals = depositTotals(deps, d.deposit_total_cents);
            return (
              <li key={d.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link href={`/agents/workspace/deals/${d.id}`} className="text-[16px] font-semibold text-[#42E5F7] underline">
                      {d.project_title}
                      {d.unit ? ` · ${d.unit}` : ''}
                    </Link>
                    <p className="mt-1 text-[13px] text-white/60">
                      {d.status}
                      {d.closing_date ? ` · Closing ${d.closing_date}` : ''}
                      {d.purchase_price_cents != null
                        ? ` · ${formatMoney(d.purchase_price_cents)} (${d.price_basis})`
                        : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-[13px] text-white/70">
                    {formatMoney(totals.outstandingCents)} outstanding
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
