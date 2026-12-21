// The Findle Journal — data-driven posts (2026-11-24).
//
// Posts live in public.blog_posts (migration 20261124_blog_posts.sql) and
// are written ONLY by daily_blog.py (service role) from verified Findle
// data. The public site reads published rows through the anon client;
// RLS enforces published-only for anon/authenticated.
//
// SEO contract (Sam's standing rule): every post page carries a unique
// title of at most 60 characters and a meta description of at most 155,
// a self-canonical, and exactly one H1. The generator enforces the
// limits before insert; seoTitle()/clampDescription() here are the same
// rules expressed for the render side and the tests.

import { cache } from 'react';
import type { Metadata } from 'next';
import { supabase } from './supabase';

export const BLOG_TITLE_SUFFIX = ' | Findle';
export const SEO_TITLE_MAX = 60;
export const SEO_DESCRIPTION_MAX = 155;

export type BlogTopic = 'project-spotlight' | 'city-roundup' | 'buyer-education' | 'market-note';

export interface BlogSource {
  label: string;
  detail: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  description: string;
  body_md: string;
  topic: BlogTopic;
  source_project_ids: string[];
  sources: BlogSource[];
  verified_on: string | null;
  status: 'draft' | 'published';
  published_at: string | null;
  created_at: string;
  /** Phase 2 (Drive) posts only: meta title used verbatim as <title>. */
  metaTitle?: string | null;
  /** Phase 2 only: Open Graph title (falls back to the H1). */
  ogTitle?: string | null;
  /** Phase 2 only: per-post hero / OG image path (1200x630 WebP). */
  ogImage?: string | null;
  /** Phase 2 only: alt text for the hero / OG image. */
  ogImageAlt?: string | null;
  /** Phase 2 only: ready-made JSON-LD block bodies (raw JSON text, one per
      <script>), rendered verbatim instead of the generated Article block. */
  jsonLd?: string[] | null;
}

export const TOPIC_LABELS: Record<BlogTopic, string> = {
  'project-spotlight': 'Project Spotlight',
  'city-roundup': 'Market Roundup',
  'buyer-education': 'Buyer Guide',
  'market-note': 'Market Note',
};

/** Longest headline that still keeps the full <title> within the cap. */
export const HEADLINE_MAX = SEO_TITLE_MAX - BLOG_TITLE_SUFFIX.length;

const MONTHS =
  'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec';

/**
 * Fit a headline inside `max` characters without ever cutting mid-word.
 * A trailing date suffix ("(December 2026)", "· Dec 2026") is dropped
 * first — it is the least informative part — and only then is the
 * headline shortened, at a word boundary, with any dangling
 * punctuation or unclosed parenthesis removed.
 */
function stripDateSuffix(headline: string): string {
  return headline
    .replace(new RegExp(`\\s*\\((?:${MONTHS})\\.?\\s+\\d{4}\\)$`, 'i'), '')
    .replace(new RegExp(`\\s*[\u00b7\u2014\u2013-]\\s*(?:${MONTHS})\\.?\\s+\\d{4}$`, 'i'), '')
    .trim();
}

export function fitHeadline(headline: string, max: number = HEADLINE_MAX): string {
  const clean = headline.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const withoutDate = stripDateSuffix(clean);
  if (withoutDate.length <= max) return withoutDate;
  const cut = withoutDate.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  let fitted = (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim();
  // Never leave an unclosed "(December" fragment behind.
  if (fitted.lastIndexOf('(') > fitted.lastIndexOf(')')) {
    fitted = fitted.slice(0, fitted.lastIndexOf('(')).trim();
  }
  return fitted.replace(/[\s,;:·\u2014\u2013-]+$/u, '');
}

/** Full <title> for a post: headline (fitted, never mid-word) + suffix. */
export function seoTitle(headline: string): string {
  return `${fitHeadline(headline)}${BLOG_TITLE_SUFFIX}`;
}

/** Clamp a meta description to the SEO cap on a word boundary. */
export function clampDescription(text: string, max: number = SEO_DESCRIPTION_MAX): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/** URL slug from a headline: lowercase, hyphenated, no edge hyphens. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** Rough reading time for a markdown body, e.g. "4 min read". */
export function readingTime(bodyMd: string): string {
  const words = bodyMd.replace(/[#>*`[\]()|]/g, ' ').split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 200));
  return `${minutes} min read`;
}

/** "November 24, 2026" from an ISO timestamp/date, in UTC (no TZ drift). */
export function formatBlogDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Page metadata for a post. Phase 2 (Drive) posts carry their own meta
 * title / OG title / OG image in meta.json and use them verbatim (the
 * meta title is used as-is, without the site suffix, so it stays within
 * the 60-character cap). Daily posts have none of those fields and get
 * exactly the Phase 1 behaviour (seoTitle + default OG image).
 */
export function postMetadata(post: BlogPost): Metadata {
  const url = `https://www.findle.global/blogs/${post.slug}`;
  const images = post.ogImage
    ? [{ url: post.ogImage, width: 1200, height: 630, alt: post.ogImageAlt ?? post.title }]
    : [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle — Ask about any pre-con project in Ontario' }];
  // Batch 3 crawl fix: a "-2"/"-3" slug is a later edition of the same
  // headline (daily generator dedupes slugs, not titles), which produced
  // duplicate <title>s. Disambiguate with the edition month, staying
  // inside the 60-char cap by trimming the base headline if needed.
  // Edition suffixes are the generator's small dedupe numbers (-2, -3…).
  // A four-digit tail is a year, not an edition: matching it here cut
  // "…(December 2026)" mid-word to "…(De · Dec 2026" on the Toronto post.
  const edition = /-(\d{1,2})$/.exec(post.slug);
  let headline = post.title;
  if (edition && Number(edition[1]) >= 2 && post.published_at) {
    const d = new Date(post.published_at);
    if (!Number.isNaN(d.getTime())) {
      const mon = d.toLocaleDateString('en-CA', { month: 'short', year: 'numeric', timeZone: 'UTC' });
      const suffix = ` · ${mon}`;
      // Drop a trailing "(Month YYYY)" date first — the edition suffix
      // carries the date — then fit on a word boundary, never mid-word.
      headline = fitHeadline(stripDateSuffix(headline), HEADLINE_MAX - suffix.length) + suffix;
    }
  }
  return {
    title: post.metaTitle ?? seoTitle(headline),
    description: post.description,
    alternates: { canonical: url },
    openGraph: {
      title: post.ogTitle ?? post.title,
      description: post.description,
      url,
      type: 'article',
      publishedTime: post.published_at ?? undefined,
      images,
    },
  };
}

// ---------------------------------------------------------------------------
// Markdown subset parser (Journal redesign, Phase 1, 2026-12-01).
//
// daily_blog.py emits a deliberately small markdown subset; the Phase 2
// Drive posts use a slightly wider one. The parser covers both:
// paragraphs, "## " / "### " headings, "- " bullets, "1. " ordered
// lists, "> " blockquotes, tables (header + separator rows), "---"
// rules, **bold** / *italic* spans and [label](/path) links. It turns
// that into structured blocks so the page renders real React elements
// — no raw HTML injection anywhere.
//
// The parser supports "##" and "###" ONLY. A "# " H1 in body content is
// a content error: it is NOT silently demoted to an H2. detectBodyH1()
// flags the offending line numbers; the post page logs them server-side
// and the line renders as plain paragraph text (graceful degradation,
// never a second H1 on the page).
// ---------------------------------------------------------------------------

export interface InlineSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  href?: string;
}

export type BlogBlock =
  | { type: 'h2'; segments: InlineSegment[] }
  | { type: 'h3'; segments: InlineSegment[] }
  | { type: 'p'; segments: InlineSegment[] }
  | { type: 'ul'; items: InlineSegment[][] }
  | { type: 'ol'; items: InlineSegment[][] }
  | { type: 'blockquote'; lines: InlineSegment[][] }
  | { type: 'table'; headers: InlineSegment[][]; rows: InlineSegment[][][] }
  | { type: 'hr' };

// Bold first (so "**x**" is not read as an empty italic), then single
// "*" italics, then links. The italic alternative cannot match the
// inner "*" of a bold span because the bold alternative wins at the
// same start index.
const INLINE_RE = /(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(\[[^\]]+\]\([^)\s]+\))/g;

export function parseInline(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) segments.push({ text: text.slice(last, idx) });
    const token = match[0];
    if (token.startsWith('**')) {
      // Recurse into the span: a bold span may wrap a link — the daily
      // posts list projects as **[Name](/projects/slug)**. The inner
      // segments keep their href and gain the bold weight, so a bold
      // link renders as a real link (never raw markdown text).
      for (const s of parseInline(token.slice(2, -2))) {
        segments.push({ ...s, bold: true });
      }
    } else if (token.startsWith('*')) {
      for (const s of parseInline(token.slice(1, -1))) {
        segments.push({ ...s, italic: true });
      }
    } else {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (link) segments.push({ text: link[1], href: link[2] });
      else segments.push({ text: token });
    }
    last = idx + token.length;
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments.filter((s) => s.text.length > 0);
}

/** 1-based line numbers of any "# " H1 lines in body content. */
export function detectBodyH1(md: string): number[] {
  const lines: number[] = [];
  md.split('\n').forEach((rawLine, i) => {
    if (/^#\s/.test(rawLine.trim())) lines.push(i + 1);
  });
  return lines;
}

/** Plain text of a block (heading/paragraph/list first line), for matching. */
export function blockText(block: BlogBlock): string {
  switch (block.type) {
    case 'h2':
    case 'h3':
    case 'p':
      return block.segments.map((s) => s.text).join('');
    case 'ul':
    case 'ol':
      return block.items.map((item) => item.map((s) => s.text).join('')).join(' ');
    case 'blockquote':
      return block.lines.map((line) => line.map((s) => s.text).join('')).join(' ');
    case 'table':
      return [...block.headers, ...block.rows.flat()]
        .map((row) => row.map((s) => s.text).join(''))
        .join(' ');
    case 'hr':
      return '';
  }
}

const TABLE_SEPARATOR_CELL = /^:?-+:?$/;

/** Split one "| a | b |" table line into parsed cells (empty cells kept). */
function splitTableRow(line: string): InlineSegment[][] {
  let cells = line.trim();
  if (cells.startsWith('|')) cells = cells.slice(1);
  if (cells.endsWith('|')) cells = cells.slice(0, -1);
  return cells.split('|').map((cell) => parseInline(cell.trim()));
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line).map((segs) => segs.map((s) => s.text).join('').trim());
  return cells.length > 0 && cells.every((c) => TABLE_SEPARATOR_CELL.test(c));
}

export function parseMarkdownBlocks(md: string): BlogBlock[] {
  const lines = md.split('\n');
  const blocks: BlogBlock[] = [];
  let list: InlineSegment[][] | null = null;
  let ordered: InlineSegment[][] | null = null;
  let quote: InlineSegment[][] | null = null;
  const flushList = () => {
    if (list && list.length > 0) blocks.push({ type: 'ul', items: list });
    list = null;
  };
  const flushOrdered = () => {
    if (ordered && ordered.length > 0) blocks.push({ type: 'ol', items: ordered });
    ordered = null;
  };
  const flushQuote = () => {
    if (quote && quote.length > 0) blocks.push({ type: 'blockquote', lines: quote });
    quote = null;
  };
  const flushAll = () => {
    flushList();
    flushOrdered();
    flushQuote();
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      flushAll();
      continue;
    }
    // Table: header row followed by a separator row ("|---|---|").
    if (line.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1].trim())) {
      flushAll();
      const headers = splitTableRow(line);
      const rows: InlineSegment[][][] = [];
      i += 2; // skip the header + separator rows
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine.startsWith('|')) break;
        rows.push(splitTableRow(rowLine));
        i++;
      }
      i--; // the for-loop's i++ lands on the first non-table line
      blocks.push({ type: 'table', headers, rows });
      continue;
    }
    if (line === '---') {
      flushAll();
      blocks.push({ type: 'hr' });
    } else if (line.startsWith('### ')) {
      flushAll();
      blocks.push({ type: 'h3', segments: parseInline(line.slice(4).trim()) });
    } else if (line.startsWith('## ')) {
      flushAll();
      blocks.push({ type: 'h2', segments: parseInline(line.slice(3).trim()) });
    } else if (line.startsWith('# ')) {
      // Content error — flagged by detectBodyH1(), never demoted to H2.
      flushAll();
      blocks.push({ type: 'p', segments: parseInline(line.slice(2).trim()) });
    } else if (line.startsWith('> ')) {
      flushList();
      flushOrdered();
      if (!quote) quote = [];
      quote.push(parseInline(line.slice(2).trim()));
    } else if (/^\d+\.\s/.test(line)) {
      flushList();
      flushQuote();
      if (!ordered) ordered = [];
      ordered.push(parseInline(line.replace(/^\d+\.\s/, '').trim()));
    } else if (line.startsWith('- ')) {
      flushOrdered();
      flushQuote();
      if (!list) list = [];
      list.push(parseInline(line.slice(2).trim()));
    } else {
      flushAll();
      blocks.push({ type: 'p', segments: parseInline(line) });
    }
  }
  flushAll();
  return blocks;
}

/** The answer-first opening: the first paragraph block of the body. */
export function ledeBlock(blocks: BlogBlock[]): BlogBlock | null {
  return blocks.find((b) => b.type === 'p') ?? null;
}

/**
 * Split out the article's own "Next step" call to action, when it has
 * one — either an H2 section ("## Next step" through the next H2), or a
 * paragraph that opens with a bold "Next step:" label (the form the
 * Phase 2 Drive posts use). The paragraph need not be trailing: post 03
 * has Sources and a disclaimer after it, and the call to action still
 * belongs in the Next-step card. Returns the remaining blocks plus the
 * call-to-action blocks, or null when the article has no Next step.
 * Existing daily posts have none, so this changes nothing for them.
 */
export function extractNextStep(blocks: BlogBlock[]): {
  main: BlogBlock[];
  nextStep: BlogBlock[] | null;
} {
  const h2Idx = blocks.findIndex(
    (b) => b.type === 'h2' && /^next step\b/i.test(blockText(b).trim()),
  );
  if (h2Idx >= 0) {
    let end = blocks.length;
    for (let i = h2Idx + 1; i < blocks.length; i++) {
      if (blocks[i].type === 'h2') {
        end = i;
        break;
      }
    }
    return { main: [...blocks.slice(0, h2Idx), ...blocks.slice(end)], nextStep: blocks.slice(h2Idx, end) };
  }
  const pIdx = blocks.findIndex((b) => {
    if (b.type !== 'p') return false;
    const first = b.segments[0];
    return !!first?.bold && /^next step:?$/i.test(first.text.trim());
  });
  if (pIdx >= 0) {
    return {
      main: [...blocks.slice(0, pIdx), ...blocks.slice(pIdx + 1)],
      nextStep: [blocks[pIdx]],
    };
  }
  return { main: blocks, nextStep: null };
}

// ---------------------------------------------------------------------------
// Data access (server-side; anon client — RLS returns published rows only).
// ---------------------------------------------------------------------------

const POST_COLUMNS =
  'id, slug, title, description, body_md, topic, source_project_ids, sources, verified_on, status, published_at, created_at, meta_title, og_title, og_image, og_image_alt, json_ld';

/**
 * The Phase 2 columns come back from Supabase in snake_case; the
 * BlogPost interface carries them in camelCase (the preview JSONs use
 * camelCase too). Map at the fetch boundary so the live post page,
 * metadata and JSON-LD see exactly what the private preview showed.
 * Without this the stored meta title / OG image / JSON-LD would
 * silently fall back to the Phase 1 defaults on the live page.
 */
// SEO round 2: Toronto "-2" post lists differ from the original, so
// it is retitled (not merged) under a matching slug. DB row keeps its
// old slug; the render layer maps old -> new and next.config 301s.
export const BLOG_SLUG_OVERRIDES: Record<string, { slug: string; title: string }> = {
  'toronto-pre-con-8-new-projects-to-know-2': {
    slug: 'toronto-pre-con-8-more-new-projects-december-2026',
    title: 'Toronto Pre-Con: 8 More New Projects (December 2026)',
  },
};
export const BLOG_NEW_TO_OLD_SLUG: Record<string, string> = Object.fromEntries(
  Object.entries(BLOG_SLUG_OVERRIDES).map(([oldSlug, v]) => [v.slug, oldSlug]),
);

export function toBlogPost(row: Record<string, unknown>): BlogPost {
  const post = row as unknown as BlogPost;
  const override = BLOG_SLUG_OVERRIDES[post.slug];
  return {
    ...post,
    ...(override ? { slug: override.slug, title: override.title } : {}),
    metaTitle: (row['meta_title'] as string | null) ?? null,
    ogTitle: (row['og_title'] as string | null) ?? null,
    ogImage: (row['og_image'] as string | null) ?? null,
    ogImageAlt: (row['og_image_alt'] as string | null) ?? null,
    jsonLd: (row['json_ld'] as string[] | null) ?? null,
  };
}

export const fetchPublishedPosts = cache(async (): Promise<BlogPost[]> => {
  const { data, error } = await supabase
    .from('blog_posts')
    .select(POST_COLUMNS)
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(60);
  if (error || !data) return [];
  return (data as unknown as Record<string, unknown>[]).map(toBlogPost);
});

export const fetchPostBySlug = cache(async (slug: string): Promise<BlogPost | null> => {
  const { data, error } = await supabase
    .from('blog_posts')
    .select(POST_COLUMNS)
    .eq('slug', BLOG_NEW_TO_OLD_SLUG[slug] ?? slug)
    .eq('status', 'published')
    .maybeSingle();
  if (error || !data) return null;
  return toBlogPost(data as unknown as Record<string, unknown>);
});
