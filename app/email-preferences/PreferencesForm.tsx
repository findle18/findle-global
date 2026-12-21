'use client';
import React, { useState } from 'react';

const ROWS = [
  { key: 'marketing', label: 'Marketing updates', sub: 'Launches, price moves and project spotlights' },
  { key: 'alerts', label: 'Saved-home alerts', sub: 'Price or incentive changes on homes you saved' },
  { key: 'events', label: 'Events', sub: 'Open houses, launch events and webinars' },
  { key: 'finance', label: 'Finance check-ins', sub: 'Mortgage readiness and renewal reminders' },
] as const;

export default function PreferencesForm({ token }: { token: string }) {
  const [prefs, setPrefs] = useState({ marketing: true, alerts: true, events: false, finance: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch('/api/crm/marketing/preferences', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, prefs }),
      });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? 'Saved. Your preferences are updated.' : (d.error || 'Could not save — try the link in a recent email.'));
    } catch { setMsg('Could not save — check your connection and try again.'); }
    setBusy(false);
  }
  if (!token) return <p className="text-[#5B6B8C]">Use the preferences link in a Findle email to manage your choices.</p>;
  return (
    <div className="space-y-3">
      {ROWS.map((r) => (
        <label key={r.key} className="flex items-start gap-3 rounded-2xl border border-[rgba(6,13,54,0.1)] bg-white px-4 py-3 cursor-pointer">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-[#0e7490]" checked={prefs[r.key]}
            onChange={(e) => setPrefs({ ...prefs, [r.key]: e.target.checked })} />
          <span><span className="block font-semibold text-[#060d36]">{r.label}</span>
            <span className="block text-sm text-[#5B6B8C]">{r.sub}</span></span>
        </label>
      ))}
      <button onClick={save} disabled={busy}
        className="w-full rounded-full bg-[#060d36] px-4 py-3 font-semibold text-white hover:bg-[#0e1a52] disabled:opacity-50">
        {busy ? 'Saving…' : 'Save preferences'}
      </button>
      {msg && <p role="status" className="text-sm text-[#0e7490]">{msg}</p>}
      <p className="text-xs text-[#5B6B8C]">Turning marketing off unsubscribes you from marketing email immediately. Service messages about requests you made may still reach you.</p>
    </div>
  );
}
