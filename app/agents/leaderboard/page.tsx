// Findle Experts — Social layer, Phase 1 (2026-11-25).
// /agents/leaderboard — "Most helpful" agents, ranked by contribution:
// posts, likes received, followers. The score formula is printed on the
// page; every figure comes from stored rows. Nothing here is bought.
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { leaderboardScore, rankAgents, type AgentWithCounts, type AgentProfile } from '../../../lib/agents';
import { AgentCard } from '../AgentBits';

export default function LeaderboardPage() {
  const [agents, setAgents] = useState<AgentWithCounts[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const [profilesR, postsR, followsR, likesR] = await Promise.all([
          supabase.from('agent_profiles').select('*'),
          supabase.from('agent_posts').select('id, agent_id'),
          supabase.from('agent_follows').select('agent_id'),
          supabase.from('agent_post_likes').select('post_id'),
        ]);
        if (profilesR.error) throw profilesR.error;
        const profiles = (profilesR.data || []) as AgentProfile[];
        const postRows = (postsR.data || []) as { id: string; agent_id: string }[];
        const postIdToAgent = new Map(postRows.map((p) => [p.id, p.agent_id]));
        const postCount = new Map<string, number>();
        for (const p of postRows) postCount.set(p.agent_id, (postCount.get(p.agent_id) || 0) + 1);
        const followCount = new Map<string, number>();
        for (const f of (followsR.data || []) as { agent_id: string }[]) {
          followCount.set(f.agent_id, (followCount.get(f.agent_id) || 0) + 1);
        }
        const likeCount = new Map<string, number>();
        for (const l of (likesR.data || []) as { post_id: string }[]) {
          const aid = postIdToAgent.get(l.post_id);
          if (aid) likeCount.set(aid, (likeCount.get(aid) || 0) + 1);
        }
        setAgents(
          profiles.map((p) => ({
            ...p,
            followerCount: followCount.get(p.id) || 0,
            postCount: postCount.get(p.id) || 0,
            likeCount: likeCount.get(p.id) || 0,
          })),
        );
      } catch (err: any) {
        setError(err?.message || 'Could not load the leaderboard.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const ranked = useMemo(() => rankAgents(agents), [agents]);

  return (
    <div className="min-h-screen bg-[#060D36] text-white">
      <header className="bg-[#151C67] px-4 py-8">
        <div className="max-w-[900px] mx-auto">
          <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">
            Findle Experts · Leaderboard
          </p>
          <h1 className="text-3xl font-bold mt-1">Most helpful agents</h1>
          <p className="text-[14px] text-white/70 mt-2 max-w-2xl leading-relaxed">
            Ranked by what agents actually do on Findle — posting useful
            work, earning likes, building followers. Visibility here is
            earned by contribution, never bought.
          </p>
          <p className="text-[13px] text-[#9A9CA8] mt-3">
            Score = 5 points per post + 2 per like received + 1 per follower.
            All figures are live counts from Findle.
          </p>
        </div>
      </header>
      <main className="max-w-[900px] mx-auto px-4 py-6 space-y-4">
        {error && <p className="text-[13px] text-red-400">{error}</p>}
        {loading ? (
          <p className="text-[14px] text-[#9A9CA8] py-10 text-center">Loading leaderboard…</p>
        ) : ranked.length === 0 ? (
          <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-8 text-center text-[14px] text-[#9A9CA8]">
            No agents on Findle yet.
          </div>
        ) : (
          ranked.map((a, i) => (
            <div
              key={a.id}
              className={`rounded-2xl border p-5 ${
                i === 0 ? 'bg-[#151C67] border-[#F2C14E]' : 'bg-[#0E144E] border-[#263C6D]'
              }`}
            >
              <div className="flex items-center gap-3 mb-3">
                <span className="text-[20px] font-bold text-[#F2C14E] w-10 shrink-0">#{i + 1}</span>
                <Link href={`/agents/${a.handle}`} className="font-bold text-[17px] hover:underline flex-1 truncate">
                  {a.display_name}
                </Link>
                <span className="text-[14px] font-bold text-[#42E5F7] shrink-0">
                  {leaderboardScore(a)} pts
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center text-[13px]">
                <div className="bg-[#060D36] rounded-xl py-3">
                  <div className="text-[18px] font-bold text-white">{a.postCount}</div>
                  <div className="text-[#9A9CA8]">posts · 5 pts each</div>
                </div>
                <div className="bg-[#060D36] rounded-xl py-3">
                  <div className="text-[18px] font-bold text-white">{a.likeCount}</div>
                  <div className="text-[#9A9CA8]">likes · 2 pts each</div>
                </div>
                <div className="bg-[#060D36] rounded-xl py-3">
                  <div className="text-[18px] font-bold text-white">{a.followerCount}</div>
                  <div className="text-[#9A9CA8]">followers · 1 pt each</div>
                </div>
              </div>
              <div className="mt-3">
                <Link
                  href={`/agents/${a.handle}`}
                  className="text-[13px] font-bold text-[#42E5F7] hover:underline"
                >
                  See {a.display_name.split(' ')[0]}&apos;s work →
                </Link>
              </div>
            </div>
          ))
        )}
        <p className="text-[12px] text-[#9A9CA8] text-center pt-2">
          <Link href="/agents" className="hover:underline">← Back to agents</Link>
        </p>
      </main>
    </div>
  );
}
