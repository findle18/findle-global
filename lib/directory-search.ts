// lib/directory-search.ts — directory intent search + honest match
// labels (F01, Dec 3, 2026).
//
// The homepage suggested query "3-bedroom townhomes in Brampton under
// $900K" landed on /directory?q=… and returned 0: the directory did a
// literal substring match on title+developer+city, and even the
// structured form (?city=brampton&maxPrice=900000&beds=3&type=town)
// returned 0 because possible matches were dropped — beds+price can
// only confirm together on same-unit evidence (lib/project-matching
// joint gating), and the directory never loaded project_units, while
// the local-SEO landing for the same criteria shows plan-verified
// units. This module wires the existing deterministic intent parser
// into the directory and surfaces three honestly labelled groups:
//
//   plan-verified — ONE verified, available unit record carries the
//     bedroom count and price together (and the home type, when asked,
//     is named in the unit label or the project's own listing — the
//     lib/local-seo plan rule). The card names that exact plan. A
//     published price is still not confirmed availability.
//   confirmed — every stated criterion confirms on project-level data.
//   possible — nothing contradicts the criteria, but something is
//     unverified (project-level price/beds, unstated type, …). The
//     reasons are named; possible is never presented as exact.
//
// Literal search still wins for project/builder names: a query only
// becomes an intent search when it states a budget or bedroom count,
// or at least two of city/type/beds/budget/tenure/basis/occupancy —
// "Maya Urban Towns" (type word only) and "Brampton" (city only) stay
// literal substring searches exactly as before.

import {
  criteriaFromSearchFilters,
  emptySearchFilters,
  parseFiltersDeterministic,
  partitionCandidates,
  possibleMatchReasons,
  typeSignal,
  type CandidateEvaluation,
  type MatchCriteria,
  type MatchableRow,
} from './project-matching';

/** One project_units row, as the directory selects it. */
export interface DirectoryUnitRow {
  project_id: string;
  unit_label: string | null;
  floor_plan_name: string | null;
  beds: number | null;
  price_cents: number | null;
  price_basis: string | null;
  last_verified_at: string | null;
  verification_state: string | null;
  status: string | null;
}

export type DirectoryMatchKind = 'plan-verified' | 'confirmed' | 'possible';

export interface DirectoryMatchLabel {
  kind: DirectoryMatchKind;
  /** Short badge line, e.g. "Plan-verified match" / "Possible match". */
  heading: string;
  /** Evidence line naming the plan, or why the match is only possible. */
  detail: string;
}

export interface DirectoryMatch<T extends MatchableRow> {
  row: T;
  evaluation: CandidateEvaluation;
  label: DirectoryMatchLabel | null;
  /** Qualifying verified units behind a plan-verified label. */
  planUnitCount: number;
}

export interface DirectoryCriteriaResolution {
  criteria: MatchCriteria;
  /** True when q was read as intent (city/type/beds/budget), not literal text. */
  intentMode: boolean;
  /** Plain-language reading of the intent, for the results header. */
  intentSummary: string | null;
  /** Possible matches may be surfaced (labelled) for this criteria set. */
  surfacePossible: boolean;
}

const TYPE_PLURAL: Record<string, string> = {
  town: 'townhomes',
  condo: 'condos',
  detached: 'detached homes',
  semi: 'semi-detached homes',
  stacked: 'stacked townhomes',
  commercial: 'commercial properties',
};

function money(n: number): string {
  return `$${n.toLocaleString('en-CA')}`;
}

/**
 * Resolve the effective match criteria for a directory view: the
 * deterministic intent parse of q, with explicit structured URL
 * filters winning per field. Status stage always comes from the URL.
 */
export function resolveDirectoryCriteria(input: {
  q: string;
  city: string | null;
  maxPrice: number | null;
  minPrice: number | null;
  beds: number | null;
  type: string | null;
  statusStage: string;
}): DirectoryCriteriaResolution {
  const q = input.q.trim();
  const parsed = q
    ? criteriaFromSearchFilters(parseFiltersDeterministic(q, emptySearchFilters()))
    : null;
  const intentFields = parsed
    ? [
        parsed.city,
        parsed.propertyType,
        parsed.minBeds,
        parsed.maxPrice,
        parsed.legalTenure,
        parsed.priceBasis,
        parsed.occupancyBefore,
      ].filter((v) => v !== null && v !== undefined).length
    : 0;
  const intentMode = Boolean(
    parsed && (parsed.minBeds != null || parsed.maxPrice != null || intentFields >= 2),
  );
  const fromIntent = intentMode ? parsed : null;

  const criteria: MatchCriteria = {
    city: input.city ?? fromIntent?.city ?? null,
    maxPrice: input.maxPrice ?? fromIntent?.maxPrice ?? null,
    minPrice: input.minPrice,
    minBeds: input.beds ?? fromIntent?.minBeds ?? null,
    propertyType:
      (input.type as MatchCriteria['propertyType']) ?? fromIntent?.propertyType ?? null,
    statusStage: input.statusStage,
    legalTenure: fromIntent?.legalTenure ?? null,
    priceBasis: fromIntent?.priceBasis ?? null,
    occupancyBefore: fromIntent?.occupancyBefore ?? null,
    strict: fromIntent?.strict ?? false,
  };

  // Possible matches surface only for a compound brief (at least two
  // of city / type / beds / price) and never in strict mode. Single-
  // filter views (city only, price only, …) keep their previous
  // confirmed-only behaviour, so a city view is not polluted by
  // unknown-city rows.
  const compoundFields = [
    criteria.city,
    criteria.propertyType,
    criteria.minBeds,
    criteria.maxPrice ?? criteria.minPrice,
  ].filter((v) => v !== null && v !== undefined).length;
  const surfacePossible = compoundFields >= 2 && !criteria.strict;

  let intentSummary: string | null = null;
  if (intentMode) {
    const parts: string[] = [];
    if (criteria.minBeds != null) parts.push(`${criteria.minBeds}+ bedrooms`);
    if (criteria.propertyType) parts.push(TYPE_PLURAL[criteria.propertyType] ?? criteria.propertyType);
    if (criteria.city) parts.push(`in ${criteria.city}`);
    if (criteria.maxPrice != null) parts.push(`under ${money(criteria.maxPrice)}`);
    if (criteria.legalTenure) parts.push(criteria.legalTenure);
    intentSummary = parts.length ? parts.join(' · ') : null;
  }

  return { criteria, intentMode, intentSummary, surfacePossible };
}

/** Type named inside a unit's own label / floor-plan name, or null.
 *  Mirrors lib/local-seo unitTypeSignal (kept local so this module
 *  stays free of the local-SEO index's DB imports). */
function unitLabelType(unit: DirectoryUnitRow): string | null {
  const hay = `${unit.unit_label || ''} ${unit.floor_plan_name || ''}`.toLowerCase();
  if (!hay.trim()) return null;
  if (/\bsemi[\s-]?detached\b|\bsemis\b/.test(hay)) return 'semi';
  if (/\bstacked\b/.test(hay)) return 'stacked';
  if (/\bdetached\b|\bsingles?\b/.test(hay)) return 'detached';
  if (/\btown/.test(hay)) return 'town';
  if (/\bcondos?\b|\bapartments?\b|\bsuites?\b/.test(hay)) return 'condo';
  return null;
}

function unitBasisLabel(basis: string | null): string | null {
  switch ((basis || '').trim().toLowerCase()) {
    case 'net':
    case 'net_of_rebate':
      return 'Net of HST rebate';
    case 'inclusive':
    case 'hst_included':
      return 'HST included';
    case 'exclusive':
    case 'hst_extra':
      return 'Plus HST';
    default:
      return null;
  }
}

/**
 * Verified, available units of one project that satisfy beds + price
 * together on the SAME unit record, with the home-type rule applied
 * when a type was asked for: a label naming a different type excludes
 * the unit; a silent label needs the project's own listing to name
 * the type. Cheapest first. Empty unless beds and a price bound are
 * both stated — plan-verified is a same-unit claim, nothing less.
 */
export function qualifyingPlanUnits(
  row: MatchableRow,
  units: DirectoryUnitRow[],
  criteria: MatchCriteria,
): DirectoryUnitRow[] {
  if (criteria.minBeds == null || (criteria.maxPrice == null && criteria.minPrice == null)) {
    return [];
  }
  const wantType = criteria.propertyType ?? null;
  return units
    .filter((u) => {
      if (u.verification_state !== 'verified' || u.status !== 'available') return false;
      if (u.beds === null || u.beds < criteria.minBeds!) return false;
      if (u.price_cents === null) return false;
      const dollars = u.price_cents / 100;
      if (criteria.maxPrice != null && dollars > criteria.maxPrice) return false;
      if (criteria.minPrice != null && dollars < criteria.minPrice) return false;
      if (wantType) {
        const labelType = unitLabelType(u);
        if (labelType !== null && labelType !== wantType) return false;
        if (labelType === null && typeSignal(row) !== wantType) return false;
      }
      return true;
    })
    .sort((a, b) => (a.price_cents as number) - (b.price_cents as number));
}

function planLabel(unit: DirectoryUnitRow): DirectoryMatchLabel {
  const name = (unit.unit_label || unit.floor_plan_name || 'Verified plan').trim();
  const basis = unitBasisLabel(unit.price_basis);
  const verified = unit.last_verified_at
    ? ` · Last verified ${new Date(unit.last_verified_at).toLocaleDateString('en-CA', {
        timeZone: 'UTC',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })}`
    : '';
  return {
    kind: 'plan-verified',
    heading: 'Plan-verified match',
    detail:
      `${name} — ${unit.beds} bed · ${money(Math.round((unit.price_cents as number) / 100))}` +
      `${basis ? ` (${basis})` : ''}${verified}. ` +
      'One verified unit record carries bedrooms and price together. ' +
      'A published price is not confirmed availability — confirm with the builder.',
  };
}

/**
 * Partition rows into labelled directory matches. Plan-verified
 * projects lead (cheapest qualifying unit first), then confirmed,
 * then possible (fewest unverified criteria first). Possible matches
 * are included only when surfacePossible; excluded rows never appear.
 * Labels are attached only when surfacePossible or a plan qualifies —
 * plain single-filter views render exactly as before.
 */
export function selectDirectoryMatches<T extends MatchableRow>(
  rows: T[],
  units: DirectoryUnitRow[],
  criteria: MatchCriteria,
  surfacePossible: boolean,
): DirectoryMatch<T>[] {
  const unitsByProject = new Map<string, DirectoryUnitRow[]>();
  for (const u of units) {
    const list = unitsByProject.get(u.project_id);
    if (list) list.push(u);
    else unitsByProject.set(u.project_id, [u]);
  }

  // Attach same-unit evidence so the shared joint beds+price gate can
  // confirm plan-verified projects instead of demoting them to
  // possible. Only the qualifying unit's label rides along as type
  // evidence — never the whole unit list.
  const planByRow = new Map<T, DirectoryUnitRow[]>();
  const enriched = rows.map((row) => {
    const qualifying = row.id
      ? qualifyingPlanUnits(row, unitsByProject.get(row.id) ?? [], criteria)
      : [];
    if (!qualifying.length) return row;
    planByRow.set(row, qualifying);
    const best = qualifying[0];
    return {
      ...row,
      unitBeds: best.beds,
      unitPrice: (best.price_cents as number) / 100,
      unitLabels: [best.unit_label || best.floor_plan_name || ''].filter(Boolean),
    } as T;
  });

  const { confirmed, possible } = partitionCandidates(enriched, criteria);
  const originalByEnriched = new Map<T, T>();
  enriched.forEach((row, i) => originalByEnriched.set(row, rows[i]));

  const toMatch = (
    entry: { row: T; evaluation: CandidateEvaluation },
    kind: DirectoryMatchKind,
  ): DirectoryMatch<T> => {
    const row = originalByEnriched.get(entry.row) ?? entry.row;
    const qualifying = planByRow.get(row) ?? [];
    let label: DirectoryMatchLabel | null = null;
    if (kind === 'plan-verified' && qualifying.length) {
      label = planLabel(qualifying[0]);
    } else if (kind === 'possible') {
      const reasons = possibleMatchReasons(entry.evaluation, criteria);
      // A qualifying verified unit can still sit in possible when a
      // different criterion (status, city…) is unverified. Name the
      // unit evidence, but the heading stays Possible — never exact.
      const planBit = qualifying.length
        ? `Verified unit on file: ${planLabel(qualifying[0]).detail} `
        : '';
      label = {
        kind,
        heading: 'Possible match',
        detail:
          planBit +
          `${reasons.length ? reasons.join(' · ') : 'Model price needs confirmation'}`, 
      };
    } else if (surfacePossible) {
      label = {
        kind: 'confirmed',
        heading: 'Confirmed match',
        detail:
          'Every stated filter confirms on published project data. ' +
          'A published price is not confirmed availability.',
      };
    }
    return { row, evaluation: entry.evaluation, label, planUnitCount: qualifying.length };
  };

  const planMatches: DirectoryMatch<T>[] = [];
  const confirmedMatches: DirectoryMatch<T>[] = [];
  for (const entry of confirmed) {
    const row = originalByEnriched.get(entry.row) ?? entry.row;
    if ((planByRow.get(row) ?? []).length) planMatches.push(toMatch(entry, 'plan-verified'));
    else confirmedMatches.push(toMatch(entry, 'confirmed'));
  }
  planMatches.sort((a, b) => {
    const pa = planByRow.get(a.row)?.[0]?.price_cents ?? Infinity;
    const pb = planByRow.get(b.row)?.[0]?.price_cents ?? Infinity;
    return pa - pb;
  });

  const possibleMatches = surfacePossible
    ? possible
        .map((entry) => toMatch(entry, 'possible'))
        .sort((a, b) => a.evaluation.missingLabels.length - b.evaluation.missingLabels.length)
    : [];

  return [...planMatches, ...confirmedMatches, ...possibleMatches];
}

// --- Fuzzy literal search (Sam, Dec 17, 2026) ----------------------
// "Orchid park" returned 0 although Orchard Park is on Findle: the
// literal search was exact-substring only. Exact matches still win
// and render exactly as before; only when exact finds nothing do we
// fall back to typo-tolerant token matching (edit distance), ranked
// closest first, with the top title offered as "Did you mean …?".
function normTokens(text: string): string[] {
  // Cap input: a pasted mega-query must not blow the stack/DP tables.
  return text.slice(0,2000).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).map((w)=>w.slice(0,40)).slice(0,64);
}
export function editDistance(a: string, b: string): number {
  if (a.length > 40 || b.length > 40) return 99;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}
function tokenDistance(qToken: string, hayTokens: string[]): number {
  let best = 99;
  const allowed = qToken.length >= 6 ? 2 : qToken.length >= 4 ? 1 : 0;
  for (const h of hayTokens) {
    if (h === qToken || h.startsWith(qToken)) return 0;
    if (allowed) best = Math.min(best, editDistance(qToken, h));
  }
  return best <= allowed ? best : 99;
}
export function fuzzyTextSearch<T>(
  rows: T[],
  q: string,
  textOf: (row: T) => string,
  titleOf: (row: T) => string,
  // Sam Dec 17 ranking: GTA+surrounding (0) < rest of Ontario (1) <
  // unknown (2) < other provinces (3). Title matches always lead
  // developer/city matches (Orchard Park Caledon before a Kelowna
  // project whose developer is Orchard Park Properties).
  rankOf: (row: T) => number = () => 0,
): { rows: T[]; didYouMean: string | null } {
  const qLower = q.trim().slice(0,200).toLowerCase();
  if (!qLower) return { rows, didYouMean: null };
  const exact = rows.filter((r) => textOf(r).toLowerCase().includes(qLower));
  if (exact.length) {
    const titleFirst = (r: T) => (titleOf(r).toLowerCase().includes(qLower) ? 0 : 1);
    exact.sort((a, b) => titleFirst(a) - titleFirst(b) || rankOf(a) - rankOf(b));
    return { rows: exact, didYouMean: null };
  }
  const qTokens = normTokens(q).filter((t) => t.length >= 3).slice(0, 8);
  if (!qTokens.length) return { rows: [], didYouMean: null };
  const scored: { row: T; score: number; titleHit: number }[] = [];
  for (const row of rows) {
    const hay = normTokens(textOf(row));
    const titleHay = normTokens(titleOf(row));
    let score = 0;
    let ok = true;
    for (const t of qTokens) {
      const d = tokenDistance(t, hay);
      if (d >= 99) { ok = false; break; }
      score += d;
    }
    if (!ok) continue;
    const titleHit = qTokens.every((t) => tokenDistance(t, titleHay) < 99) ? 0 : 1;
    scored.push({ row, score, titleHit });
  }
  scored.sort(
    (a, b) => a.titleHit - b.titleHit || a.score - b.score || rankOf(a.row) - rankOf(b.row),
  );
  const out = scored.slice(0, 48).map((x) => x.row);
  return { rows: out, didYouMean: out.length ? titleOf(out[0]) : null };
}
