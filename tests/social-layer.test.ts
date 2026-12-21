// Findle Experts — Social layer, Phase 1 (2026-11-25).
// Unit tests for lib/agents.ts (pure helpers) + a read-only live check
// that the social tables exist and Sam's seeded profile is publicly
// readable. No writes anywhere; skips when Supabase env is absent.
import { describe, it, expect } from 'vitest';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  isValidHandle,
  normalizeHandle,
  normalizeSocials,
  leaderboardScore,
  rankAgents,
  isValidProjectTag,
  mediaKindForUrl,
  isDirectVideoFile,
  isDirectAudioFile,
  MAX_VIDEO_BYTES,
  MAX_AUDIO_BYTES,
  buildImageFilter,
  isSafeImageFilter,
  DEFAULT_FILTER_VALUES,
  parseMentions,
  splitBodyByMentions,
  isOverlayPosition,
  type AgentWithCounts,
} from '../lib/agents';

import {
  makeDigestUnsubscribeToken,
  verifyDigestUnsubscribeToken,
  digestUnsubscribeUrl,
} from '../lib/digest';

dotenv.config({ path: '.env.local' });

describe('agent handles', () => {
  it('accepts lowercase slugs, rejects the rest', () => {
    expect(isValidHandle('samsharma')).toBe(true);
    expect(isValidHandle('sam-sharma-1')).toBe(true);
    expect(isValidHandle('SamSharma')).toBe(false);
    expect(isValidHandle('sa')).toBe(false);
    expect(isValidHandle('-sam')).toBe(false);
    expect(isValidHandle('sam_sharma')).toBe(false);
  });

  it('normalizes display input into a safe handle', () => {
    expect(normalizeHandle(' Sam Sharma ')).toBe('sam-sharma');
    expect(normalizeHandle('Sam_Sharma!!')).toBe('sam-sharma');
    expect(normalizeHandle('---sam---')).toBe('sam');
  });
});

describe('social links', () => {
  it('keeps only known keys with http(s) URLs', () => {
    expect(
      normalizeSocials({
        instagram: 'https://www.instagram.com/samsharmahomes',
        evil: 'javascript:alert(1)',
        website: 'not-a-url',
        tiktok: 'https://www.tiktok.com/@samsharma.realty',
      }),
    ).toEqual({
      instagram: 'https://www.instagram.com/samsharmahomes',
      tiktok: 'https://www.tiktok.com/@samsharma.realty',
    });
    expect(normalizeSocials(null)).toEqual({});
    expect(normalizeSocials('nope')).toEqual({});
  });
});

describe('leaderboard score', () => {
  it('scores 5 per post, 2 per like, 1 per follower', () => {
    expect(leaderboardScore({ postCount: 2, likeCount: 3, followerCount: 4 })).toBe(20);
    expect(leaderboardScore({ postCount: 0, likeCount: 0, followerCount: 0 })).toBe(0);
  });

  it('ranks by score, ties broken by name', () => {
    const mk = (name: string, postCount: number, likeCount: number, followerCount: number): AgentWithCounts => ({
      id: name,
      user_id: null,
      handle: name.toLowerCase(),
      display_name: name,
      tagline: null,
      bio: null,
      brokerage: null,
      phone: null,
      email_public: null,
      avatar_url: null,
      socials: {},
      is_featured: false,
      created_at: '2026-11-25T00:00:00Z',
      followerCount,
      postCount,
      likeCount,
    });
    const ranked = rankAgents([
      mk('Zed', 0, 0, 10),
      mk('Amy', 1, 0, 0),
      mk('Bob', 0, 5, 0),
    ]);
    // Bob 10 pts, Zed 10 pts (tie -> Amy... no: Amy 5 pts)
    expect(ranked.map((a) => a.display_name)).toEqual(['Bob', 'Zed', 'Amy']);
  });
});

describe('project tags and media kinds', () => {
  it('untagged posts are valid; tags must match a real slug', () => {
    const known = new Set(['maya-towns-brampton']);
    expect(isValidProjectTag(null, known)).toBe(true);
    expect(isValidProjectTag('maya-towns-brampton', known)).toBe(true);
    expect(isValidProjectTag('made-up-project', known)).toBe(false);
  });

  it('classifies media URLs', () => {
    expect(mediaKindForUrl('https://example.com/photo.jpg')).toBe('image');
    expect(mediaKindForUrl('https://www.youtube.com/watch?v=abc')).toBe('video');
    expect(mediaKindForUrl('https://example.com/clip.mp4')).toBe('video');
    expect(mediaKindForUrl('https://example.com/page')).toBe('link');
  });

  it('classifies uploaded Supabase video URLs as video, and plays them inline', () => {
    const uploaded =
      'https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/agent-media/712b8571-700b-488b-b959-7c6ea4df9ee2/1795580000000-tour.mp4';
    expect(mediaKindForUrl(uploaded)).toBe('video');
    expect(isDirectVideoFile(uploaded)).toBe(true);
    expect(isDirectVideoFile('https://www.youtube.com/watch?v=abc')).toBe(false);
    expect(isDirectVideoFile('https://www.instagram.com/p/DgF5MbIE9e9/')).toBe(false);
    expect(isDirectVideoFile('https://example.com/clip.MOV')).toBe(true);
    expect(isDirectVideoFile('https://example.com/photo.jpg')).toBe(false);
  });

  it('caps direct video uploads at 100 MB', () => {
    expect(MAX_VIDEO_BYTES).toBe(100 * 1024 * 1024);
  });
});

describe('editor — image filters, mentions, audio (Phase 2)', () => {
  it('builds a filter string from non-default sliders only', () => {
    expect(buildImageFilter(DEFAULT_FILTER_VALUES)).toBe('');
    expect(buildImageFilter({ ...DEFAULT_FILTER_VALUES, brightness: 120 })).toBe('brightness(120%)');
    expect(buildImageFilter({ brightness: 110, contrast: 90, saturate: 100, grayscale: 25, sepia: 0 })).toBe(
      'brightness(110%) contrast(90%) grayscale(25%)',
    );
  });

  it('only allowlisted filter strings are safe to apply', () => {
    expect(isSafeImageFilter(null)).toBe(true);
    expect(isSafeImageFilter('')).toBe(true);
    expect(isSafeImageFilter('brightness(120%) sepia(30%)')).toBe(true);
    expect(isSafeImageFilter('brightness(120%); background:url(javascript:alert(1))')).toBe(false);
    expect(isSafeImageFilter('blur(5px)')).toBe(false);
    expect(isSafeImageFilter('brightness(120%) brightness(120%)')).toBe(true);
    expect(isSafeImageFilter('brightness(abc%)')).toBe(false);
  });

  it('parses @mentions, deduped and lowercase', () => {
    expect(parseMentions('Great work @SamSharma and @samsharma!')).toEqual(['samsharma']);
    expect(parseMentions('@naman-gola check this out @Naman-Gola')).toEqual(['naman-gola']);
    expect(parseMentions('no mentions here')).toEqual([]);
    expect(parseMentions('email me at a@b.com')).toEqual([]);
  });

  it('splits a body into text and mention parts, linking only real agents', () => {
    const known = new Set(['samsharma']);
    const parts = splitBodyByMentions('Thanks @samsharma and @ghost for the tour', known);
    expect(parts).toEqual([
      { text: 'Thanks ' },
      { handle: 'samsharma' },
      { text: ' and @ghost for the tour' },
    ]);
    expect(splitBodyByMentions('plain text', known)).toEqual([{ text: 'plain text' }]);
  });

  it('caps direct audio uploads at 20 MB and classifies audio URLs', () => {
    expect(MAX_AUDIO_BYTES).toBe(20 * 1024 * 1024);
    expect(isDirectAudioFile('https://example.com/track.mp3')).toBe(true);
    expect(isDirectAudioFile('https://example.com/track.M4A')).toBe(true);
    expect(isDirectAudioFile('https://example.com/clip.mp4')).toBe(false);
    expect(isDirectAudioFile('https://example.com/photo.jpg')).toBe(false);
  });

  it('validates overlay positions', () => {
    expect(isOverlayPosition('top')).toBe(true);
    expect(isOverlayPosition('center')).toBe(true);
    expect(isOverlayPosition('bottom')).toBe(true);
    expect(isOverlayPosition('left')).toBe(false);
    expect(isOverlayPosition(null)).toBe(false);
  });
});

describe('weekly digest — unsubscribe tokens (lib/digest.ts)', () => {
  const KEY = 'test-service-key-for-unit-tests-only';
  const FOLLOWER = '5e10b1ed-9b5d-4618-bfcc-45b60763877b';
  const AGENT = '712b8571-700b-488b-b959-7c6ea4df9ee2';

  it('round-trips one (follower, agent) pair', () => {
    const token = makeDigestUnsubscribeToken(KEY, FOLLOWER, AGENT);
    expect(verifyDigestUnsubscribeToken(KEY, token)).toEqual({
      followerUserId: FOLLOWER,
      agentId: AGENT,
    });
  });

  it('differs per pair and per key', () => {
    const t1 = makeDigestUnsubscribeToken(KEY, FOLLOWER, AGENT);
    const t2 = makeDigestUnsubscribeToken(KEY, FOLLOWER, 'other-agent-id');
    expect(t1).not.toBe(t2);
    expect(verifyDigestUnsubscribeToken('different-key', t1)).toBeNull();
  });

  it('rejects tampered and garbage tokens', () => {
    const token = makeDigestUnsubscribeToken(KEY, FOLLOWER, AGENT);
    const bad = token.slice(0, -2) + (token.slice(-2) === 'AA' ? 'BB' : 'AA');
    expect(verifyDigestUnsubscribeToken(KEY, bad)).toBeNull();
    for (const junk of ['', 'not-a-token', 'aGVsbG8=', '::::']) {
      expect(verifyDigestUnsubscribeToken(KEY, junk)).toBeNull();
    }
  });

  it('builds the production unsubscribe URL', () => {
    const url = digestUnsubscribeUrl(KEY, FOLLOWER, AGENT);
    expect(url.startsWith('https://www.findle.global/agents/unsubscribe?token=')).toBe(true);
    const token = url.split('token=')[1];
    expect(verifyDigestUnsubscribeToken(KEY, token)).toEqual({
      followerUserId: FOLLOWER,
      agentId: AGENT,
    });
  });
});

describe('social tables (live, read-only)', () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  it('Sam Sharma profile is publicly readable', async () => {
    if (!url || !anonKey) {
      console.log('Skipping live social check: no Supabase env.');
      return;
    }
    const sb = createClient(url, anonKey);
    const { data, error } = await sb
      .from('agent_profiles')
      .select('handle, display_name')
      .eq('handle', 'samsharma')
      .maybeSingle();
    expect(error).toBeNull();
    expect(data?.display_name).toBe('Sam Sharma');
    const { data: posts, error: postsErr } = await sb
      .from('agent_posts')
      .select('id')
      .limit(1);
    expect(postsErr).toBeNull();
    expect(Array.isArray(posts)).toBe(true);
  });

  it('music library is publicly readable with 4 seeded tracks', async () => {
    if (!url || !anonKey) {
      console.log('Skipping live music check: no Supabase env.');
      return;
    }
    const sb = createClient(url, anonKey);
    const { data, error } = await sb
      .from('agent_music_tracks')
      .select('title, artist, licence, storage_url')
      .eq('is_active', true)
      .order('title');
    expect(error).toBeNull();
    expect((data || []).length).toBe(4);
    for (const t of data || []) {
      expect(t.artist).toBe('Kevin MacLeod');
      expect(t.licence).toContain('CC-BY');
      expect(t.storage_url).toContain('/agent-music/');
    }
  });

  it('chat and mention tables deny anonymous reads', async () => {
    if (!url || !anonKey) {
      console.log('Skipping live RLS check: no Supabase env.');
      return;
    }
    const sb = createClient(url, anonKey);
    const { data: threads, error: tErr } = await sb.from('agent_threads').select('id').limit(1);
    expect(tErr).toBeNull();
    expect(threads).toEqual([]);
    const { data: messages, error: mErr } = await sb.from('agent_messages').select('id').limit(1);
    expect(mErr).toBeNull();
    expect(messages).toEqual([]);
  });

  it('digest tables deny anonymous reads and writes', async () => {
    if (!url || !anonKey) {
      console.log('Skipping live digest RLS check: no Supabase env.');
      return;
    }
    const sb = createClient(url, anonKey);
    for (const table of ['agent_digest_unsubscribes', 'agent_digest_sends']) {
      const { data, error } = await sb.from(table).select('id').limit(1);
      expect(error).toBeNull();
      expect(data).toEqual([]);
      const { error: insErr } = await sb.from(table).insert({
        follower_user_id: '00000000-0000-0000-0000-000000000000',
        agent_id: '00000000-0000-0000-0000-000000000000',
      });
      expect(insErr).not.toBeNull();
    }
  });

});
