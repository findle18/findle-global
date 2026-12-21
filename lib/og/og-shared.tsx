// D4 (site-fix brief, 2026-12-01) — shared OG-image helpers.
//
// One visual system for all 9 opengraph-image routes: Futuristic White
// tokens, the Findle mark (never re-typeset), subsetted Inter Tight /
// Inter binaries, band-safe price lines, and the D8 rendering rule
// (a project photo appears only when Findle already hosts it).
//
// Tokens: brief values bg #F6F8F9 / ink #0B1533. The canonical
// app/design-tokens.css uses #FFFFFF / #060D36 — visually negligible at
// OG scale; the brief's values are used here per the D4 research note
// (§3.2) and a later token pass can align them.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isFindleHostedImageUrl } from '../project-image';
import { COMING_SOON_URL, NOW_SELLING_URL } from '../placeholder';
import { displayStatus } from '../status';
import { parsePriceCents } from '../finance';
import {
  FINDLE_MARK_PNG,
  INTER_REGULAR,
  INTER_SEMIBOLD,
  INTER_TIGHT_BOLD,
  INTER_TIGHT_SEMIBOLD,
} from './og-assets';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_SIZE = { width: OG_WIDTH, height: OG_HEIGHT } as const;

export const OG_TOKENS = {
  bg: '#F6F8F9',
  ink: '#0B1533',
  body: '#101828',
  muted: '#667085',
  faint: '#475467',
  cyan: '#42E5F7',
  cyanDark: '#0E7490',
  white: '#FFFFFF',
} as const;

type OgFont = { name: string; data: ArrayBuffer; weight: 400 | 600 | 700; style: 'normal' };

let fontsCache: OgFont[] | null = null;

/** Decode an embedded base64 asset to a standalone ArrayBuffer. */
function b64ToArrayBuffer(b64: string): ArrayBuffer {
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

/** Inter Tight 600/700 + Inter 400/600, latin-subset static TTFs.
 *  D4 follow-up: the bytes are EMBEDDED (lib/og/og-assets.ts), not read
 *  from disk — fs.readFile(process.cwd(), ...) works locally and at build
 *  time, but Vercel serverless functions do not include dynamically-read
 *  files in the lambda bundle, so every force-dynamic OG route 500'd on
 *  the preview while static routes (prerendered at build) returned 200.
 *  Embedded bytes render identically in every runtime. */
export async function loadOgFonts(): Promise<OgFont[]> {
  if (fontsCache) return fontsCache;
  const fonts: OgFont[] = [
    { name: 'Inter Tight', data: b64ToArrayBuffer(INTER_TIGHT_SEMIBOLD), weight: 600, style: 'normal' },
    { name: 'Inter Tight', data: b64ToArrayBuffer(INTER_TIGHT_BOLD), weight: 700, style: 'normal' },
    { name: 'Inter', data: b64ToArrayBuffer(INTER_REGULAR), weight: 400, style: 'normal' },
    { name: 'Inter', data: b64ToArrayBuffer(INTER_SEMIBOLD), weight: 600, style: 'normal' },
  ];
  fontsCache = fonts;
  return fonts;
}

let logoCache: string | null = null;

/** The Findle constellation mark (navy→cyan, transparent) as a base64 data
 *  URI. Source: public/findle2.png (532 KB) resized to 288×288 and saved
 *  as lib/og/findle-mark.png (60 KB) — the full-size file alone would blow
 *  the 500 KB ImageResponse bundle limit, and 288px is 4× the largest
 *  display size (72px). NOTE: public/findle.png is the WHITE wordmark for
 *  dark backgrounds — invisible on the light OG background, do not use.
 *  D4 follow-up: embedded (lib/og/og-assets.ts) for the same lambda-fs
 *  reason as the fonts — see loadOgFonts. */
export async function loadLogoSrc(): Promise<string> {
  if (logoCache) return logoCache;
  logoCache = `data:image/png;base64,${FINDLE_MARK_PNG}`;
  return logoCache;
}

/** "$711,496" with en-CA grouping. Input is whole dollars. */
export function formatDollars(dollars: number): string {
  return `$${Math.round(dollars).toLocaleString('en-CA')}`;
}

/**
 * Band-safe "From $X" for a project price_text. parsePriceCents refuses
 * decade bands ("$700,000s") and status phrases, so a banded row returns
 * null and the caller prints "Pricing not yet published" — never a raw
 * price_text (it contains bands, TBA and status phrases) and never a
 * price basis (net/incl.) on the image.
 */
export function formatFromPrice(priceText: string | null | undefined): string | null {
  const cents = parsePriceCents(priceText);
  if (cents === null) return null;
  return `From ${formatDollars(cents / 100)}`;
}

/** Word-boundary truncation with an ellipsis; returns '' for empty input. */
export function truncateWords(text: string | null | undefined, maxChars: number): string {
  const s = (text || '').trim().replace(/\s+/g, ' ');
  if (!s || s.length <= maxChars) return s;
  const cut = s.slice(0, maxChars - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * D8 rendering rule: a project photo may appear in an OG image only when
 * the URL is already Findle-hosted AND is not one of the two generic
 * placeholder graphics stored as image_url (21 rows, Dec 1 2026).
 */
export function renderingEligible(imageUrl: string | null | undefined): boolean {
  if (!imageUrl) return false;
  const s = imageUrl.trim();
  if (!s) return false;
  if (s === COMING_SOON_URL || s === NOW_SELLING_URL) return false;
  return isFindleHostedImageUrl(s);
}

/**
 * This request's origin (preview host on preview, production host live).
 * Used to fetch public/ photos over HTTP when the lambda filesystem does
 * not have them. Falls back to the canonical origin outside a request
 * scope (build-time prerender).
 */
async function siteOrigin(): Promise<string> {
  try {
    const { headers } = await import('next/headers');
    const h = await headers();
    const host = h.get('host');
    if (host) {
      const proto =
        h.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
        (host.startsWith('localhost') ? 'http' : 'https');
      return `${proto}://${host}`;
    }
  } catch {
    // Not in a request scope — fall through to the canonical origin.
  }
  return 'https://www.findle.global';
}

/**
 * Resolve a rendering-eligible image_url to an <img>-ready data URI.
 * Relative paths are read from public/ when the file is on disk (local /
 * build) and otherwise fetched from this deployment's own origin (Vercel
 * lambda: public/ is on the CDN, not in the function bundle); Supabase
 * URLs are fetched once; data: URIs pass through. Returns null on any
 * failure — the caller falls back to the branded background, never throws.
 * Never called with a hotlink URL (guarded by renderingEligible).
 */
export async function fetchOgPhotoSrc(imageUrl: string): Promise<string | null> {
  const s = imageUrl.trim();
  try {
    if (s.startsWith('data:')) return s;
    if (s.startsWith('/')) {
      const ext = s.split('.').pop()?.toLowerCase();
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      try {
        const data = await readFile(join(process.cwd(), 'public', s.replace(/^\/+/, '')), 'base64');
        return `data:${mime};base64,${data}`;
      } catch {
        // Lambda filesystem: fetch the same file from this deployment.
        const origin = await siteOrigin();
        const res = await fetch(new URL(s, origin));
        if (!res.ok) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        return `data:${mime};base64,${buf.toString('base64')}`;
      }
    }
    const res = await fetch(s);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${contentType};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Status pill label + colours, from the shared displayStatus (lib/status). */
export function statusPill(rawStatus: string | null | undefined): { label: string; color: string } {
  const d = displayStatus(rawStatus);
  const label = d.label.toUpperCase();
  const color = d.status === 'SELLING' ? OG_TOKENS.cyanDark : OG_TOKENS.faint;
  return { label, color };
}

/** 1200×630 Futuristic White shell: logo top-left, cyan motif, findle.global footer. */
export function OgShell({
  logoSrc,
  children,
}: {
  logoSrc: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: OG_TOKENS.bg,
        color: OG_TOKENS.ink,
        fontFamily: 'Inter',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Cyan motif: 1px line + node, top-right, decorative only. */}
      <div
        style={{
          position: 'absolute',
          top: 64,
          right: 0,
          width: 320,
          height: 2,
          background: OG_TOKENS.cyan,
          display: 'flex',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 58,
          right: 320,
          width: 14,
          height: 14,
          borderRadius: 7,
          background: OG_TOKENS.cyan,
          display: 'flex',
        }}
      />
      {/* Logo top-left. */}
      <div style={{ display: 'flex', padding: '48px 64px 0 64px' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} width={72} height={72} style={{ display: 'flex' }} alt="" />
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          padding: '32px 64px 0 64px',
        }}
      >
        {children}
      </div>
      {/* Footer strip. */}
      <div
        style={{
          display: 'flex',
          padding: '0 64px 40px 64px',
          fontSize: 20,
          color: OG_TOKENS.muted,
        }}
      >
        findle.global
      </div>
    </div>
  );
}

/** Eyebrow line, e.g. "FINDLE GLOBAL · BRAMPTON". */
export function OgEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        fontSize: 20,
        letterSpacing: 3,
        color: OG_TOKENS.cyanDark,
        fontWeight: 600,
      }}
    >
      {children}
    </div>
  );
}

/** Status pill: white chip, coloured label. */
export function OgStatusPill({ rawStatus }: { rawStatus: string | null | undefined }) {
  const pill = statusPill(rawStatus);
  return (
    <div
      style={{
        display: 'flex',
        background: OG_TOKENS.white,
        borderRadius: 999,
        padding: '10px 20px',
        fontSize: 20,
        fontWeight: 600,
        letterSpacing: 1,
        color: pill.color,
      }}
    >
      {pill.label}
    </div>
  );
}

/**
 * Full-bleed branded title card: eyebrow, large title (max 2 lines),
 * optional descriptor / stats / price lines. Used by city, category,
 * guide, FAQ and tools OG images — one layout, no drift.
 */
export function OgTitleCard({
  logoSrc,
  eyebrow,
  title,
  titleSize = 72,
  descriptor,
  statsLine,
  priceLine,
}: {
  logoSrc: string;
  eyebrow: string;
  title: string;
  titleSize?: number;
  descriptor?: string | null;
  statsLine?: string | null;
  priceLine?: string | null;
}) {
  return (
    <OgShell logoSrc={logoSrc}>
      <OgEyebrow>{eyebrow}</OgEyebrow>
      <div
        style={{
          display: 'flex',
          fontFamily: 'Inter Tight',
          fontWeight: 700,
          fontSize: titleSize,
          lineHeight: 1.05,
          color: OG_TOKENS.ink,
          marginTop: 24,
        }}
      >
        {truncateWords(title, titleSize >= 80 ? 48 : 64)}
      </div>
      {statsLine ? (
        <div
          style={{
            display: 'flex',
            fontSize: 32,
            color: OG_TOKENS.body,
            marginTop: 28,
          }}
        >
          {statsLine}
        </div>
      ) : null}
      {priceLine ? (
        <div
          style={{
            display: 'flex',
            fontSize: 36,
            fontWeight: 600,
            color: OG_TOKENS.ink,
            marginTop: 16,
          }}
        >
          {priceLine}
        </div>
      ) : null}
      {descriptor ? (
        <div
          style={{
            display: 'flex',
            fontSize: 28,
            lineHeight: 1.4,
            color: OG_TOKENS.faint,
            marginTop: 24,
            maxWidth: 980,
          }}
        >
          {truncateWords(descriptor, 140)}
        </div>
      ) : null}
    </OgShell>
  );
}
