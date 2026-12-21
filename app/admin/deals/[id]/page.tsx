'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase, isAdmin } from '../../../../lib/supabase';
import {
  DEAL_STATUSES,
  formatMoney,
  parseMoneyToCents,
  depositTotals,
  isDepositPaid,
  dealObligations,
  torontoToday,
  type Deal,
  type DealDeposit,
  type DealDocument,
} from '../../../../lib/deals';

// Phase 0 — the Deal File. One purchase, end to end: project + unit, price
// as recorded on the agreement, deposit schedule (due / amount / paid so
// far), key dates with reminder states, documents in the private
// deal-documents bucket, notes. The CRM stores and tracks agreements —
// drafting stays in WebForms / brokerage, by design.

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const panelCls = 'bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4';

type LeadLite = { id: string; full_name: string | null; email: string | null; phone: string | null };

function dollars(cents: number | null): string {
  if (cents == null) return '';
  return (cents / 100).toLocaleString('en-CA', { maximumFractionDigits: 2 });
}

export default function AdminDealFilePage() {
  const router = useRouter();
  const params = useParams();
  const dealId = String(params?.id || '');

  const [deal, setDeal] = useState<Deal | null>(null);
  const [deposits, setDeposits] = useState<DealDeposit[]>([]);
  const [documents, setDocuments] = useState<DealDocument[]>([]);
  const [lead, setLead] = useState<LeadLite | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // Deal editor state (dollars as typed strings; converted to cents on save)
  const [f, setF] = useState({
    project_title: '', unit: '', status: 'Offer submitted',
    purchase_price: '', deposit_total: '', price_basis: 'As recorded on the agreement',
    offer_date: '', irrevocable_at: '', condition_deadline: '', firm_date: '', closing_date: '',
    notes: '',
  });

  // New deposit row
  const [depLabel, setDepLabel] = useState('');
  const [depDue, setDepDue] = useState('');
  const [depAmount, setDepAmount] = useState('');
  const [depMsg, setDepMsg] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [docMsg, setDocMsg] = useState<string | null>(null);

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
        setLoadError(err?.message || 'Could not load this deal.');
      } finally {
        setLoading(false);
      }
    }
    guardAndLoad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, dealId]);

  async function loadAll() {
    const { data: d, error } = await supabase.from('deals').select('*').eq('id', dealId).single();
    if (error) throw error;
    const dealRow = d as Deal;
    setDeal(dealRow);
    setF({
      project_title: dealRow.project_title,
      unit: dealRow.unit || '',
      status: dealRow.status,
      purchase_price: dollars(dealRow.purchase_price_cents),
      deposit_total: dollars(dealRow.deposit_total_cents),
      price_basis: dealRow.price_basis || 'As recorded on the agreement',
      offer_date: dealRow.offer_date || '',
      irrevocable_at: dealRow.irrevocable_at ? dealRow.irrevocable_at.slice(0, 16) : '',
      condition_deadline: dealRow.condition_deadline || '',
      firm_date: dealRow.firm_date || '',
      closing_date: dealRow.closing_date || '',
      notes: dealRow.notes || '',
    });
    const [dep, doc] = await Promise.all([
      supabase.from('deal_deposits').select('*').eq('deal_id', dealId).order('due_date', { ascending: true }),
      supabase.from('deal_documents').select('*').eq('deal_id', dealId).order('uploaded_at', { ascending: false }),
    ]);
    if (dep.error) throw dep.error;
    if (doc.error) throw doc.error;
    setDeposits((dep.data || []) as DealDeposit[]);
    setDocuments((doc.data || []) as DealDocument[]);
    if (dealRow.lead_id) {
      const { data: l } = await supabase
        .from('leads')
        .select('id, full_name, email, phone')
        .eq('id', dealRow.lead_id)
        .single();
      if (l) setLead(l as LeadLite);
    }
  }

  async function logActivity(action: string, detail: string) {
    if (!deal?.lead_id) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from('lead_activity').insert({
        lead_id: deal.lead_id,
        actor: user?.email || 'admin',
        action,
        detail,
      });
    } catch {
      // Audit-only: never fail the save.
    }
  }

  async function saveDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!deal) return;
    setSaving(true);
    setSaveMsg(null);
    const patch = {
      project_title: f.project_title.trim(),
      unit: f.unit.trim() || null,
      status: f.status,
      purchase_price_cents: f.purchase_price ? parseMoneyToCents(f.purchase_price) : null,
      deposit_total_cents: f.deposit_total ? parseMoneyToCents(f.deposit_total) : null,
      price_basis: f.price_basis.trim() || 'As recorded on the agreement',
      offer_date: f.offer_date || null,
      irrevocable_at: f.irrevocable_at ? new Date(f.irrevocable_at).toISOString() : null,
      condition_deadline: f.condition_deadline || null,
      firm_date: f.firm_date || null,
      closing_date: f.closing_date || null,
      notes: f.notes.trim() || null,
    };
    const { error } = await supabase.from('deals').update(patch).eq('id', deal.id);
    setSaving(false);
    if (error) {
      setSaveMsg(error.message);
      return;
    }
    setSaveMsg('Saved.');
    await logActivity('deal_updated', `${deal.project_title} — status ${patch.status}`);
    await loadAll();
  }

  async function addDeposit(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseMoneyToCents(depAmount);
    if (!depLabel.trim() || !depDue || amount == null) {
      setDepMsg('Label, due date and amount are all needed.');
      return;
    }
    setDepMsg(null);
    const { error } = await supabase.from('deal_deposits').insert({
      deal_id: dealId,
      label: depLabel.trim(),
      due_date: depDue,
      amount_cents: amount,
      sort: deposits.length,
    });
    if (error) {
      setDepMsg(error.message);
      return;
    }
    setDepLabel('');
    setDepDue('');
    setDepAmount('');
    await logActivity('deposit_added', `${depLabel.trim()} — ${formatMoney(amount)} due ${depDue}`);
    await loadAll();
  }

  async function togglePaid(dep: DealDeposit) {
    const patch = isDepositPaid(dep)
      ? { paid_on: null, paid_amount_cents: null }
      : { paid_on: torontoToday(), paid_amount_cents: dep.amount_cents };
    const { error } = await supabase.from('deal_deposits').update(patch).eq('id', dep.id);
    if (!error) {
      await logActivity(
        isDepositPaid(dep) ? 'deposit_unpaid' : 'deposit_paid',
        `${dep.label} — ${formatMoney(dep.amount_cents)}`,
      );
      await loadAll();
    }
  }

  async function deleteDeposit(dep: DealDeposit) {
    if (!window.confirm(`Remove "${dep.label}" from the schedule?`)) return;
    const { error } = await supabase.from('deal_deposits').delete().eq('id', dep.id);
    if (!error) await loadAll();
  }

  async function uploadDoc(file: File) {
    setUploading(true);
    setDocMsg(null);
    const safe = file.name.replace(/[^\w.\-]+/g, '_');
    const path = `${dealId}/${Date.now()}-${safe}`;
    const { error: upErr } = await supabase.storage
      .from('deal-documents')
      .upload(path, file, { contentType: file.type || undefined });
    if (upErr) {
      setUploading(false);
      setDocMsg(upErr.message);
      return;
    }
    const { error } = await supabase.from('deal_documents').insert({
      deal_id: dealId,
      name: file.name,
      storage_path: path,
      mime_type: file.type || null,
      size_bytes: file.size,
    });
    setUploading(false);
    if (error) {
      setDocMsg(error.message);
      return;
    }
    await logActivity('document_added', file.name);
    await loadAll();
  }

  async function downloadDoc(doc: DealDocument) {
    const { data, error } = await supabase.storage
      .from('deal-documents')
      .createSignedUrl(doc.storage_path, 120);
    if (error || !data?.signedUrl) {
      setDocMsg(error?.message || 'Could not create a download link.');
      return;
    }
    window.open(data.signedUrl, '_blank');
  }

  async function deleteDoc(doc: DealDocument) {
    if (!window.confirm(`Delete "${doc.name}"? This removes the stored file.`)) return;
    await supabase.storage.from('deal-documents').remove([doc.storage_path]);
    const { error } = await supabase.from('deal_documents').delete().eq('id', doc.id);
    if (!error) await loadAll();
  }

  async function deleteDeal() {
    if (!deal) return;
    if (!window.confirm('Delete this deal file? Its deposit schedule and document records go with it.')) return;
    const { error } = await supabase.from('deals').delete().eq('id', deal.id);
    if (!error) router.push('/admin/deals');
  }

  const totals = useMemo(
    () => (deal ? depositTotals(deposits, deal.deposit_total_cents) : null),
    [deposits, deal],
  );
  const obligations = useMemo(
    () => (deal ? dealObligations(deal, deposits, torontoToday()) : []),
    [deal, deposits],
  );

  if (loading) {
    return <div className="min-h-screen bg-[#060D36] text-white p-8">Loading deal file…</div>;
  }
  if (loadError || !deal) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white p-8">
        <p className="text-red-400 text-[14px]">{loadError || 'Deal not found.'}</p>
        <a href="/admin/deals" className="underline text-[#42E5F7] text-[13px]">Back to Deals HQ</a>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <header className="bg-[#151C67] text-white px-4 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">Findle · Admin · Deal file</p>
            <h1 className="text-2xl font-bold">{deal.project_title}{deal.unit ? ` · ${deal.unit}` : ''}</h1>
            <p className="text-[13px] text-white/70 mt-0.5">
              {lead ? (
                <>Client: <a href="/crm" className="underline">{lead.full_name || lead.email || 'Unnamed lead'}</a>{lead.phone ? ` · ${lead.phone}` : ''}</>
              ) : 'No client linked'}
              {' · '}Status: {deal.status}
            </p>
          </div>
          <div className="flex gap-2">
            <a href="/admin/deals" className="px-3 py-2 rounded-full bg-[#0E144E]/10 hover:bg-[#0E144E]/20 text-[13px] font-semibold">Deals HQ</a>
            <a href="/admin/tasks" className="px-3 py-2 rounded-full bg-[#0E144E]/10 hover:bg-[#0E144E]/20 text-[13px] font-semibold">Tasks</a>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {obligations.length > 0 && (
          <section className="bg-[#141B52] border border-[#42E5F7] rounded-2xl p-4">
            <h2 className="text-[14px] font-bold mb-2">Coming up on this deal</h2>
            <ul className="space-y-1">
              {obligations.map((o, i) => (
                <li key={i} className="text-[13px] flex flex-wrap gap-2 items-center">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${o.overdue ? 'bg-red-500/20 text-red-300 border border-red-400' : 'bg-[#42E5F7]/15 text-[#42E5F7] border border-[#42E5F7]/50'}`}>
                    {o.overdue ? `${Math.abs(o.daysUntil)}d overdue` : o.daysUntil === 0 ? 'Today' : `In ${o.daysUntil}d`}
                  </span>
                  <span className="capitalize font-semibold">{o.kind}</span>
                  <span className="text-[#D9D9D9]">{o.label} · {o.date}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid lg:grid-cols-2 gap-5 items-start">
          {/* Details + key dates */}
          <form onSubmit={saveDeal} className={`${panelCls} space-y-3`}>
            <h2 className="text-[15px] font-bold">Deal details &amp; key dates</h2>
            <div>
              <label className={labelCls}>Project</label>
              <input className={inputCls} value={f.project_title} onChange={(e) => setF({ ...f, project_title: e.target.value })} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Unit / lot</label>
                <input className={inputCls} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Status</label>
                <select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                  {DEAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Purchase price</label>
                <input className={inputCls} value={f.purchase_price} onChange={(e) => setF({ ...f, purchase_price: e.target.value })} placeholder="619,990" inputMode="decimal" />
              </div>
              <div>
                <label className={labelCls}>Price basis</label>
                <input className={inputCls} value={f.price_basis} onChange={(e) => setF({ ...f, price_basis: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Offer date</label>
                <input type="date" className={inputCls} value={f.offer_date} onChange={(e) => setF({ ...f, offer_date: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Irrevocable deadline</label>
                <input type="datetime-local" className={inputCls} value={f.irrevocable_at} onChange={(e) => setF({ ...f, irrevocable_at: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Condition deadline</label>
                <input type="date" className={inputCls} value={f.condition_deadline} onChange={(e) => setF({ ...f, condition_deadline: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Firm date</label>
                <input type="date" className={inputCls} value={f.firm_date} onChange={(e) => setF({ ...f, firm_date: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Closing date</label>
                <input type="date" className={inputCls} value={f.closing_date} onChange={(e) => setF({ ...f, closing_date: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Expected deposit total (from the agreement)</label>
                <input className={inputCls} value={f.deposit_total} onChange={(e) => setF({ ...f, deposit_total: e.target.value })} placeholder="125,000" inputMode="decimal" />
              </div>
            </div>
            <div>
              <label className={labelCls}>Notes</label>
              <textarea className={inputCls} rows={4} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            </div>
            {saveMsg && <p className={`text-[13px] ${saveMsg === 'Saved.' ? 'text-[#42E5F7]' : 'text-red-400'}`}>{saveMsg}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer disabled:opacity-50">
                {saving ? 'Saving…' : 'Save deal'}
              </button>
              <button type="button" onClick={deleteDeal} className="px-4 py-2 rounded-full border border-red-400/60 text-red-300 text-[13px] font-semibold cursor-pointer">Delete deal file</button>
            </div>
            <p className="text-[12px] text-[#9A9CA8]">The CRM tracks the agreement and its dates. It does not draft agreements — that stays in WebForms and with the brokerage / lawyer.</p>
          </form>

          <div className="space-y-5">
            {/* Deposit schedule */}
            <section className={panelCls}>
              <h2 className="text-[15px] font-bold mb-1">Deposit schedule</h2>
              {totals && (
                <p className="text-[13px] text-[#D9D9D9] mb-3">
                  Scheduled {formatMoney(totals.scheduledCents)} · Paid {formatMoney(totals.paidCents)} ·{' '}
                  <span className="font-semibold text-white">Outstanding {formatMoney(totals.outstandingCents)}</span>
                  {deal.deposit_total_cents != null && (
                    <> · Agreement total {formatMoney(deal.deposit_total_cents)}</>
                  )}
                </p>
              )}
              {totals?.sumMismatch && (
                <p className="text-[13px] text-amber-300 bg-amber-400/10 border border-amber-300/40 rounded-xl px-3 py-2 mb-3">
                  Heads up: the instalments add up to {formatMoney(totals.scheduledCents)}, but the agreement total on file is{' '}
                  {formatMoney(deal.deposit_total_cents)}. Check the schedule against the agreement before relying on it.
                </p>
              )}
              {deposits.length === 0 ? (
                <p className="text-[13px] text-[#9A9CA8] mb-3">No instalments yet — add the schedule from the agreement below.</p>
              ) : (
                <table className="w-full text-[13px] mb-3">
                  <thead>
                    <tr className="text-left text-[#9A9CA8] border-b border-[#263C6D]">
                      <th className="py-1.5 pr-2 font-semibold">Instalment</th>
                      <th className="py-1.5 pr-2 font-semibold">Due</th>
                      <th className="py-1.5 pr-2 font-semibold">Amount</th>
                      <th className="py-1.5 pr-2 font-semibold">Paid</th>
                      <th className="py-1.5 font-semibold"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {deposits.map((dep) => (
                      <tr key={dep.id} className="border-b border-[#263C6D]/50">
                        <td className="py-1.5 pr-2">{dep.label}</td>
                        <td className="py-1.5 pr-2">{dep.due_date}</td>
                        <td className="py-1.5 pr-2">{formatMoney(dep.amount_cents)}</td>
                        <td className="py-1.5 pr-2">
                          <button onClick={() => togglePaid(dep)} className={`px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer ${isDepositPaid(dep) ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'border-[#263C6D] text-[#D9D9D9]'}`}>
                            {isDepositPaid(dep) ? `Paid ${dep.paid_on || ''}` : 'Mark paid'}
                          </button>
                        </td>
                        <td className="py-1.5">
                          <button onClick={() => deleteDeposit(dep)} className="text-red-300 text-[12px] cursor-pointer">Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <form onSubmit={addDeposit} className="grid grid-cols-3 gap-2">
                <input className={inputCls} placeholder="Label — Deposit 1" value={depLabel} onChange={(e) => setDepLabel(e.target.value)} />
                <input type="date" className={inputCls} value={depDue} onChange={(e) => setDepDue(e.target.value)} />
                <input className={inputCls} placeholder="Amount — 25,000" value={depAmount} onChange={(e) => setDepAmount(e.target.value)} inputMode="decimal" />
                <div className="col-span-3 flex items-center gap-3">
                  <button type="submit" className="px-3 py-2 rounded-full bg-[#151C67] border border-[#466BA4] text-[13px] font-semibold cursor-pointer">Add instalment</button>
                  {depMsg && <span className="text-[12px] text-red-400">{depMsg}</span>}
                </div>
              </form>
            </section>

            {/* Documents */}
            <section className={panelCls}>
              <h2 className="text-[15px] font-bold mb-1">Documents</h2>
              <p className="text-[12px] text-[#9A9CA8] mb-3">Stored privately (admin-only). Agreements, deposit receipts, amendments — the paper trail for this deal.</p>
              {documents.length === 0 ? (
                <p className="text-[13px] text-[#9A9CA8] mb-3">No documents stored yet.</p>
              ) : (
                <ul className="divide-y divide-[#263C6D] mb-3">
                  {documents.map((doc) => (
                    <li key={doc.id} className="py-2 flex items-center gap-3 text-[13px]">
                      <button onClick={() => downloadDoc(doc)} className="font-semibold text-[#42E5F7] hover:underline cursor-pointer text-left">{doc.name}</button>
                      <span className="text-[#9A9CA8]">{doc.size_bytes ? `${Math.max(1, Math.round(doc.size_bytes / 1024))} KB` : ''}</span>
                      <span className="text-[#9A9CA8]">{doc.uploaded_at.slice(0, 10)}</span>
                      <span className="flex-1" />
                      <button onClick={() => deleteDoc(doc)} className="text-red-300 text-[12px] cursor-pointer">Delete</button>
                    </li>
                  ))}
                </ul>
              )}
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadDoc(file);
                  e.target.value = '';
                }}
              />
              <button onClick={() => fileRef.current?.click()} disabled={uploading} className="px-3 py-2 rounded-full bg-[#151C67] border border-[#466BA4] text-[13px] font-semibold cursor-pointer disabled:opacity-50">
                {uploading ? 'Uploading…' : 'Upload document'}
              </button>
              {docMsg && <p className="text-[12px] text-red-400 mt-2">{docMsg}</p>}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
