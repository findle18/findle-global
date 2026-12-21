'use client';
// Add a lead (CRM v2 gap 1, Dec 17 2026): real create form posting to
// /api/crm/leads — duplicate-checked, service consent required,
// marketing consent separate. Lands on the new lead's page.
import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cardCls, headingStyle, labelCls, labelStyle } from '../../useCrmData';
import { btnCyan, inputCls } from '../../ui';
import { crmApi } from '../../crmApi';

export default function AddLeadPage() {
  const router = useRouter();
  const [f, setF] = useState({
    fullName: '', phone: '', email: '', vertical: 'realty', buyerType: 'Buyer',
    targetProperty: '', areas: '', budget: '', timeframe: '', notes: '',
    serviceConsent: false, marketingConsent: false,
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [dupId, setDupId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null); setDupId(null);
    try {
      const j = await crmApi('/api/crm/leads', { method: 'POST', body: JSON.stringify(f) });
      router.push(j.href || `/crm/leads/${j.contactId}`);
    } catch (err: any) {
      setMsg(err.message || 'Could not add the lead.');
      setDupId(err.json?.duplicateContactId || null);
      setBusy(false);
    }
  }
  const field = (label: string, node: React.ReactNode) => (
    <label className="block">
      <span className="mb-1 block text-[12px] font-bold uppercase tracking-[0.12em] text-[#5e6880]">{label}</span>
      {node}
    </label>
  );
  const inp = inputCls + ' w-full max-w-full';

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <p className={labelCls} style={labelStyle}>Leads</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Add a lead</h1>
        <p className="mt-1 text-sm text-[#5e6880]">Name plus a phone or email. Duplicates are checked before anything is created.</p>
      </div>
      <form onSubmit={submit} className={cardCls + ' grid gap-4 sm:grid-cols-2'}>
        {field('Full name *', <input required value={f.fullName} onChange={(e) => set('fullName', e.target.value)} className={inp} placeholder="Full name" />)}
        {field('Phone', <input value={f.phone} onChange={(e) => set('phone', e.target.value)} className={inp} placeholder="905-555-0142" inputMode="tel" />)}
        {field('Email', <input value={f.email} onChange={(e) => set('email', e.target.value)} className={inp} placeholder="name@example.com" inputMode="email" />)}
        {field('Vertical', (
          <select value={f.vertical} onChange={(e) => set('vertical', e.target.value)} className={inp} aria-label="Vertical">
            <option value="realty">Realty</option>
            <option value="finance">Finance</option>
            <option value="both">Both</option>
          </select>))}
        {field('Buyer type', (
          <select value={f.buyerType} onChange={(e) => set('buyerType', e.target.value)} className={inp} aria-label="Buyer type">
            {['Buyer', 'First-time buyer', 'Investor', 'Seller', 'Other'].map((t) => <option key={t}>{t}</option>)}
          </select>))}
        {field('Project / property', <input value={f.targetProperty} onChange={(e) => set('targetProperty', e.target.value)} className={inp} placeholder="Project or address" />)}
        {field('Areas (comma separated)', <input value={f.areas} onChange={(e) => set('areas', e.target.value)} className={inp} placeholder="Brampton, Caledon" />)}
        {field('Budget', <input value={f.budget} onChange={(e) => set('budget', e.target.value)} className={inp} placeholder="$800K" />)}
        {field('Timeframe', <input value={f.timeframe} onChange={(e) => set('timeframe', e.target.value)} className={inp} placeholder="0-3 months" />)}
        <div className="sm:col-span-2">
          {field('Notes', <textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} rows={3}
            className="w-full rounded-3xl border border-[#e4e7ee] bg-white px-4 py-3 text-sm outline-none focus:border-[#34cee8]" placeholder="How you met, what they want…" />)}
        </div>
        <label className="flex items-start gap-3 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.serviceConsent} onChange={(e) => set('serviceConsent', e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#12a9c8]" />
          <span><strong>Service-contact consent (required).</strong> This person agreed to be contacted about their search. No consent, no lead.</span>
        </label>
        <label className="flex items-start gap-3 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.marketingConsent} onChange={(e) => set('marketingConsent', e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#12a9c8]" />
          <span><strong>Marketing consent (optional, separate).</strong> They also agreed to marketing messages. Never implied by service consent.</span>
        </label>
        {msg && (
          <p className="text-sm text-red-700 sm:col-span-2" role="alert">{msg}
            {dupId && <> <Link href={`/crm/leads/${dupId}`} className="font-bold underline">Open existing lead →</Link></>}
          </p>
        )}
        <div className="flex gap-2 sm:col-span-2">
          <button type="submit" disabled={busy} className={btnCyan + ' disabled:opacity-50'}>{busy ? 'Adding…' : 'Add lead'}</button>
          <Link href="/crm/leads" className="inline-flex h-11 items-center rounded-full border border-[#e4e7ee] bg-white px-5 text-sm font-semibold">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
