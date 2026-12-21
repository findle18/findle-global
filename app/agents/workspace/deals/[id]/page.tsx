// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /agents/workspace/deals/[id] — one deal file inside the agent's
// tenancy. Reads/writes run under RLS (agent_all_deals /
// agent_all_deal_deposits), so a foreign deal id simply loads
// nothing. Deposit sums are computed in cents and warned on when
// instalments do not sum to the agreement total.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '../../../../../lib/supabase';
import { loadAgentGate, type AgentGate } from '../../gate';
import {
  DEAL_STATUSES,
  depositTotals,
  formatMoney,
  parseMoneyToCents,
  torontoToday,
  type CrmTask,
  type Deal,
  type DealDeposit,
} from '../../../../../lib/deals';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

export default function AgentDealDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const dealId = params.id;
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [deal, setDeal] = useState<Deal | null>(null);
  const [deposits, setDeposits] = useState<DealDeposit[]>([]);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState('');
  const [newDue, setNewDue] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editClosing, setEditClosing] = useState('');

  const load = useCallback(async () => {
    const { data: dealRow } = await supabase.from('deals').select('*').eq('id', dealId).maybeSingle();
    if (!dealRow) {
      setDeal(null);
      return;
    }
    setDeal(dealRow as Deal);
    setEditStatus((dealRow as Deal).status);
    setEditClosing((dealRow as Deal).closing_date || '');
    const { data: depRows } = await supabase
      .from('deal_deposits')
      .select('*')
      .eq('deal_id', dealId)
      .order('sort', { ascending: true })
      .order('due_date', { ascending: true });
    setDeposits((depRows || []) as DealDeposit[]);
    const { data: taskRows } = await supabase
      .from('crm_tasks')
      .select('*')
      .eq('deal_id', dealId)
      .order('due_date', { ascending: true });
    setTasks((taskRows || []) as CrmTask[]);
  }, [dealId]);

  useEffect(() => {
    async function init() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace/deals');
        return;
      }
      if (g.kind === 'ok') await load();
    }
    init()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load the deal.'))
      .finally(() => setLoading(false));
  }, [load, router]);

  async function addDeposit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const amount = parseMoneyToCents(newAmount);
    if (!newLabel.trim() || !newDue || amount == null) {
      setError('Deposit needs a label, a due date and an amount.');
      return;
    }
    const { error: err } = await supabase.from('deal_deposits').insert({
      deal_id: dealId,
      label: newLabel.trim(),
      due_date: newDue,
      amount_cents: amount,
      sort: deposits.length,
    });
    if (err) {
      setError(err.message);
      return;
    }
    setNewLabel('');
    setNewDue('');
    setNewAmount('');
    setNotice('Deposit added.');
    await load();
  }

  async function markPaid(d: DealDeposit) {
    const paid = d.paid_on || d.paid_amount_cents != null;
    const { error: err } = await supabase
      .from('deal_deposits')
      .update(
        paid
          ? { paid_on: null, paid_amount_cents: null }
          : { paid_on: torontoToday(), paid_amount_cents: d.amount_cents },
      )
      .eq('id', d.id);
    if (err) setError(err.message);
    else await load();
  }

  async function deleteDeposit(d: DealDeposit) {
    if (!window.confirm(`Remove the “${d.label}” instalment?`)) return;
    const { error: err } = await supabase.from('deal_deposits').delete().eq('id', d.id);
    if (err) setError(err.message);
    else await load();
  }

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const { error: err } = await supabase
      .from('deals')
      .update({ status: editStatus, closing_date: editClosing || null })
      .eq('id', dealId);
    if (err) setError(err.message);
    else {
      setNotice('Deal details saved.');
      await load();
    }
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Deal file</h1>
        <p className="mt-2 text-white/70">Loading…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok' || !deal) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Deal file</h1>
        <p className="mt-2 text-white/70">
          {gate.kind !== 'ok' ? 'This workspace is for active agents.' : 'Deal not found in your workspace.'}
        </p>
        <Link href="/agents/workspace/deals" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
          ← Back to deals
        </Link>
      </div>
    );
  }

  const totals = depositTotals(deposits, deal.deposit_total_cents);

  return (
    <div className="mt-6">
      <Link href="/agents/workspace/deals" className="text-[14px] font-semibold text-[#42E5F7] underline">
        ← Back to deals
      </Link>
      <h1 className="mt-3 text-[26px] font-bold">
        {deal.project_title}
        {deal.unit ? ` · ${deal.unit}` : ''}
      </h1>
      <p className="mt-1 text-[14px] text-white/70">
        {deal.status}
        {deal.purchase_price_cents != null
          ? ` · ${formatMoney(deal.purchase_price_cents)} (${deal.price_basis})`
          : ' · Price not recorded'}
        {deal.closing_date ? ` · Closing ${deal.closing_date}` : ''}
      </p>
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      <form onSubmit={saveDetails} className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <div>
          <label className={labelCls} htmlFor="deal-status">Status</label>
          <select id="deal-status" className={inputCls} value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
            {DEAL_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="deal-closing">Closing date</label>
          <input id="deal-closing" type="date" className={inputCls} value={editClosing} onChange={(e) => setEditClosing(e.target.value)} />
        </div>
        <button type="submit" className={btnCls}>Save details</button>
      </form>

      <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Deposit schedule</h2>
        <p className="mt-1 text-[14px] text-white/70">
          Scheduled {formatMoney(totals.scheduledCents)} · Paid {formatMoney(totals.paidCents)} · Outstanding{' '}
          {formatMoney(totals.outstandingCents)}
          {deal.deposit_total_cents != null ? ` · Agreement total ${formatMoney(deal.deposit_total_cents)}` : ''}
        </p>
        {totals.sumMismatch ? (
          <p className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-[14px] text-red-300">
            Instalments do not sum to the agreement total — check the schedule before relying on it.
          </p>
        ) : null}
        {deposits.length === 0 ? (
          <p className="mt-3 text-[15px] text-white/85">No instalments on file yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {deposits.map((d) => {
              const paid = d.paid_on || d.paid_amount_cents != null;
              return (
                <li key={d.id} className="flex items-center justify-between gap-3 text-[15px]">
                  <span>
                    <span className={paid ? 'text-white/60 line-through' : ''}>{d.label}</span>
                    <span className="block text-[13px] text-white/60">
                      Due {d.due_date} · {formatMoney(d.amount_cents)}
                      {paid ? ' · Paid' : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-3">
                    <button type="button" onClick={() => markPaid(d)} className="text-[13px] font-semibold text-[#42E5F7] underline">
                      {paid ? 'Mark unpaid' : 'Mark paid'}
                    </button>
                    <button type="button" onClick={() => deleteDeposit(d)} className="text-[13px] text-red-300 underline">
                      Remove
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <form onSubmit={addDeposit} className="mt-4 grid grid-cols-[1fr_auto_auto_auto] gap-2">
          <input className={inputCls} value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Label, e.g. Second deposit" />
          <input type="date" className={inputCls} value={newDue} onChange={(e) => setNewDue(e.target.value)} />
          <input className={inputCls} value={newAmount} onChange={(e) => setNewAmount(e.target.value)} placeholder="Amount" />
          <button type="submit" className={btnCls}>Add</button>
        </form>
      </section>

      {tasks.length > 0 ? (
        <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">Tasks on this deal</h2>
          <ul className="mt-3 space-y-2 text-[15px]">
            {tasks.map((t) => (
              <li key={t.id} className="flex justify-between gap-3">
                <span className={t.done ? 'text-white/50 line-through' : ''}>{t.title}</span>
                <span className="shrink-0 text-[13px] text-white/60">{t.due_date || 'No due date'}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="mt-4 text-[13px] text-white/60">
        The CRM tracks the agreement and its dates. It does not draft agreements — that stays in
        WebForms and with the brokerage / lawyer.
      </p>
    </div>
  );
}
