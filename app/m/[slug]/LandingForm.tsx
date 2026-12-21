'use client';
import React, { useState } from 'react';

const inputCls = 'w-full rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2.5 text-sm outline-none focus:border-[#0e7490] bg-white';

export default function LandingForm({ slug, cta }: { slug: string; cta: string }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', website: '' });
  const [service, setService] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!service) { setError('Please tick the service-consent box so we can contact you about this request.'); return; }
    setState('sending');
    const utm = Object.fromEntries(new URLSearchParams(window.location.search));
    const res = await fetch('/api/crm/marketing', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', ...f, serviceConsent: service, marketingConsent: marketing, pageSlug: slug, source: utm.utm_source || 'landing', utm }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setState('done');
    else { setState('error'); setError(j.error || 'Something went wrong — please try again.'); }
  }

  if (state === 'done') {
    return <div className="mt-6 rounded-[22px] bg-white border border-[rgba(6,13,54,0.08)] p-6 text-center">
      <h2 className="text-xl font-semibold text-[#060d36]">Thank you — you are on the list.</h2>
      <p className="mt-1 text-sm text-[#5B6B8C]">We will be in touch about your request{marketing ? ', and you will receive Findle launches and market updates (unsubscribe anytime)' : ''}.</p>
    </div>;
  }
  return (
    <form onSubmit={submit} className="mt-6 grid gap-3 rounded-[22px] bg-white border border-[rgba(6,13,54,0.08)] p-5">
      <input className={inputCls} placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" />
      <input className={inputCls} placeholder="Email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" />
      <input className={inputCls} placeholder="Phone (optional)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" />
      {/* Honeypot — humans never see or fill this. */}
      <input className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={service} onChange={(e) => setService(e.target.checked)} />
        I agree to be contacted about this request (service consent — required).</label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
        Also send me Findle launches and market updates (marketing — optional, unsubscribe anytime).</label>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <button type="submit" disabled={state === 'sending'} className="rounded-full bg-[#060d36] px-5 py-3 font-semibold text-white disabled:opacity-50">
        {state === 'sending' ? 'Sending…' : cta}
      </button>
    </form>
  );
}
