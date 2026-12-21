// Findle Experts — /agents/workspace/preferences, CRM item 1 (2026-11-26).
// The agent edits ONLY their own routing prefs: territories, price
// band, monthly capacity, and whether routing is on. Ownership is
// enforced server-side in /api/agents/routing-prefs (profile resolved
// from the caller's JWT, plus RLS). Prices are entered in dollars and
// sent as integer cents. Empty territories = all territories; empty
// price fields = no band limit; empty capacity = unlimited.
// No broker-compensation wording in this layer.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { loadAgentGate, agentAccessToken, type AgentGate } from '../gate';

type Prefs = {
  territories: string[];
  price_min_cents: number | null;
  price_max_cents: number | null;
  monthly_capacity: number | null;
  is_active: boolean;
};

function dollars(cents: number | null): string {
  return cents === null ? '' : String(Math.round(cents / 100));
}

function toCents(dollarsText: string): number | null {
  const trimmed = dollarsText.trim();
  if (!trimmed) return null;
  const value = Number(trimmed.replace(/,/g, ''));
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

const inputCls =
  'mt-1 w-full rounded-xl border border-[#263C6D] bg-[#060D36] px-3 py-2 text-[15px] text-white placeholder:text-white/40';

export default function AgentRoutingPrefsPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [territoriesText, setTerritoriesText] = useState('');
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [capacityText, setCapacityText] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    async function load() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace/preferences');
        return;
      }
      if (g.kind !== 'ok') return;
      const token = await agentAccessToken();
      if (!token) throw new Error('Not signed in.');
      const res = await fetch('/api/agents/routing-prefs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as Prefs & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not load your routing preferences.');
      setPrefs(json);
      setTerritoriesText((json.territories || []).join(', '));
      setMinText(dollars(json.price_min_cents));
      setMaxText(dollars(json.price_max_cents));
      setCapacityText(json.monthly_capacity === null ? '' : String(json.monthly_capacity));
      setIsActive(json.is_active);
    }
    load()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load preferences.'))
      .finally(() => setLoading(false));
  }, [router]);

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Routing preferences</h1>
        <p className="mt-2 text-white/70">Loading…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Routing preferences</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation. Routing preferences open once your profile is active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">
            Request an agent profile →
          </Link>
        </p>
      </div>
    );
  }

  async function save() {
    setError('');
    setNotice('');
    const priceMinCents = toCents(minText);
    const priceMaxCents = toCents(maxText);
    if (minText.trim() && priceMinCents === null) {
      setError('Minimum price must be a number of dollars, or empty for no limit.');
      return;
    }
    if (maxText.trim() && priceMaxCents === null) {
      setError('Maximum price must be a number of dollars, or empty for no limit.');
      return;
    }
    const capacity = capacityText.trim() ? Number(capacityText.trim()) : null;
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 0)) {
      setError('Monthly capacity must be a whole number, or empty for unlimited.');
      return;
    }
    setSaving(true);
    try {
      const token = await agentAccessToken();
      if (!token) throw new Error('Not signed in.');
      const res = await fetch('/api/agents/routing-prefs', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          territories: territoriesText.split(',').map((t) => t.trim()).filter(Boolean),
          priceMinCents,
          priceMaxCents,
          monthlyCapacity: capacity,
          isActive,
        }),
      });
      const json = (await res.json()) as Prefs & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save preferences.');
      setPrefs(json);
      setNotice('Saved. New leads will be routed using these preferences.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Routing preferences</h1>
      <p className="mt-2 text-[15px] text-white/70">
        Where do you want new leads from? Leave a field empty for no limit — empty territories means all
        territories, empty prices mean any price, empty capacity means unlimited.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice ? (
        <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p>
      ) : null}
      {!prefs ? null : (
        <section className="mt-6 space-y-5 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <div>
            <label htmlFor="territories" className="text-[15px] font-semibold">
              Territories
            </label>
            <input
              id="territories"
              className={inputCls}
              value={territoriesText}
              onChange={(e) => setTerritoriesText(e.target.value)}
              placeholder="Brampton, Mississauga — empty means everywhere"
              autoComplete="off"
            />
            <p className="mt-1 text-[13px] text-white/60">Cities or regions, separated by commas.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="price-min" className="text-[15px] font-semibold">
                Min price ($)
              </label>
              <input
                id="price-min"
                className={inputCls}
                value={minText}
                onChange={(e) => setMinText(e.target.value)}
                placeholder="No minimum"
                inputMode="numeric"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="price-max" className="text-[15px] font-semibold">
                Max price ($)
              </label>
              <input
                id="price-max"
                className={inputCls}
                value={maxText}
                onChange={(e) => setMaxText(e.target.value)}
                placeholder="No maximum"
                inputMode="numeric"
                autoComplete="off"
              />
            </div>
          </div>
          <div>
            <label htmlFor="capacity" className="text-[15px] font-semibold">
              Leads per month
            </label>
            <input
              id="capacity"
              className={inputCls}
              value={capacityText}
              onChange={(e) => setCapacityText(e.target.value)}
              placeholder="Unlimited"
              inputMode="numeric"
              autoComplete="off"
            />
            <p className="mt-1 text-[13px] text-white/60">
              Once you reach this many assigned leads in a month, new leads go to the next agent.
            </p>
          </div>
          <label className="flex items-center gap-3 text-[15px] font-semibold">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-5 w-5 accent-[#42E5F7]"
            />
            Send me new leads
          </label>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="w-full rounded-xl bg-[#42E5F7] px-4 py-3 text-[15px] font-bold text-[#060D36] disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </section>
      )}
    </div>
  );
}
