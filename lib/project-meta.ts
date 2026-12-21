// D3 (site-fix brief, 2026-12-01) — project meta descriptions.
//
// One 120–160 char, unique meta description per project row, generated at
// request time in generateMetadata (app/projects/[slug]/page.tsx). The
// algorithm is the D3 research (phase-d/d3-meta-research.md §11):
//   <Project> in <City> by <Builder>: <type> from <$price>. <deposit
//   summary or occupancy>. See floor plans, deposits & incentives on Findle.
// with the research's recommended extended middle-clause chain (deposit →
// occupancy → bedroom-range → status filler): the literal template leaves
// 127/848 metas under 120 chars; the extended chain leaves 10 (all
// 112–119, short titles with no usable middle clause — accepted, nothing
// further can be added without inventing data).
//
// Rules enforced here: never invent a number; band prices ("$700,000s")
// are never parsed as exact prices; price basis (net/incl./HST) is never
// rendered; the tail is never dropped or cut; truncation is always at a
// word boundary. All helpers are pure string functions — no new columns,
// no new queries. Verified by tests/project-meta.test.ts over the full
// 848-row fixture (838 in 120–160, 0 duplicates).

export const META_TAIL = 'See floor plans, deposits & incentives on Findle.';

export interface MetaRow {
  title: string;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  beds_text: string | null;
  selling_status: string | null;
  highlights?: string[] | null;
  deposit_list?: string[] | null;
  neighborhood?: string | null;
  slug?: string | null;
}

export interface TypeInfo {
  type: string;
  /** True when the type itself came from the bedroom range. */
  fromRange: boolean;
  /** Validated bedroom range ("1 bedroom–3 bedroom"), or null. */
  range: string | null;
  /** Short range for the beds filler ("1–3 bedroom"), or null. */
  rangeShort: string | null;
}

// ---------------------------------------------------------------------------
// Step 1 — display title: strip a trailing " by <Builder>" that repeats the
// developer column (21 of 24 such titles strip cleanly; the rest keep the
// embedded builder because it differs from the column or carries a phase
// suffix — research §5.1/§8.3).
// ---------------------------------------------------------------------------

const CORP_SUFFIX =
  /\s+(communities|homes|home|group|developments|development|corporation|corp\.?|inc\.?|ltd\.?|limited|company|companies)$/i;

function stripCorpSuffixes(s: string): string {
  let out = s.trim();
  for (;;) {
    const next = out.replace(CORP_SUFFIX, '').trim();
    if (next === out) return out;
    out = next;
  }
}

export function displayTitle(title: string, developer: string | null | undefined): string {
  const t = (title || '').trim();
  const m = t.match(/\s+by\s+(.+)$/i);
  if (!m || m.index === undefined) return t;
  const tail = m[1].trim();
  if (tail.includes(' - ')) return t; // phase suffix — keep it, don't lose data
  const a = stripCorpSuffixes(tail);
  const b = stripCorpSuffixes((developer || '').trim());
  if (!a || !b) return t;
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  if (al === bl || al.startsWith(bl) || bl.startsWith(al)) {
    return t.slice(0, m.index).trim();
  }
  return t;
}

// ---------------------------------------------------------------------------
// Step 2 — type derivation (research §8). Order: beds_text bare label →
// title keywords (word boundaries only) → highlights[0] keywords →
// validated bedroom range → price_text multi-type hint → "homes".
// ---------------------------------------------------------------------------

const BEDS_LABELS: Record<string, string> = {
  condos: 'condos',
  towns: 'townhomes',
  townhomes: 'townhomes',
  townhouses: 'townhomes',
  'detached + towns': 'detached & townhomes',
  'towns + detached': 'townhomes & detached',
  'detached + semis': 'detached & semis',
  'condos + towns': 'condos & townhomes',
  'stacked towns': 'stacked townhomes',
  'semi towns': 'semi-detached townhomes',
  detached: 'detached homes',
  'detached homes': 'detached homes',
  'rooftop townhomes': 'townhomes',
};

/** Word-boundary keyword scan. First match in the research's list order wins
 *  (research §8.1 step 2 — a fixed priority, NOT position order: e.g.
 *  "Detached and semi-detached homes sold out; traditional freehold towns
 *  available" yields "townhomes" because towns outranks detached). */
const KEYWORD_TESTS: [RegExp, string][] = [
  [/\bcondos?\b/i, 'condos'],
  [/\btowns?\b|\btownhomes?\b|\btownhouses?\b/i, 'townhomes'],
  [/\bstacked\b/i, 'stacked townhomes'],
  [/\bdetached\b/i, 'detached homes'],
  [/\bsemis?\b|\bsemi-detached\b/i, 'semi-detached homes'],
  [/\bvillas?\b/i, 'villas'],
  [/\blofts?\b/i, 'lofts'],
  [/\bapartments?\b/i, 'apartments'],
];

function keywordType(text: string, tests: [RegExp, string][] = KEYWORD_TESTS): string | null {
  const s = text || '';
  for (const [re, type] of tests) {
    if (re.test(s)) return type;
  }
  return null;
}

/** highlights[0] keyword scan. The reference generator's highlights source
 *  only ever yields the four major types — a highlights line whose only
 *  keyword is semi/villa/loft/apartment yields NO type (evidence: TIDRA's
 *  "Semis from $594,990 incl. HST" → type "homes" in the research residuals,
 *  §4.3). A "$" in the line does NOT disqualify it (evidence: Homeward
 *  Hills and Orchard Park both take their type from $-bearing highlights[0]
 *  lines). */
const HIGHLIGHT_KEYWORD_TESTS: [RegExp, string][] = KEYWORD_TESTS.slice(0, 4);

/** Validate a beds_text value as a bedroom range (research §8.4). */
export function parseBedroomRange(
  bedsText: string | null | undefined,
): { range: string; short: string } | null {
  const raw = (bedsText || '').trim();
  if (!raw) return null;
  let s = raw
    .replace(/\b(bedrooms|bedroom|beds|bed)\b/gi, 'bedroom')
    .replace(/(\d)\s+to\s+(\d)/gi, '$1–$2')
    .replace(/\bstudio\s+to\s+/gi, 'Studio–');
  const segments = s.split(/[–—-]/).map((x) => x.trim());
  if (segments.some((x) => !x)) return null;
  const segRe =
    /^(studio|up to \d+ bedroom|\d+(\+\d+)?\+? bedroom(?: \+ (?:den|study))?(?: & (?:loft|study))?)$/i;
  for (const seg of segments) {
    if (!segRe.test(seg)) return null;
    for (const n of seg.match(/\d+/g) || []) {
      if (parseInt(n, 10) > 10) return null; // rejects sqft/dates filed as beds
    }
  }
  const range = segments.join('–');
  // Short form for the beds filler: "1 bedroom–3 bedroom" → "1–3 bedroom".
  const short = range.replace(/^(\d+)\s*bedroom–(\d+)\s*bedroom(.*)$/, '$1–$2 bedroom$3');
  return { range, short };
}

export function deriveType(row: MetaRow): TypeInfo {
  const none: TypeInfo = { type: 'homes', fromRange: false, range: null, rangeShort: null };
  // The validated bedroom range is ALWAYS computed and returned (even when
  // the type comes from an earlier source) — the beds filler in fallbackMid
  // ("Studio–2 bedroom suites") needs it. Without it, rows like
  // park-road-condos-toronto fall under 120 chars.
  const parsed = parseBedroomRange(row.beds_text);
  const withRange = (t: Omit<TypeInfo, 'range' | 'rangeShort'>): TypeInfo => ({
    ...t,
    range: parsed ? parsed.range : null,
    rangeShort: parsed ? parsed.short : null,
  });

  const bedsLabel = (row.beds_text || '').trim().toLowerCase();
  if (bedsLabel && BEDS_LABELS[bedsLabel]) {
    return withRange({ type: BEDS_LABELS[bedsLabel], fromRange: false });
  }
  const titleTypes = keywordType(row.title || '');
  if (titleTypes) {
    return withRange({ type: titleTypes, fromRange: false });
  }
  const h0 = (row.highlights || [])[0];
  if (h0) {
    const hType = keywordType(h0, HIGHLIGHT_KEYWORD_TESTS);
    if (hType) return withRange({ type: hType, fromRange: false });
  }
  if (parsed) {
    return { type: `${parsed.range} homes`, fromRange: true, range: parsed.range, rangeShort: parsed.short };
  }
  // Price multi-type hint: "Towns from $X; detached from $Y" → "townhomes & detached".
  const price = row.price_text || '';
  const parts = price.split(';');
  if (parts.length > 1) {
    const types: string[] = [];
    for (const part of parts) {
      if (/\btowns?\b|\btownhomes?\b/i.test(part) && !types.includes('townhomes')) types.push('townhomes');
      else if (/\bdetached\b/i.test(part) && !types.includes('detached')) types.push('detached');
      else if (/\bcondos?\b/i.test(part) && !types.includes('condos')) types.push('condos');
    }
    if (types.length > 1) return withRange({ type: types.join(' & '), fromRange: false });
  }
  return withRange(none);
}

// ---------------------------------------------------------------------------
// Step 3 — price (research §7). First $ amount only; decade bands are not
// prices; vague bands keep their wording; never render basis/HST/rebate.
// ---------------------------------------------------------------------------

export function derivePrice(
  priceText: string | null | undefined,
): { kind: 'exact' | 'vague' | 'none'; text: string } {
  const s = (priceText || '').trim();
  const m = s.match(/\$\s*([\d,]+(?:\.\d{1,2})?)([A-Za-z]*)/);
  if (m) {
    const digits = m[1].replace(/,/g, '').replace(/\..*$/, '');
    const suffix = m[2] || '';
    if (!/^(s|ms)$/i.test(suffix) && digits.length >= 4) {
      const dollars = parseFloat(m[1].replace(/,/g, ''));
      if (Number.isFinite(dollars) && dollars > 0) {
        return { kind: 'exact', text: `from $${Math.round(dollars).toLocaleString('en-CA')}` };
      }
    }
  }
  const v = s.match(/(?:from|towns from)\s+(?:the\s+)?(high|mid|low|upper)?\s*\$([\d,]+)s\b/i);
  if (v) {
    const q = v[1] ? ` ${v[1].toLowerCase()}` : '';
    const num = v[2].replace(/,/g, '');
    return { kind: 'vague', text: `from the${q} $${Number(num).toLocaleString('en-CA')}s` };
  }
  return { kind: 'none', text: 'Pricing not yet published' };
}

// ---------------------------------------------------------------------------
// Step 5 — deposit summary from deposit_list only (research §9).
// Patterns in order over the JOINED lines (first match wins); the
// first-instalment fallback uses the first non-junk line only.
// ---------------------------------------------------------------------------

const DEPOSIT_JUNK =
  /^(see documents|payable to|bank draft payable to)/i;
const DEPOSIT_JUNK_TAIL = /not in the .* release documents.*confirm with .* sales/i;

function moneyOf(amount: string, k: boolean): string {
  const v = parseFloat(amount.replace(/,/g, '')) * (k ? 1000 : 1);
  return `$${Math.round(v).toLocaleString('en-CA')}`;
}

function pctOf(n: string): string {
  const v = parseFloat(n);
  return Number.isFinite(v) ? String(v) : n;
}

/** Strip collection label, " — …" tails, "(per …)" notes, "payable to …" tails. */
function cleanDepositLine(raw: string): string {
  let line = (raw || '').trim();
  line = line.replace(/^(?:towns|townhomes|detached|condos|semis|singles|suites)[^:]{0,60}:\s*/i, '');
  line = line.split(' — ')[0].split(' – ')[0];
  line = line.replace(/\s*\((?:per|source)[^)]*\)/gi, '');
  line = line.replace(/\s*payable to .*/i, '');
  return line.trim();
}

const INSTALMENT_TRIGGER = /(on signing|upon signing|with offer|at signing|with agreement)/i;

export function depositSummary(depositList: string[] | null | undefined): string | null {
  const lines = (depositList || []).map((l) => (l || '').trim()).filter(Boolean);
  if (!lines.length) return null;
  const joined = lines.join(' ');
  let m: RegExpMatchArray | null;
  // 1. N% total
  m = joined.match(/(\d+(?:\.\d+)?)\s*%\s*total/i);
  if (m) return `${pctOf(m[1])}% total deposit`;
  // 2. N% of purchase price / N% deposit
  m = joined.match(/(\d+(?:\.\d+)?)\s*%\s*(?:of purchase price|deposit)/i);
  if (m) return `${pctOf(m[1])}% deposit`;
  // 3a. Total deposit: $X
  m = joined.match(/total deposit:\s*\$\s*([\d,]+(?:\.\d+)?)\s*(K)?/i);
  if (m) return `${moneyOf(m[1], !!m[2])} total deposit`;
  // 3b. $X total (incl. $XK total)
  m = joined.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(K)?\s*total/i);
  if (m) return `${moneyOf(m[1], !!m[2])} total deposit`;
  // 4. $X deposit
  m = joined.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(K)?\s*deposit/i);
  if (m) return `${moneyOf(m[1], !!m[2])} deposit`;
  // 5. First instalment — first non-junk line only (research §9.3: a
  // leading label line with no $ yields nothing; later lines are not scanned).
  for (const raw of lines) {
    if (DEPOSIT_JUNK.test(raw) || DEPOSIT_JUNK_TAIL.test(raw)) continue;
    const line = cleanDepositLine(raw);
    if (!line || !line.includes('$')) return null;
    // Range $A–$B + trigger
    m = line.match(
      /\$\s*([\d,]+(?:\.\d+)?)\s*(K)?\s*(?:–|-|to)\s*\$\s*([\d,]+(?:\.\d+)?)\s*(K)?\s*(on signing|upon signing|with offer|at signing|with agreement)/i,
    );
    if (m) return `${moneyOf(m[1], !!m[2])}–${moneyOf(m[3], !!m[4])} ${m[5].toLowerCase()}`;
    m = line.match(
      /\$\s*([\d,]+(?:\.\d+)?)\s*(K)?\s*(on signing|upon signing|with offer|at signing|with agreement)/i,
    );
    if (m) return `${moneyOf(m[1], !!m[2])} ${m[3].toLowerCase()}`;
    // Else first $X … fragment ≤ 40 chars (never a bare reservation hold).
    m = line.match(/\$\s*[\d,]+(?:\.\d+)?\s*(?:K\b)?[^.;]{0,40}/i);
    if (m) {
      const frag = m[0].trim().replace(/\s+/g, ' ');
      if (/reservation/i.test(frag)) return null;
      return frag.replace(
        /\$\s*([\d,]+)\s*K\b/gi,
        (_all, n: string) => `$${(parseFloat(n.replace(/,/g, '')) * 1000).toLocaleString('en-CA')}`,
      );
    }
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Step 6 — occupancy from highlights (research §10). Keyword + date token
// + exclusions; last date token wins; slice to the keyword keeping a
// preceding Estimated/Tentative.
// ---------------------------------------------------------------------------

const OCC_KEYWORDS = /occupancy|completion|closing|closings|move-in|possession/i;
const OCC_EXCLUDE =
  /tba|not confirmed|not yet|not published|no\s+[^.;]*?dates?\s+[^.;]*?published|closing credit|closing cost|timing not confirmed|differs from|note:|sources conflict|verify against/i;
const DATE_TOKEN =
  /(spring|summer|fall|autumn|winter)\s+20\d\d|(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)[.]?\s+20\d\d|Q[1-4]\s+20\d\d|20\d\d|\d+\s*[-–]\s*\d+\s*days|move-in ready|possession available now/i;

export function occupancyLine(highlights: string[] | null | undefined): string | null {
  for (const raw of highlights || []) {
    const line = (raw || '').trim();
    if (!line) continue;
    if (OCC_EXCLUDE.test(line)) continue;
    if (!OCC_KEYWORDS.test(line)) continue;
    if (!DATE_TOKEN.test(line)) continue;
    const km = line.match(/(estimated|tentative)?\s*(occupancy|completion|closing|closings|move-in|possession)/i);
    if (!km || km.index === undefined) continue;
    let sliced = line.slice(km.index).split(';')[0];
    sliced = sliced.replace(/\s*\((?:per|source)[^)]*\)\s*/gi, '').trim();
    const tokens = [...sliced.matchAll(new RegExp(DATE_TOKEN.source, 'gi'))];
    if (!tokens.length) continue;
    const last = tokens[tokens.length - 1];
    const end = (last.index ?? 0) + last[0].length;
    sliced = sliced.slice(0, end).trim().replace(/[,;:.\s]+$/, '');
    if (!sliced) continue;
    return sliced;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Step 7 — extended middle-clause chain (research §11 step 7).
// ---------------------------------------------------------------------------

export function fallbackMid(row: MetaRow, typeInfo: TypeInfo): string | null {
  const s = (row.selling_status || '').trim().toLowerCase();
  if (s.includes('sold out') || s === 'sold' || s.startsWith('sold ')) {
    return 'Sold out — ask about similar homes';
  }
  if (s.includes('cancel')) return 'Registration closed';
  if (s.includes('on hold')) return 'On hold — register for updates';
  if (typeInfo.range && typeInfo.rangeShort && !typeInfo.fromRange) {
    return `${typeInfo.rangeShort} suites`;
  }
  if (s.includes('selling')) return 'Now selling';
  if (s.includes('coming soon') || s.includes('registration')) {
    return 'Coming soon — register for updates';
  }
  if (s.includes('resale')) return 'Resale — ask about availability';
  return null;
}

// ---------------------------------------------------------------------------
// Step 8 — assemble + truncate (research §11). The tail is never dropped
// or cut; truncation is always at a word boundary.
// ---------------------------------------------------------------------------

function truncateWords(s: string, limit: number): string {
  if (s.length <= limit) return s;
  const cut = s.slice(0, limit);
  const i = cut.lastIndexOf(' ');
  if (i <= 0) return '';
  return cut.slice(0, i).replace(/[ .,;:]+$/, '');
}

function joinMeta(head: string, mid: string | null): string {
  const parts = [head];
  if (mid) {
    const m = mid[0].toLowerCase() === mid[0] ? mid[0].toUpperCase() + mid.slice(1) : mid;
    parts.push(m.endsWith('.') ? m : `${m}.`);
  }
  parts.push(META_TAIL);
  return parts.join(' ');
}

const DANGLING = /\b(with|from|at|in|on|and|to|of|for|—)\s*$/i;

/** Shrink a middle clause to maxLen at a word boundary (research §11 step 8a). */
function shrinkMid(
  mid: string,
  maxLen: number,
  kind: 'evidence' | 'filler',
  evidenceRe: RegExp | null,
): string | null {
  if (mid.length <= maxLen) return mid;
  if (kind === 'filler') {
    // Fillers are kept whole, tried in short form (before " — "), else dropped.
    const short = mid.split(' — ')[0];
    if (short !== mid && short.length <= maxLen) return short;
    return null;
  }
  const cut = truncateWords(mid, maxLen);
  if (!cut || cut.length < 12) return null;
  const cleaned = cut.replace(DANGLING, '').trim();
  if (!cleaned || cleaned.length < 12) return null;
  if (evidenceRe && !evidenceRe.test(cleaned)) return null;
  return cleaned;
}

export function generateMetaDescription(row: MetaRow): string {
  const title = displayTitle(row.title, row.developer);
  const typeInfo = deriveType(row);
  const price = derivePrice(row.price_text);
  const city = (row.city || 'Ontario').trim() || 'Ontario';
  const developer = (row.developer || 'a builder').trim() || 'a builder';
  let head = `${title} in ${city} by ${developer}: ${typeInfo.type} ${price.text}.`;
  const dep = depositSummary(row.deposit_list);
  const occ = dep === null ? occupancyLine(row.highlights) : null;
  let mid: string | null = dep ?? occ ?? fallbackMid(row, typeInfo);
  // Middle-clause kind drives the shrink rule: deposits/occupancy carry
  // an evidence token ($/%/date); fillers are whole-or-dropped.
  let midKind: 'evidence' | 'filler' | null = null;
  let evidenceRe: RegExp | null = null;
  if (dep !== null) {
    midKind = 'evidence';
    evidenceRe = /[$%]/;
  } else if (occ !== null) {
    midKind = 'evidence';
    evidenceRe = DATE_TOKEN;
  } else if (mid !== null) {
    midKind = 'filler';
  }
  let meta = joinMeta(head, mid);
  if (meta.length <= 160) return meta;
  // (a) shrink the middle clause.
  if (mid && midKind) {
    const maxMid = 160 - head.length - META_TAIL.length - 3;
    const shrunk = shrinkMid(mid, maxMid, midKind, evidenceRe);
    mid = shrunk;
    if (shrunk === null) midKind = null;
    meta = joinMeta(head, mid);
    if (meta.length <= 160) return meta;
  }
  // (b) drop the "Pricing not yet published" phrase (never a real price).
  if (meta.length > 160 && price.kind === 'none') {
    head = head.replace(' Pricing not yet published.', '.');
    meta = joinMeta(head, mid);
    if (meta.length <= 160) return meta;
  }
  // (c) drop "by <Builder>".
  if (meta.length > 160) {
    head = head.replace(` by ${developer}:`, ':');
    meta = joinMeta(head, mid);
    if (meta.length <= 160) return meta;
  }
  // (d) truncate the head at a word boundary (fired 0 times on current data).
  if (meta.length > 160) {
    const headBudget =
      160 - META_TAIL.length - 1 - (mid ? mid.length + 2 : 0);
    head = truncateWords(head, headBudget);
    meta = joinMeta(head, mid);
  }
  // Last-resort guard (unreachable on current data): word-boundary cut of
  // the whole string so the 160 cap is never breached.
  if (meta.length > 160) {
    meta = truncateWords(meta, 160);
  }
  return meta;
}
