// Findle Experts — Social layer, Phase 2 (2026-11-25).
// Shared thread view for agent↔client chat on Findle. Used by both
// /agents/messages/[threadId] (the agent's side) and
// /messages/[threadId] (the client's side). RLS on agent_threads /
// agent_messages guarantees only the two participants (or an admin)
// can read or write here — a thread that is not yours simply loads
// nothing. Messages refresh every 10 seconds while the thread is open.
'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import type { AgentMessage, AgentThread } from '../../lib/agents';

export default function ChatThread({
  threadId,
  role,
  backHref,
  otherName,
  otherSub,
}: {
  threadId: string;
  role: 'agent' | 'client';
  backHref: string;
  /** Name shown at the top — the client for agents, the agent for clients. */
  otherName: string;
  otherSub?: string;
}) {
  const [thread, setThread] = useState<AgentThread | null>(null);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    const user = userData?.user || null;
    if (!user) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setUserId(user.id);
    const [tR, mR] = await Promise.all([
      supabase.from('agent_threads').select('*').eq('id', threadId).maybeSingle(),
      supabase
        .from('agent_messages')
        .select('*')
        .eq('thread_id', threadId)
        .order('created_at', { ascending: true })
        .limit(200),
    ]);
    if (tR.error || !tR.data) {
      setNotFound(true);
    } else {
      setThread(tR.data as AgentThread);
      setMessages((mR.data || []) as AgentMessage[]);
      setError(mR.error ? mR.error.message : null);
    }
    setLoading(false);
  }, [threadId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 10_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text || text.length > 2000 || !userId || sending) return;
    setSending(true);
    setError(null);
    try {
      const { data, error: insertError } = await supabase
        .from('agent_messages')
        .insert({
          thread_id: threadId,
          sender_user_id: userId,
          sender_role: role,
          body: text,
        })
        .select('*')
        .single();
      if (insertError) throw insertError;
      setMessages((prev) => [...prev, data as AgentMessage]);
      setBody('');
    } catch (err: any) {
      setError(err?.message || 'Could not send the message.');
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white flex items-center justify-center">
        <p className="text-[14px] text-[#9A9CA8]">Opening the chat…</p>
      </div>
    );
  }

  if (notFound || !thread) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white">
        <main className="max-w-[700px] mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">Chat not found</h1>
          <p className="text-[14px] text-[#9A9CA8] mt-2">
            This conversation does not exist, or it is not yours. Sign in with the account that started it.
          </p>
          <Link href={backHref} className="inline-block mt-6 px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold">
            ← Back to messages
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-white flex flex-col">
      <header className="bg-[#151C67] px-4 py-4">
        <div className="max-w-[700px] mx-auto flex items-center gap-3">
          <Link href={backHref} className="text-[13px] font-bold text-[#42E5F7] hover:underline shrink-0">
            ← Messages
          </Link>
          <div className="min-w-0">
            <h1 className="text-[17px] font-bold truncate">{otherName}</h1>
            {otherSub && <p className="text-[12px] text-white/70 truncate">{otherSub}</p>}
          </div>
        </div>
      </header>
      <main className="flex-1 max-w-[700px] w-full mx-auto px-4 py-5 space-y-3">
        {error && <p className="text-[13px] text-red-400">{error}</p>}
        {messages.length === 0 ? (
          <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-6 text-center text-[14px] text-[#9A9CA8]">
            No messages yet — say hello. Messages here stay between you and {role === 'agent' ? 'the client' : 'the agent'}.
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_user_id === userId;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${
                    mine ? 'bg-[#42E5F7] text-[#060D36]' : 'bg-[#0E144E] border border-[#263C6D] text-white'
                  }`}
                >
                  <p className="text-[14px] leading-relaxed whitespace-pre-wrap">{m.body}</p>
                  <p className={`text-[11px] mt-1 ${mine ? 'text-[#060D36]/70' : 'text-[#9A9CA8]'}`}>
                    {new Date(m.created_at).toLocaleString('en-CA', {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </main>
      <footer className="sticky bottom-0 bg-[#060D36] border-t border-[#263C6D] px-4 py-3">
        <form onSubmit={send} className="max-w-[700px] mx-auto flex gap-2">
          <input
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            placeholder="Write a message…"
            className="flex-1 bg-[#0E144E] border border-[#263C6D] rounded-full px-4 py-2.5 text-[15px] outline-none focus:border-[#42E5F7]"
          />
          <button
            type="submit"
            disabled={sending || !body.trim()}
            className="px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold hover:brightness-110 cursor-pointer disabled:opacity-60"
          >
            Send
          </button>
        </form>
        <p className="max-w-[700px] mx-auto text-[11px] text-[#9A9CA8] mt-2 text-center">
          Private to this conversation. Never share financial details here — those stay with the brokerage and lawyer.
        </p>
      </footer>
    </div>
  );
}
