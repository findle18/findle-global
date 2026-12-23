// Findle Experts — Social layer, Phase 2 (2026-11-25).
// /messages — the client's chat inbox: their conversations with
// agents on Findle. Requires the existing client sign-in (/sign-in —
// email + password, a real Supabase Auth session). Only the client's
// own threads ever load here (RLS).
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import type { AgentMessage, AgentProfile, AgentThread } from '../../lib/agents';
import { Avatar } from '../agents/AgentBits';

type ThreadRow = AgentThread & {
  agent: AgentProfile | null;
  lastBody: string | null;
  lastAt: string | null;
};

export default function ClientMessagesPage() {
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      let redirecting = false;
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          redirecting = true;
          window.location.replace('/sign-in?next=/messages');
          return; // keep loading state until navigation completes
        }
        const { data: trows, error: tErr } = await supabase
          .from('agent_threads')
          .select('*, agent:agent_profiles(*)')
          .eq('client_user_id', user.id)
          .order('last_message_at', { ascending: false })
          .limit(50);
        if (tErr) throw tErr;
        const list = (trows || []) as (AgentThread & { agent: AgentProfile })[];
        if (list.length > 0) {
          const { data: mrows } = await supabase
            .from('agent_messages')
            .select('thread_id, body, created_at')
            .in(
              'thread_id',
              list.map((t) => t.id),
            )
            .order('created_at', { ascending: false })
            .limit(200);
          const latest = new Map<string, AgentMessage>();
          for (const m of (mrows || []) as AgentMessage[]) {
            if (!latest.has(m.thread_id)) latest.set(m.thread_id, m);
          }
          setThreads(
            list.map((t) => ({
              ...t,
              agent: t.agent || null,
              lastBody: latest.get(t.id)?.body || null,
              lastAt: latest.get(t.id)?.created_at || null,
            })),
          );
        } else {
          setThreads([]);
        }
      } catch (err: any) {
        setError(err?.message || 'Could not load messages.');
      } finally {
        if (!redirecting) setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white flex items-center justify-center">
        <p className="text-[14px] text-[#9A9CA8]">Loading messages…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-white">
      <header className="bg-[#151C67] px-4 py-6">
        <div className="max-w-[700px] mx-auto">
          <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">
            Findle Experts · Messages
          </p>
          <h1 className="text-2xl font-bold mt-1">Your chats with agents</h1>
          <p className="text-[13px] text-white/70 mt-1">
            Private conversations with the agents you messaged on Findle.
          </p>
        </div>
      </header>
      <main className="max-w-[700px] mx-auto px-4 py-6 space-y-3">
        {error && <p className="text-[13px] text-red-400">{error}</p>}
        {threads.length === 0 ? (
          <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-8 text-center text-[14px] text-[#9A9CA8]">
            No chats yet — visit an agent&apos;s profile and tap Message to start one.{' '}
            <Link href="/agents" className="font-bold text-[#42E5F7] hover:underline">
              Discover agents →
            </Link>
          </div>
        ) : (
          threads.map((t) => (
            <Link
              key={t.id}
              href={`/messages/${t.id}`}
              className="flex items-center gap-3 bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4 hover:border-[#42E5F7]"
            >
              {t.agent && <Avatar agent={t.agent} size={44} />}
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-[15px] truncate">
                  {t.agent ? t.agent.display_name : 'Agent'}
                  {t.agent ? ` · @${t.agent.handle}` : ''}
                </span>
                {t.lastBody ? (
                  <span className="block text-[13px] text-[#D9D9D9] truncate">{t.lastBody}</span>
                ) : (
                  <span className="block text-[13px] text-[#9A9CA8]">No messages yet</span>
                )}
              </span>
              {t.lastAt && (
                <span className="text-[12px] text-[#9A9CA8] shrink-0">
                  {new Date(t.lastAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
                </span>
              )}
            </Link>
          ))
        )}
      </main>
    </div>
  );
}
