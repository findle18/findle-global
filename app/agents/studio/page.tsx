// Findle Experts — Social layer, Phase 2 (2026-11-25).
// /agents/studio — the agent's post composer. Gated: the signed-in user
// must own an agent profile (or be an admin). A post can be tagged to a
// real Findle project — the tag is picked from live listings search, so
// it always points at a project that exists. Media is a URL (image or
// video link), a GIF from the picker, or a video uploaded straight from
// the device (MP4/MOV/WebM, up to 100 MB) via /api/agents/upload.
// Editor (Phase 2): emoji picker, GIF search (Giphy — needs
// GIPHY_API_KEY, otherwise an honest "needs a key" state), image
// filters + text overlay with live preview, a royalty-free music
// library (Kevin MacLeod, CC-BY) + upload-your-own audio, and
// @mentions of other agents (recorded in agent_mentions, never
// counted as follows).
'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import {
  AUDIO_EXTENSIONS,
  DEFAULT_FILTER_VALUES,
  EMOJI_GROUPS,
  MAX_AUDIO_BYTES,
  MAX_VIDEO_BYTES,
  buildImageFilter,
  isOverlayPosition,
  mediaKindForUrl,
  parseMentions,
  type AgentMusicTrack,
  type AgentPost,
  type AgentProfile,
  type ImageFilterValues,
  type OverlayPosition,
} from '../../../lib/agents';
import { Avatar, PostCard } from '../AgentBits';
import { AGENT_STORAGE_QUOTA_BYTES } from '../../../lib/agent-side';

type ListingHit = { id: string; slug: string; title: string; city: string | null; price_text: string | null };
type AgentHit = { id: string; handle: string; display_name: string };

type UploadedVideo = { url: string; path: string; name: string; size: number };
type UploadedAudio = { url: string; path: string; name: string; size: number };
type GifHit = { id: string; title: string; url: string; preview: string };

const MAX_VIDEO_MB = Math.round(MAX_VIDEO_BYTES / (1024 * 1024));
const MAX_AUDIO_MB = Math.round(MAX_AUDIO_BYTES / (1024 * 1024));

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

export default function AgentStudioPage() {
  const router = useRouter();
  const [agent, setAgent] = useState<AgentProfile | null>(null);
  const [pfVideo, setPfVideo] = useState('');
  const [pfLanguages, setPfLanguages] = useState('');
  const [pfAreas, setPfAreas] = useState('');
  const [pfSpecialties, setPfSpecialties] = useState('');
  const [pfState, setPfState] = useState<'idle'|'saving'|'saved'|'error'>('idle');
  const [imports, setImports] = useState<{id:string;source:string;caption:string|null;media_url:string|null;permalink:string|null;status:string}[]>([]);
  const [impSource, setImpSource] = useState<'instagram'|'facebook'>('instagram');
  const [impUrl, setImpUrl] = useState('');
  const [impCaption, setImpCaption] = useState('');
  const [impState, setImpState] = useState<'idle'|'saving'|'error'>('idle');
  const [myPosts, setMyPosts] = useState<AgentPost[]>([]);
  const [mentionMap, setMentionMap] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [gateError, setGateError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [tagQuery, setTagQuery] = useState('');
  const [tagHits, setTagHits] = useState<ListingHit[]>([]);
  const [tag, setTag] = useState<ListingHit | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [likeCountByPost] = useState<Map<string, number>>(new Map());

  // Video upload (Phase 1) + audio upload (Phase 2) share the signed-URL flow.
  const [uploaded, setUploaded] = useState<UploadedVideo | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedAudio, setUploadedAudio] = useState<UploadedAudio | null>(null);
  const [audioProgress, setAudioProgress] = useState<number | null>(null);
  const [audioUploading, setAudioUploading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  // Per-agent storage quota (Phase 2): shown under the upload control
  // and enforced at mint time in /api/agents/upload.
  const [storageUsed, setStorageUsed] = useState<{ usedBytes: number; fileCount: number } | null>(null);

  // Editor: emoji, GIFs, filters, overlay, music, @mentions.
  const [showEmoji, setShowEmoji] = useState(false);
  const [gifQuery, setGifQuery] = useState('');
  const [gifHits, setGifHits] = useState<GifHit[]>([]);
  const [gifConfigured, setGifConfigured] = useState(true);
  const [gifSearching, setGifSearching] = useState(false);
  const [gifNotice, setGifNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<ImageFilterValues>(DEFAULT_FILTER_VALUES);
  const [overlayText, setOverlayText] = useState('');
  const [overlayPosition, setOverlayPosition] = useState<OverlayPosition>('bottom');
  const [musicTracks, setMusicTracks] = useState<AgentMusicTrack[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [mentionWord, setMentionWord] = useState<string | null>(null);
  const [mentionHits, setMentionHits] = useState<AgentHit[]>([]);

  useEffect(() => {
    async function gate() {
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
        if (!profile && !isAdmin(user)) {
          setGateError(
            'This account has no agent profile on Findle yet. Ask Sam Sharma Realty to set one up for you.',
          );
          return;
        }
        // Pending/suspended profiles cannot compose: their posts would
        // never be public (public read is active-only). Admins bypass.
        if (profile && (profile as AgentProfile).status !== 'active' && !isAdmin(user)) {
          setGateError(
            'Your agent profile is pending activation. Once an admin activates it, you can post from the Studio.',
          );
          return;
        }
        let mine: AgentProfile | null = null;
        if (profile) {
          mine = profile as AgentProfile;
        } else {
          // Admin without their own profile yet: load Sam's profile so the
          // studio still works for the first agent (Sam posts as himself).
          const { data: sam } = await supabase
            .from('agent_profiles')
            .select('*')
            .eq('handle', 'samsharma')
            .maybeSingle();
          if (sam) mine = sam as AgentProfile;
        }
        if (!mine) {
          setGateError('No agent profile exists yet — create one from the admin side first.');
          return;
        }
        setAgent(mine);
        setPfVideo(mine.intro_video_url || '');
        setPfLanguages((mine.languages || []).join(', '));
        setPfAreas((mine.areas_served || []).join(', '));
        setPfSpecialties((mine.specialties || []).join(', '));
        const { data } = await supabase
          .from('agent_posts')
          .select('*, music:agent_music_tracks!music_track_id(title, storage_url)')
          .eq('agent_id', mine.id)
          .order('created_at', { ascending: false })
          .limit(20);
        const rows = (data || []) as AgentPost[];
        setMyPosts(rows);
        const { data: impRows } = await supabase.from('agent_social_imports').select('*').eq('agent_id', mine.id).eq('status', 'pending').order('created_at', { ascending: false }).limit(20);
        setImports((impRows || []) as typeof imports);
        if (rows.length > 0) {
          const { data: mrows } = await supabase
            .from('agent_mentions')
            .select('post_id, mentioned:agent_profiles!mentioned_agent_id(handle)')
            .in(
              'post_id',
              rows.map((r) => r.id),
            );
          const map = new Map<string, string[]>();
          for (const r of (mrows || []) as { post_id: string; mentioned?: { handle?: string } }[]) {
            if (r.mentioned?.handle) {
              map.set(r.post_id, [...(map.get(r.post_id) || []), r.mentioned.handle]);
            }
          }
          setMentionMap(map);
        }
        const { data: tracks } = await supabase
          .from('agent_music_tracks')
          .select('*')
          .eq('is_active', true)
          .order('title');
        setMusicTracks((tracks || []) as AgentMusicTrack[]);
      } catch (err: any) {
        setGateError(err?.message || 'Could not open the studio.');
      } finally {
        setLoading(false);
      }
    }
    gate();
  }, [router]);

  useEffect(() => {
    async function loadQuota() {
      if (!agent) return;
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      try {
        const res = await fetch(`/api/agents/upload?agentId=${agent.id}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (res.ok) {
          const json = (await res.json()) as { usedBytes: number; fileCount: number };
          setStorageUsed({ usedBytes: json.usedBytes, fileCount: json.fileCount });
        }
      } catch {
        // Quota line stays hidden; uploads still enforce server-side.
      }
    }
    loadQuota().catch(() => undefined);
  }, [agent]);

  // Live project search for the tag — real listings only, newest first.
  useEffect(() => {
    const q = tagQuery.trim();
    if (q.length < 2) {
      setTagHits([]);
      return;
    }
    const t = setTimeout(() => {
      supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text')
        .ilike('title', `%${q}%`)
        .order('created_at', { ascending: false })
        .limit(6)
        .then(({ data }) => setTagHits((data || []) as ListingHit[]));
    }, 250);
    return () => clearTimeout(t);
  }, [tagQuery]);

  // GIF search — Giphy via /api/agents/gifs (key stays server-side).
  useEffect(() => {
    const q = gifQuery.trim();
    if (q.length < 2) {
      setGifHits([]);
      setGifNotice(null);
      return;
    }
    const t = setTimeout(() => {
      setGifSearching(true);
      fetch(`/api/agents/gifs?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d: { configured?: boolean; results?: GifHit[]; message?: string }) => {
          setGifConfigured(d.configured !== false);
          setGifHits(d.results || []);
          setGifNotice(d.message || (d.configured === false ? 'GIF search needs a Giphy API key.' : null));
        })
        .catch(() => setGifNotice('GIF search is unavailable right now.'))
        .finally(() => setGifSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [gifQuery]);

  // @mention autocomplete — the @word directly before the cursor.
  useEffect(() => {
    if (mentionWord === null || mentionWord.length < 1) {
      setMentionHits([]);
      return;
    }
    const t = setTimeout(() => {
      supabase
        .from('agent_profiles')
        .select('id, handle, display_name')
        .or(`handle.ilike.%${mentionWord}%,display_name.ilike.%${mentionWord}%`)
        .limit(5)
        .then(({ data }) => setMentionHits((data || []) as AgentHit[]));
    }, 200);
    return () => clearTimeout(t);
  }, [mentionWord]);

  function onBodyChange(value: string, cursor: number | null) {
    setBody(value);
    if (cursor === null) {
      setMentionWord(null);
      return;
    }
    const before = value.slice(0, cursor);
    const m = before.match(/@([A-Za-z0-9-]{1,40})$/);
    setMentionWord(m ? m[1] : null);
  }

  function insertAtCursor(text: string) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = body.slice(0, start) + text + body.slice(end);
    setBody(next);
    setMentionWord(null);
    setShowEmoji(false);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = start + text.length;
        el.setSelectionRange(pos, pos);
      }
    });
  }

  function pickMention(hit: AgentHit) {
    const el = bodyRef.current;
    const cursor = el?.selectionStart ?? body.length;
    const before = body.slice(0, cursor);
    const m = before.match(/@([A-Za-z0-9-]{1,40})$/);
    if (!m || m.index === undefined) return;
    const at = m.index;
    const next = body.slice(0, at) + `@${hit.handle} ` + body.slice(cursor);
    setBody(next);
    setMentionWord(null);
    setMentionHits([]);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = at + hit.handle.length + 2;
        el.setSelectionRange(pos, pos);
      }
    });
  }

  // Direct upload (video + audio): the file goes browser → Supabase
  // Storage on a signed URL minted by /api/agents/upload (Vercel caps
  // request bodies at 4.5 MB, so the bytes never travel through the
  // route). The route still authenticates and authorizes the mint; this
  // side validates the actual file before anything leaves the device.
  async function startUpload(file: File, kind: 'video' | 'audio') {
    if (!agent) return;
    const isAudio = kind === 'audio';
    const allowed = isAudio ? AUDIO_EXTENSIONS : ['mp4', 'mov', 'webm', 'm4v'];
    const maxBytes = isAudio ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
    const maxMb = isAudio ? MAX_AUDIO_MB : MAX_VIDEO_MB;
    if (isAudio) setAudioError(null);
    else setUploadError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const typeOk = isAudio
      ? file.type.startsWith('audio/') || (allowed as readonly string[]).includes(ext)
      : file.type.startsWith('video/') || (allowed as readonly string[]).includes(ext);
    if (!typeOk) {
      const msg = isAudio
        ? 'Pick an audio file — MP3, M4A, WAV or OGG.'
        : 'Pick a video file — MP4, MOV or WebM.';
      if (isAudio) setAudioError(msg);
      else setUploadError(msg);
      return;
    }
    if (file.size > maxBytes) {
      const msg = `That ${isAudio ? 'audio' : 'video'} is over the ${maxMb} MB limit.`;
      if (isAudio) setAudioError(msg);
      else setUploadError(msg);
      return;
    }
    if (isAudio) {
      setAudioUploading(true);
      setAudioProgress(0);
    } else {
      setUploading(true);
      setUploadProgress(0);
    }
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Sign in again — your session expired.');
      const mint = await fetch('/api/agents/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          agentId: agent.id,
          kind,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || (isAudio ? 'audio/mpeg' : 'video/mp4'),
        }),
      });
      const minted = await mint.json().catch(() => ({}));
      if (!mint.ok) throw new Error(minted?.error || 'Could not start the upload.');
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', minted.uploadUrl as string);
        xhr.setRequestHeader('Content-Type', file.type || (isAudio ? 'audio/mpeg' : 'video/mp4'));
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const pct = Math.round((e.loaded / e.total) * 100);
            if (isAudio) setAudioProgress(pct);
            else setUploadProgress(pct);
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Upload failed (status ${xhr.status}).`));
        };
        xhr.onerror = () => reject(new Error('Upload failed — check your connection and try again.'));
        xhr.send(file);
      });
      if (isAudio) {
        setUploadedAudio({
          url: minted.publicUrl as string,
          path: minted.path as string,
          name: (minted.fileName as string) || file.name,
          size: file.size,
        });
        setAudioProgress(null);
      } else {
        setUploaded({
          url: minted.publicUrl as string,
          path: minted.path as string,
          name: (minted.fileName as string) || file.name,
          size: file.size,
        });
        setUploadProgress(null);
      }
    } catch (err: any) {
      if (isAudio) {
        setAudioError(err?.message || 'Upload failed.');
        setAudioProgress(null);
      } else {
        setUploadError(err?.message || 'Upload failed.');
        setUploadProgress(null);
      }
    } finally {
      if (isAudio) {
        setAudioUploading(false);
        if (audioInputRef.current) audioInputRef.current.value = '';
      } else {
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  }

  async function removeUpload(kind: 'video' | 'audio') {
    if (!agent) return;
    const target = kind === 'audio' ? uploadedAudio : uploaded;
    if (!target) return;
    if (kind === 'audio') setUploadedAudio(null);
    else setUploaded(null);
    if (kind === 'audio') setAudioError(null);
    else setUploadError(null);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      await fetch('/api/agents/upload', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ agentId: agent.id, path: target.path }),
      });
    } catch {
      // Best effort: the file stays in the agent's own folder and harms
      // nothing if the delete fails; the post no longer references it.
    }
  }

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (!agent) return;
    const text = body.trim();
    if (text.length < 1 || text.length > 2000) {
      setNotice('Write something first — up to 2,000 characters.');
      return;
    }
    const media = uploaded ? uploaded.url : mediaUrl.trim();
    if (!uploaded && media && !/^https?:\/\//i.test(media)) {
      setNotice('The media link must start with http:// or https://.');
      return;
    }
    setPublishing(true);
    setNotice(null);
    try {
      const filterStr = buildImageFilter(filters);
      const isImageMedia =
        !!media && !uploaded && mediaKindForUrl(media) === 'image';
      const { data, error } = await supabase
        .from('agent_posts')
        .insert({
          agent_id: agent.id,
          body: text,
          media_url: media || null,
          media_kind: media ? (uploaded ? 'video' : mediaKindForUrl(media)) : 'link',
          project_slug: tag?.slug || null,
          project_title: tag?.title || null,
          music_track_id: selectedTrackId || null,
          music_url: uploadedAudio ? uploadedAudio.url : null,
          image_filter: isImageMedia && filterStr ? filterStr : null,
          overlay_text: isImageMedia && overlayText.trim() ? overlayText.trim() : null,
          overlay_position: isOverlayPosition(overlayPosition) ? overlayPosition : 'bottom',
        })
        .select('*, music:agent_music_tracks!music_track_id(title, storage_url)')
        .single();
      if (error) throw error;
      const posted = data as AgentPost;
      // Record @mentions of real agents (never the author themselves).
      let mentionFailed = false;
      const handles = parseMentions(text).filter((h) => h !== agent.handle);
      if (handles.length > 0) {
        const { data: targets } = await supabase
          .from('agent_profiles')
          .select('id, handle')
          .in('handle', handles);
        const rows = ((targets || []) as { id: string; handle: string }[]).map((t) => ({
          post_id: posted.id,
          mentioned_agent_id: t.id,
          mentioning_agent_id: agent.id,
        }));
        if (rows.length > 0) {
          const { error: mErr } = await supabase.from('agent_mentions').insert(rows);
          if (mErr) {
            mentionFailed = true;
          } else {
            setMentionMap((prev) => {
              const next = new Map(prev);
              next.set(
                posted.id,
                rows.map((r) => (targets || []).find((t) => t.id === r.mentioned_agent_id)?.handle || ''),
              );
              return next;
            });
          }
        }
      }
      setNotice(
        mentionFailed
          ? 'Published — but the @mentions could not be saved. The post itself is live.'
          : 'Published — your post is live on your profile and in the feed.',
      );
      setMyPosts((prev) => [posted, ...prev]);
      setBody('');
      setMediaUrl('');
      setUploaded(null);
      setUploadedAudio(null);
      setSelectedTrackId(null);
      setFilters(DEFAULT_FILTER_VALUES);
      setOverlayText('');
      setOverlayPosition('bottom');
      setTag(null);
      setTagQuery('');
      setGifQuery('');
      setGifHits([]);
    } catch (err: any) {
      setNotice(`Publish failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setPublishing(false);
    }
  }

  async function deletePost(id: string) {
    if (!confirm('Delete this post? Followers will no longer see it.')) return;
    const { error } = await supabase.from('agent_posts').delete().eq('id', id);
    if (error) {
      alert(`Delete failed: ${error.message}`);
      return;
    }
    setMyPosts((prev) => prev.filter((p) => p.id !== id));
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white flex items-center justify-center">
        <p className="text-[14px] text-[#9A9CA8]">Opening the studio…</p>
      </div>
    );
  }

  if (gateError || !agent) {
    return (
      <div className="min-h-screen bg-[#060D36] text-white">
        <main className="max-w-[700px] mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">Studio unavailable</h1>
          <p className="text-[14px] text-[#9A9CA8] mt-2">{gateError || 'No agent profile found.'}</p>
          <Link href="/agents/login" className="inline-block mt-6 px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold">
            Agent sign in →
          </Link>
        </main>
      </div>
    );
  }

  const filterStr = buildImageFilter(filters);
  const mediaKind = mediaUrl.trim() ? mediaKindForUrl(mediaUrl.trim()) : null;
  const showImageTools = !!uploaded || mediaKind === 'image';
  const previewFilter = showImageTools && filterStr ? filterStr : '';

  return (
    <div className="min-h-screen bg-[#060D36] text-white">
      <header className="bg-[#151C67] px-4 py-6">
        <div className="max-w-[900px] mx-auto flex items-center gap-4">
          <Avatar agent={agent} size={56} />
          <div className="flex-1 min-w-0">
            <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">
              Findle Experts · Studio
            </p>
            <h1 className="text-2xl font-bold">Posting as {agent.display_name}</h1>
            <p className="text-[13px] text-white/70">@{agent.handle} · your posts go live on your profile and in the feed.</p>
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <Link
              href={`/agents/${agent.handle}`}
              className="px-4 py-2.5 rounded-full bg-white/10 text-[13px] font-bold hover:bg-white/20 text-center"
            >
              View profile →
            </Link>
            <Link
              href="/agents/messages"
              className="px-4 py-2.5 rounded-full bg-white/10 text-[13px] font-bold hover:bg-white/20 text-center"
            >
              Messages
            </Link>
            <Link
              href="/agents/mentions"
              className="px-4 py-2.5 rounded-full bg-white/10 text-[13px] font-bold hover:bg-white/20 text-center"
            >
              @ Mentions
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-[900px] mx-auto px-4 py-6 space-y-6">
        <form onSubmit={publish} className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 space-y-3">
          <label className="block text-[13px] font-bold text-[#D9D9D9]">
            What are you sharing?
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => onBodyChange(e.target.value, e.target.selectionStart)}
              rows={4}
              maxLength={2000}
              placeholder="A video tour, a market update, a launch note — plain words, real facts. Prices and deposits come from the project you tag, never from memory. Type @ to mention another agent."
              className="mt-2 w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] resize-y"
            />
          </label>
          {mentionWord !== null && mentionHits.length > 0 && (
            <div className="bg-[#060D36] border border-[#263C6D] rounded-xl overflow-hidden">
              {mentionHits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => pickMention(h)}
                  className="block w-full text-left px-4 py-2.5 text-[14px] hover:bg-[#151C67] cursor-pointer"
                >
                  <span className="font-semibold">@{h.handle}</span>
                  <span className="text-[#9A9CA8]"> · {h.display_name}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-[#9A9CA8] flex-1">{body.length} / 2,000</span>
            <button
              type="button"
              onClick={() => setShowEmoji((s) => !s)}
              className="px-3 py-1.5 rounded-full bg-[#060D36] border border-[#263C6D] text-[13px] font-bold text-[#D9D9D9] hover:border-[#42E5F7] cursor-pointer"
            >
              Emoji
            </button>
          </div>
          {showEmoji && (
            <div className="bg-[#060D36] border border-[#263C6D] rounded-xl p-3 space-y-2">
              {EMOJI_GROUPS.map((g) => (
                <div key={g.label}>
                  <p className="text-[11px] font-bold text-[#9A9CA8] uppercase tracking-wider">{g.label}</p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {g.emojis.map((e) => (
                      <button
                        key={`${g.label}-${e}`}
                        type="button"
                        onClick={() => insertAtCursor(e)}
                        className="text-[22px] leading-none p-1.5 rounded-lg hover:bg-[#151C67] cursor-pointer"
                        aria-label={`Insert ${e}`}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <label className="block text-[13px] font-bold text-[#D9D9D9]">
            Media link (optional) — image or video URL
            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="https://… (YouTube, Instagram reel, or an image link)"
              className="mt-2 w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7]"
            />
          </label>

          <div>
            <p className="text-[13px] font-bold text-[#D9D9D9]">
              Or pick a GIF (optional)
            </p>
            <input
              type="text"
              value={gifQuery}
              onChange={(e) => setGifQuery(e.target.value)}
              placeholder="Search GIFs… (e.g. keys, sold, celebration)"
              className="mt-2 w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7]"
            />
            {!gifConfigured && gifQuery.trim().length >= 2 && (
              <p className="text-[13px] text-[#F2C14E] mt-2">
                GIF search needs a Giphy API key — ask Sam to add GIPHY_API_KEY to the server env.
              </p>
            )}
            {gifSearching && <p className="text-[12px] text-[#9A9CA8] mt-2">Searching GIFs…</p>}
            {gifNotice && gifConfigured && <p className="text-[13px] text-[#9A9CA8] mt-2">{gifNotice}</p>}
            {gifHits.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mt-2">
                {gifHits.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setMediaUrl(g.url);
                      setUploaded(null);
                      setGifHits([]);
                      setGifQuery('');
                    }}
                    className="rounded-xl overflow-hidden border border-[#263C6D] hover:border-[#42E5F7] cursor-pointer"
                    title={g.title || 'GIF'}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img decoding="async" src={g.preview} alt={g.title || 'GIF'} className="w-full h-[90px] object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-[13px] font-bold text-[#D9D9D9]">
              Or upload a video (optional) — MP4, MOV or WebM, up to {MAX_VIDEO_MB} MB
            </p>
            {storageUsed ? (
              <p className="text-[12px] text-[#9A9CA8] mt-1">
                Storage: {formatBytes(storageUsed.usedBytes)} of {formatBytes(AGENT_STORAGE_QUOTA_BYTES)}{' '}
                used ({storageUsed.fileCount} file{storageUsed.fileCount === 1 ? '' : 's'}). Uploads over
                the quota are refused.
              </p>
            ) : null}
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void startUpload(f, 'video');
              }}
            />
            {!uploaded && uploadProgress === null && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-2 px-4 py-2.5 rounded-full bg-[#0E144E] border border-[#42E5F7] text-[13px] font-bold text-[#42E5F7] hover:bg-[#42E5F7]/10 cursor-pointer disabled:opacity-60"
              >
                {uploading ? 'Starting upload…' : '⬆ Upload video'}
              </button>
            )}
            {uploadProgress !== null && (
              <div className="mt-2">
                <div className="h-2 rounded-full bg-[#060D36] border border-[#263C6D] overflow-hidden">
                  <div
                    className="h-full bg-[#42E5F7] transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <p className="text-[12px] text-[#9A9CA8] mt-1">Uploading… {uploadProgress}%</p>
              </div>
            )}
            {uploaded && (
              <div className="mt-2 flex items-center gap-2 bg-[#151C67] rounded-xl px-3 py-2 text-[13px]">
                <span className="font-bold flex-1 truncate">
                  ▶ {uploaded.name} · {formatBytes(uploaded.size)}
                </span>
                <button
                  type="button"
                  onClick={() => void removeUpload('video')}
                  className="text-[#9A9CA8] hover:text-white cursor-pointer"
                >
                  Remove ✕
                </button>
              </div>
            )}
            {uploaded && (
              <p className="text-[12px] text-[#9A9CA8] mt-1">
                This uploaded video will be used instead of the media link above.
              </p>
            )}
            {uploadError && <p className="text-[13px] text-red-400 mt-2">{uploadError}</p>}
          </div>

          {showImageTools && (
            <div className="bg-[#060D36] border border-[#263C6D] rounded-xl p-4 space-y-3">
              <p className="text-[13px] font-bold text-[#D9D9D9]">Edit the image</p>
              {(Object.keys(DEFAULT_FILTER_VALUES) as (keyof ImageFilterValues)[]).map((key) => {
                const min = key === 'saturate' ? 0 : key === 'grayscale' || key === 'sepia' ? 0 : 50;
                const max = key === 'saturate' ? 200 : key === 'grayscale' || key === 'sepia' ? 100 : 150;
                return (
                  <label key={key} className="block text-[12px] font-semibold text-[#9A9CA8]">
                    <span className="flex justify-between">
                      <span className="capitalize">{key}</span>
                      <span className="text-white">{filters[key]}%</span>
                    </span>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={filters[key]}
                      onChange={(e) => setFilters((f) => ({ ...f, [key]: Number(e.target.value) }))}
                      className="w-full accent-[#42E5F7]"
                    />
                  </label>
                );
              })}
              <label className="block text-[12px] font-semibold text-[#9A9CA8]">
                Text on the image (optional, up to 120 characters)
                <input
                  type="text"
                  value={overlayText}
                  maxLength={120}
                  onChange={(e) => setOverlayText(e.target.value)}
                  placeholder="e.g. Now selling in Brampton"
                  className="mt-1 w-full bg-[#0E144E] border border-[#263C6D] rounded-xl px-3 py-2 text-[14px] text-white outline-none focus:border-[#42E5F7]"
                />
              </label>
              {overlayText.trim() && (
                <label className="block text-[12px] font-semibold text-[#9A9CA8]">
                  Text position
                  <select
                    value={overlayPosition}
                    onChange={(e) =>
                      setOverlayPosition(isOverlayPosition(e.target.value) ? e.target.value : 'bottom')
                    }
                    className="mt-1 w-full bg-[#0E144E] border border-[#263C6D] rounded-xl px-3 py-2 text-[14px] text-white outline-none focus:border-[#42E5F7]"
                  >
                    <option value="top">Top</option>
                    <option value="center">Middle</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </label>
              )}
              {mediaKind === 'image' && mediaUrl.trim() && (
                <div className="relative rounded-xl overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img decoding="async"
                    src={mediaUrl.trim()}
                    alt="Preview"
                    className="w-full max-h-[300px] object-cover"
                    style={previewFilter ? { filter: previewFilter } : undefined}
                  />
                  {overlayText.trim() && (
                    <div
                      className={`absolute inset-x-0 px-4 py-2 flex ${
                        overlayPosition === 'top'
                          ? 'top-0 justify-center'
                          : overlayPosition === 'center'
                            ? 'top-1/2 -translate-y-1/2 justify-center'
                            : 'bottom-0 justify-center'
                      }`}
                    >
                      <span className="bg-black/60 text-white text-[16px] font-bold px-3 py-1.5 rounded-lg text-center">
                        {overlayText.trim()}
                      </span>
                    </div>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setFilters(DEFAULT_FILTER_VALUES);
                  setOverlayText('');
                  setOverlayPosition('bottom');
                }}
                className="text-[12px] font-bold text-[#42E5F7] hover:underline cursor-pointer"
              >
                Reset edits
              </button>
            </div>
          )}

          <div className="bg-[#060D36] border border-[#263C6D] rounded-xl p-4 space-y-2">
            <p className="text-[13px] font-bold text-[#D9D9D9]">Background music (optional)</p>
            {musicTracks.length === 0 ? (
              <p className="text-[13px] text-[#9A9CA8]">
                No music tracks in the library yet.
              </p>
            ) : (
              <div className="space-y-1">
                {musicTracks.map((t) => (
                  <div
                    key={t.id}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] ${
                      selectedTrackId === t.id ? 'bg-[#151C67] border border-[#42E5F7]' : 'bg-[#0E144E] border border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (previewTrackId === t.id) {
                          previewAudioRef.current?.pause();
                          setPreviewTrackId(null);
                        } else {
                          setPreviewTrackId(t.id);
                          if (previewAudioRef.current) {
                            previewAudioRef.current.src = t.storage_url;
                            void previewAudioRef.current.play().catch(() => undefined);
                          }
                        }
                      }}
                      className="text-[14px] cursor-pointer"
                      aria-label={previewTrackId === t.id ? 'Stop preview' : `Preview ${t.title}`}
                    >
                      {previewTrackId === t.id ? '⏸' : '▶'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTrackId(selectedTrackId === t.id ? null : t.id);
                        setUploadedAudio(null);
                      }}
                      className="flex-1 text-left cursor-pointer"
                    >
                      <span className="font-bold">{t.title}</span>
                      <span className="text-[#9A9CA8]"> · {t.artist} · {t.licence.split('—')[0].trim()}</span>
                    </button>
                    {selectedTrackId === t.id && <span className="text-[#42E5F7] font-bold">✓</span>}
                  </div>
                ))}
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <audio ref={previewAudioRef} preload="none" className="hidden" />
                <p className="text-[12px] text-[#9A9CA8]">
                  Royalty-free tracks — Kevin MacLeod, CC-BY 4.0. Attribution is shown on the post.
                </p>
              </div>
            )}
            <div>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,.mp3,.m4a,.wav,.ogg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void startUpload(f, 'audio');
                }}
              />
              {!uploadedAudio && audioProgress === null && (
                <button
                  type="button"
                  disabled={audioUploading}
                  onClick={() => audioInputRef.current?.click()}
                  className="mt-1 px-4 py-2 rounded-full bg-[#0E144E] border border-[#263C6D] text-[13px] font-bold text-[#D9D9D9] hover:border-[#42E5F7] cursor-pointer disabled:opacity-60"
                >
                  {audioUploading ? 'Starting upload…' : '⬆ Upload your own audio'}
                </button>
              )}
              {audioProgress !== null && (
                <div className="mt-2">
                  <div className="h-2 rounded-full bg-[#0E144E] border border-[#263C6D] overflow-hidden">
                    <div className="h-full bg-[#42E5F7] transition-all" style={{ width: `${audioProgress}%` }} />
                  </div>
                  <p className="text-[12px] text-[#9A9CA8] mt-1">Uploading audio… {audioProgress}%</p>
                </div>
              )}
              {uploadedAudio && (
                <div className="mt-2 flex items-center gap-2 bg-[#151C67] rounded-xl px-3 py-2 text-[13px]">
                  <span className="font-bold flex-1 truncate">
                    ♫ {uploadedAudio.name} · {formatBytes(uploadedAudio.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeUpload('audio')}
                    className="text-[#9A9CA8] hover:text-white cursor-pointer"
                  >
                    Remove ✕
                  </button>
                </div>
              )}
              {uploadedAudio && (
                <p className="text-[12px] text-[#9A9CA8] mt-1">
                  Your audio will be used instead of a library track. Only use music you have the right to share.
                </p>
              )}
              {audioError && <p className="text-[13px] text-red-400 mt-2">{audioError}</p>}
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-bold text-[#D9D9D9]">
              Tag a project (optional) — search live Findle listings
              <input
                type="text"
                value={tagQuery}
                onChange={(e) => {
                  setTagQuery(e.target.value);
                  setTag(null);
                }}
                placeholder="Start typing a project name…"
                className="mt-2 w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7]"
              />
            </label>
            {tag && (
              <div className="mt-2 flex items-center gap-2 bg-[#151C67] rounded-xl px-3 py-2 text-[13px]">
                <span className="font-bold flex-1 truncate">
                  Tagged: {tag.title} {tag.city ? `· ${tag.city}` : ''} {tag.price_text ? `· ${tag.price_text}` : ''}
                </span>
                <button type="button" onClick={() => setTag(null)} className="text-[#9A9CA8] hover:text-white cursor-pointer">
                  Remove ✕
                </button>
              </div>
            )}
            {tagHits.length > 0 && !tag && (
              <div className="mt-2 bg-[#060D36] border border-[#263C6D] rounded-xl overflow-hidden">
                {tagHits.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setTag(h);
                      setTagQuery(h.title);
                      setTagHits([]);
                    }}
                    className="block w-full text-left px-4 py-3 text-[14px] hover:bg-[#151C67] cursor-pointer"
                  >
                    <span className="font-semibold">{h.title}</span>
                    <span className="text-[#9A9CA8]"> · {h.city || 'Ontario'}{h.price_text ? ` · ${h.price_text}` : ''}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {notice && <p className="text-[13px] text-[#42E5F7]">{notice}</p>}
          <button
            type="submit"
            disabled={publishing}
            className="w-full py-3 rounded-full bg-[#42E5F7] text-[#060D36] font-bold text-[15px] hover:brightness-110 cursor-pointer disabled:opacity-60"
          >
            {publishing ? 'Publishing…' : 'Publish post'}
          </button>
          <p className="text-[12px] text-[#9A9CA8] text-center">
            Posts are public on Findle. Keep prices and dates to what the builder has published.
          </p>
        </form>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 space-y-3">
          <h2 className="text-xl font-bold">Your public profile</h2>
          <p className="text-[13px] text-[#9A9CA8]">Intro video, languages, areas served and specialties show on your profile. Verified Pro and Featured are subscription-gated (waitlist on your profile) — they cannot be self-granted.</p>
          <input value={pfVideo} onChange={(e) => setPfVideo(e.target.value)} placeholder="Intro video URL (mp4 or YouTube/Vimeo link)" className="w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]" />
          <input value={pfLanguages} onChange={(e) => setPfLanguages(e.target.value)} placeholder="Languages, comma separated (only ones you speak)" className="w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]" />
          <input value={pfAreas} onChange={(e) => setPfAreas(e.target.value)} placeholder="Areas served, comma separated" className="w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]" />
          <input value={pfSpecialties} onChange={(e) => setPfSpecialties(e.target.value)} placeholder="Specialties, comma separated" className="w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]" />
          {pfState === 'saved' && <p className="text-[13px] text-[#42E5F7] font-semibold">Profile saved.</p>}
          {pfState === 'error' && <p className="text-[13px] text-red-400">Could not save — video must be an http(s) link.</p>}
          <button
            onClick={async () => {
              if (!agent) return;
              const video = pfVideo.trim();
              if (video && !/^https?:\/\//i.test(video)) { setPfState('error'); return; }
              setPfState('saving');
              const parse = (raw: string) => [...new Set(raw.split(',').map((v) => v.trim().slice(0, 60)).filter(Boolean))].slice(0, 12);
              const { error: e } = await supabase.from('agent_profiles').update({
                intro_video_url: video || null,
                languages: parse(pfLanguages),
                areas_served: parse(pfAreas),
                specialties: parse(pfSpecialties),
              }).eq('id', agent.id);
              setPfState(e ? 'error' : 'saved');
            }}
            disabled={pfState === 'saving'}
            className="px-5 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] font-bold text-[14px] cursor-pointer disabled:opacity-60"
          >
            {pfState === 'saving' ? 'Saving…' : 'Save profile'}
          </button>
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 space-y-3">
          <h2 className="text-xl font-bold">Social updates → your profile</h2>
          <p className="text-[13px] text-[#9A9CA8]">Instagram/Facebook imports land here as <b>pending</b>. Nothing auto-publishes — a post reaches your Findle profile only when you approve it. Automatic sync switches on after Meta app review; until then, paste a post link to queue it.</p>
          <div className="flex flex-wrap gap-2">
            <select value={impSource} onChange={(e) => setImpSource(e.target.value as 'instagram'|'facebook')} className="bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]">
              <option value="instagram">Instagram</option>
              <option value="facebook">Facebook</option>
            </select>
            <input value={impUrl} onChange={(e) => setImpUrl(e.target.value)} placeholder="Post link (instagram.com/p/… or facebook.com/…)" className="flex-1 min-w-[200px] bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]" />
          </div>
          <input value={impCaption} onChange={(e) => setImpCaption(e.target.value)} placeholder="Caption (optional)" className="w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px]" />
          {impState === 'error' && <p className="text-[13px] text-red-400">Could not queue — check the link (already queued posts are skipped).</p>}
          <button
            onClick={async () => {
              if (!agent || !/^https?:\/\//i.test(impUrl.trim())) { setImpState('error'); return; }
              setImpState('saving');
              const { data, error: e } = await supabase.from('agent_social_imports').insert({
                agent_id: agent.id, source: impSource, external_id: impUrl.trim(),
                caption: impCaption.trim() || null, permalink: impUrl.trim(), status: 'pending',
              }).select('*').single();
              if (e || !data) { setImpState('error'); return; }
              setImports([data as typeof imports[number], ...imports]);
              setImpUrl(''); setImpCaption(''); setImpState('idle');
            }}
            disabled={impState === 'saving'}
            className="px-5 py-2.5 rounded-full bg-white text-[#060D36] font-bold text-[14px] cursor-pointer disabled:opacity-60"
          >
            Queue for approval
          </button>
          {imports.length === 0 ? (
            <p className="text-[13px] text-[#9A9CA8]">No pending social updates.</p>
          ) : imports.map((im) => (
            <div key={im.id} className="border border-[#263C6D] rounded-xl p-3 space-y-2">
              <p className="text-[13px]"><b className="capitalize">{im.source}</b> · pending approval</p>
              {im.caption && <p className="text-[14px]">{im.caption}</p>}
              {im.permalink && <a href={im.permalink} target="_blank" rel="noreferrer" className="text-[13px] text-[#42E5F7] break-all">{im.permalink}</a>}
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    if (!agent) return;
                    const { error: e } = await supabase.from('agent_posts').insert({
                      agent_id: agent.id,
                      body: im.caption || `Shared from ${im.source}: ${im.permalink || ''}`,
                      media_url: im.media_url || im.permalink, media_kind: im.media_url ? 'image' : (im.permalink?.includes('/reel/') ? 'video' : 'link'),
                    });
                    if (e) return;
                    await supabase.from('agent_social_imports').update({ status: 'published' }).eq('id', im.id);
                    setImports(imports.filter((x) => x.id !== im.id));
                  }}
                  className="px-4 py-2 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer"
                >Approve → publish to profile</button>
                <button
                  onClick={async () => {
                    await supabase.from('agent_social_imports').update({ status: 'rejected' }).eq('id', im.id);
                    setImports(imports.filter((x) => x.id !== im.id));
                  }}
                  className="px-4 py-2 rounded-full bg-white text-[#060D36] text-[13px] font-bold cursor-pointer"
                >Reject</button>
              </div>
            </div>
          ))}
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-bold">Your posts ({myPosts.length})</h2>
          {myPosts.length === 0 ? (
            <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-8 text-center text-[14px] text-[#9A9CA8]">
              No posts yet — your first post is one publish away.
            </div>
          ) : (
            myPosts.map((p) => (
              <div key={p.id} className="relative">
                <PostCard
                  post={p}
                  agent={agent}
                  likeCount={likeCountByPost.get(p.id) || 0}
                  liked={false}
                  mentionedHandles={mentionMap.get(p.id)}
                />
                <button
                  onClick={() => deletePost(p.id)}
                  className="absolute top-4 right-4 px-3 py-1.5 rounded-full bg-[#060D36] border border-[#263C6D] text-[12px] font-bold text-red-400 hover:border-red-400 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ))
          )}
        </section>
      </main>
    </div>
  );
}
