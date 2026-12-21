// Findle Experts — Social layer, Phase 2 (2026-11-25).
// /agents/mentions — posts where another agent @mentioned you.
// Gated like the Studio (own profile, or admin → Sam). A mention is
// a notification, never a follow — follower counts are untouched.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import type { AgentProfile } from '../../../lib/agents';
import { Avatar } from '../AgentBits';

type MentionRow = {
  id: string;
  created_at: string;
  post: {
    id: string;
    body: string;
    project_title: string | null;
    created_at: string;
  } | null;
  mentioning: { display_name: string; handle: string; avatar_url: string | null } | null;
};

export default function AgentMentionsPage() {
  const router = useRouter();
  const [agent, setAgent] = useState<AgentProfile | null>(null);
  const [mentions, setMentions] = useState<MentionRow[]>([]);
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
        const { data, error } = await supabase
          .from('agent_mentions')
          .select(
            'id, created_at, post:agent_posts!post_id(id, body, project_title, created_at), mentioning:agent_profiles!mentioning_agent_id(display_name, handle, avatar_url)',
          )
          .eq('mentioned_agent_id', mine.id)
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) throw error;
        setMentions((data || []) as unknown as MentionRow[]);
      } catch (err: any) {
        setGateError(err?.message || 'Could not load mentions.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white flex items-center justify-center">
        <p className="text-[14px] text-[#9A9CA8]">Loading mentions…</p>
      </div>
    );
  }

  if (gateError || !agent) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white">
        <main className="max-w-[700px] mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">Mentions unavailable</h1>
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
              Findle Experts · Mentions
            </p>
            <h1 className="text-2xl font-bold">Agents who mentioned you</h1>
            <p className="text-[13px] text-white/70">@{agent.handle} · mentions never change your follower count.</p>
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
        {mentions.length === 0 ? (
          <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-8 text-center text-[14px] text-[#9A9CA8]">
            No one has @mentioned you yet — when another agent tags you in a post, it shows up here.
          </div>
        ) : (
          mentions.map((m) => (
            <div key={m.id} className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
              <div className="flex items-center gap-2">
                {m.mentioning && (
                  <Link href={`/agents/${m.mentioning.handle}`} className="flex items-center gap-2 min-w-0">
                    <Avatar agent={m.mentioning} size={32} />
                    <span className="font-bold text-[14px] truncate">
                      {m.mentioning.display_name} <span className="text-[#42E5F7]">@{m.mentioning.handle}</span>
                    </span>
                  </Link>
                )}
                <span className="text-[12px] text-[#9A9CA8] shrink-0 ml-auto">
                  {new Date(m.created_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
                </span>
              </div>
              {m.post && (
                <p className="text-[14px] text-white/85 mt-2 leading-relaxed whitespace-pre-wrap">
                  {m.post.body.length > 280 ? `${m.post.body.slice(0, 280)}…` : m.post.body}
                </p>
              )}
              {m.post?.project_title && (
                <p className="text-[12px] text-[#9A9CA8] mt-2">About: {m.post.project_title}</p>
              )}
              {m.mentioning && (
                <Link
                  href={`/agents/${m.mentioning.handle}`}
                  className="inline-block mt-2 text-[13px] font-bold text-[#42E5F7] hover:underline"
                >
                  See the post →
                </Link>
              )}
            </div>
          ))
        )}
      </main>
    </div>
  );
}
