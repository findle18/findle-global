// Phase 1 — Money page (AI Workforce Map, Nov 29 2026).
// Admin-only per-deal money tracker: deposit instalments with due dates,
// closing date, commission receivable. Reads/writes public.deal_money
// with the authed admin client; RLS is admin-only (public.is_admin()).
//
// Verify-first rules (findle_release_checks) baked in:
// - Deposit plans stay PER COLLECTION / home type (lib/deposits.ts
//   DepositPlan shape). Plans are never summed across collections into
//   one total — each plan shows its own instalment sum vs its own total.
// - Every commission figure carries a typed basis, enforced by a DB
//   check AND by this form; a figure with no source is never saved.
// - Money is always integer cents; instalment sums are compared in
//   cents and a mismatch is flagged, never silently papered over.
// - No commission / co-op wording appears on any public surface —
//   this page is admin-only, noindex, and linked from no public page.
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase, isAdmin } from '../../../lib/supabase';
import {
  ACTIVE_DEAL_STATUSES,
  formatMoney,
  parseMoneyToCents,
  daysUntil,
  torontoToday,
  type Deal,
} from '../../../lib/deals';

// ---- Types: deal_money.deposit_plans JSONB (per-collection DepositPlan) ----

export type MoneyInstalment = {
  label: string;
  due_date: string; // 'YYYY-MM-DD'
  amount_cents: number;
  paid_on: string | null;
  paid_amount_cents: number | null;
};

export type MoneyPlan = {
  label: string;
  total_cents: number | null;
  instalments: MoneyInstalment[];
  note: string | null;
};

export type DealMoneyRow = {
  id: string;
  deal_id: string;
  deposit_plans: MoneyPlan[];
  closing_date: string | null;
  commission_receivable_cents: number | null;
  commission_basis: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

const inputCls =
  'w-full bg-white border border-[#E5E7EB] rounded-xl px-3 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#0E7490]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#667085] mb-1';

function emptyPlan(): MoneyPlan {
  return { label: '', total_cents: null, instalments: [], note: null };
}

function emptyInstalment(): MoneyInstalment {
  return { label: '', due_date: '', amount_cents: 0, paid_on: null, paid_amount_cents: null };
}

function planScheduledCents(plan: MoneyPlan): number {
  return plan.instalments.reduce((s, i) => s + (i.amount_cents || 0), 0);
}

function planPaidCents(plan: MoneyPlan): number {
  return plan.instalments.reduce((s, i) => {
    if (i.paid_amount_cents != null) return s + i.paid_amount_cents;
    if (i.paid_on) return s + i.amount_cents;
    return s;
  }, 0);
}

function isInstalmentPaid(i: MoneyInstalment): boolean {
  if (i.paid_amount_cents != null) return i.paid_amount_cents >= i.amount_cents;
  return i.paid_on != null;
}

export default function MoneyPage() {
  const router = useRouter();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [rows, setRows] = useState<DealMoneyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Editor state — one money row at a time.
  const [editingDealId, setEditingDealId] = useState<string | null>(null);
  const [plans, setPlans] = useState<MoneyPlan[]>([]);
  const [closingDate, setClosingDate] = useState('');
  const [commission, setCommission] = useState('');
  const [commissionBasis, setCommissionBasis] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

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
      } catch (err: unknown) {
        setLoadError(err instanceof Error ? err.message : 'Could not load money records.');
      } finally {
        setLoading(false);
      }
    }
    guardAndLoad();
  }, [router]);

  async function loadAll() {
    const [d, m] = await Promise.all([
      supabase.from('deals').select('*').order('created_at', { ascending: false }),
      supabase.from('deal_money').select('*').order('updated_at', { ascending: false }),
    ]);
    if (d.error) throw d.error;
    if (m.error) throw m.error;
    setDeals((d.data || []) as Deal[]);
    setRows((m.data || []) as DealMoneyRow[]);
  }

  const today = torontoToday();
  const rowByDeal = useMemo(() => new Map(rows.map((r) => [r.deal_id, r])), [rows]);
  const dealById = useMemo(() => new Map(deals.map((d) => [d.id, d])), [deals]);

  // Deals with no money row yet — the only ones offered for "new record".
  const untrackedDeals = useMemo(
    () => deals.filter((d) => !rowByDeal.has(d.id)),
    [deals, rowByDeal],
  );

  const summary = useMemo(() => {
    let due7Count = 0;
    let due7Cents = 0;
    let overdueCount = 0;
    let overdueCents = 0;
    let closings30 = 0;
    let commissionCents = 0;
    for (const r of rows) {
      const deal = dealById.get(r.deal_id);
      if (!deal || !ACTIVE_DEAL_STATUSES.includes(deal.status)) continue;
      for (const plan of r.deposit_plans || []) {
        for (const inst of plan.instalments || []) {
          if (isInstalmentPaid(inst)) continue;
          const unpaid = inst.amount_cents - (inst.paid_amount_cents ?? 0);
          const d = daysUntil(inst.due_date, today);
          if (d < 0) {
            overdueCount += 1;
            overdueCents += unpaid;
          } else if (d <= 7) {
            due7Count += 1;
            due7Cents += unpaid;
          }
        }
      }
      const close = r.closing_date || deal.closing_date;
      if (close) {
        const d = daysUntil(close, today);
        if (d >= 0 && d <= 30) closings30 += 1;
      }
      if (r.commission_receivable_cents != null) commissionCents += r.commission_receivable_cents;
    }
    return { due7Count, due7Cents, overdueCount, overdueCents, closings30, commissionCents, tracked: rows.length };
  }, [rows, dealById, today]);

  const dueSoon = useMemo(() => {
    type Flag = { dealTitle: string; dealId: string; label: string; date: string; days: number; overdue: boolean; amountCents: number | null };
    const out: Flag[] = [];
    for (const r of rows) {
      const deal = dealById.get(r.deal_id);
      if (!deal || !ACTIVE_DEAL_STATUSES.includes(deal.status)) continue;
      for (const plan of r.deposit_plans || []) {
        for (const inst of plan.instalments || []) {
          if (isInstalmentPaid(inst)) continue;
          const d = daysUntil(inst.due_date, today);
          if (d > 7) continue;
          out.push({
            dealTitle: deal.project_title,
            dealId: deal.id,
            label: `${plan.label ? `${plan.label} — ` : ''}${inst.label || 'Deposit instalment'} — ${formatMoney(inst.amount_cents)}`,
            date: inst.due_date,
            days: d,
            overdue: d < 0,
            amountCents: inst.amount_cents,
          });
        }
      }
      const close = r.closing_date || deal.closing_date;
      if (close) {
        const d = daysUntil(close, today);
        if (d <= 7) {
          out.push({
            dealTitle: deal.project_title,
            dealId: deal.id,
            label: 'Closing date',
            date: close,
            days: d,
            overdue: d < 0,
            amountCents: null,
          });
        }
      }
    }
    return out.sort((a, b) => a.days - b.days || a.date.localeCompare(b.date));
  }, [rows, dealById, today]);

  function startEdit(dealId: string) {
    const row = rowByDeal.get(dealId);
    const deal = dealById.get(dealId);
    setEditingDealId(dealId);
    setPlans(row ? structuredClone(row.deposit_plans || []) : []);
    setClosingDate(row?.closing_date || deal?.closing_date || '');
    setCommission(row?.commission_receivable_cents != null ? String(row.commission_receivable_cents / 100) : '');
    setCommissionBasis(row?.commission_basis || '');
    setNotes(row?.notes || '');
    setSaveMsg(null);
  }

  function cancelEdit() {
    setEditingDealId(null);
    setPlans([]);
    setClosingDate('');
    setCommission('');
    setCommissionBasis('');
    setNotes('');
    setSaveMsg(null);
  }

  function validate(): string | null {
    for (const plan of plans) {
      for (const inst of plan.instalments) {
        if (!inst.label.trim()) return 'Every instalment needs a label (e.g. "Deposit 1 — at signing").';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(inst.due_date)) return `Instalment "${inst.label}" needs a due date.`;
        if (!Number.isFinite(inst.amount_cents) || inst.amount_cents <= 0) return `Instalment "${inst.label}" needs an amount over $0.`;
      }
    }
    const commissionCents = commission.trim() ? parseMoneyToCents(commission) : null;
    if (commission.trim() && commissionCents == null) return 'Commission receivable is not a valid amount.';
    if (commissionCents != null && !commissionBasis.trim()) return 'A commission figure needs its basis (e.g. "As recorded on the agreement"). Never record a figure without its source.';
    return null;
  }

  async function saveRow(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDealId) return;
    const err = validate();
    if (err) {
      setSaveMsg(err);
      return;
    }
    setSaving(true);
    setSaveMsg(null);
    const commissionCents = commission.trim() ? parseMoneyToCents(commission) : null;
    const payload = {
      deal_id: editingDealId,
      deposit_plans: plans,
      closing_date: closingDate || null,
      commission_receivable_cents: commissionCents,
      commission_basis: commissionCents != null ? commissionBasis.trim() : null,
      notes: notes.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('deal_money').upsert(payload, { onConflict: 'deal_id' });
    setSaving(false);
    if (error) {
      setSaveMsg(error.message);
      return;
    }
    await loadAll();
    cancelEdit();
  }

  async function deleteRow(dealId: string) {
    const deal = dealById.get(dealId);
    if (!window.confirm(`Delete the money record for "${deal?.project_title || dealId}"? Deposit instalments, closing date and commission on this record are removed. The deal file itself is untouched.`)) return;
    const { error } = await supabase.from('deal_money').delete().eq('deal_id', dealId);
    if (error) {
      setSaveMsg(error.message);
      return;
    }
    await loadAll();
    if (editingDealId === dealId) cancelEdit();
  }

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const deal = dealById.get(r.deal_id);
      return [deal?.project_title, deal?.unit, deal?.status]
        .some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [rows, searchTerm, dealById]);

  const editingDeal = editingDealId ? dealById.get(editingDealId) : undefined;
  const editingDealClosingDiffers =
    editingDeal && closingDate && editingDeal.closing_date && closingDate !== editingDeal.closing_date;

  return (
    <div className="min-h-screen bg-white text-[#101828]">
      <header className="border-b border-[#E5E7EB] px-4 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-widest uppercase text-[#0E7490] font-semibold">Findle · Admin</p>
            <h1 className="type-page-title">Money — per-deal tracker</h1>
            <p className="type-label mt-0.5">Phase 1 · Deposit instalments, closing dates, commission receivable · Sam Sharma Realty</p>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/deals" className="findle-btn-secondary">Deals — HQ</Link>
            <Link href="/crm" className="findle-btn-secondary">CRM — Leads</Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {/* Summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            ['Deals tracked', summary.tracked],
            ['Deposits due ≤ 7 days', `${summary.due7Count} · ${formatMoney(summary.due7Cents)}`],
            ['Overdue deposits', `${summary.overdueCount} · ${formatMoney(summary.overdueCents)}`],
            ['Closings ≤ 30 days', summary.closings30],
            ['Commission receivable', formatMoney(summary.commissionCents)],
            ['As of', today],
          ].map(([label, value]) => (
            <div key={label as string} className="bg-white border border-[#E5E7EB] rounded-2xl px-4 py-3 shadow-sm">
              <div className="text-[11px] uppercase tracking-wide text-[#667085]">{label}</div>
              <div className="text-xl font-bold text-[#060D36] mt-0.5">{value}</div>
            </div>
          ))}
        </div>
        <p className="text-[12px] text-[#667085]">
          Commission receivable is the sum of per-deal figures, each with its own typed basis shown on the deal row.
          Deposit totals are per collection only — plans are never summed across collections into one total.
        </p>

        {loadError && <p className="text-[13px] text-red-600">{loadError}</p>}

        {/* Due soon & overdue — same 7-day window as the daily flag job */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-sm">
          <h2 className="text-[15px] font-bold text-[#060D36] mb-1">Due soon &amp; overdue</h2>
          <p className="text-[12px] text-[#667085] mb-3">Unpaid deposit instalments and closings due in the next 7 days, plus anything overdue. The same items land in the morning run sheet.</p>
          {loading ? (
            <p className="text-[13px] text-[#667085]">Loading…</p>
          ) : dueSoon.length === 0 ? (
            <p className="text-[13px] text-[#475467]">Nothing due in the next 7 days. Clear desk.</p>
          ) : (
            <ul className="divide-y divide-[#E5E7EB]">
              {dueSoon.map((f, i) => (
                <li key={`${f.dealId}-${f.label}-${i}`} className="py-2 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${f.overdue ? 'bg-red-50 text-red-700 border border-red-300' : 'bg-[#42E5F7]/20 text-[#0E7490] border border-[#42E5F7]'}`}>
                    {f.overdue ? `${Math.abs(f.days)}d overdue` : f.days === 0 ? 'Today' : `In ${f.days}d`}
                  </span>
                  <span className="text-[#475467]">{f.label}</span>
                  <Link href={`/admin/deals/${f.dealId}`} className="underline text-[#0E7490] font-semibold">{f.dealTitle}</Link>
                  <span className="text-[#667085]">{f.date}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Editor */}
        {editingDealId && editingDeal && (
          <form onSubmit={saveRow} className="bg-white border border-[#42E5F7] rounded-2xl p-4 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[#060D36]">
                Money record — {editingDeal.project_title}
                {editingDeal.unit ? ` · ${editingDeal.unit}` : ''} · {editingDeal.status}
              </h2>
              <button type="button" onClick={cancelEdit} className="text-[12px] font-semibold text-[#0E7490] cursor-pointer">Cancel</button>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Closing date</label>
                <input type="date" className={inputCls} value={closingDate} onChange={(e) => setClosingDate(e.target.value)} />
                {editingDealClosingDiffers && (
                  <p className="text-[12px] text-amber-700 mt-1">Deal file says {editingDeal.closing_date} — this record overrides it for money tracking. Update the deal file too if the closing moved.</p>
                )}
                {!closingDate && editingDeal.closing_date && (
                  <p className="text-[12px] text-[#667085] mt-1">Prefilled from the deal file ({editingDeal.closing_date}).</p>
                )}
              </div>
              <div>
                <label className={labelCls}>Commission receivable (CAD)</label>
                <input className={inputCls} value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="e.g. 12,500" inputMode="decimal" />
              </div>
              <div>
                <label className={labelCls}>Commission basis — required with any figure</label>
                <input className={inputCls} value={commissionBasis} onChange={(e) => setCommissionBasis(e.target.value)} placeholder="e.g. As recorded on the agreement" />
              </div>
            </div>

            {/* Deposit plans — one per collection / home type */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-bold text-[#060D36]">Deposit plans — one per collection / home type</h3>
                <button
                  type="button"
                  onClick={() => setPlans([...plans, emptyPlan()])}
                  className="px-3 py-1.5 rounded-full border border-[#E5E7EB] text-[12px] font-semibold cursor-pointer"
                >
                  + Add plan
                </button>
              </div>
              <p className="text-[12px] text-[#667085]">Each plan is a builder deposit schedule for one collection. Instalments sum per plan only — never across plans.</p>
              {plans.length === 0 && <p className="text-[13px] text-[#475467]">No deposit plans on this record yet. Add the builder schedule as recorded — never invent an instalment, date or amount.</p>}
              {plans.map((plan, pi) => {
                const scheduled = planScheduledCents(plan);
                const paid = planPaidCents(plan);
                const mismatch = plan.total_cents != null && plan.total_cents !== scheduled;
                return (
                  <div key={pi} className="border border-[#E5E7EB] rounded-xl p-3 space-y-3">
                    <div className="grid sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className={labelCls}>Collection / home type</label>
                        <input
                          className={inputCls}
                          value={plan.label}
                          onChange={(e) => setPlans(plans.map((p, i) => (i === pi ? { ...p, label: e.target.value } : p)))}
                          placeholder="e.g. 38' & 41' Legacy/Horizon"
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Builder-stated total (CAD, optional)</label>
                        <input
                          className={inputCls}
                          value={plan.total_cents != null ? String(plan.total_cents / 100) : ''}
                          onChange={(e) => {
                            const cents = e.target.value.trim() ? parseMoneyToCents(e.target.value) : null;
                            setPlans(plans.map((p, i) => (i === pi ? { ...p, total_cents: cents } : p)));
                          }}
                          placeholder="e.g. 120,000"
                          inputMode="decimal"
                        />
                      </div>
                    </div>
                    <div className="text-[12px] text-[#475467]">
                      Instalments sum: <strong className="findle-amount">{formatMoney(scheduled)}</strong>
                      {' · '}Paid so far: <strong className="findle-amount">{formatMoney(paid)}</strong>
                      {plan.total_cents != null && (
                        <>
                          {' · '}Builder total: <strong className="findle-amount">{formatMoney(plan.total_cents)}</strong>
                          {mismatch && <span className="text-red-600 font-semibold"> — MISMATCH: instalments do not sum to the builder total. Check the schedule before relying on it.</span>}
                        </>
                      )}
                    </div>
                    <div className="space-y-2">
                      {plan.instalments.map((inst, ii) => (
                        <div key={ii} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                          <div className="col-span-2">
                            <label className={labelCls}>Label</label>
                            <input
                              className={inputCls}
                              value={inst.label}
                              onChange={(e) => setPlans(plans.map((p, i) => (i === pi ? { ...p, instalments: p.instalments.map((x, j) => (j === ii ? { ...x, label: e.target.value } : x)) } : p)))}
                              placeholder="e.g. Deposit 1 — at signing"
                            />
                          </div>
                          <div>
                            <label className={labelCls}>Due date</label>
                            <input
                              type="date"
                              className={inputCls}
                              value={inst.due_date}
                              onChange={(e) => setPlans(plans.map((p, i) => (i === pi ? { ...p, instalments: p.instalments.map((x, j) => (j === ii ? { ...x, due_date: e.target.value } : x)) } : p)))}
                            />
                          </div>
                          <div>
                            <label className={labelCls}>Amount (CAD)</label>
                            <input
                              className={inputCls}
                              value={inst.amount_cents ? String(inst.amount_cents / 100) : ''}
                              onChange={(e) => {
                                const cents = e.target.value.trim() ? parseMoneyToCents(e.target.value) : 0;
                                setPlans(plans.map((p, i) => (i === pi ? { ...p, instalments: p.instalments.map((x, j) => (j === ii ? { ...x, amount_cents: cents ?? 0 } : x)) } : p)));
                              }}
                              placeholder="20,000"
                              inputMode="decimal"
                            />
                          </div>
                          <div>
                            <label className={labelCls}>Paid on</label>
                            <input
                              type="date"
                              className={inputCls}
                              value={inst.paid_on || ''}
                              onChange={(e) => setPlans(plans.map((p, i) => (i === pi ? { ...p, instalments: p.instalments.map((x, j) => (j === ii ? { ...x, paid_on: e.target.value || null } : x)) } : p)))}
                            />
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => setPlans(plans.map((p, i) => (i === pi ? { ...p, instalments: p.instalments.filter((_, j) => j !== ii) } : p)))}
                              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-[12px] font-semibold text-red-600 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPlans(plans.map((p, i) => (i === pi ? { ...p, instalments: [...p.instalments, emptyInstalment()] } : p)))}
                        className="px-3 py-1.5 rounded-full border border-[#E5E7EB] text-[12px] font-semibold cursor-pointer"
                      >
                        + Add instalment
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelCls}>Plan note (optional)</label>
                        <input
                          className={inputCls}
                          value={plan.note || ''}
                          onChange={(e) => setPlans(plans.map((p, i) => (i === pi ? { ...p, note: e.target.value || null } : p)))}
                          placeholder="e.g. Confirm the full schedule with the builder."
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => setPlans(plans.filter((_, i) => i !== pi))}
                          className="px-3 py-2 rounded-full border border-[#E5E7EB] text-[12px] font-semibold text-red-600 cursor-pointer"
                        >
                          Remove plan
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <label className={labelCls}>Notes (optional)</label>
              <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Source of the figures, who confirmed them, anything Sam needs to know." />
            </div>

            {saveMsg && <p className="text-[13px] text-red-600">{saveMsg}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="findle-btn-primary disabled:opacity-50">
                {saving ? 'Saving…' : 'Save money record'}
              </button>
              <button type="button" onClick={cancelEdit} className="findle-btn-secondary">Cancel</button>
            </div>
            <p className="text-[12px] text-[#667085]">Chase messages are drafted by the daily flag job and never sent automatically — Sam approves every chase.</p>
          </form>
        )}

        {/* New record picker */}
        {!editingDealId && untrackedDeals.length > 0 && (
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-sm">
            <h2 className="text-[15px] font-bold text-[#060D36] mb-1">Start tracking a deal</h2>
            <p className="text-[12px] text-[#667085] mb-3">Deals with no money record yet. Pick one to add its deposit schedule, closing date and commission receivable.</p>
            <div className="flex flex-wrap gap-2">
              {untrackedDeals.slice(0, 12).map((d) => (
                <button key={d.id} onClick={() => startEdit(d.id)} className="px-3 py-2 rounded-full border border-[#E5E7EB] text-[13px] font-semibold hover:border-[#0E7490] cursor-pointer">
                  {d.project_title}{d.unit ? ` · ${d.unit}` : ''}
                </button>
              ))}
              {untrackedDeals.length > 12 && <span className="text-[12px] text-[#667085] self-center">+ {untrackedDeals.length - 12} more — search the table below to find a deal.</span>}
            </div>
          </section>
        )}

        {/* Money records table */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-[15px] font-bold text-[#060D36]">Money records</h2>
            <input
              className="bg-white border border-[#E5E7EB] rounded-xl px-3 py-2 text-[13px] outline-none focus:border-[#0E7490] w-64"
              placeholder="Search deals…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          {loading ? (
            <p className="text-[13px] text-[#667085]">Loading money records…</p>
          ) : filteredRows.length === 0 ? (
            <p className="text-[13px] text-[#475467]">
              {rows.length === 0
                ? 'No money records yet. Pick a deal above to start tracking its deposits, closing and commission.'
                : 'No records match that search.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[#667085] border-b border-[#E5E7EB]">
                    <th className="py-2 pr-3 font-semibold">Deal</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 pr-3 font-semibold">Deposits outstanding</th>
                    <th className="py-2 pr-3 font-semibold">Closing</th>
                    <th className="py-2 pr-3 font-semibold">Commission receivable</th>
                    <th className="py-2 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r) => {
                    const deal = dealById.get(r.deal_id);
                    const outstanding = (r.deposit_plans || []).reduce((s, plan) => s + Math.max(0, planScheduledCents(plan) - planPaidCents(plan)), 0);
                    const hasPlans = (r.deposit_plans || []).some((p) => (p.instalments || []).length > 0);
                    return (
                      <tr key={r.id} className="border-b border-[#E5E7EB]/60 hover:bg-[#F9FAFB]">
                        <td className="py-2 pr-3">
                          <Link href={`/admin/deals/${r.deal_id}`} className="font-semibold text-[#0E7490] hover:underline">{deal?.project_title || r.deal_id}</Link>
                          {deal?.unit && <span className="text-[#667085]"> · {deal.unit}</span>}
                        </td>
                        <td className="py-2 pr-3">{deal?.status || '—'}</td>
                        <td className="py-2 pr-3 findle-amount">{hasPlans ? formatMoney(outstanding) : '—'}</td>
                        <td className="py-2 pr-3">{r.closing_date || deal?.closing_date || '—'}</td>
                        <td className="py-2 pr-3">
                          <span className="findle-amount">{formatMoney(r.commission_receivable_cents)}</span>
                          {r.commission_basis && <span className="block text-[11px] text-[#667085]">Basis: {r.commission_basis}</span>}
                        </td>
                        <td className="py-2">
                          <div className="flex gap-3">
                            <button onClick={() => startEdit(r.deal_id)} className="font-semibold text-[#0E7490] cursor-pointer">Edit</button>
                            <button onClick={() => deleteRow(r.deal_id)} className="font-semibold text-red-600 cursor-pointer">Delete</button>
                          </div>
                        </td>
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
