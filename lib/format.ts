// Shared listing-field formatting (FND-005a/d/e).
//
// Rules: never invent data, never render a status phrase as a price, bed
// count or size. Formatting only re-presents numbers that are already
// there ($500000 → $500,000); anything unknown renders as "Pricing TBA"
// (price) or disappears (beds/sqft slot) instead of showing "Coming soon",
// "See documents" or "TBA" as if it were a fact.
//
// All functions are idempotent — safe to run on already-formatted values,
// which matters because both the server mappers and ListingCard apply them.

const STATUS_WORDS = /coming soon|selling|active/i;

/** True when a field holds a sales-status phrase instead of real data. */
export function isStatusPhrase(v?: string | null): boolean {
  const s = (v || '').trim();
  if (!s) return false;
  // A real price/spec always carries a number; a status phrase does not.
  return STATUS_WORDS.test(s) && !/\d/.test(s.replace(/,/g, ''));
}

function commaFormat(num: string): string {
  const bare = num.replace(/,/g, '');
  if (!/^\d+$/.test(bare)) return num;
  const n = parseInt(bare, 10);
  if (n < 1000) return bare;
  return n.toLocaleString('en-CA');
}

/**
 * Format a price string. "$500000" → "$500,000"; already-formatted,
 * ranged and annotated prices pass through untouched. "$0", empty and
 * status-phrase prices ("Coming soon") → "Pricing TBA". "TBA" /
 * "Pricing TBA" / "Contact for pricing" are kept verbatim.
 */
export function formatPrice(v?: string | null): string {
  const s = (v || '').trim();
  if (!s) return 'Pricing TBA';
  if (/^\$?0$/.test(s)) return 'Pricing TBA';
  if (/^contact for pricing$/i.test(s)) return s;
  if (isStatusPhrase(s)) return 'Pricing TBA';
  if (!/\$\s*\d/.test(s)) return s;
  return s.replace(/\$(\d[\d,]*)/g, (_m, num: string) => {
    if (num.replace(/,/g, '') === '0') return 'Pricing TBA';
    return `$${commaFormat(num)}`;
  });
}

/**
 * Clean a beds/sqft field: returns null when the value is unknown rather
 * than a real measurement — status phrases, "See documents",
 * "See floor plans", "TBA", or a label with no number at all
 * ("Condos", "Towns"). Callers render null as "—" (detail) or hide the
 * spec (card).
 */
export function cleanSpecField(v?: string | null): string | null {
  const s = (v || '').trim();
  if (!s) return null;
  if (isStatusPhrase(s)) return null;
  if (/see (documents|floor plans)/i.test(s)) return null;
  if (/^tba\b/i.test(s)) return null;
  if (!/\d/.test(s)) return null;
  return s;
}

/** Light normalisation of a cleaned beds value ("3 Bedroom  - 3 Bedroom"). */
export function formatBeds(v?: string | null): string | null {
  const s = cleanSpecField(v);
  if (!s) return null;
  return s.replace(/\s+/g, ' ').replace(/\s*-\s*/g, ' - ').trim();
}

/**
 * Light normalisation of a cleaned sqft value: collapses whitespace,
 * normalises dashes, unifies the unit to "sq. ft.", comma-formats bare
 * numbers ("1501 - 2397 Sq.Ft" → "1,501 - 2,397 sq. ft.").
 * The 44 distinct raw patterns in the DB cannot be fully normalised
 * without inventing data — remaining gaps are recorded in the QA report.
 */
export function formatSqft(v?: string | null): string | null {
  const s = cleanSpecField(v);
  if (!s) return null;
  let out = s
    .replace(/\s*[–—]\s*/g, ' - ')
    .replace(/sq\.?\s*ft\.?/gi, 'sq. ft.')
    .replace(/(\d[\d,]*)/g, (_m, num: string) => commaFormat(num))
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, ' - ')
    .trim();
  return out;
}

/**
 * Human label for a document link (FND-005d). Drive folder URLs carry no
 * filename, so they get a generic label; real filenames are prettified.
 * Returns null for empty/non-http(s) links — callers must not render those.
 */
// Verified document-label overrides (Nov 27, 2026): the destination
// itself carries no signal — a Drive folder URL says nothing about its
// contents — so the label is recorded from an inspection of the folder,
// never guessed. Maya's two Drive folders were opened and list only
// floor-plan images (maya-urban-towns-floor-plan-*); both are floor-plan
// folders. Keyed by URL without the query string.
const DOCUMENT_LABEL_OVERRIDES: Record<string, string> = {
  'https://drive.google.com/drive/folders/15NI3qBOxun36stGd9XRpLekiYE_Zce-6': 'View floor plans',
  'https://drive.google.com/drive/folders/1yYLhCmQiafW-XdwIiEZHq3ta1llDS39e': 'View floor plans',
};

function normalizeDocName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

// A file is the source document of a verified unit when its filename
// stem appears in that unit's source text (e.g. "Maya Unit 62 Spec
// Sheet" in the LIV spec-sheet source). Short stems match too loosely
// ("plans" appears in any source that mentions floor plans), so only a
// distinctive stem counts.
function isUnitSourceDocument(name: string, unitSources?: Array<string | null>): boolean {
  const stem = normalizeDocName(name);
  if (stem.length < 8) return false;
  return (unitSources ?? []).some(
    (src) => typeof src === 'string' && src.length > 0 && normalizeDocName(src).includes(stem),
  );
}

// Phase 3 defect fix: the "Builder document date" freshness row said
// "Not on file" on a page that cites a dated builder document for a
// verified unit (Maya Unit 62: LIV spec sheet, dated October 1, 2026).
// The date lives inside the unit's source text, so it is extracted
// from there — never invented. Returns null when no verified unit
// cites a dated document.
export interface DatedBuilderDocument {
  /** "Oct 1, 2026" */
  date: string;
  /** "LIV Communities Maya Unit 62 Spec Sheet" */
  docName: string;
  /** "Unit 62 — The Poppy" */
  unitLabel: string;
}

const DATED_DOC_RE = /dated\s+([A-Z][a-z]+ \d{1,2}, \d{4})/;

export function datedBuilderDocument(
  units: Array<{ unit_label?: string | null; source?: string | null }>,
): DatedBuilderDocument | null {
  for (const u of units ?? []) {
    const src = typeof u?.source === 'string' ? u.source : '';
    const m = src.match(DATED_DOC_RE);
    if (!m) continue;
    const d = new Date(m[1]);
    if (isNaN(d.getTime())) continue;
    const date = d.toLocaleDateString('en-CA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    // The document name is the source text up to the first " — " (the
    // rest is price/terms detail, not the document's name), with the
    // ", dated …" clause stripped so the row doesn't repeat the date.
    const docName = src
      .split(' — ')[0]
      .replace(/,\s*dated\s+[A-Z][a-z]+ \d{1,2}, \d{4}\s*$/, '')
      .trim();
    return { date, docName, unitLabel: u?.unit_label ?? 'Verified unit' };
  }
  return null;
}

const DOCUMENT_TYPES: Array<[RegExp, string]> = [
  [/price\s?list|pricelist|pricing/i, 'Price list'],
  [/deposit/i, 'Deposit structure'],
  [/incentive|bonus|promo/i, 'Incentives'],
  [/site\s?plan/i, 'Site plan'],
  [/features?\s*(and|&)?\s*finish|finishes/i, 'Features & finishes'],
  [/brochure/i, 'Brochure'],
  [/worksheet/i, 'Worksheet'],
];

const FILENAME_DATE =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i;

/** Type label from filename evidence only; null when none. */
export function documentTypeLabel(filenameStem: string): string | null {
  const name = (filenameStem || '').replace(/[-_]+/g, ' ');
  for (const [re, label] of DOCUMENT_TYPES) {
    if (!re.test(name)) continue;
    const d = name.match(FILENAME_DATE);
    if (d) {
      const month = d[1].charAt(0).toUpperCase() + d[1].slice(1, 3).toLowerCase();
      return `${label} — ${month} ${Number(d[2])}, ${d[3]}`;
    }
    return label;
  }
  return null;
}

export function documentLabel(
  url: string,
  index: number,
  opts?: { unitSources?: Array<string | null> },
): string | null {
  const u = (url || '').trim();
  if (!/^https?:\/\//i.test(u)) return null;
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return null;
  }
  const bareUrl = `${parsed.protocol}//${parsed.hostname}${parsed.pathname}`.replace(/\/$/, '');
  const override = DOCUMENT_LABEL_OVERRIDES[bareUrl];
  if (override) return override;
  const host = parsed.hostname.toLowerCase();
  if (host.includes('drive.google.com')) {
    // A Drive URL carries no filename, so the document's type cannot
    // be derived from the link — and must not be invented (Dec 3, 2026
    // audit: five identical bare "Google Drive file" links). The
    // honest generic label names what it is and numbers it so each
    // document is distinguishable: "Builder document 1 (Google Drive)".
    if (/\/folders\//.test(parsed.pathname))
      return `Builder documents folder ${index + 1} (Google Drive)`;
    return `Builder document ${index + 1} (Google Drive)`;
  }
  const segment = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '');
  // Phase 3 (item 8): a file that IS a floor-plan drawing is labelled as
  // one — "View floor plan" (it opens in the browser) — not by its
  // filename. The drawing signal can sit in the filename ("Marigold
  // Floor Plan.pdf") OR in the folder it lives in ("/floorplans/
  // dahlia.pdf"). Other files keep their filename-derived label.
  const dirPath = decodeURIComponent(
    parsed.pathname.split('/').filter(Boolean).slice(0, -1).join('/'),
  );
  const inFloorPlanFolder = /floor[-_ ]?plans?/i.test(dirPath);
  const m = segment.match(/^(.+)\.(pdf|docx?|xlsx?|pptx?|zip)$/i);
  if (m) {
    const name = m[1].replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/floor[-_ ]?plans?/i.test(name) || inFloorPlanFolder) {
      // A directly downloadable archive is a download, not a view.
      return m[2].toLowerCase() === 'zip' ? 'Download floor plan' : 'View floor plan';
    }
    // Phase 3 defect fix: a spec sheet that is the source document of
    // a verified unit IS that unit's floor plan — label it as one.
    if (isUnitSourceDocument(name, opts?.unitSources)) return 'View floor plan';
    // Days 8–30 document labelling: name the document TYPE only when
    // the filename itself evidences it (price list / brochure /
    // deposit / site plan / features). A date is appended only when
    // the filename carries one — never invented. Drive links above
    // stay generic-numbered because their URL evidences nothing.
    const typeLabel = documentTypeLabel(name);
    if (typeLabel) return typeLabel;
    if (name.length >= 3) return name.charAt(0).toUpperCase() + name.slice(1);
    return `${m[2].toUpperCase()} document`;
  }
  if (segment.length >= 4) {
    const name = segment.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/floor[-_ ]?plans?/i.test(name) || inFloorPlanFolder) return 'View floor plan';
    if (isUnitSourceDocument(name, opts?.unitSources)) return 'View floor plan';
    if (name) return name.charAt(0).toUpperCase() + name.slice(1);
  }
  // Bare builder-site roots (e.g. https://www.kingtoronto.com/) carry no
  // path to label from — they open the project's summary page.
  const bareHost = host.replace(/^www\./, '');
  if (bareHost) return 'View project details';
  return `Document ${index + 1}`;
}
