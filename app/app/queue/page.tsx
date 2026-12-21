// Findle app shell v1 (2026-11-26) — /app/queue page.
// Fetches the Start-here list from /api/agent/queue (agent-authenticated)
// and renders it with the same cards as the web workspace.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import type { QueuePayload } from '../../../lib/app-shell';
import QueueCard from './QueueCard';

export default function AppQueuePage() {
  const router = useRouter();
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; payload: QueuePayload }
    | { kind: 'no-access'; message: string }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      router.replace('/agents/login');
      return;
    }
    try {
      const res = await fetch('/api/agent/queue', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.status === 401) {
        router.replace('/agents/login');
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setState({
          kind: res.status === 403 ? 'no-access' : 'error',
          message: (d as { error?: string }).error || 'Could not load your call list.',
        });
        return;
      }
      setState({ kind: 'ready', payload: (await res.json()) as QueuePayload });
    } catch (err: any) {
      setState({ kind: 'error', message: err?.message || 'Could not load your call list.' });
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#42E5F7]">
            Findle · App
          </p>
          <h1 className="mt-1 text-2xl font-bold">Today&apos;s call list</h1>
          <p className="mt-1 text-[13px] text-[#9A9CA8]">
            Start here — worst first. Same list as the web workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="shrink-0 cursor-pointer rounded-full border border-[#263C6D] px-3 py-2 text-[13px] font-semibold text-[#D9D9D9] hover:border-[#42E5F7] disabled:opacity-50"
        >
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {state.kind === 'loading' && (
        <p className="py-10 text-center text-[14px] text-[#9A9CA8]">Loading your call list…</p>
      )}

      {state.kind === 'no-access' && (
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[14px] text-[#D9D9D9]">
          <p className="font-bold text-[#FFFFFF]">Agent access required</p>
          <p className="mt-1">{state.message}</p>
        </div>
      )}

      {state.kind === 'error' && (
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[14px] text-[#D9D9D9]">
          <p className="font-bold text-[#FFFFFF]">Couldn&apos;t load your call list</p>
          <p className="mt-1">{state.message}</p>
          <button
            type="button"
            onClick={refresh}
            className="mt-3 cursor-pointer rounded-full bg-[#42E5F7] px-4 py-2 text-[13px] font-bold text-[#060D36]"
          >
            Try again
          </button>
        </div>
      )}

      {state.kind === 'ready' && state.payload.queue.length === 0 && (
        <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E] px-5 py-6 text-[15px] text-[#D9D9D9]">
          <span className="text-[22px] font-bold text-[#7EE2A8]">✓ Nothing waiting</span>
          <span className="mt-1 block text-[13px] text-[#9A9CA8]">
            Every lead has been contacted and has a next step.
          </span>
        </div>
      )}

      {state.kind === 'ready' && state.payload.queue.length > 0 && (
        <div className="space-y-3">
          <p className="text-[13px] text-[#9A9CA8]">
            {state.payload.total} lead{state.payload.total === 1 ? '' : 's'} need{state.payload.total === 1 ? 's' : ''} you
            {state.payload.scope === 'admin' ? ' · HQ view (all leads)' : ''}
          </p>
          {state.payload.queue.map((row) => (
            <QueueCard key={row.lead.id} row={row} />
          ))}
        </div>
      )}
    </div>
  );
}
