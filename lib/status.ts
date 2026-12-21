// Shared selling-status normalisation (FND-002).
//
// The DB `selling_status` column holds 29 free-text values
// ("Selling Now", "ACTIVE", "Launching Soon", "Coming soon - Nov 10", ...).
// Every surface must render one of these seven display statuses, so a
// project can never show "ACTIVE" next to a "Coming soon" price again.
// Dated/qualified suffixes ("Coming soon - Nov 10") become `note`.
//
// Used by ListingCard and the detail page — the only two places a status
// badge is rendered.

export type DisplayStatus =
  | 'COMING_SOON'
  | 'REGISTRATION'
  | 'SELLING'
  | 'SOLD_OUT'
  | 'ON_HOLD'
  | 'CANCELLED'
  | 'RESALE';

export interface DisplayStatusResult {
  status: DisplayStatus;
  /** Short badge label, e.g. "Coming soon". */
  label: string;
  /** Dated/qualified suffix, e.g. "Nov 10" — null when there is none. */
  note: string | null;
}

const LABELS: Record<DisplayStatus, string> = {
  COMING_SOON: 'Coming soon',
  REGISTRATION: 'Registration',
  SELLING: 'Selling',
  SOLD_OUT: 'Sold out',
  ON_HOLD: 'On hold',
  CANCELLED: 'Cancelled',
  RESALE: 'Resale',
};

function result(status: DisplayStatus, note: string | null = null): DisplayStatusResult {
  return { status, label: LABELS[status], note };
}

/** Remainder of `raw` after removing `base`, with separators trimmed. */
function noteFrom(raw: string, base: RegExp): string | null {
  const rest = raw
    .replace(base, '')
    .replace(/^[\s\-–—/:]+|[\s\-–—/:]+$/g, '')
    .trim();
  return rest || null;
}

export function displayStatus(raw?: string | null): DisplayStatusResult {
  const s = (raw || '').trim();
  const lower = s.toLowerCase();

  // Empty / unknown: default to Selling. Known gap: METRO PARK
  // (b7dedda6-596b-4014-9af1-ff76acc438c4) has an empty selling_status in
  // the DB and still needs a real status from Sam/the builder.
  if (!lower) return result('SELLING');

  if (lower.includes('sold out') || lower === 'sold' || lower.startsWith('sold ')) {
    return result('SOLD_OUT', noteFrom(s, /sold out|sold/i));
  }
  if (lower.includes('cancel')) return result('CANCELLED', noteFrom(s, /cancelled|canceled/i));
  if (lower.includes('on hold')) return result('ON_HOLD', noteFrom(s, /on hold/i));
  if (lower.includes('resale')) return result('RESALE', noteFrom(s, /resale/i));

  // "Coming soon" wins over "registration": "Coming soon - registration
  // open" is a coming-soon project whose note says registration is open.
  if (lower.includes('coming soon') || lower.includes('launching soon') || lower.includes('planning phase')) {
    if (lower.includes('coming soon')) return result('COMING_SOON', noteFrom(s, /coming soon/i));
    if (lower.includes('launching soon')) return result('COMING_SOON', noteFrom(s, /launching soon/i));
    return result('COMING_SOON');
  }
  if (lower.includes('registr')) {
    return result('REGISTRATION', noteFrom(s, /registration phase|registration/i));
  }
  if (
    lower.includes('selling') ||
    lower.includes('now selling') ||
    lower === 'active' ||
    lower.startsWith('active ')
  ) {
    // P1 fix 2026-11-22: "selling now" is part of the base phrase, not a
    // note — the old base (/now selling|selling|active/) stripped only
    // "selling" from "Selling Now" and leaked "Now" as the note, so the
    // badge rendered "Selling · Now". Alternation order matters: the
    // two-word phrases must be tried before bare "selling".
    const base = /now selling|selling now|selling|active/i;
    return result('SELLING', noteFrom(s, base));
  }
  if (lower.includes('construction')) return result('SELLING', 'Under construction');

  // Anything else we have never seen: Selling, with no invented note.
  return result('SELLING');
}

/** Badge text: label plus note when one exists, e.g. "Coming soon · Nov 10". */
export function displayStatusText(raw?: string | null): string {
  const d = displayStatus(raw);
  return d.note ? `${d.label} · ${d.note}` : d.label;
}
