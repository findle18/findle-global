'use client';
// Mentoring waitlist form (Dec 25, 2026): name + email + track to the
// CRM (source=mentoring_waitlist). No charge, no card, no enrolment.
import React, { useState } from 'react';
import { MARKETING_CONSENT_TEXT } from '../../../lib/consent-capture';

export default function MentoringWaitlistForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [track, setTrack] = useState('new-agent');
  const [brokerage, setBrokerage] = useState('');
  const [website, setWebsite] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  if (state === 'done')
    return (
      <p
        className="rounded-2xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm font-semibold text-cyan-900"
        role="status"
      >
        You&apos;re on the waitlist. No charge — Sales will email you when the first cohort opens.
      </p>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('saving');
    setMsg('');
    try {
      const res = await fetch('/api/mentoring-waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          track,
          brokerage,
          website,
          contactConsent,
          marketingConsent,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not save — please try again.');
      setState('done');
    } catch (err: any) {
      setState('error');
      setMsg(err.message);
    }
  };

  const inputCls =
    'w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-[#0b1533] outline-none focus:border-cyan-600';

  return (
    <form onSubmit={submit} className="space-y-2.5" aria-label="Join the mentoring waitlist">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
        aria-label="Your name"
        required
        className={inputCls}
      />
      <input
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Work email"
        aria-label="Work email"
        type="email"
        required
        className={inputCls}
      />
      <select
        value={track}
        onChange={(e) => setTrack(e.target.value)}
        aria-label="Pick your track"
        className={inputCls}
      >
        <option value="new-agent">Track: New Agent</option>
        <option value="pre-con-pro">Track: Pre-Con Pro</option>
        <option value="team-leader">Track: Team Leader</option>
      </select>
      <input
        value={brokerage}
        onChange={(e) => setBrokerage(e.target.value)}
        placeholder="Brokerage (optional)"
        aria-label="Brokerage (optional)"
        className={inputCls}
      />
      <input
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />
      <label className="flex items-start gap-2 text-left text-xs leading-snug text-slate-600">
        <input
          type="checkbox"
          checked={contactConsent}
          onChange={(e) => setContactConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <span>
          <span className="font-semibold text-slate-800">Required:</span> I agree Findle Global
          may contact me about this waitlist.
        </span>
      </label>
      <label className="flex items-start gap-2 text-left text-xs leading-snug text-slate-600">
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={(e) => setMarketingConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <span>
          <span className="font-semibold text-slate-800">Optional:</span> {MARKETING_CONSENT_TEXT}{' '}
          (Joining the waitlist does not depend on this.)
        </span>
      </label>
      <button
        type="submit"
        disabled={state === 'saving'}
        className="block w-full rounded-2xl bg-gradient-to-r from-[#e8b400] to-[#ffc107] px-5 py-3.5 text-center font-extrabold text-[#0b1533] disabled:opacity-60"
      >
        {state === 'saving' ? 'Saving…' : 'Join the waitlist — no charge'}
      </button>
      {state === 'error' && (
        <p className="text-sm font-semibold text-red-700" role="alert">
          {msg}
        </p>
      )}
      <p className="text-xs text-slate-500">
        Coming soon. No card, no charge — just a spot in line.
      </p>
    </form>
  );
}
