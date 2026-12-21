// B6/B7 (Phase B, 2026-11-30) — Findle-hosted image allowlist + project alt text.
//
// B6: listing photos arrive in the DB (c21_portal_listings.image_url) from
// dozens of hosts Findle does not control — 572 rows on
// precon-prod.s3.amazonaws.com, 1 on api.condomonk.ca, ~128 more spread
// across builder/portal/CDN hosts (full inventory:
// ~/workspace/findle-qa/site-fix-brief-2026-11-30/phase-b/b6-hotlinked-image-inventory.md).
// Per brief D8 there are no confirmed licensed renderings beyond what the
// site already serves from its own domain, so NO third-party listing image
// may be requested by any page: a disallowed src resolves to the neutral
// branded placeholder for the row's selling status instead. Do NOT
// download/re-host competitor images.
//
// Findle-controlled hosts (allowed):
// - relative paths served from findle.global itself (/images/..., /fallback-*.jpg)
// - Findle's own Supabase storage bucket
//   (dtmgulknjiogxnrcutgl.supabase.co — the Coming Soon / Now Selling
//   placeholders and the Nov 30 re-hosted project photos live here)
// - findle.global / www.findle.global absolute URLs
// - data: URIs (inline, no third-party request — 1 row, Wallaceton)
// Everything else — including api.condomonk.ca and every S3/CloudFront/
// builder-site host — is disallowed.
//
// The allowlist is enforced in SafeImage (the component every project
// photo renders through), so a new call site cannot regress it, and in
// resolveListingImageUrl() for the few plain <img>/poster/OG paths that
// do not go through SafeImage.
//
// B7: alt text is built here too, at component level — descriptive and
// specific ("New pre-construction homes at Royal Castlemore in Brampton
// by Umbria"), never the bare project title, never "image"/"project".
// Decorative images keep alt="" at their call site.

import { placeholderLocalPath } from './placeholder';

/** Findle's own Supabase storage host (project photos + placeholders). */
export const FINDLE_SUPABASE_HOST = 'dtmgulknjiogxnrcutgl.supabase.co';

/** True when the URL is served from a host Findle controls (or is inline). */
export function isFindleHostedImageUrl(src: string | null | undefined): boolean {
  if (!src) return false;
  const s = src.trim();
  if (!s) return false;
  if (s.startsWith('data:')) return true; // inline — no third-party request
  if (s.startsWith('/')) return true; // served from findle.global itself
  let host = '';
  try {
    host = new URL(s).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === FINDLE_SUPABASE_HOST) return true;
  if (host === 'findle.global' || host === 'www.findle.global') return true;
  return false;
}

/**
 * Resolve a listing image URL to something the page may actually request.
 * Returns the URL unchanged when Findle hosts it; otherwise the neutral
 * branded placeholder for the row's selling status (null for sold-out
 * rows, which get no graphic at all — Sam's call, Nov 30).
 * `fallback` overrides the placeholder (pass null to render nothing).
 */
export function resolveListingImageUrl(
  src: string | null | undefined,
  rawStatus?: string | null,
  fallback?: string | null,
): string | null {
  if (isFindleHostedImageUrl(src)) return (src as string).trim();
  if (fallback !== undefined) return fallback;
  return placeholderLocalPath(rawStatus);
}

/** Descriptive alt text for a project photo (B7). */
export function projectImageAlt(args: {
  title?: string | null;
  city?: string | null;
  developer?: string | null;
}): string {
  const title = (args.title || '').trim();
  const city = (args.city || '').trim();
  const developer = (args.developer || '').trim();
  if (!title) return 'New pre-construction homes in Ontario';
  let alt = `New pre-construction homes at ${title}`;
  if (city) alt += ` in ${city}`;
  if (developer) alt += ` by ${developer}`;
  return alt;
}
