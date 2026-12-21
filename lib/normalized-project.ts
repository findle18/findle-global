// lib/normalized-project.ts — normalized project facts (Phase A, §5).
//
// The shared field-state contract for every project fact on the site:
// a value is `known`, `unknown`, or `not_applicable`, and a known value
// always carries its provenance. Nothing here invents a fact:
//
//   - Where the source is unknown, the state is `unknown` — never a
//     guessed number, never $0-as-real (a known $0 stays distinct from
//     unpublished: `state: 'known', value: 0` vs `state: 'unknown'`).
//   - Raw source wording is preserved alongside the parsed value for
//     review (`rawText`).
//   - Buyer-entered values are assumptions, never builder-verified:
//     they carry `method: 'buyer-entered'` provenance and must be
//     labelled as such wherever they are shown.
//
// Price basis uses the normalized enum (net_of_rebate / hst_included /
// hst_extra / unknown); `toFinanceBasis` / `fromFinanceBasis` bridge to
// the existing `lib/finance.ts` PriceBasis ('net' | 'inclusive' |
// 'exclusive' | 'unknown') so the engine needs no change. Provenance
// that the database cannot yet carry (per-field source dates, verifier)
// stays adapter-only — see DATA-VERIFICATION-PENDING in the Phase A
// report; the adapter never fills those fields with invented dates.

import { parsePriceCents, parsePriceBasis, parsePriceBand, type PriceBasis as FinancePriceBasis } from './finance';
import { canonicalDeveloperName } from './developer-aliases';
import { parseDepositLines, type DepositPlan } from './deposits';

/** Normalized HST price basis (§5). */
export type NormalizedPriceBasis = 'net_of_rebate' | 'hst_included' | 'hst_extra' | 'unknown';

export function toFinanceBasis(basis: NormalizedPriceBasis): FinancePriceBasis {
  switch (basis) {
    case 'net_of_rebate': return 'net';
    case 'hst_included': return 'inclusive';
    case 'hst_extra': return 'exclusive';
    case 'unknown': return 'unknown';
  }
}

export function fromFinanceBasis(basis: FinancePriceBasis): NormalizedPriceBasis {
  switch (basis) {
    case 'net': return 'net_of_rebate';
    case 'inclusive': return 'hst_included';
    case 'exclusive': return 'hst_extra';
    case 'unknown': return 'unknown';
  }
}

export type FieldState = 'known' | 'unknown' | 'not_applicable';

/**
 * Where a fact came from. Every field is nullable except the method:
 * when the source or its date is not on file, the field is null and
 * the state is `unknown` — the date is never back-filled.
 */
export interface Provenance {
  /** e.g. 'c21_portal_listings.price_text' or 'buyer-entered'. */
  sourceRef: string;
  /** Date the source stated the fact, when the source carries one. */
  sourceDate: string | null;
  /** When Findle last checked the source, when recorded. */
  checkedAt: string | null;
  /** e.g. 'builder price list', 'portal import', 'buyer-entered'. */
  method: string;
}

export interface Knowledge<T> {
  state: FieldState;
  /** The value when known; null otherwise. A known $0 is value 0. */
  value: T | null;
  /** Provenance when known; null when unknown / not applicable. */
  provenance: Provenance | null;
  /** The raw source wording, preserved verbatim for review. */
  rawText: string | null;
}

export function known<T>(value: T, provenance: Provenance, rawText?: string | null): Knowledge<T> {
  return { state: 'known', value, provenance, rawText: rawText ?? null };
}

export function unknown<T>(rawText?: string | null): Knowledge<T> {
  return { state: 'unknown', value: null, provenance: null, rawText: rawText ?? null };
}

export function notApplicable<T>(reason?: string | null): Knowledge<T> {
  return { state: 'not_applicable', value: null, provenance: null, rawText: reason ?? null };
}

/**
 * A buyer-entered value: an assumption, never builder-verified. The
 * provenance says so in plain words so no surface can present it as a
 * builder fact.
 */
export function buyerAssumption<T>(value: T, label: string): Knowledge<T> {
  return {
    state: 'known',
    value,
    provenance: {
      sourceRef: 'buyer-entered',
      sourceDate: null,
      checkedAt: null,
      method: `buyer-entered assumption (${label}) — never builder-verified`,
    },
    rawText: null,
  };
}

// --- Phase D (§5/§17): display labels for per-field source + freshness ---

export interface FieldFreshness {
  state: FieldState;
  /**
   * Buyer-facing source line — plain words only, never an internal table
   * or column name. Empty when there is no buyer-meaningful source to
   * show (see fieldFreshness): the page renders only the non-empty parts.
   * When a real source date exists it reads
   * "Source: builder price list · verified {date}".
   */
  sourceLabel: string;
  /**
   * The verification date when the source carries one; otherwise the
   * record's last-update date, labelled as exactly that — never
   * presented as a builder re-verification date.
   */
  dateLabel: string;
}

function formatFreshnessDate(iso: string): string | null {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Render-ready source + freshness labels for one normalized field.
 * Unknown fields say so plainly ("Pending verification") — a date is
 * never back-filled, and the record's updated_at is always labelled as
 * a record update, not a verification.
 *
 * Buyer-visible rule (Phase 1 item 1.4): internal table/column names
 * (c21_portal_listings.*, "portal import", "typed price_basis column")
 * must never render. The source line is shown ONLY when the provenance
 * carries a real source date AND a buyer-meaningful method — then it
 * reads "Source: builder price list · verified {date}". Otherwise the
 * source line is empty and the page shows only the (honestly labelled)
 * record-update date. The internal sourceRef stays on the Provenance
 * object for code/admin use; it is never rendered here.
 */
const INTERNAL_FRESHNESS_METHODS = new Set(['portal import', 'typed price_basis column']);

export function fieldFreshness(field: Knowledge<unknown>): FieldFreshness {
  if (field.state !== 'known' || !field.provenance) {
    return {
      state: field.state,
      sourceLabel: 'No source on file',
      dateLabel: 'Pending verification',
    };
  }
  const p = field.provenance;
  const sourceDate = p.sourceDate ? formatFreshnessDate(p.sourceDate) : null;
  const checkedAt = p.checkedAt ? formatFreshnessDate(p.checkedAt) : null;
  // Strip parenthetical file/table references; internal-jargon methods
  // render nothing at all, even if a date existed.
  const method = INTERNAL_FRESHNESS_METHODS.has(p.method)
    ? ''
    : p.method.replace(/\s*\([^)]*\)\s*/g, '').trim();
  if (sourceDate && method) {
    return {
      state: 'known',
      sourceLabel: `Source: ${method} · verified ${sourceDate}`,
      dateLabel: '',
    };
  }
  if (sourceDate) {
    // A real source date but no buyer-meaningful method: show the date
    // alone, still without inventing a source name.
    return { state: 'known', sourceLabel: '', dateLabel: `Source dated ${sourceDate}` };
  }
  const dateLabel = checkedAt
    ? `Last updated in our records ${checkedAt} — source date not on file`
    : 'Verification date not on file — pending verification';
  return { state: 'known', sourceLabel: '', dateLabel };
}

export interface RangeValue {
  min: number;
  max: number;
}

export interface GeoValue {
  latitude: number;
  longitude: number;
}

export interface NormalizedProject {
  /** Bare UUID (c21_portal_listings.id). */
  id: string;
  /** Canonical route id `c21-<uuid>`. */
  routeId: string;
  slug: string | null;
  title: Knowledge<string>;
  /** Developer exactly as published (original source text, retained). */
  developer: Knowledge<string>;
  /**
   * Canonical builder identity from the reviewed alias table
   * (lib/developer-aliases.ts) — case/suffix variants and evidenced
   * misspellings resolve to one builder; unreviewed strings pass through
   * unchanged. Remediation 2026-11-13 (R4).
   */
  developerCanonical: Knowledge<string>;
  city: Knowledge<string>;
  /** Starting price in integer cents. Known $0 stays 0, distinct from unknown. */
  priceCents: Knowledge<number>;
  /**
   * Published starting-price BAND (descriptive range, e.g. "From the high
   * $700s" → 700000–799999 dollars) when no exact price is published.
   * A band is published information — it is NOT an exact price and must
   * never initialise a calculation. Null when an exact price exists or
   * nothing is published. Remediation 2026-11-13 (Q2/R1).
   */
  priceBand: Knowledge<{ floor: number; ceiling: number }>;
  priceBasis: Knowledge<NormalizedPriceBasis>;
  /** Bedroom range, e.g. 2–3. Unknown when the source says "See documents". */
  beds: Knowledge<RangeValue>;
  /** Square-footage range. */
  sqft: Knowledge<RangeValue>;
  /** Parsed deposit plans (alternatives, never summed). */
  deposits: Knowledge<DepositPlan[]>;
  /** Raw selling status as published, plus a coarse kind. */
  status: Knowledge<string>;
  statusKind: 'selling' | 'coming_soon' | 'sold_out' | 'unknown';
  /** Coordinates — unknown for the ~740 rows without them; never guessed. */
  geo: Knowledge<GeoValue>;
  /** Ownership / home type as published (e.g. 'Condominium', 'Freehold'). */
  ownershipType: Knowledge<string>;
  /**
   * Storeys as stated in the published listing text (e.g. "3 storeys"),
   * derived from the SAME highlights/description the overview renders —
   * Dec 3, 2026 audit: Arbor Grove's overview said "3-storey towns"
   * while the fact grid hardcoded "Storeys / Units: Not published".
   * Unknown when the text states no storey count.
   */
  storeys: Knowledge<string>;
  /**
   * Home types (e.g. "Townhomes", "Detached · Semi-detached") from the
   * property_type column when present, else derived from the same
   * published listing text the overview renders. Unknown when neither
   * states a home type — the grid then says "Not published" and the
   * overview asserts nothing either.
   */
  homeTypes: Knowledge<string>;
  /**
   * Dated builder source cited in the record itself (e.g. a price list
   * dated Nov 24, 2026 in the deposit line), or null when the record
   * cites no dated source. Never inferred from created_at/updated_at.
   */
  recordSource: RecordSourceDate | null;
}

export interface RecordSourceDate {
  /** "Nov 24, 2026" */
  dateLabel: string;
  /** e.g. "builder price list" */
  sourceLabel: string;
  /** The record line the date was read from, verbatim. */
  rawText: string;
}

const STOREY_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

/** Storey counts stated in published listing text, distinct + sorted. */
export function parseStoreys(text: string): number[] {
  const found = new Set<number>();
  const re = /\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)[-\s](?:storey|storeys|story|stories)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || '')) !== null) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : STOREY_WORDS[m[1].toLowerCase()];
    if (n && n > 0) found.add(n);
  }
  return [...found].sort((a, b) => a - b);
}

const HOME_TYPE_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'Stacked townhomes', re: /\bstacked\s+(?:townhomes?|townhouses?|towns?)\b/i },
  { label: 'Back-to-back townhomes', re: /\bback[-\s]to[-\s]back\s+(?:townhomes?|townhouses?|towns?)\b/i },
  { label: 'Semi-detached', re: /\bsemi[-\s]?detached\b|\bsemis\b|\bsemi\s+towns?\b/i },
  // Detached, but not the "detached" inside "semi-detached" (handled
  // in parseHomeTypes — no lookbehind, for older Safari).
  { label: 'Detached', re: /\bdetached\b/i },
  { label: 'Townhomes', re: /\btownhomes?\b|\btownhouses?\b|\b(?:freehold|condo|rear[-\s]lane|traditional|urban|executive|luxury|\d+[-\s]storey)\s+towns?\b|\btowns\b(?=\s*(?:from|at|in|with|,|;|\.|$))/i },
  // Condominiums — never from "no condo fees" or "condo towns" (tenure).
  { label: 'Condominiums', re: /\bcondominiums?\b|\bcondos\b|\bcondo\s+(?:suites?|residences?|apartments?|units?|towers?)\b/i },
  { label: 'Duplexes', re: /\bduplex(?:es)?\b/i },
  { label: 'Bungalows', re: /\bbungalows?\b/i },
];

/** Home-type labels stated in published listing text (fixed order). */
export function parseHomeTypes(text: string): string[] {
  const t = text || '';
  const withoutSemis = t.replace(/semi[-\s]?detached/gi, ' ');
  return HOME_TYPE_PATTERNS.filter(({ label, re }) =>
    re.test(label === 'Detached' ? withoutSemis : t),
  ).map(({ label }) => label);
}

const MONTH_DATE_RE =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+\\d{1,2},\\s+20\\d{2}';

/**
 * The dated builder source a record cites in its own text — a price
 * list date in the deposit line ("per Royal Pine price list, Nov 24,
 * 2026"), a "price list dated …" highlight, or a "Source: … verified
 * Nov 23, 2026" line. Only those explicit source contexts count:
 * occupancy/completion/launch dates are events, not source dates, and
 * are never relabelled as one. First match wins, deposit lines first
 * (they carry the price-list citation for the figures on the page).
 */
export function extractRecordSourceDate(
  lines: Array<string | null | undefined>,
): RecordSourceDate | null {
  const patterns: Array<{ re: RegExp; sourceLabel: string }> = [
    {
      re: new RegExp(`price\\s*list[^.;)]*?(${MONTH_DATE_RE})`, 'i'),
      sourceLabel: 'builder price list',
    },
    {
      re: new RegExp(`(?:builder|sales)\\s+(?:document|sheet|package)[^.;)]*?(?:dated\\s+)?(${MONTH_DATE_RE})`, 'i'),
      sourceLabel: 'builder document',
    },
    {
      re: new RegExp(`source:[^.;)]*?verified\\s+(${MONTH_DATE_RE})`, 'i'),
      sourceLabel: 'cited source',
    },
  ];
  for (const line of lines) {
    if (typeof line !== 'string' || !line.trim()) continue;
    for (const { re, sourceLabel } of patterns) {
      const m = line.match(re);
      if (!m) continue;
      const d = new Date(m[1]);
      if (isNaN(d.getTime())) continue;
      return {
        dateLabel: d.toLocaleDateString('en-CA', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }),
        sourceLabel,
        rawText: line.trim(),
      };
    }
  }
  return null;
}

const UNKNOWABLE = /see documents?|not (published|stated|available)|tba|contact/i;

function rowProvenance(row: Record<string, unknown>, column: string, method: string): Provenance {
  const checkedAt =
    typeof row.updated_at === 'string'
      ? row.updated_at
      : typeof row.created_at === 'string'
        ? row.created_at
        : null;
  return { sourceRef: `c21_portal_listings.${column}`, sourceDate: null, checkedAt, method };
}

function textField(row: Record<string, unknown>, column: string, method: string): Knowledge<string> {
  const raw = typeof row[column] === 'string' ? (row[column] as string).trim() : '';
  if (!raw || UNKNOWABLE.test(raw)) return unknown<string>(raw || null);
  return known(raw, rowProvenance(row, column, method), raw);
}

function parseRange(text: string): RangeValue | null {
  const nums = text.match(/[\d,]+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return null;
  const values = nums.map((n) => Number(n.replace(/,/g, ''))).filter((n) => Number.isFinite(n) && n > 0);
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** Parse a "2 Bedroom - 3 Bedroom" / "1198 - 1709 Sq.Ft" style range. */
export function parseTextRange(text: string | null | undefined): RangeValue | null {
  if (!text) return null;
  if (/see documents?/i.test(text)) return null;
  return parseRange(text);
}

/**
 * Unit-aware bedroom-range parser (remediation 2026-11-13, Q5).
 *
 * parseRange harvests EVERY number in the text, so "4 bedrooms,
 * 3 bathrooms" became the range 3–4 — the bathroom count posed as a
 * bedroom floor, and the source panel disagreed with the hero. This
 * parser only counts numbers attached to a bedroom token:
 *   "4 bedrooms, 3 bathrooms"  -> {4,4}
 *   "2 Bedroom - 3 Bedroom"    -> {2,3}
 *   "3 Bedrooms"               -> {3,3}
 *   "5+2 bed"                  -> {2,5} (both figures are bedroom counts)
 * Falls back to null (unknown) when no bedroom-attached number exists —
 * never guesses from unrelated figures in the string.
 */
export function parseBedsTextRange(text: string | null | undefined): RangeValue | null {
  if (!text) return null;
  if (/see documents?/i.test(text)) return null;
  const values: number[] = [];
  // Range with a single trailing unit: "3 - 5 bedrooms" — both figures
  // are bedroom counts even though only the second carries the token.
  const pair = text.match(/(\d+)\s*[-–]\s*(\d+)\s*(?:bedrooms?|beds?|br)\b/i);
  if (pair) return { min: Math.min(Number(pair[1]), Number(pair[2])), max: Math.max(Number(pair[1]), Number(pair[2])) };
  // Compound form "5+2 bed" (main + basement counts): both are bedroom
  // figures, so both belong to the range.
  const compound = text.match(/(\d+)\s*\+\s*(\d+)\s*(?:bedrooms?|beds?|br)\b/i);
  if (compound) values.push(Number(compound[1]), Number(compound[2]));
  const re = /(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:bedrooms?|beds?|br)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) values.push(n);
  }
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

function statusKindOf(status: string | null): NormalizedProject['statusKind'] {
  const s = (status ?? '').toLowerCase();
  if (!s) return 'unknown';
  if (s.includes('sold out')) return 'sold_out';
  if (s.includes('coming soon')) return 'coming_soon';
  if (s.includes('selling')) return 'selling';
  return 'unknown';
}

/**
 * Adapt one `c21_portal_listings` row to the normalized contract.
 * Adapter-only: the database cannot yet carry per-field provenance,
 * so source dates stay null (never invented) and the checked date is
 * the row's updated_at/created_at when present, else null.
 */
export function normalizeProjectRow(row: Record<string, unknown>): NormalizedProject {
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const id = str(row.id);
  const priceText = str(row.price_text);
  const bedsText = str(row.beds_text);
  const sqftText = str(row.sqft_text);

  // Price: a literal $0 is a known $0; anything unparseable is unknown.
  let priceCents: Knowledge<number>;
  if (/^\s*\$0(?:\.00)?\s*$/.test(priceText)) {
    priceCents = known(0, rowProvenance(row, 'price_text', 'builder price list'), priceText);
  } else {
    const parsed = parsePriceCents(priceText);
    priceCents =
      parsed !== null
        ? known(parsed, rowProvenance(row, 'price_text', 'builder price list'), priceText)
        : unknown<number>(priceText || null);
  }

  // Basis: the typed price_basis column wins when set; otherwise the
  // price text is parsed. Either way the provenance says which.
  const colBasis = str(row.price_basis);
  let priceBasis: Knowledge<NormalizedPriceBasis>;
  if (colBasis === 'net' || colBasis === 'inclusive' || colBasis === 'exclusive' || colBasis === 'unknown') {
    priceBasis = known(
      fromFinanceBasis(colBasis),
      rowProvenance(row, 'price_basis', 'typed price_basis column'),
      priceText,
    );
  } else {
    const parsed = parsePriceBasis(priceText);
    priceBasis =
      parsed === 'unknown'
        ? unknown<NormalizedPriceBasis>(priceText || null)
        : known(fromFinanceBasis(parsed), rowProvenance(row, 'price_text', 'builder price list'), priceText);
  }

  const bedsRange = parseBedsTextRange(bedsText);
  const beds: Knowledge<RangeValue> = bedsRange
    ? known(bedsRange, rowProvenance(row, 'beds_text', 'portal import'), bedsText)
    : unknown<RangeValue>(bedsText || null);

  const sqftRange = parseTextRange(sqftText);
  const sqft: Knowledge<RangeValue> = sqftRange
    ? known(sqftRange, rowProvenance(row, 'sqft_text', 'portal import'), sqftText)
    : unknown<RangeValue>(sqftText || null);

  const depositLines = Array.isArray(row.deposit_list) ? (row.deposit_list as string[]) : [];
  const deposits: Knowledge<DepositPlan[]> =
    depositLines.length > 0
      ? known(parseDepositLines(depositLines).plans, rowProvenance(row, 'deposit_list', 'portal import'), depositLines.join(' | '))
      : unknown<DepositPlan[]>(null);

  const statusRaw = str(row.selling_status);
  const status: Knowledge<string> = statusRaw
    ? known(statusRaw, rowProvenance(row, 'selling_status', 'portal import'), statusRaw)
    : unknown<string>(null);

  const lat = typeof row.latitude === 'number' ? row.latitude : null;
  const lng = typeof row.longitude === 'number' ? row.longitude : null;
  // Phase D (§16): verified pins carry their real geocode provenance —
  // the geocoder name and the timestamp it verified the pin — instead of
  // the generic portal-import label. Unverified rows stay unknown.
  const geoSource = typeof row.geocode_source === 'string' ? row.geocode_source.trim() : '';
  const geoCheckedAt =
    typeof row.geocode_verified_at === 'string'
      ? row.geocode_verified_at
      : typeof row.updated_at === 'string'
        ? row.updated_at
        : typeof row.created_at === 'string'
          ? row.created_at
          : null;
  const geo: Knowledge<GeoValue> =
    lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
      ? known(
          { latitude: lat, longitude: lng },
          {
            sourceRef: 'c21_portal_listings.latitude/longitude',
            sourceDate: null,
            checkedAt: geoCheckedAt,
            method: geoSource ? `${geoSource} geocode` : 'portal import',
          },
          `${lat}, ${lng}`,
        )
      : unknown<GeoValue>(null);

  // Published price band when no exact price exists (Q2/R1): the band is
  // published information with its own provenance — distinct from both an
  // exact price and from "not published".
  const band = priceCents.state !== 'known' ? parsePriceBand(priceText) : null;
  const priceBand: Knowledge<{ floor: number; ceiling: number }> = band
    ? known(band, rowProvenance(row, 'price_text', 'published descriptive price band — not an exact price'), priceText)
    : unknown<{ floor: number; ceiling: number }>(null);

  // Tenure / ownership (R2): the adapter previously read a `property_type`
  // column that does not exist in c21_portal_listings, so tenure was
  // unknown for all 757 rows. There is no legal-tenure column; the only
  // tenure evidence on file is the published listing text itself
  // (highlights / price text / title). Derive ONLY from an explicit
  // statement in that text, with the provenance method saying exactly
  // that — a text-derived signal, not a legal tenure record. Freehold is
  // tested before condominium so "freehold … no condo fees" can never
  // resolve to Condominium (the F7 negation trap).
  const tenureText = [
    ...(Array.isArray(row.highlights) ? (row.highlights as unknown[]).filter((h): h is string => typeof h === 'string') : []),
    priceText,
    str(row.title),
  ].join(' | ');
  const tenureProvenance: Provenance = {
    sourceRef: 'c21_portal_listings.highlights/price_text',
    sourceDate: null,
    checkedAt:
      typeof row.updated_at === 'string'
        ? row.updated_at
        : typeof row.created_at === 'string'
          ? row.created_at
          : null,
    method: 'derived from published listing text — not a legal tenure record',
  };
  const ownershipType: Knowledge<string> = /freehold/i.test(tenureText)
    ? known('Freehold', tenureProvenance, tenureText.slice(0, 200))
    : /condo(minium)?\b/i.test(tenureText)
      ? known('Condominium', tenureProvenance, tenureText.slice(0, 200))
      : unknown<string>(null);

  // Storeys / home types (Dec 3, 2026 audit): derived from the same
  // published text the overview renders (highlights / facts /
  // description), so the fact grid can never say "Not published"
  // under an overview that states them — and asserts nothing when
  // the text states nothing.
  const listingText = [
    ...(Array.isArray(row.highlights) ? (row.highlights as unknown[]).filter((h): h is string => typeof h === 'string') : []),
    ...(Array.isArray(row.facts_list) ? (row.facts_list as unknown[]).filter((h): h is string => typeof h === 'string') : []),
    str(row.description),
  ].join(' | ');
  const listingProvenance: Provenance = {
    sourceRef: 'c21_portal_listings.highlights/facts_list',
    sourceDate: null,
    checkedAt:
      typeof row.updated_at === 'string'
        ? row.updated_at
        : typeof row.created_at === 'string'
          ? row.created_at
          : null,
    method: 'derived from published listing text',
  };
  const storeyCounts = parseStoreys(listingText);
  const storeys: Knowledge<string> =
    storeyCounts.length > 0
      ? known(
          `${storeyCounts.join(', ')} ${storeyCounts.length === 1 && storeyCounts[0] === 1 ? 'storey' : 'storeys'}`,
          listingProvenance,
          listingText.slice(0, 200),
        )
      : unknown<string>(null);
  const propertyTypeRaw = str(row.property_type).trim();
  const derivedHomeTypes = parseHomeTypes(listingText);
  const homeTypes: Knowledge<string> =
    propertyTypeRaw && !UNKNOWABLE.test(propertyTypeRaw)
      ? known(propertyTypeRaw, rowProvenance(row, 'property_type', 'portal import'), propertyTypeRaw)
      : derivedHomeTypes.length > 0
        ? known(derivedHomeTypes.join(' · '), listingProvenance, listingText.slice(0, 200))
        : unknown<string>(null);
  const recordSource = extractRecordSourceDate([
    ...depositLines,
    ...(Array.isArray(row.highlights) ? (row.highlights as unknown[]).filter((h): h is string => typeof h === 'string') : []),
    ...(Array.isArray(row.incentives_list) ? (row.incentives_list as unknown[]).filter((h): h is string => typeof h === 'string') : []),
  ]);

  const developerRaw = str(row.developer);
  const developerCanonical: Knowledge<string> = developerRaw
    ? known(
        canonicalDeveloperName(developerRaw),
        rowProvenance(row, 'developer', 'reviewed builder alias table (lib/developer-aliases.ts)'),
        developerRaw,
      )
    : unknown<string>(null);

  return {
    id,
    routeId: `c21-${id}`,
    slug: str(row.slug) || null,
    title: textField(row, 'title', 'portal import'),
    developer: textField(row, 'developer', 'portal import'),
    developerCanonical,
    city: textField(row, 'city', 'portal import'),
    priceCents,
    priceBand,
    priceBasis,
    beds,
    sqft,
    deposits,
    status,
    statusKind: statusKindOf(statusRaw || null),
    geo,
    ownershipType,
    storeys,
    homeTypes,
    recordSource,
  };
}

/**
 * Phase 3 (2026-11-27, audit item 9): the ONE shared answer to "does this
 * project have an exact published price on file?" — the project page's
 * Source & freshness panel (fieldFreshness on priceCents) and Test My
 * Purchase's per-project label (buildPrefillFromRow) both read it, so a
 * project can never be "verified pricing" in one place and "No source on
 * file" in the other. A price band ("from the $600,000s") is NOT an exact
 * price; a literal $0 IS a documented zero. This says the exact figure is
 * published — it does not claim a builder-sheet re-verification (that is
 * the price-plan audit's job).
 */
export function hasExactPublishedPrice(row: NormalizedProject): boolean {
  return row.priceCents.state === 'known';
}
