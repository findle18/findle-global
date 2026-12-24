// Findle Experts — Social layer, Phase 1 (2026-11-25).
// Types + pure, unit-tested helpers for agent profiles, posts, follows
// and the "most helpful" leaderboard. No I/O here: every figure the UI
// shows comes from stored rows (or is labelled as an example).

export type AgentSocials = {
  instagram?: string;
  facebook?: string;
  linkedin?: string;
  tiktok?: string;
  youtube?: string;
  x?: string;
  website?: string;
};

export type AgentProfile = {
  id: string;
  user_id: string | null;
  handle: string;
  display_name: string;
  tagline: string | null;
  bio: string | null;
  brokerage: string | null;
  phone: string | null;
  email_public: string | null;
  avatar_url: string | null;
  socials: AgentSocials;
  is_featured: boolean;
  /** Lifecycle: 'pending' (signup, invisible) | 'active' | 'suspended'.
   *  Optional in the type only so older object literals still compile;
   *  every stored row carries it (NOT NULL DEFAULT 'active'). */
  status?: string;
  created_at: string;
  // Profile upgrade (2026-12-24): items 1,2,4,7,11,12,13.
  intro_video_url?: string | null;
  languages?: string[];
  areas_served?: string[];
  specialties?: string[];
  identity_verified?: boolean;
  brokerage_verified?: boolean;
  subscription_status?: string;
  subscription_expires_at?: string | null;
  featured_city?: string | null;
  featured_until?: string | null;
};

export type AgentReview = {
  id: string;
  agent_id: string;
  reviewer_name: string;
  rating: number;
  body: string;
  status: string;
  created_at: string;
};

/** Profile complete enough for Verified Pro: photo, brokerage, bio, areas. */
export function isProfileComplete(a: AgentProfile): boolean {
  return Boolean(a.avatar_url && a.brokerage && a.bio && (a.areas_served?.length ?? 0) > 0);
}

/**
 * Verified Pro (item 12): badge ONLY with an active, unexpired
 * subscription AND identity + brokerage verified AND a complete
 * profile. Cancel/expire removes it. Pricing is gated (waitlist) —
 * no agent can self-grant this (DB guard trigger).
 */
export function isVerifiedPro(a: AgentProfile, now: Date = new Date()): boolean {
  if (a.subscription_status !== 'active') return false;
  if (a.subscription_expires_at && new Date(a.subscription_expires_at) <= now) return false;
  return Boolean(a.identity_verified && a.brokerage_verified && isProfileComplete(a));
}

/** Featured city sponsor (item 11): labelled, only while paid term runs. */
export function isFeaturedSponsor(a: AgentProfile, now: Date = new Date()): boolean {
  return Boolean(a.featured_city && a.featured_until && new Date(a.featured_until) > now);
}

/** Honest review summary from approved reviews only; null when none. */
export function reviewSummary(reviews: AgentReview[]): { count: number; average: number } | null {
  const approved = reviews.filter((r) => r.status === 'approved');
  if (approved.length === 0) return null;
  const average = approved.reduce((sum, r) => sum + r.rating, 0) / approved.length;
  return { count: approved.length, average: Math.round(average * 10) / 10 };
}

/** Clean a comma list from the studio editor: trim, dedupe, cap. */
export function parseTagList(raw: string, max = 12): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const v = part.trim().slice(0, 60);
    if (v) seen.add(v);
    if (seen.size >= max) break;
  }
  return [...seen];
}

export type AgentPost = {
  id: string;
  agent_id: string;
  body: string;
  media_url: string | null;
  media_kind: 'image' | 'video' | 'link';
  project_slug: string | null;
  project_title: string | null;
  music_track_id: string | null;
  music_url: string | null;
  image_filter: string | null;
  overlay_text: string | null;
  overlay_position: 'top' | 'center' | 'bottom';
  created_at: string;
  /** Joined library-track row when the post query embeds it. */
  music?: { title: string; storage_url: string } | null;
};

export type AgentMusicTrack = {
  id: string;
  title: string;
  artist: string;
  source_url: string;
  licence: string;
  storage_url: string;
  is_active: boolean;
  created_at: string;
};

export type AgentMention = {
  id: string;
  post_id: string;
  mentioned_agent_id: string;
  mentioning_agent_id: string;
  created_at: string;
};

export type AgentThread = {
  id: string;
  agent_id: string;
  client_user_id: string;
  client_name: string | null;
  client_email: string | null;
  last_message_at: string;
  created_at: string;
};

export type AgentMessage = {
  id: string;
  thread_id: string;
  sender_user_id: string;
  sender_role: 'agent' | 'client';
  body: string;
  created_at: string;
};

export type AgentWithCounts = AgentProfile & {
  followerCount: number;
  postCount: number;
  likeCount: number;
};

export const SOCIAL_LABELS: { key: keyof AgentSocials; label: string }[] = [
  { key: 'instagram', label: 'Instagram' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'tiktok', label: 'TikTok' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'x', label: 'X' },
  { key: 'website', label: 'Website' },
];

/** Handles are the public URL slug: lowercase letters, digits, hyphens. */
export function isValidHandle(handle: string): boolean {
  return /^[a-z0-9][a-z0-9-]{2,39}$/.test(handle);
}

export function normalizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Keep only known social keys, and only http(s) URLs — never javascript:. */
export function normalizeSocials(raw: unknown): AgentSocials {
  if (!raw || typeof raw !== 'object') return {};
  const out: AgentSocials = {};
  for (const { key } of SOCIAL_LABELS) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v === 'string' && /^https?:\/\//i.test(v.trim())) {
      out[key] = v.trim();
    }
  }
  return out;
}

/**
 * "Most helpful" score — visibility from contribution, not ad spend.
 * Documented formula, computed from stored rows only:
 *   5 points per post + 2 per like received + 1 per follower.
 * A brand-new agent scores 0 — shown honestly, never padded.
 */
export function leaderboardScore(a: {
  postCount: number;
  likeCount: number;
  followerCount: number;
}): number {
  return a.postCount * 5 + a.likeCount * 2 + a.followerCount;
}

export function rankAgents<T extends AgentWithCounts>(agents: T[]): T[] {
  return [...agents].sort((a, b) => {
    const diff = leaderboardScore(b) - leaderboardScore(a);
    if (diff !== 0) return diff;
    return a.display_name.localeCompare(b.display_name);
  });
}

/** A post tag must point at a real Findle project slug the studio verified. */
export function isValidProjectTag(
  slug: string | null | undefined,
  knownSlugs: Set<string>,
): boolean {
  if (!slug) return true; // untagged posts are fine
  return knownSlugs.has(slug);
}

/** Media kind for a pasted URL: video hosts are embedded as video links. */
export function mediaKindForUrl(url: string): 'image' | 'video' | 'link' {
  const u = url.toLowerCase();
  if (/\.(mp4|mov|webm|m4v)(\?|$)/.test(u)) return 'video';
  if (/youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com\/(reel|p)\//.test(u))
    return 'video';
  if (/\.(jpg|jpeg|png|gif|webp|avif)(\?|$)/.test(u)) return 'image';
  return 'link';
}

/** Direct video upload — Studio file picker limits (shared by route + UI). */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
export const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm', 'm4v'] as const;

/** Direct audio upload for a post's background music — same signed-URL flow. */
export const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB
export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'wav', 'ogg'] as const;

/** True when the URL points at a video file that plays inline in a <video> tag. */
export function isDirectVideoFile(url: string): boolean {
  return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url.trim());
}

/** True when the URL points at an audio file that plays inline in an <audio> tag. */
export function isDirectAudioFile(url: string): boolean {
  return /\.(mp3|m4a|wav|ogg)(\?|$)/i.test(url.trim());
}

// ---------------------------------------------------------------------------
// Studio editor — image filters, text overlay, @mentions, emoji.
// ---------------------------------------------------------------------------

export type ImageFilterValues = {
  brightness: number; // 50–150, default 100
  contrast: number; // 50–150, default 100
  saturate: number; // 0–200, default 100
  grayscale: number; // 0–100, default 0
  sepia: number; // 0–100, default 0
};

export const DEFAULT_FILTER_VALUES: ImageFilterValues = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  grayscale: 0,
  sepia: 0,
};

/**
 * Builds the CSS filter string stored on the post. Only non-default
 * sliders are emitted, so an untouched image stores an empty string.
 */
export function buildImageFilter(v: ImageFilterValues): string {
  const parts: string[] = [];
  if (v.brightness !== 100) parts.push(`brightness(${Math.round(v.brightness)}%)`);
  if (v.contrast !== 100) parts.push(`contrast(${Math.round(v.contrast)}%)`);
  if (v.saturate !== 100) parts.push(`saturate(${Math.round(v.saturate)}%)`);
  if (v.grayscale !== 0) parts.push(`grayscale(${Math.round(v.grayscale)}%)`);
  if (v.sepia !== 0) parts.push(`sepia(${Math.round(v.sepia)}%)`);
  return parts.join(' ');
}

const SAFE_FILTER_RE =
  /^(?:(?:brightness|contrast|saturate)\(\d{1,3}%\)|(?:grayscale|sepia)\(\d{1,3}%\))(?: (?:(?:brightness|contrast|saturate)\(\d{1,3}%\)|(?:grayscale|sepia)\(\d{1,3}%\)))*$/;

/**
 * Allowlist check before a stored filter string is ever applied as a
 * style — a hand-edited row can only ever produce these five functions
 * with plain percentages, never an arbitrary CSS value.
 */
export function isSafeImageFilter(s: string | null | undefined): boolean {
  if (!s) return true;
  const t = s.trim();
  if (t === '') return true;
  return SAFE_FILTER_RE.test(t);
}

export const OVERLAY_POSITIONS = ['top', 'center', 'bottom'] as const;
export type OverlayPosition = (typeof OVERLAY_POSITIONS)[number];

export function isOverlayPosition(v: string | null | undefined): v is OverlayPosition {
  return v === 'top' || v === 'center' || v === 'bottom';
}

/** Handles @mentioned in a post body — deduped, lowercase, valid slugs only. */
export function parseMentions(body: string): string[] {
  const found = new Set<string>();
  for (const m of body.matchAll(/@([a-z0-9][a-z0-9-]{2,39})/gi)) {
    found.add(m[1].toLowerCase());
  }
  return [...found];
}

export type BodyPart = { text: string } | { handle: string };

/**
 * Splits a post body into plain-text and @mention parts. Only handles
 * present in `knownHandles` become links — an @word that is not a real
 * agent stays plain text, never a dead link.
 */
export function splitBodyByMentions(body: string, knownHandles: Set<string>): BodyPart[] {
  const parts: BodyPart[] = [];
  const re = /@([a-z0-9][a-z0-9-]{2,39})/gi;
  let last = 0;
  for (const m of body.matchAll(re)) {
    const handle = m[1].toLowerCase();
    const idx = m.index ?? 0;
    if (!knownHandles.has(handle)) continue;
    if (idx > last) parts.push({ text: body.slice(last, idx) });
    parts.push({ handle });
    last = idx + m[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  if (parts.length === 0) parts.push({ text: body });
  return parts;
}

/** Curated emoji set for the composer — no external dependency. */
export const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  {
    label: 'Faces',
    emojis: ['😀', '😄', '😁', '😂', '🤣', '😊', '😍', '🤩', '😎', '🥳', '🤔', '😅', '🙌', '👏', '👍', '🙏', '💪', '🔥', '✨', '🎉'],
  },
  {
    label: 'Homes',
    emojis: ['🏡', '🏠', '🔑', '🏢', '🏘️', '📍', '🗝️', '🚪', '🛋️', '🌇', '🏗️', '📐', '🌳', '🚗'],
  },
  {
    label: 'Money',
    emojis: ['💰', '💵', '📈', '📊', '💳', '🏦', '💸', '✅', '📝', '🤝', '💎', '🎯'],
  },
  {
    label: 'Celebrate',
    emojis: ['🎉', '🥳', '🎊', '🎈', '🍾', '⭐', '🌟', '💯', '🚀', '❤️', '💙', '🙌'],
  },
];
