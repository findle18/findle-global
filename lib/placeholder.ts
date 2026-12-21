// Shared no-image placeholder selection (Flood Ontario, Nov 30 2026).
//
// A project with no builder image must never show a graphic that
// contradicts its selling status: Selling projects showed the "COMING
// SOON" placeholder (Royal Castlemore, Brampton — Sam's call, Nov 30).
// Every surface that falls back for a missing image_url must use
// placeholderImageUrl / placeholderLocalPath with the row's
// selling_status, never a hardcoded single placeholder.
//
// - SELLING (incl. "Selling Now", "ACTIVE", empty/unknown — same default
//   as lib/status.ts) -> NOW SELLING graphic.
// - COMING_SOON, REGISTRATION, ON_HOLD, CANCELLED, RESALE -> COMING SOON
//   graphic, the established generic no-image fallback.
// - SOLD_OUT -> NO graphic at all (Sam's call, Nov 30: "Remove"). Both
//   helpers return null; callers render the card without an image.
//   Only two graphics exist; a SOLD OUT variant was explicitly not made.
// - Rows that store a placeholder URL directly in image_url are updated
//   in the DB instead (5 Selling Now rows, Nov 30 2026); the code path
//   only covers NULL/empty image_url.

import { displayStatus } from './status';

export const COMING_SOON_URL =
  'https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/coming-soon/findle-coming-soon.jpg';

export const NOW_SELLING_URL =
  'https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/coming-soon/findle-now-selling.jpg';

/** Supabase-hosted placeholder for a row with no builder image.
 *  Null for a sold-out status — sold-out rows get no graphic at all
 *  (Sam's call, Nov 30: "Remove"). */
export function placeholderImageUrl(rawStatus?: string | null): string | null {
  const status = displayStatus(rawStatus).status;
  if (status === 'SOLD_OUT') return null;
  return status === 'SELLING' ? NOW_SELLING_URL : COMING_SOON_URL;
}

/**
 * Local public/ placeholder for a row with no builder image — same two
 * graphics as the Supabase URLs (public/fallback-navy.jpg IS the
 * Coming Soon graphic, SHA 7cb122a0; public/fallback-now-selling.jpg
 * is the Now Selling graphic, SHA e0f41da0). Use where the codebase
 * already falls back to a local path. Null for a sold-out status —
 * sold-out rows get no graphic at all (Sam's call, Nov 30: "Remove").
 */
export function placeholderLocalPath(rawStatus?: string | null): string | null {
  const status = displayStatus(rawStatus).status;
  if (status === 'SOLD_OUT') return null;
  return status === 'SELLING' ? '/fallback-now-selling.jpg' : '/fallback-navy.jpg';
}
