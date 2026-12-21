// Findle app shell v1 (2026-11-26) — /app home.
// Sign-in is NOT rebuilt here: a signed-out visitor is sent to the
// existing agent sign-in (/agents/login; clients use /sign-in, linked
// from that page), exactly as /admin/crm sends signed-out visitors to
// /admin/login. A signed-in user who is neither admin nor an active
// agent sees an honest "agent access required" state, not a queue.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import type { QueuePayload } from '../../lib/app-shell';

export default function AppHomePage() {
  const router = useRouter();
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; payload: QueuePayload; email: string }
    | { kind: 'no-access'; message: string }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.replace('/agents/login');
        return;
      }
      try {
        const res = await fetch('/api/agent/queue?limit=1', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (res.status === 401) {
          router.replace('/agents/login');
          return;
        }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          if (!cancelled) {
            setState({
              kind: res.status === 403 ? 'no-access' : 'error',
              message: (d as { error?: string }).error || 'Could not load your call list.',
            });
          }
          return;
        }
        const payload = (await res.json()) as QueuePayload;
        if (!cancelled) {
          setState({ kind: 'ready', payload, email: session.user.email || '' });
        }
      } catch (err: any) {
        if (!cancelled) setState({ kind: 'error', message: err?.message || 'Could not load your call list.' });
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (state.kind === 'loading') {
    return <p className="py-10 text-center text-[14px] text-[#9A9CA8]">Loading Findle…</p>;
  }

  if (state.kind === 'no-access') {
    return (
      <div className="space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#42E5F7]">Findle · App</p>
        <h1 className="text-2xl font-bold">Agent access required</h1>
        <p className="text-[14px] leading-relaxed text-[#D9D9D9]">{state.message}</p>
        <Link
          href="/agents/login"
          className="block rounded-full bg-[#42E5F7] px-4 py-3 text-center text-[14px] font-bold text-[#060D36]"
        >
          Agent sign in
        </Link>
        <p className="text-center text-[13px] text-[#9A9CA8]">
          Looking for a home instead?{' '}
          <Link href="/sign-in" className="font-semibold text-[#42E5F7] underline">
            Client sign in
          </Link>
        </p>
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <div className="space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#42E5F7]">Findle · App</p>
        <h1 className="text-2xl font-bold">Couldn&apos;t load your call list</h1>
        <p className="text-[14px] text-[#D9D9D9]">{state.message}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full cursor-pointer rounded-full bg-[#42E5F7] px-4 py-3 text-[14px] font-bold text-[#060D36]"
        >
          Try again
        </button>
      </div>
    );
  }

  const { payload, email } = state;
  return (
    <div className="space-y-5">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#42E5F7]">Findle · App</p>
        <h1 className="mt-1 text-2xl font-bold">Good day{email ? `, ${email.split('@')[0]}` : ''}</h1>
        <p className="mt-1 text-[13px] text-[#9A9CA8]">
          Your call list, on the go — same list as the web workspace.
          {payload.scope === 'admin' ? ' You are signed in as HQ (all leads).' : ''}
        </p>
      </header>

      <Link
        href="/app/queue"
        className="block rounded-2xl border border-[#263C6D] bg-[#0E144E] px-5 py-5"
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[15px] font-bold">Today&apos;s call list</span>
          <span className="text-[32px] font-bold leading-none text-[#42E5F7]">{payload.total}</span>
        </div>
        <p className="mt-1 text-[13px] text-[#9A9CA8]">
          {payload.total === 0
            ? 'Nothing waiting — every lead has been contacted and has a next step.'
            : payload.total === 1
              ? 'Lead needs you first. Tap to start calling.'
              : 'Leads need you first. Tap to start calling.'}
        </p>
        <span className="mt-3 inline-block rounded-full bg-[#42E5F7] px-4 py-2 text-[13px] font-bold text-[#060D36]">
          Open call list →
        </span>
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <Link
          href="/"
          className="rounded-2xl border border-[#263C6D] bg-[#0E144E] px-4 py-4 text-[14px] font-bold"
        >
          Browse projects →
        </Link>
        <Link
          href="/agents/studio"
          className="rounded-2xl border border-[#263C6D] bg-[#0E144E] px-4 py-4 text-[14px] font-bold"
        >
          Studio →
        </Link>
      </div>

      <p className="text-center text-[12px] text-[#9A9CA8]">
        Sam Sharma Realty · Century 21 Property Zone Realty Inc.
      </p>
    </div>
  );
}
