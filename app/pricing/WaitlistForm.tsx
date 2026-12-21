'use client';
// Join waitlist form (Dec 15, 2026): captures name+email to the CRM
// (source=pricing_waitlist). No charge, no card, no checkout.
import React, { useState } from 'react';
import { MARKETING_CONSENT_TEXT } from '../../lib/consent-capture';

export default function WaitlistForm({ plan }: { plan: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  // Phase 2: separate unticked boxes — service required, marketing optional.
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  if (state === 'done')
    return <p className="mt-6 rounded-2xl bg-cyan-50 border border-cyan-200 px-4 py-3 text-sm font-semibold text-cyan-900" role="status">
      You&apos;re on the waitlist. No charge — we&apos;ll email you when pricing is announced.</p>;
  if (!open)
    return <button onClick={() => setOpen(true)}
      className="mt-6 block w-full rounded-full bg-[#0B1B3A] px-5 py-3 text-center font-bold text-white">Join waitlist</button>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('saving'); setMsg('');
    try {
      const res = await fetch('/api/pricing-waitlist', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, plan, website, contactConsent, marketingConsent }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not save — please try again.');
      setState('done');
    } catch (err: any) { setState('error'); setMsg(err.message); }
  };
  return (
    <form onSubmit={submit} className="mt-6 space-y-2" aria-label="Join waitlist">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" required
        className="w-full rounded-full border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-cyan-600" />
      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Work email" aria-label="Work email" type="email" required
        className="w-full rounded-full border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-cyan-600" />
      <input value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true"
        className="hidden" />
      <label className="flex items-start gap-2 text-left text-xs leading-snug text-slate-600">
        <input type="checkbox" checked={contactConsent} onChange={(e) => setContactConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
        <span><span className="font-semibold text-slate-800">Required:</span> I agree Findle Global may contact me about this waitlist.</span>
      </label>
      <label className="flex items-start gap-2 text-left text-xs leading-snug text-slate-600">
        <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
        <span><span className="font-semibold text-slate-800">Optional:</span> {MARKETING_CONSENT_TEXT} (Joining the waitlist does not depend on this.)</span>
      </label>
      <button type="submit" disabled={state === 'saving'}
        className="block w-full rounded-full bg-[#0B1B3A] px-5 py-3 text-center font-bold text-white disabled:opacity-60">
        {state === 'saving' ? 'Saving…' : 'Join waitlist — no charge'}</button>
      {state === 'error' && <p className="text-sm font-semibold text-red-700" role="alert">{msg}</p>}
      <p className="text-xs text-slate-500">Coming soon. No card, no charge — just a spot in line.</p>
    </form>
  );
}
