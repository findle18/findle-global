// Findle Experts — Social layer, Phase 1 (2026-11-25).
// /agents — Discover agents + the follower feed. Public to browse;
// follow / like need a signed-in client account (/sign-in).
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import {
  isFeaturedSponsor,
  leaderboardScore,
  rankAgents,
  type AgentProfile,
  type AgentPost,
  type AgentWithCounts,
} from '../../lib/agents';
import { AgentCard, PostCard } from './AgentBits';

type PostWithAgent = AgentPost & { agent: AgentProfile };

export default function AgentsPage() {
  const [agents, setAgents] = useState<AgentWithCounts[]>([]);
  const [posts, setPosts] = useState<PostWithAgent[]>([]);
  const [myFollows, setMyFollows] = useState<Set<string>>(new Set());
  const [myLikes, setMyLikes] = useState<Set<string>>(new Set());
  const [likeCountByPost, setLikeCountByPost] = useState<Map<string, number>>(new Map());
  const [mentionMap, setMentionMap] = useState<Map<string, string[]>>(new Map());
  const [signedIn, setSignedIn] = useState(false);
  const [tab, setTab] = useState<'latest' | 'following'>('latest');
  const [cityFilter, setCityFilter] = useState<string>('ALL');
  const [projectCities, setProjectCities] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const [
          profilesR,
          postsR,
          followsR,
          likesR,
          userR,
        ] = await Promise.all([
          supabase.from('agent_profiles').select('*').order('is_featured', { ascending: false }).order('display_name'),
          supabase
            .from('agent_posts')
            .select('*, agent:agent_profiles(*), music:agent_music_tracks!music_track_id(title, storage_url)')
            .order('created_at', { ascending: false })
            .limit(50),
          supabase.from('agent_follows').select('agent_id'),
          supabase.from('agent_post_likes').select('post_id'),
          supabase.auth.getUser(),
        ]);
        if (profilesR.error) throw profilesR.error;
        if (postsR.error) throw postsR.error;
        const profiles = (profilesR.data || []) as AgentProfile[];
        const postRows = (postsR.data || []) as PostWithAgent[];
        const followRows = (followsR.data || []) as { agent_id: string }[];
        const likeRows = (likesR.data || []) as { post_id: string }[];
        const followCount = new Map<string, number>();
        for (const f of followRows) followCount.set(f.agent_id, (followCount.get(f.agent_id) || 0) + 1);
        const postCount = new Map<string, number>();
        for (const p of postRows) postCount.set(p.agent_id, (postCount.get(p.agent_id) || 0) + 1);
        // Per-post like counts, and per-agent like totals (via the post map).
        const postIdToAgent = new Map(postRows.map((p) => [p.id, p.agent_id]));
        const likesByPost = new Map<string, number>();
        for (const l of likeRows) {
          likesByPost.set(l.post_id, (likesByPost.get(l.post_id) || 0) + 1);
        }
        setLikeCountByPost(likesByPost);
        const likeCount = new Map<string, number>();
        for (const l of likeRows) {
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
        setPosts(postRows);
        // @mentions per post — only real agents render as profile links.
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
        // City of each tagged project — powers the discover strip.
        const slugs = [...new Set(postRows.map((p) => p.project_slug).filter(Boolean) as string[])];
        if (slugs.length > 0) {
          const { data } = await supabase
            .from('c21_portal_listings')
            .select('slug, city')
            .in('slug', slugs);
          const map: Record<string, string> = {};
          for (const row of (data || []) as { slug: string; city: string | null }[]) {
            if (row.city) map[row.slug] = row.city;
          }
          setProjectCities(map);
        }
        const user = userR.data?.user || null;
        setSignedIn(!!user);
        if (user) {
          const [mf, ml] = await Promise.all([
            supabase.from('agent_follows').select('agent_id').eq('follower_user_id', user.id),
            supabase.from('agent_post_likes').select('post_id').eq('user_id', user.id),
          ]);
          setMyFollows(new Set(((mf.data || []) as { agent_id: string }[]).map((r) => r.agent_id)));
          setMyLikes(new Set(((ml.data || []) as { post_id: string }[]).map((r) => r.post_id)));
        }
      } catch (err: any) {
        setError(err?.message || 'Could not load agents.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) {
      const c = p.project_slug ? projectCities[p.project_slug] : undefined;
      if (c) set.add(c);
    }
    return [...set].sort();
  }, [posts, projectCities]);

  const visibleAgents = useMemo(() => {
    if (cityFilter === 'ALL') return agents;
    const ids = new Set(
      posts
        .filter((p) => p.project_slug && projectCities[p.project_slug] === cityFilter)
        .map((p) => p.agent_id),
    );
    return agents.filter((a) => ids.has(a.id));
  }, [agents, posts, projectCities, cityFilter]);

  const feedPosts = useMemo(() => {
    if (tab === 'following') return posts.filter((p) => myFollows.has(p.agent_id));
    return posts;
  }, [posts, tab, myFollows]);

  const ranked = useMemo(() => rankAgents(agents), [agents]);

  return (
    <div className="min-h-screen bg-white text-[#101828]">
      <header className="bg-white border-b border-[#E5E7EB] px-4 py-8">
        <div className="max-w-[1200px] mx-auto">
          <p className="text-[11px] tracking-widest uppercase text-[#0E7490] font-semibold">
            Findle Experts · Agents
          </p>
          <h1 className="text-3xl font-bold mt-1">Follow the work, not the ad</h1>
          <p className="text-[14px] text-[#667085] mt-2 max-w-2xl leading-relaxed">
            Real agents posting real work — video tours, market updates, project
            walkthroughs. Follow the ones whose work you trust, and their
            posts show up here. Every post links to the project it is about.
          </p>
          <div className="flex gap-2 mt-4 flex-wrap">
            <Link
              href="/agents/leaderboard"
              className="px-4 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold"
            >
              Most helpful agents →
            </Link>
            {signedIn && (
              <Link
                href="/agents/workspace"
                className="px-4 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold"
              >
                Agent workspace →
              </Link>
            )}
            {signedIn && (
              <Link
                href="/messages"
                className="px-4 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[#101828] text-[13px] font-bold hover:bg-[#ECFEFF]"
              >
                Your messages
              </Link>
            )}
            <Link
              href="/agents/signup"
              className="px-4 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[#101828] text-[13px] font-bold hover:bg-[#ECFEFF]"
            >
              Become an agent →
            </Link>
            <Link
              href="/agents/login"
              className="px-4 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[#101828] text-[13px] font-bold hover:bg-[#ECFEFF]"
            >
              I&apos;m an agent — sign in to post
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-4 py-6 space-y-8">
        {error && <p className="text-[13px] text-red-600">{error}</p>}
        {loading ? (
          <p className="text-[14px] text-[#667085] py-10 text-center">Loading agents…</p>
        ) : (
          <>
            {/* Discover strip — by neighbourhood / city of the projects
                agents actually post about. Chips come from real tagged
                projects only; with no tagged posts yet, only "All" shows. */}
            <section>
              <div className="flex items-end justify-between mb-3">
                <h2 className="text-xl font-bold">Discover agents</h2>
                <span className="text-[13px] text-[#667085]">
                  {agents.length} agent{agents.length === 1 ? '' : 's'} on Findle
                </span>
              </div>
              {cities.length > 0 && (
                <div className="flex gap-2 flex-wrap mb-4">
                  <button
                    onClick={() => setCityFilter('ALL')}
                    className={`px-3 py-1.5 rounded-full text-[13px] font-semibold border cursor-pointer ${cityFilter === 'ALL' ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'border-[#E5E7EB] text-[#475467] hover:border-[#42E5F7]'}`}
                  >
                    All places
                  </button>
                  {cities.map((c) => (
                    <button
                      key={c}
                      onClick={() => setCityFilter(c)}
                      className={`px-3 py-1.5 rounded-full text-[13px] font-semibold border cursor-pointer ${cityFilter === c ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'border-[#E5E7EB] text-[#475467] hover:border-[#42E5F7]'}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
              {visibleAgents.length === 0 ? (
                <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-6 text-[14px] text-[#667085]">
                  No agents posting about {cityFilter} yet.
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {[...visibleAgents].sort((x, y) => Number(isFeaturedSponsor(y)) - Number(isFeaturedSponsor(x))).map((a) => (
                    <AgentCard key={a.id} agent={a} following={myFollows.has(a.id)} />
                  ))}
                </div>
              )}
            </section>

            {/* Most helpful — teaser */}
            {ranked.length > 0 && (
              <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
                <div className="flex items-end justify-between mb-3">
                  <h2 className="text-xl font-bold">Most helpful right now</h2>
                  <Link href="/agents/leaderboard" className="text-[13px] font-bold text-[#0E7490] hover:underline">
                    Full leaderboard →
                  </Link>
                </div>
                <div className="space-y-2">
                  {ranked.slice(0, 3).map((a, i) => (
                    <Link
                      key={a.id}
                      href={`/agents/${a.handle}`}
                      className="flex items-center gap-3 hover:bg-[#ECFEFF] rounded-xl px-2 py-2"
                    >
                      <span className="text-[15px] font-bold text-[#F2C14E] w-6">#{i + 1}</span>
                      <span className="font-semibold text-[14px] flex-1 truncate">{a.display_name}</span>
                      <span className="text-[12px] text-[#667085]">
                        {a.postCount} posts · {a.likeCount} likes · {a.followerCount} followers ·{' '}
                        {leaderboardScore(a)} pts
                      </span>
                    </Link>
                  ))}
                </div>
                <p className="text-[12px] text-[#667085] mt-3">
                  Ranked by contribution — posts, likes and followers. Visibility
                  here is earned by helpful work, never bought.
                </p>
              </section>
            )}

            {/* Feed */}
            <section>
              <div className="flex items-center gap-2 mb-4">
                <button
                  onClick={() => setTab('latest')}
                  className={`px-4 py-2 rounded-full text-[13px] font-bold border cursor-pointer ${tab === 'latest' ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'border-[#E5E7EB] text-[#475467] hover:border-[#42E5F7]'}`}
                >
                  Latest posts
                </button>
                <button
                  onClick={() => setTab('following')}
                  className={`px-4 py-2 rounded-full text-[13px] font-bold border cursor-pointer ${tab === 'following' ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'border-[#E5E7EB] text-[#475467] hover:border-[#42E5F7]'}`}
                >
                  Following
                </button>
              </div>
              {tab === 'following' && !signedIn && (
                <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-5 text-[14px] text-[#475467] mb-4">
                  Sign in to follow agents and see their posts here.{' '}
                  <Link href="/sign-in?next=/agents" className="font-bold text-[#0E7490] hover:underline">
                    Sign in →
                  </Link>
                </div>
              )}
              {feedPosts.length === 0 ? (
                <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-8 text-center text-[14px] text-[#667085]">
                  {tab === 'following'
                    ? signedIn
                      ? 'No posts from agents you follow yet — follow an agent above and their work will land here.'
                      : 'Sign in to see posts from agents you follow.'
                    : 'No posts yet. Agents on Findle are just getting started — check back soon, or follow an agent to be notified when they post.'}
                </div>
              ) : (
                <div className="space-y-4">
                  {feedPosts.map((p) => (
                    <PostCard
                      key={p.id}
                      post={p}
                      agent={p.agent}
                      likeCount={likeCountByPost.get(p.id) || 0}
                      liked={myLikes.has(p.id)}
                      mentionedHandles={mentionMap.get(p.id)}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
