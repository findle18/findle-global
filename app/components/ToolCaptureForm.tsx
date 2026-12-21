'use client';
// Phase 3 tool capture (preview). Consent unticked by default, honeypot,
// posts to /api/tool-leads. Sending is gated — the form says so honestly.
import { useState } from 'react';
import { TOOL_CONSENT_TEXT, type ToolDef } from '../../lib/seo-phase3';

const inp = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[15px] text-[#0b1533]';

export default function ToolCaptureForm({ tool }: { tool: ToolDef }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState('sending');
    try {
      const r = await fetch('/api/tool-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool: tool.slug,
          name: f.get('name'), email: f.get('email'), phone: f.get('phone'),
          city: f.get('city'), extra: f.get('extra') || '',
          contactConsent: f.get('contactConsent') === 'on',
          marketingConsent: f.get('marketingConsent') === 'on',
          website: f.get('website') || '',
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'Something went wrong — please try again.'); setState('error'); return; }
      setState('done');
    } catch {
      setError('Something went wrong — please try again.');
      setState('error');
    }
  }
  if (state === 'done') {
    return (
      <div className="rounded-2xl border border-cyan-100 bg-cyan-50 p-4 text-[15px] text-[#0b1533]">
        <strong>You’re on the list.</strong> Your consent is recorded. Email sending for this
        tool is not switched on yet — nothing will be sent until Findle enables it, and you
        can unsubscribe at any time.
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="grid gap-3" aria-label={tool.cta}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium text-[#0b1533]">First name
          <input name="name" required autoComplete="given-name" className={inp} placeholder="Your name" /></label>
        <label className="grid gap-1 text-sm font-medium text-[#0b1533]">Email
          <input name="email" type="email" required autoComplete="email" className={inp} placeholder="you@example.com" /></label>
        <label className="grid gap-1 text-sm font-medium text-[#0b1533]">Phone
          <input name="phone" type="tel" required autoComplete="tel" className={inp} placeholder="905-555-1234" /></label>
        <label className="grid gap-1 text-sm font-medium text-[#0b1533]">City of interest
          <input name="city" required className={inp} placeholder="e.g. Brampton" /></label>
      </div>
      {tool.extraField && (
        <label className="grid gap-1 text-sm font-medium text-[#0b1533]">{tool.extraField.label}
          <input name="extra" className={inp} placeholder={tool.extraField.placeholder} /></label>
      )}
      {/* Honeypot — hidden from people, filled by bots. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true"
        style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }} />
      {/* Phase 2: split boxes — service required, marketing optional, both unticked. */}
      <label className="flex items-start gap-2 text-sm leading-snug text-[#41546a]">
        <input name="contactConsent" type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" />
        <span><span className="font-semibold text-[#0b1533]">Required:</span> I agree Findle Global may contact me about this tool.</span>
      </label>
      <label className="flex items-start gap-2 text-sm leading-snug text-[#41546a]">
        <input name="marketingConsent" type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" />
        <span><span className="font-semibold text-[#0b1533]">Optional:</span> {TOOL_CONSENT_TEXT} (Using this tool does not depend on this.) You may withdraw consent at any time.</span>
      </label>
      {state === 'error' && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <button type="submit" disabled={state === 'sending'}
        className="rounded-full bg-[#060d36] px-5 py-3 text-[15px] font-semibold text-white disabled:opacity-60">
        {state === 'sending' ? 'Saving…' : tool.cta}
      </button>
      <p className="text-xs text-[#41546a]">Free. No spam. Sending is gated until Findle turns it on — your consent is stored with a timestamp.</p>
    </form>
  );
}
