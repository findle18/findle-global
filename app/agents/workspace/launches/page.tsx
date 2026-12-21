// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /agents/workspace/launches — launch digest + registrations, in-app
// rather than email. Recent launches come from the live inventory
// (c21_portal_listings, the one canonical count/query — never a
// second copy of the data); registrations are the agent's own rows
// in agent_registrations, created only by the agent from a real
// listing they pick. Nothing here is invented for Sam or anyone else.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import { projectUrl } from '../../../../lib/project-url';
import type { AgentRegistration } from '../../../../lib/agent-side';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

type ListingRow = {
  id: string;
  slug: string;
  title: string;
  city: string | null;
  price_text: string | null;
  price_basis: string | null;
  created_at: string;
};

export default function AgentLaunchesPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [launches, setLaunches] = useState<ListingRow[]>([]);
  const [registrations, setRegistrations] = useState<AgentRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState('');

  const [regQuery, setRegQuery] = useState('');
  const [regHits, setRegHits] = useState<ListingRow[]>([]);
  const [regStatus, setRegStatus] = useState<'registered' | 'waitlist'>('registered');
  const [addingReg, setAddingReg] = useState(false);

  const loadRegs = useCallback(async () => {
    const token = await agentAccessToken();
    if (!token) return;
    const res = await fetch('/api/agents/registrations', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const json = (await res.json()) as { registrations: AgentRegistration[] };
      setRegistrations(json.registrations);
    }
  }, []);

  useEffect(() => {
    async function init() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace/launches');
        return;
      }
      if (g.kind !== 'ok') return;
      const { data } = await supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text, price_basis, created_at')
        .order('created_at', { ascending: false })
        .limit(20);
      setLaunches((data || []) as ListingRow[]);
      await loadRegs();
    }
    init()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load launches.'))
      .finally(() => setLoading(false));
  }, [loadRegs, router]);

  async function searchListings(q: string) {
    setRegQuery(q);
    if (q.trim().length < 2) {
      setRegHits([]);
      return;
    }
    const { data } = await supabase
      .from('c21_portal_listings')
      .select('id, slug, title, city, price_text, price_basis, created_at')
      .ilike('title', `%${q.trim()}%`)
      .order('title', { ascending: true })
      .limit(8);
    setRegHits((data || []) as ListingRow[]);
  }

  async function addRegistration(listing: ListingRow) {
    setNotice(null);
    setError('');
    setAddingReg(true);
    try {
      const token = await agentAccessToken();
      if (!token) throw new Error('Not signed in.');
      const res = await fetch('/api/agents/registrations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectSlug: listing.slug, status: regStatus }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not add the registration.');
      setRegQuery('');
      setRegHits([]);
      setNotice(`Registered for ${listing.title}.`);
      await loadRegs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the registration.');
    } finally {
      setAddingReg(false);
    }
  }

  async function removeRegistration(r: AgentRegistration) {
    if (!window.confirm(`Remove your registration for ${r.project_title}?`)) return;
    try {
      const token = await agentAccessToken();
      if (!token) throw new Error('Not signed in.');
      const res = await fetch('/api/agents/registrations', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.id }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not remove the registration.');
      await loadRegs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the registration.');
    }
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Launches & registrations</h1>
        <p className="mt-2 text-white/70">Loading…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Launches & registrations</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">Request an agent profile →</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Launches & registrations</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Recent launches from the live Findle inventory, and the projects you are registered for.
      </p>
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Your registrations ({registrations.length})</h2>
        {registrations.length === 0 ? (
          <p className="mt-2 text-[15px] text-white/85">
            No registrations yet. Search a project below to register for builder updates.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {registrations.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 text-[15px]">
                <span>
                  <Link href={projectUrl({ slug: r.project_slug, id: '' })} className="text-[#42E5F7] underline">
                    {r.project_title}
                  </Link>
                  <span className="block text-[13px] text-white/60">
                    {r.status} · {new Date(r.registered_at).toLocaleDateString('en-CA')}
                  </span>
                </span>
                <button type="button" onClick={() => removeRegistration(r)} className="shrink-0 text-[13px] text-red-300 underline">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <label className={labelCls} htmlFor="reg-search">Register for a project</label>
          <input
            id="reg-search"
            className={inputCls}
            value={regQuery}
            onChange={(e) => searchListings(e.target.value)}
            placeholder="Type a project name…"
          />
          {regHits.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {regHits.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#263C6D] px-3 py-2">
                  <span className="text-[14px]">
                    {h.title}
                    {h.city ? ` · ${h.city}` : ''}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <select
                      className="rounded-lg border border-[#263C6D] bg-[#060D36] px-2 py-1 text-[13px]"
                      value={regStatus}
                      onChange={(e) => setRegStatus(e.target.value as 'registered' | 'waitlist')}
                      aria-label="Registration status"
                    >
                      <option value="registered">Registered</option>
                      <option value="waitlist">Waitlist</option>
                    </select>
                    <button type="button" disabled={addingReg} onClick={() => addRegistration(h)} className={btnCls}>
                      Add
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Recent launches</h2>
        {launches.length === 0 ? (
          <p className="mt-2 text-[15px] text-white/85">No launches on file.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {launches.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 text-[15px]">
                <Link href={projectUrl({ slug: l.slug, id: l.id })} className="text-[#42E5F7] underline">
                  {l.title}
                  {l.city ? ` · ${l.city}` : ''}
                </Link>
                <span className="shrink-0 text-[13px] text-white/60">
                  {l.price_text || 'Pricing TBA'}
                  {l.price_basis ? ` · ${l.price_basis}` : ''} ·{' '}
                  {new Date(l.created_at).toLocaleDateString('en-CA')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
