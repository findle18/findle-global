// Findle Experts — Social layer, Phase 1 (2026-11-25).
// Shared client pieces for the agents surfaces: post card, follow button,
// agent card. All counts come from stored rows; nothing is invented.
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import {
  SOCIAL_LABELS,
  isDirectVideoFile,
  isSafeImageFilter,
  isFeaturedSponsor,
  isVerifiedPro,
  normalizeSocials,
  splitBodyByMentions,
  type AgentProfile,
  type AgentPost,
  type AgentWithCounts,
} from '../../lib/agents';
import { samProfileShareText } from '../../lib/share-card';

export function Avatar({
  agent,
  size = 48,
}: {
  agent: Pick<AgentProfile, 'display_name' | 'avatar_url'>;
  size?: number;
}) {
  if (agent.avatar_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img decoding="async"
        src={agent.avatar_url}
        alt={agent.display_name}
        width={size}
        height={size}
        className="rounded-full object-cover shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="rounded-full bg-[#42E5F7] text-[#060D36] font-bold flex items-center justify-center shrink-0"
      style={{ width: size, height: size, fontSize: Math.round(size / 2.4) }}
    >
      {(agent.display_name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function VerifiedProBadge({ agent }: { agent: AgentProfile }) {
  if (!isVerifiedPro(agent)) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#060D36] text-[#42E5F7] text-[11px] font-bold align-middle">
      ✓ Verified Pro
    </span>
  );
}

export function FeaturedSponsorLabel({ agent }: { agent: AgentProfile }) {
  if (!isFeaturedSponsor(agent)) return null;
  return (
    <span className="inline-flex px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[11px] font-bold align-middle">
      Featured · Sponsored{agent.featured_city ? ` · ${agent.featured_city}` : ''}
    </span>
  );
}

export function SocialLinks({ agent }: { agent: AgentProfile }) {
  const socials = normalizeSocials(agent.socials);
  const entries = SOCIAL_LABELS.filter(({ key }) => socials[key]);
  if (entries.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {entries.map(({ key, label }) => (
        <a
          key={key}
          href={socials[key] as string}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3 py-1.5 rounded-full bg-white border border-[#E5E7EB] text-[12px] font-semibold text-[#475467] hover:border-[#42E5F7] hover:text-[#101828]"
        >
          {label} ↗
        </a>
      ))}
    </div>
  );
}

export function FollowButton({
  agentId,
  initialFollowing,
  initialCount,
  onCountChange,
}: {
  agentId: string;
  initialFollowing: boolean;
  initialCount: number;
  onCountChange?: (n: number) => void;
}) {
  const router = useRouter();
  const [following, setFollowing] = useState(initialFollowing);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/sign-in?next=${encodeURIComponent('/agents')}`);
        return;
      }
      if (following) {
        const { error } = await supabase
          .from('agent_follows')
          .delete()
          .eq('follower_user_id', user.id)
          .eq('agent_id', agentId);
        if (error) throw error;
        setFollowing(false);
        setCount((c) => {
          onCountChange?.(c - 1);
          return c - 1;
        });
      } else {
        const { error } = await supabase
          .from('agent_follows')
          .insert({ follower_user_id: user.id, agent_id: agentId });
        if (error) throw error;
        setFollowing(true);
        setCount((c) => {
          onCountChange?.(c + 1);
          return c + 1;
        });
      }
    } catch (err: any) {
      alert(`Could not update follow: ${err?.message || 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={`px-5 py-2.5 rounded-full text-[13px] font-bold cursor-pointer transition-colors ${
        following
          ? 'bg-white border border-[#42E5F7] text-[#0E7490]'
          : 'bg-[#42E5F7] text-[#060D36] hover:brightness-110'
      }`}
    >
      {following ? `Following · ${count}` : `Follow · ${count}`}
    </button>
  );
}

export function ShareProfileButton({
  agent,
}: {
  agent: Pick<AgentProfile, 'handle' | 'display_name'>;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function share() {
    setFailed(false);
    const url = window.location.href;
    try {
      if (typeof navigator !== 'undefined' && 'share' in navigator) {
        await navigator.share({
          title: `${agent.display_name} on Findle`,
          text: agent.handle === 'samsharma'
            ? samProfileShareText()
            : `Follow ${agent.display_name} on Findle for pre-construction, resale and rental updates.`,
          url,
        });
        return;
      }
      throw new Error('share-unavailable');
    } catch (err: any) {
      // The user closing the share sheet is not an error.
      if (err?.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        setFailed(true);
        setTimeout(() => setFailed(false), 3000);
      }
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      data-share-profile
      className="px-5 py-2.5 rounded-full bg-white border border-[#42E5F7] text-[13px] font-bold text-[#0E7490] hover:bg-[#42E5F7]/10 cursor-pointer"
    >
      {copied ? '✓ Link copied' : failed ? "Couldn't copy link" : '↗ Share profile'}
    </button>
  );
}

export function MessageAgentButton({
  agentId,
  handle,
  label = 'Message',
  className,
  returnTo,
  agentUserId,
}: {
  agentId: string;
  handle: string;
  /** Button text, e.g. "Chat with Sam" on a profile hero. */
  label?: string;
  /** Extra classes so a hero/sticky bar can size the button. */
  className?: string;
  /** Where sign-in returns to (defaults to the agent profile). */
  returnTo?: string;
  /** The agent's own auth user id — tapping your own button opens your client inbox. */
  agentUserId?: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openChat() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/sign-in?next=${encodeURIComponent(returnTo || `/agents/${handle}`)}`);
        return;
      }
      // The agent tapping their own Chat button goes to their client
      // inbox (/agents/messages), never a thread with themselves.
      if (agentUserId && user.id === agentUserId) {
        router.push('/agents/messages');
        return;
      }
      const { data: existing } = await supabase
        .from('agent_threads')
        .select('id')
        .eq('agent_id', agentId)
        .eq('client_user_id', user.id)
        .maybeSingle();
      if (existing?.id) {
        router.push(`/messages/${existing.id}`);
        return;
      }
      const name =
        (user.user_metadata?.full_name as string | undefined) ||
        user.email?.split('@')[0] ||
        'Client';
      const { data: created, error: insertError } = await supabase
        .from('agent_threads')
        .insert({
          agent_id: agentId,
          client_user_id: user.id,
          client_name: name,
          client_email: user.email || null,
        })
        .select('id')
        .single();
      if (insertError) throw insertError;
      router.push(`/messages/${(created as { id: string }).id}`);
    } catch (err: any) {
      setError(err?.message || 'Could not open the chat.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={openChat}
        disabled={busy}
        className={className || "px-5 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[13px] font-bold text-[#101828] hover:border-[#42E5F7] cursor-pointer disabled:opacity-60"}
      >
        {busy ? 'Opening chat…' : label}
      </button>
      {error && <span className="text-[12px] text-red-600">{error}</span>}
    </span>
  );
}

export function PostCard({
  post,
  agent,
  likeCount,
  liked,
  onLikeChange,
  mentionedHandles,
}: {
  post: AgentPost;
  agent: AgentProfile;
  likeCount: number;
  liked: boolean;
  onLikeChange?: (postId: string, liked: boolean) => void;
  /** Handles @mentioned in this post — only these render as profile links. */
  mentionedHandles?: string[];
}) {
  const router = useRouter();
  const [likes, setLikes] = useState(likeCount);
  const [isLiked, setIsLiked] = useState(liked);
  const [busy, setBusy] = useState(false);
  const knownHandles = new Set((mentionedHandles || []).map((h) => h.toLowerCase()));
  const bodyParts = splitBodyByMentions(post.body, knownHandles);
  const safeFilter = isSafeImageFilter(post.image_filter) ? post.image_filter || '' : '';
  const musicSrc = post.music_url || post.music?.storage_url || null;
  const musicTitle = post.music?.title || null;

  async function toggleLike() {
    if (busy) return;
    setBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/sign-in?next=${encodeURIComponent('/agents')}`);
        return;
      }
      if (isLiked) {
        const { error } = await supabase
          .from('agent_post_likes')
          .delete()
          .eq('user_id', user.id)
          .eq('post_id', post.id);
        if (error) throw error;
        setIsLiked(false);
        setLikes((n) => n - 1);
        onLikeChange?.(post.id, false);
      } else {
        const { error } = await supabase
          .from('agent_post_likes')
          .insert({ user_id: user.id, post_id: post.id });
        if (error) throw error;
        setIsLiked(true);
        setLikes((n) => n + 1);
        onLikeChange?.(post.id, true);
      }
    } catch (err: any) {
      alert(`Could not update like: ${err?.message || 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-5 space-y-3">
      <div className="flex items-start gap-3">
        <Link href={`/agents/${agent.handle}`} aria-label={agent.display_name}>
          <Avatar agent={agent} size={44} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={`/agents/${agent.handle}`}
            className="font-bold text-[15px] text-[#101828] hover:underline"
          >
            {agent.display_name}
          </Link>
          <div className="text-[12px] text-[#667085]">
            @{agent.handle}
            {agent.brokerage ? ` · ${agent.brokerage}` : ''} ·{' '}
            {new Date(post.created_at).toLocaleDateString('en-CA')}
          </div>
        </div>
      </div>
      <p className="text-[15px] leading-relaxed text-[#475467] whitespace-pre-wrap">
        {bodyParts.map((part, i) =>
          'handle' in part ? (
            <Link
              key={i}
              href={`/agents/${part.handle}`}
              className="font-bold text-[#0E7490] hover:underline"
            >
              @{part.handle}
            </Link>
          ) : (
            <React.Fragment key={i}>{part.text}</React.Fragment>
          ),
        )}
      </p>
      {post.media_url && post.media_kind === 'image' && (
        <div className="relative rounded-xl overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img decoding="async"
            src={post.media_url}
            alt=""
            className="w-full max-h-[420px] object-cover"
            style={safeFilter ? { filter: safeFilter } : undefined}
          />
          {post.overlay_text && (
            <div
              className={`absolute inset-x-0 px-4 py-2 flex ${
                post.overlay_position === 'top'
                  ? 'top-0 justify-center'
                  : post.overlay_position === 'center'
                    ? 'top-1/2 -translate-y-1/2 justify-center'
                    : 'bottom-0 justify-center'
              }`}
            >
              <span className="bg-black/60 text-white text-[16px] font-bold px-3 py-1.5 rounded-lg text-center">
                {post.overlay_text}
              </span>
            </div>
          )}
        </div>
      )}
      {post.media_url && post.media_kind === 'video' && isDirectVideoFile(post.media_url) && (
        <video
          src={post.media_url}
          controls
          playsInline
          preload="metadata"
          className="rounded-xl w-full max-h-[480px] bg-black"
        />
      )}
      {post.media_url && post.media_kind === 'video' && !isDirectVideoFile(post.media_url) && (
        <a
          href={post.media_url}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-xl bg-white border border-[#E5E7EB] px-4 py-3 text-[14px] font-semibold text-[#0E7490] hover:border-[#42E5F7]"
        >
          ▶ Watch the video ↗
        </a>
      )}
      {post.media_url && post.media_kind === 'link' && (
        <a
          href={post.media_url}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-[13px] font-semibold text-[#0E7490] hover:underline truncate"
        >
          {post.media_url} ↗
        </a>
      )}
      {musicSrc && (
        <div className="rounded-xl bg-white border border-[#E5E7EB] px-3 py-2">
          <p className="text-[12px] font-bold text-[#475467] mb-1">
            ♫{' '}
            {musicTitle
              ? `Background music: ${musicTitle} · Kevin MacLeod, CC-BY`
              : 'Background music'}
          </p>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio src={musicSrc} controls preload="none" className="w-full h-9" />
        </div>
      )}
      <div className="flex items-center gap-3 pt-1">
        {post.project_slug && (
          <Link
            href={`/projects/${post.project_slug}`}
            className="px-3 py-1.5 rounded-full bg-[#42E5F7] text-[12px] font-bold text-[#060D36] hover:opacity-90"
          >
            {post.project_title || 'View project'} →
          </Link>
        )}
        <span className="flex-1" />
        <button
          onClick={toggleLike}
          disabled={busy}
          className={`px-3 py-1.5 rounded-full text-[12px] font-bold border cursor-pointer ${
            isLiked
              ? 'bg-[#42E5F7]/20 border-[#42E5F7] text-[#0E7490]'
              : 'border-[#E5E7EB] text-[#475467] hover:border-[#42E5F7]'
          }`}
        >
          {isLiked ? '♥ Liked' : 'Like'} · {likes}
        </button>
      </div>
    </article>
  );
}

export function AgentCard({
  agent,
  following,
}: {
  agent: AgentWithCounts;
  following: boolean;
}) {
  return (
    <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-5 space-y-3">
      <Link href={`/agents/${agent.handle}`} className="flex items-start gap-3">
        <Avatar agent={agent} size={56} />
        <span className="min-w-0">
          <span className="block font-bold text-[16px] text-[#101828] truncate">
            {agent.display_name} <VerifiedProBadge agent={agent} /> <FeaturedSponsorLabel agent={agent} />
          </span>
          <span className="block text-[12px] text-[#667085] truncate">
            @{agent.handle}
            {agent.brokerage ? ` · ${agent.brokerage}` : ''}
          </span>
          {agent.tagline && (
            <span className="block text-[13px] text-[#475467] mt-1 leading-snug">
              {agent.tagline}
            </span>
          )}
        </span>
      </Link>
      <div className="flex items-center gap-4 text-[13px] text-[#667085]">
        <span>
          <b className="text-[#101828]">{agent.followerCount}</b> followers
        </span>
        <span>
          <b className="text-[#101828]">{agent.postCount}</b> posts
        </span>
        <span>
          <b className="text-[#101828]">{agent.likeCount}</b> likes
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <FollowButton
          agentId={agent.id}
          initialFollowing={following}
          initialCount={agent.followerCount}
        />
        <ShareProfileButton agent={agent} />
        <Link
          href={`/agents/${agent.handle}`}
          className="px-5 py-2.5 rounded-full bg-white border border-[#E5E7EB] text-[13px] font-bold text-[#101828] hover:border-[#42E5F7]"
        >
          View profile
        </Link>
      </div>
    </div>
  );
}
