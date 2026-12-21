// Findle Experts — Social layer, Phase 2 (2026-11-25).
// /agents/messages — the agent's chat inbox: one thread per client who
// messaged them. Gated like the Studio (own profile, or admin → Sam).
// Only the agent's own threads ever load here (RLS).
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import type { AgentMessage, AgentProfile, AgentThread } from '../../../lib/agents';
import { Avatar } from '../AgentBits';

type ThreadRow = AgentThread & { lastBody: string | null; lastAt: string | null };

export default function AgentMessagesPage() {
  const router = useRouter();
  const [agent, setAgent] = useState<AgentProfile | null>(null);
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [gateError, setGateError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.push('/agents/login');
          return;
        }
        const { data: profile } = await supabase
          .from('agent_profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();
        let mine: AgentProfile | null = null;
        if (profile) mine = profile as AgentProfile;
        else if (isAdmin(user)) {
          const { data: sam } = await supabase
            .from('agent_profiles')
            .select('*')
            .eq('handle', 'samsharma')
            .maybeSingle();
          if (sam) mine = sam as AgentProfile;
        }
        if (!mine) {
          setGateError('This account has no agent profile on Findle yet.');
          return;
        }
        setAgent(mine);
        const { data: trows } = await supabase
          .from('agent_threads')
          .select('*')
          .eq('agent_id', mine.id)
          .order('last_message_at', { ascending: false })
          .limit(50);
        const list = (trows || []) as AgentThread[];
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
              lastBody: latest.get(t.id)?.body || null,
              lastAt: latest.get(t.id)?.created_at || null,
            })),
          );
        } else {
          setThreads([]);
        }
      } catch (err: any) {
        setGateError(err?.message || 'Could not load messages.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white flex items-center justify-center">
        <p className="text-[14px] text-[#9A9CA8]">Loading messages…</p>
      </div>
    );
  }

  if (gateError || !agent) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white">
        <main className="max-w-[700px] mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">Messages unavailable</h1>
          <p className="text-[14px] text-[#9A9CA8] mt-2">{gateError || 'No agent profile found.'}</p>
          <Link href="/agents/login" className="inline-block mt-6 px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold">
            Agent sign in →
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-white">
      <header className="bg-[#151C67] px-4 py-6">
        <div className="max-w-[700px] mx-auto flex items-center gap-4">
          <Avatar agent={agent} size={48} />
          <div className="flex-1 min-w-0">
            <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">
              Findle Experts · Messages
            </p>
            <h1 className="text-2xl font-bold">Chats with clients</h1>
            <p className="text-[13px] text-white/70">Posting as {agent.display_name} · @{agent.handle}</p>
          </div>
          <Link
            href="/agents/studio"
            className="px-4 py-2.5 rounded-full bg-white/10 text-[13px] font-bold hover:bg-white/20 shrink-0"
          >
            ← Studio
          </Link>
        </div>
      </header>
      <main className="max-w-[700px] mx-auto px-4 py-6 space-y-3">
        {threads.length === 0 ? (
          <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-8 text-center text-[14px] text-[#9A9CA8]">
            No chats yet — when a client messages you from your profile, the conversation lands here.
          </div>
        ) : (
          threads.map((t) => (
            <Link
              key={t.id}
              href={`/agents/messages/${t.id}`}
              className="block bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4 hover:border-[#42E5F7]"
            >
              <div className="flex items-center gap-2">
                <span className="font-bold text-[15px] flex-1 truncate">{t.client_name || 'Client'}</span>
                {t.lastAt && (
                  <span className="text-[12px] text-[#9A9CA8] shrink-0">
                    {new Date(t.lastAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
                  </span>
                )}
              </div>
              {t.client_email && <p className="text-[12px] text-[#9A9CA8] truncate">{t.client_email}</p>}
              {t.lastBody && (
                <p className="text-[13px] text-[#D9D9D9] mt-1 truncate">{t.lastBody}</p>
              )}
            </Link>
          ))
        )}
      </main>
    </div>
  );
}
