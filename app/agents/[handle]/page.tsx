// Findle Experts — Social layer, Phase 1 (2026-11-25).
// /agents/<handle> — an agent's public profile: their linked socials,
// follower count, and post grid. The profile is the hub every linked
// account points back to.
'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { isAdmin } from '../../../lib/supabase';
import { isDirectVideoFile, isVerifiedPro, reviewSummary, type AgentProfile, type AgentPost, type AgentReview } from '../../../lib/agents';
import { Avatar, FeaturedSponsorLabel, FollowButton, MessageAgentButton, PostCard, ShareProfileButton, SocialLinks, VerifiedProBadge } from '../AgentBits';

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
  const [reviews, setReviews] = useState<AgentReview[]>([]);
  const [bookOpen, setBookOpen] = useState(false);
  const [bookName, setBookName] = useState('');
  const [bookContact, setBookContact] = useState('');
  const [bookTime, setBookTime] = useState('');
  const [bookConsent, setBookConsent] = useState(false);
  const [bookState, setBookState] = useState<'idle'|'sending'|'sent'|'error'>('idle');
  const [waitEmail, setWaitEmail] = useState('');
  const [waitState, setWaitState] = useState<'idle'|'sending'|'sent'|'error'>('idle');
  const [propTab, setPropTab] = useState<'sale'|'rent'|'precon'>('sale');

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
        const [postsR, followsR, likesR, userR, reviewsR] = await Promise.all([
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
          supabase.from('agent_reviews').select('*').eq('agent_id', a.id).eq('status', 'approved').order('created_at', { ascending: false }).limit(20),
        ]);
        setReviews((reviewsR.data || []) as AgentReview[]);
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
  const summary = reviewSummary(reviews);
  const waDigits = (agent.phone || '').replace(/\D/g, '');
  const chips = (label: string, values?: string[]) =>
    values && values.length > 0 ? (
      <p className="text-[13px] text-[#C7D2FE] mt-2">
        <b className="text-white">{label}:</b>{' '}
        {values.map((v) => (
          <span key={v} className="inline-block px-2 py-0.5 mr-1 mb-1 rounded-full bg-[#ECFEFF] border border-[#A5F3FC] text-[12px] font-semibold">{v}</span>
        ))}
      </p>
    ) : null;
  async function submitBook() {
    if (!agent || !bookName.trim() || !bookContact.trim() || !bookConsent) return;
    setBookState('sending');
    const { error: e } = await supabase.from('agent_call_requests').insert({
      agent_id: agent.id, name: bookName.trim(), contact: bookContact.trim(),
      preferred_time: bookTime.trim() || null, consent: true,
    });
    setBookState(e ? 'error' : 'sent');
  }
  async function joinWaitlist(kind: 'pro' | 'featured') {
    if (!agent || !waitEmail.includes('@')) return;
    setWaitState('sending');
    const { error: e } = await supabase.from('agent_pro_waitlist').insert({
      email: waitEmail.trim(), handle: agent.handle, kind,
      city: kind === 'featured' ? (agent.areas_served?.[0] ?? null) : null,
    });
    setWaitState(e ? 'error' : 'sent');
  }

  return (
    <div className="min-h-screen bg-white text-[#101828]">
      <header className="px-4 py-8 text-white" style={{background:'radial-gradient(520px 260px at 10% -20%, rgba(66,229,247,.45), transparent 60%), radial-gradient(460px 240px at 92% -10%, rgba(124,58,237,.40), transparent 60%), radial-gradient(360px 200px at 70% 120%, rgba(246,196,83,.26), transparent 60%), linear-gradient(135deg,#040B2E 0%,#062A44 55%,#04263B 100%)'}}>
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-start gap-5">
          <Avatar agent={agent} size={96} />
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-3xl font-bold text-white">{agent.display_name} <VerifiedProBadge agent={agent} /> <FeaturedSponsorLabel agent={agent} /></h1>
            <p className="text-[14px] text-[#42E5F7] font-semibold mt-0.5">
              @{agent.handle}
              {agent.tagline ? ` · ${agent.tagline}` : ''}
            </p>
            {agent.brokerage && (
              <p className="text-[13px] text-[#C7D2FE] mt-1">{agent.brokerage}</p>
            )}
            {agent.bio && (
              <p className="text-[14px] text-[#E0F2FE] mt-3 leading-relaxed max-w-xl">{agent.bio}</p>
            )}
            {chips('Languages', agent.languages)}
            {chips('Areas served', agent.areas_served)}
            {chips('Specialties', agent.specialties)}
            {agent.intro_video_url && (
              <div className="mt-4 max-w-md">
                {isDirectVideoFile(agent.intro_video_url) ? (
                  <video src={agent.intro_video_url} controls playsInline className="w-full rounded-2xl border border-[#E5E7EB]" />
                ) : (
                  <a href={agent.intro_video_url} target="_blank" rel="noreferrer" className="inline-block px-5 py-2.5 rounded-full bg-[#060D36] text-white text-[13px] font-bold">▶ Watch intro video</a>
                )}
              </div>
            )}
            {isOwn && !agent.intro_video_url && (
              <p className="text-[13px] text-[#667085] mt-3">Add a 30-second intro video, languages, areas and specialties in the <Link href="/agents/studio" className="font-bold text-[#0E7490] hover:underline">Studio</Link>.</p>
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
            {!isOwn && <MessageAgentButton agentId={agent.id} handle={agent.handle} label={`Chat with ${agent.display_name.split(' ')[0]}`} agentUserId={agent.user_id} className="px-5 py-2.5 rounded-full bg-[#42E5F7] border border-[#42E5F7] text-[13px] font-extrabold text-[#04263B] hover:brightness-110 cursor-pointer disabled:opacity-60" />}
            {!isOwn && (
              <button onClick={() => setBookOpen(!bookOpen)} className="px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer">Book a call</button>
            )}
            {!isOwn && waDigits.length >= 10 && (
              <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="px-5 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[#101828] text-[13px] font-bold">WhatsApp</a>
            )}
            {isOwn && (
              <Link
                href="/agents/messages"
                className="px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#04263B] text-[13px] font-extrabold hover:brightness-110"
              >
                Client chats →
              </Link>
            )}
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
        <div className="max-w-[1200px] mx-auto grid grid-cols-4 gap-2 mt-6 max-w-xl">
          {[
            {v: String(followerCount), l: 'Followers'},
            {v: String(posts.length), l: 'Posts'},
            {v: summary ? `★ ${summary.average}` : '—', l: summary ? `${summary.count} reviews` : 'Reviews'},
            {v: String(totalLikes), l: 'Likes'},
          ].map((s) => (
            <div key={s.l} className="rounded-2xl bg-white/10 border border-white/20 px-3 py-2.5 text-center">
              <b className="block text-white text-[16px]">{s.v}</b>
              <span className="text-[11px] text-[#C7D2FE] font-semibold">{s.l}</span>
            </div>
          ))}
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-4 py-6 space-y-4">
        {error && <p className="text-[13px] text-red-600">{error}</p>}
        {bookOpen && !isOwn && (
          <section className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5 space-y-3">
            <h2 className="text-lg font-bold">Book a call with {agent.display_name}</h2>
            {bookState === 'sent' ? (
              <p className="text-[14px] text-[#067647] font-semibold">Request sent. {agent.display_name} will reach out at your preferred time.</p>
            ) : (
              <>
                <input value={bookName} onChange={(e) => setBookName(e.target.value)} placeholder="Your name" className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2.5 text-[14px]" />
                <input value={bookContact} onChange={(e) => setBookContact(e.target.value)} placeholder="Phone or email" className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2.5 text-[14px]" />
                <input value={bookTime} onChange={(e) => setBookTime(e.target.value)} placeholder="Preferred time (e.g. tomorrow 2 PM)" className="w-full border border-[#E5E7EB] rounded-xl px-3 py-2.5 text-[14px]" />
                <label className="flex gap-2 text-[13px] text-[#475467]">
                  <input type="checkbox" checked={bookConsent} onChange={(e) => setBookConsent(e.target.checked)} />
                  I agree to be contacted about this call request.
                </label>
                {bookState === 'error' && <p className="text-[13px] text-red-600">Could not send — please try again.</p>}
                <button onClick={submitBook} disabled={bookState === 'sending' || !bookConsent || !bookName.trim() || !bookContact.trim()} className="px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer disabled:opacity-50">
                  {bookState === 'sending' ? 'Sending…' : 'Request call'}
                </button>
              </>
            )}
          </section>
        )}
        {(posts.some((p) => p.media_url) || isOwn) && (
          <section aria-label="Stories and reels" className="rounded-[26px] shadow-sm p-5 text-white" style={{background:'radial-gradient(360px 180px at 8% -20%, rgba(66,229,247,.35), transparent 60%), radial-gradient(320px 170px at 95% 0%, rgba(124,58,237,.32), transparent 60%), linear-gradient(150deg,#040B2E,#062A44 60%,#04263B)', border:'1px solid rgba(66,229,247,.30)'}}>
            <h2 className="text-lg font-bold text-white">Stories &amp; Reels</h2>
            <p className="text-[13px] text-[#A5F3FC] mt-0.5">Latest from {agent.display_name} — approved in Studio first, nothing auto-posted.</p>
            <div className="flex gap-4 mt-4 overflow-x-auto pb-1">
              {[{label:'Intro', href: agent.intro_video_url || '#reels'}, {label:'New listings', href:'#reels'}, {label:'Pre-Con picks', href:'/directory'}, {label:'Market update', href:'#reels'}].map((st) => (
                <a key={st.label} href={st.href} {...(st.href.startsWith('http') ? {target:'_blank', rel:'noreferrer'} : {})} className="shrink-0 w-[76px] text-center">
                  <span className="block w-[72px] h-[72px] mx-auto rounded-full p-[3px]" style={{background:'linear-gradient(135deg,#42E5F7,#F6C453)'}}>
                    <span className="flex w-full h-full rounded-full bg-[#040B2E]/90 text-[#42E5F7] items-center justify-center text-xl">▶</span>
                  </span>
                  <span className="block text-[11px] text-[#E0F2FE] font-bold mt-1.5">{st.label}</span>
                </a>
              ))}
            </div>
            {posts.some((p) => p.media_url) ? (
              <div id="reels" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 mt-4">
                {posts.filter((p) => p.media_url).slice(0, 12).map((p) => (
                  <a key={p.id} href={p.media_url || '#'} target="_blank" rel="noreferrer" className="relative block aspect-[9/14] rounded-[20px] overflow-hidden border border-white/20" style={{background:'linear-gradient(170deg, rgba(66,229,247,.28), rgba(4,11,46,.92) 62%)'}}>
                    <span className="absolute top-2.5 left-2.5 w-8 h-8 rounded-full bg-[#42E5F7] text-[#04263B] flex items-center justify-center text-[13px] font-black">▶</span>
                    <span className="absolute top-3 right-2.5 text-[10px] font-extrabold bg-[#040B2E]/65 text-white px-2 py-1 rounded-full">{p.media_kind === 'video' ? 'REEL' : 'POST'}</span>
                    <span className="absolute left-3 right-3 bottom-3 text-white text-[13px] font-extrabold leading-snug line-clamp-3">{(p.body || 'Watch').split('\n').map((l) => l.trim()).filter(Boolean)[0]?.slice(0, 80) || 'Watch'}</span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-[14px] text-[#C7D2FE] mt-4 leading-relaxed">
                No reels published yet. {isOwn ? <>Approve Instagram imports in the <Link href="/agents/studio" className="font-bold text-[#42E5F7] hover:underline">Studio</Link> and they will fill this grid — nothing goes live until you approve.</> : 'Follow to see new videos here.'}
              </p>
            )}
          </section>
        )}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
          <h2 className="text-lg font-bold">Active properties</h2>
          <div className="flex gap-2 mt-3 flex-wrap">
            {([['sale','For Sale'],['rent','For Rent'],['precon','Pre-Con picks']] as const).map(([k,l]) => (
              <button key={k} onClick={() => setPropTab(k)} className={`px-4 py-2 rounded-full text-[13px] font-bold cursor-pointer border ${propTab===k ? 'bg-[#060D36] text-white border-[#060D36]' : 'bg-white text-[#101828] border-[#E5E7EB]'}`}>{l}</button>
            ))}
          </div>
          <p className="text-[14px] text-[#475467] mt-3 leading-relaxed">
            {propTab === 'sale' && <>Resale homes listed with {agent.display_name} and the brokerage — each card shows its listing brokerage and MLS® number.</>}
            {propTab === 'rent' && <>Rental homes — kept separate from sale listings, always.</>}
            {propTab === 'precon' && <>Pre-construction picks across the GTA and Canada — prices only where the builder has published them.</>}
          </p>
          <div className="flex gap-2 mt-3 flex-wrap">
            <Link href={propTab==='sale' ? '/mls' : propTab==='rent' ? '/rentals' : '/directory'} className="px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold">
              {propTab==='sale' ? 'Browse resale →' : propTab==='rent' ? 'Browse rentals →' : 'Browse pre-construction →'}
            </Link>
            <Link href="/my-listings" className="px-5 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[#101828] text-[13px] font-bold">My Listings</Link>
          </div>
        </section>
        <section className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
          <h2 className="text-lg font-bold">Agent facts</h2>
          <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 mt-3 text-[14px]">
            <div><dt className="text-[#667085] font-semibold">Speaks</dt><dd>{agent.languages?.length ? agent.languages.join(', ') : '— ask to confirm'}</dd></div>
            <div><dt className="text-[#667085] font-semibold">Service areas</dt><dd>{agent.areas_served?.length ? agent.areas_served.join(', ') : '—'}</dd></div>
            <div><dt className="text-[#667085] font-semibold">Expertise</dt><dd>{agent.specialties?.length ? agent.specialties.join(', ') : '—'}</dd></div>
            <div><dt className="text-[#667085] font-semibold">Brokerage</dt><dd>{agent.brokerage || '—'}</dd></div>
          </dl>
        </section>
        <section className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
          <h2 className="text-lg font-bold">Badges &amp; leaderboard</h2>
          <ul className="text-[14px] text-[#475467] leading-relaxed mt-2 space-y-1.5 list-disc pl-5">
            <li><b className="text-[#101828]">Verified Pro</b> — active subscription + identity &amp; brokerage verified + complete profile. {isVerifiedPro(agent) ? 'Earned ✓' : 'Not yet earned.'}</li>
            <li><b className="text-[#101828]">Responsive</b> — measured from real replies (70%+ answered, fast first response), never claimed.</li>
            <li><b className="text-[#101828]">Quality Lister</b> — complete, verified listings with real photos and prices.</li>
          </ul>
          <Link href="/agents/leaderboard" className="inline-block mt-3 px-5 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[#101828] text-[13px] font-bold">City leaderboard →</Link>
        </section>
        <section className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
          <h2 className="text-lg font-bold">Reviews {summary ? `· ★ ${summary.average} (${summary.count})` : ''}</h2>
          {summary === null ? (
            <p className="text-[14px] text-[#667085] mt-2">— No verified client reviews yet. Response time is measured from real conversations, never claimed.</p>
          ) : (
            <div className="space-y-3 mt-3">
              {reviews.map((r) => (
                <div key={r.id} className="border-t border-[#F2F4F7] pt-3">
                  <p className="text-[13px] font-bold">{'★'.repeat(r.rating)} <span className="text-[#667085] font-semibold">· {r.reviewer_name}</span></p>
                  <p className="text-[14px] text-[#475467] mt-1">{r.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
        {isOwn && !isVerifiedPro(agent) && (
          <section className="bg-[#060D36] text-white rounded-2xl shadow-sm p-5 space-y-3">
            <h2 className="text-lg font-bold">Verified Pro + Featured city sponsor</h2>
            <p className="text-[13px] text-[#C7D2FE]">Coming soon — join the waitlist. Verified Pro unlocks the badge and lead routing to subscribed agents. No charge today; pricing is not set yet.</p>
            {waitState === 'sent' ? (
              <p className="text-[14px] font-semibold text-[#42E5F7]">You are on the waitlist.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                <input value={waitEmail} onChange={(e) => setWaitEmail(e.target.value)} placeholder="Email" className="flex-1 min-w-[180px] rounded-xl px-3 py-2.5 text-[14px] text-[#101828]" />
                <button onClick={() => joinWaitlist('pro')} disabled={waitState === 'sending'} className="px-4 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer disabled:opacity-50">Join Verified Pro waitlist</button>
                <button onClick={() => joinWaitlist('featured')} disabled={waitState === 'sending'} className="px-4 py-2.5 rounded-full bg-white text-[#060D36] text-[13px] font-bold cursor-pointer disabled:opacity-50">Join Featured waitlist</button>
              </div>
            )}
            {waitState === 'error' && <p className="text-[13px] text-red-300">Could not join — check the email and try again.</p>}
          </section>
        )}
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
      {!isOwn && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-[#E5E7EB] px-4 py-3">
          <div className="max-w-[700px] mx-auto flex gap-2">
            <button onClick={() => setBookOpen(true)} className="flex-1 py-3 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold cursor-pointer">Book a call</button>
            {waDigits.length >= 10 && <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="flex-1 py-3 rounded-full bg-[#128C4B] text-white text-[14px] font-bold text-center">WhatsApp</a>}
            <span className="flex-1 [&>*]:w-full [&>*]:justify-center"><MessageAgentButton agentId={agent.id} handle={agent.handle} label="Chat" agentUserId={agent.user_id} className="w-full py-3 rounded-full bg-[#42E5F7] border border-[#42E5F7] text-[14px] font-extrabold text-[#04263B] hover:brightness-110 cursor-pointer disabled:opacity-60" /></span>
          </div>
        </div>
      )}
      <div className="h-20" />
    </div>
  );
}
