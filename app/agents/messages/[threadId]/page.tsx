// Findle Experts — Social layer, Phase 2 (2026-11-25).
// /agents/messages/[threadId] — the agent's side of one client chat.
'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../../lib/supabase';
import ChatThread from '../../ChatThread';
import type { AgentThread } from '../../../../lib/agents';

export default function AgentThreadPage({
  params,
}: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = use(params);
  const [thread, setThread] = useState<AgentThread | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('agent_threads')
      .select('*')
      .eq('id', threadId)
      .maybeSingle()
      .then(({ data }) => {
        setThread((data || null) as AgentThread | null);
        setLoading(false);
      });
  }, [threadId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white flex items-center justify-center">
        <p className="text-[14px] text-[#9A9CA8]">Opening the chat…</p>
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white">
        <main className="max-w-[700px] mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">Chat not found</h1>
          <p className="text-[14px] text-[#9A9CA8] mt-2">
            This conversation does not exist, or it is not yours.
          </p>
          <Link href="/agents/messages" className="inline-block mt-6 px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold">
            ← Back to messages
          </Link>
        </main>
      </div>
    );
  }

  return (
    <ChatThread
      threadId={threadId}
      role="agent"
      backHref="/agents/messages"
      otherName={thread.client_name || 'Client'}
      otherSub={thread.client_email || undefined}
    />
  );
}
