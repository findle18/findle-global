// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /admin/agents — admin activation of pending agent signups.
// Admin-only (proxy.ts gates /admin/* on a session cookie; this page
// also checks app_metadata.role === 'admin' like the other admin
// pages). Approve activates the profile (visible on /agents, able to
// publish and work the CRM); Reject deletes the pending request.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

type PendingProfile = {
  id: string;
  user_id: string | null;
  handle: string;
  display_name: string;
  brokerage: string | null;
  phone: string | null;
  tagline: string | null;
  bio: string | null;
  status: string;
  created_at: string;
};

const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2 text-[14px] font-bold text-[#060D36]';

export default function AdminAgentsPage() {
  const router = useRouter();
  const [pending, setPending] = useState<PendingProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    const res = await fetch('/api/admin/agents', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as { error?: string; pending?: PendingProfile[] };
    if (!res.ok) throw new Error(json.error || 'Could not load pending agents.');
    setPending(json.pending || []);
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || !isAdmin(user)) {
          router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load pending agents.');
      } finally {
        setLoading(false);
      }
    }
    init().catch(() => undefined);
  }, [load, router]);

  async function act(profile: PendingProfile, action: 'approve' | 'reject') {
    setNotice(null);
    setError('');
    setBusyId(profile.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Not signed in.');
      const res = await fetch('/api/admin/agents', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId: profile.id, action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Request failed.');
      setNotice(
        action === 'approve'
          ? `@${profile.handle} is now active and listed on /agents.`
          : `The request from @${profile.handle} was rejected and removed.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 text-white">
        <h1 className="text-[26px] font-bold">Agent signups</h1>
        <p className="mt-2 text-white/70">Loading…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">Agent signups</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Pending agent profiles. Approve to list the agent on Findle and open their workspace;
        reject to remove the request. Nothing is published before approval.
      </p>
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {pending.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
          No pending agent signups.
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {pending.map((p) => (
            <li key={p.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <p className="text-[16px] font-semibold">
                {p.display_name} <span className="text-white/60">(@{p.handle})</span>
              </p>
              <p className="mt-1 text-[13px] text-white/60">
                {p.brokerage || 'No brokerage listed'}
                {p.phone ? ` · ${p.phone}` : ''} · Requested{' '}
                {new Date(p.created_at).toLocaleDateString('en-CA')}
              </p>
              {p.tagline ? <p className="mt-1 text-[14px] text-white/85">{p.tagline}</p> : null}
              {p.bio ? <p className="mt-1 text-[14px] text-white/70">{p.bio}</p> : null}
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busyId === p.id} onClick={() => act(p, 'approve')} className={btnCls}>
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() => act(p, 'reject')}
                  className="rounded-xl border border-red-400 px-4 py-2 text-[14px] font-bold text-red-300"
                >
                  Reject
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
