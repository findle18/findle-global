// Findle Experts — Social layer, Phase 1 (2026-11-25).
// /agents/<handle> — an agent's public profile: their linked socials,
// follower count, and post grid. The profile is the hub every linked
// account points back to.
'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { isAdmin } from '../../../lib/supabase';
import type { AgentProfile, AgentPost } from '../../../lib/agents';
import { Avatar, FollowButton, MessageAgentButton, PostCard, ShareProfileButton, SocialLinks } from '../AgentBits';

export default function AgentProfilePage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = use(params);
  const [agent, setAgent] = useState<AgentProfile | null>(null);
  const [posts, setPosts] = useState<AgentPost[]>([]);
  const [followerCount, setFollowerCount] = useState(0);
  const [following, setFollowing] = useState(false);
  const [myLikes, setMyLikes] = useState<Set<string>>(new Set());
  const [likeCountByPost, setLikeCountByPost] = useState<Map<string, number>>(new Map());
  const [mentionMap, setMentionMap] = useState<Map<string, string[]>>(new Map());
  const [isOwn, setIsOwn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const { data: profile, error: pErr } = await supabase
          .from('agent_profiles')
          .select('*')
          .eq('handle', handle.toLowerCase())
          .maybeSingle();
        if (pErr) throw pErr;
        if (!profile) {
          setNotFound(true);
          return;
        }
        const a = profile as AgentProfile;
        setAgent(a);
        const [postsR, followsR, likesR, userR] = await Promise.all([
          supabase
            .from('agent_posts')
            .select('*, music:agent_music_tracks!music_track_id(title, storage_url)')
            .eq('agent_id', a.id)
            .order('created_at', { ascending: false })
            .limit(50),
          supabase.from('agent_follows').select('follower_user_id').eq('agent_id', a.id),
          supabase.from('agent_post_likes').select('post_id').in(
            'post_id',
            ((await supabase.from('agent_posts').select('id').eq('agent_id', a.id)).data || []).map(
              (r: { id: string }) => r.id,
            ),
          ),
          supabase.auth.getUser(),
        ]);
        if (postsR.error) throw postsR.error;
        const postRows = (postsR.data || []) as AgentPost[];
        setPosts(postRows);
        if (postRows.length > 0) {
          const { data: mrows } = await supabase
            .from('agent_mentions')
            .select('post_id, mentioned:agent_profiles!mentioned_agent_id(handle)')
            .in(
              'post_id',
              postRows.map((p) => p.id),
            );
          const map = new Map<string, string[]>();
          for (const r of (mrows || []) as { post_id: string; mentioned?: { handle?: string } }[]) {
            if (r.mentioned?.handle) {
              map.set(r.post_id, [...(map.get(r.post_id) || []), r.mentioned.handle]);
            }
          }
          setMentionMap(map);
        }
        const followRows = (followsR.data || []) as { follower_user_id: string }[];
        setFollowerCount(followRows.length);
        const likeRows = (likesR.data || []) as { post_id: string }[];
        const byPost = new Map<string, number>();
        for (const l of likeRows) byPost.set(l.post_id, (byPost.get(l.post_id) || 0) + 1);
        setLikeCountByPost(byPost);
        const user = userR.data?.user || null;
        if (user) {
          setFollowing(followRows.some((f) => f.follower_user_id === user.id));
          setIsOwn(a.user_id === user.id || isAdmin(user));
          const { data: ml } = await supabase
            .from('agent_post_likes')
            .select('post_id')
            .eq('user_id', user.id);
          setMyLikes(new Set(((ml || []) as { post_id: string }[]).map((r) => r.post_id)));
        }
      } catch (err: any) {
        setError(err?.message || 'Could not load this profile.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [handle]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-[#101828] flex items-center justify-center">
        <p className="text-[14px] text-[#667085]">Loading profile…</p>
      </div>
    );
  }

  if (notFound || !agent) {
    return (
      <div className="min-h-screen bg-white text-[#101828]">
        <main className="max-w-[700px] mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">No agent at @{handle}</h1>
          <p className="text-[14px] text-[#667085] mt-2">
            That profile does not exist on Findle yet.
          </p>
          <Link href="/agents" className="inline-block mt-6 px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold">
            Discover agents →
          </Link>
        </main>
      </div>
    );
  }

  const totalLikes = [...likeCountByPost.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="min-h-screen bg-white text-[#101828]">
      <header className="bg-white border-b border-[#E5E7EB] px-4 py-8">
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-start gap-5">
          <Avatar agent={agent} size={96} />
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-3xl font-bold">{agent.display_name}</h1>
            <p className="text-[14px] text-[#0E7490] font-semibold mt-0.5">
              @{agent.handle}
              {agent.tagline ? ` · ${agent.tagline}` : ''}
            </p>
            {agent.brokerage && (
              <p className="text-[13px] text-[#667085] mt-1">{agent.brokerage}</p>
            )}
            {agent.bio && (
              <p className="text-[14px] text-[#475467] mt-3 leading-relaxed max-w-xl">{agent.bio}</p>
            )}
            <div className="mt-4">
              <SocialLinks agent={agent} />
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <FollowButton
              agentId={agent.id}
              initialFollowing={following}
              initialCount={followerCount}
              onCountChange={setFollowerCount}
            />
            <ShareProfileButton agent={agent} />
            {!isOwn && <MessageAgentButton agentId={agent.id} handle={agent.handle} />}
            {isOwn && (
              <Link
                href="/agents/studio"
                className="px-5 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[#101828] text-[13px] font-bold hover:bg-[#ECFEFF]"
              >
                Post in the studio →
              </Link>
            )}
          </div>
        </div>
        <div className="max-w-[1200px] mx-auto flex gap-6 mt-6 text-[13px] text-[#667085]">
          <span>
            <b className="text-[#101828]">{followerCount}</b> followers
          </span>
          <span>
            <b className="text-[#101828]">{posts.length}</b> posts
          </span>
          <span>
            <b className="text-[#101828]">{totalLikes}</b> likes
          </span>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-4 py-6 space-y-4">
        {error && <p className="text-[13px] text-red-600">{error}</p>}
        <h2 className="text-xl font-bold">Posts</h2>
        {posts.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-8 text-center text-[14px] text-[#667085]">
            {agent.display_name} hasn&apos;t posted yet.
            {isOwn ? ' Open the studio to publish the first post.' : ''}
          </div>
        ) : (
          posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              agent={agent}
              likeCount={likeCountByPost.get(p.id) || 0}
              liked={myLikes.has(p.id)}
              mentionedHandles={mentionMap.get(p.id)}
            />
          ))
        )}
        <p className="text-[12px] text-[#667085] text-center pt-2">
          <Link href="/agents" className="hover:underline">← Back to all agents</Link>
        </p>
      </main>
    </div>
  );
}
