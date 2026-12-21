'use client';
// Five Oaks priority list — Findle form (Phase 2, Dec 20, 2026).
// Replaces the external Formspree form: separate unticked service
// (required) + marketing (optional) consent boxes, recorded in the
// Findle DB via /api/five-oaks-register. Wording reuses the VIP
// modal pattern ("may contact me about this project").
import { useState } from 'react';
import { MARKETING_CONSENT_TEXT } from '../../lib/consent-capture';

export default function FiveOaksRegisterForm() {
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  if (state === 'done') {
    return (
      <p className="border border-[#42E5F7]/40 bg-[#0E144E]/60 px-4 py-4 font-sans text-sm leading-6 text-[#FFFFFF]" role="status">
        You&apos;re on the Five Oaks priority list. We&apos;ll contact you when Caivan releases verified details.
      </p>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('saving');
    setMsg('');
    try {
      const res = await fetch('/api/five-oaks-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, website, contactConsent, marketingConsent }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not save — please try again.');
      setState('done');
    } catch (err: any) {
      setState('error');
      setMsg(err.message);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3" aria-label="Five Oaks priority list">
      <label className="sr-only" htmlFor="five-oaks-email">Email address</label>
      <input
        id="five-oaks-email"
        name="email"
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="YOUR@EMAIL.COM"
        className="w-full border border-[#263C6D] bg-[#060D36]/70 px-4 py-4 font-sans text-xs uppercase tracking-widest text-[#FFFFFF] outline-none placeholder:text-[#9A9CA8] focus:border-cyan-400"
      />
      <input
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />
      <label className="flex items-start gap-2 font-sans text-xs leading-5 text-[#D9D9D9]">
        <input
          type="checkbox"
          checked={contactConsent}
          onChange={(e) => setContactConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#42E5F7]"
        />
        <span>
          <span className="font-semibold text-[#FFFFFF]">Required:</span> I agree Sam Sharma Realty
          (Century 21 Property Zone Realty Inc.) may contact me about this project.
        </span>
      </label>
      <label className="flex items-start gap-2 font-sans text-xs leading-5 text-[#D9D9D9]">
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={(e) => setMarketingConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#42E5F7]"
        />
        <span>
          <span className="font-semibold text-[#FFFFFF]">Optional:</span> {MARKETING_CONSENT_TEXT}{' '}
          (Joining the priority list does not depend on this.)
        </span>
      </label>
      <button
        type="submit"
        disabled={state === 'saving'}
        className="w-full bg-[#0E144E] px-4 py-4 text-xs font-bold uppercase tracking-[0.18em] text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60"
      >
        {state === 'saving' ? 'Saving…' : 'Join Priority List'}
      </button>
      {state === 'error' && <p className="font-sans text-xs font-semibold text-red-300" role="alert">{msg}</p>}
      <p className="font-sans text-[10px] leading-5 text-[#9A9CA8]">
        Third-party brokerage and marketing page. Information, renderings, incentives and pricing are
        subject to change. Not intended to solicit buyers already under contract with another brokerage.
      </p>
    </form>
  );
}
