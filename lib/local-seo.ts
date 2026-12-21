// lib/local-seo.ts — Ontario local-SEO landing pages (Dec 3, 2026).
//
// Inventory-driven eligibility for /cities/[city]/[landing]:
//   city x type            condos | townhomes | detached-homes | semi-detached
//   city x budget          under-500k | under-700k | under-900k | under-1m
//   city x type x budget   e.g. townhomes-under-900k
//   plan-verified exact    e.g. 3-bedroom-townhomes-under-900k
//
// Data truth (DB audit Dec 3, 2026): listings are project-level free
// text. There is no home-type / occupancy / source-date / last-checked
// column on c21_portal_listings; price_basis is populated on ~6.6% of
// rows. project_units holds 18 units across 4 Brampton projects only.
// So:
//   - Project-level combos match on the row's OWN explicit type signal
//     (typeSignal, the category-page policy, plus an explicit
//     semi-detached check typeSignal cannot express) and on an exact
//     published STARTING price (parseExactLeadingPrice — a decade band
//     like "$600,000s" is not an exact starting price and never
//     qualifies a project for a budget page). A starting price is
//     labelled as such everywhere; it never confirms that a specific
//     layout is under the band, and a published price never confirms
//     availability.
//   - Plan-verified pages exist ONLY where one project_units row
//     itself carries beds + price, verification_state='verified',
//     status='available', on an active-selling project, and the home
//     type is named in the unit's own label — or, where the label
//     names no type (Maya Urban Towns "Unit 62 — The Poppy"), in the
//     project's own listing text. A label naming a DIFFERENT type
//     always excludes the unit. Beds/price are never taken from
//     project-level text.
//   - Eligibility (Dec 21, 2026, index-everything): no thinness gate.
//     A combo with >= 1 matching active-selling project (plan pages:
//     >= 1 verified unit) is eligible for the sitemap and city-hub
//     links. Every known combo page itself is index,follow via the
//     root layout, including a 0-match combo, which renders with its
//     honest count and alternatives; unknown combos 404.
//   - Active = selling_status 'Selling Now' / 'Selling' exactly (the
//     audit definition). Pipeline (coming soon / registration) is
//     counted and shown separately, never inside the active count.
//   - Ontario only: Alberta city slugs keep their city hub but get no
//     local-SEO landings in this rollout.

import { cache } from 'react';
import { supabase } from './supabase';
import { parseBedsRange, parseExactLeadingPrice, typeSignal } from './project-matching';
import { depositStatedTotal } from './city-page';
import { occupancyLine } from './project-meta';
import { parsePriceBasis } from './finance';
import {
  ALBERTA_CITY_SLUGS,
  canonicalCitySlug,
  displayNameForSlug,
} from './city-slugs';

// Existence only since Dec 21, 2026 — the old 6-project / 3-unit /
// 2-project thinness thresholds are removed (Sam: index everything).
export const LOCAL_SEO_MIN_PROJECTS = 1;
export const LOCAL_SEO_PLAN_MIN_UNITS = 1;
export const LOCAL_SEO_PLAN_MIN_PROJECTS = 1;

export type LocalSeoType = 'condo' | 'town' | 'detached' | 'semi';

export const LOCAL_SEO_TYPES: {
  type: LocalSeoType;
  slug: string;
  plural: string;
  singular: string;
}[] = [
  { type: 'condo', slug: 'condos', plural: 'Condos', singular: 'Condo' },
  { type: 'town', slug: 'townhomes', plural: 'Townhomes', singular: 'Townhome' },
  { type: 'detached', slug: 'detached-homes', plural: 'Detached Homes', singular: 'Detached Home' },
  { type: 'semi', slug: 'semi-detached', plural: 'Semi-Detached Homes', singular: 'Semi-Detached Home' },
];

export const LOCAL_SEO_BANDS: { slug: string; value: number; label: string }[] = [
  { slug: 'under-500k', value: 500_000, label: 'Under $500K' },
  { slug: 'under-700k', value: 700_000, label: 'Under $700K' },
  { slug: 'under-900k', value: 900_000, label: 'Under $900K' },
  { slug: 'under-1m', value: 1_000_000, label: 'Under $1M' },
];

export interface LocalSeoCombo {
  kind: 'type' | 'budget' | 'type-budget' | 'plan';
  /** Landing slug, e.g. "townhomes-under-900k". */
  slug: string;
  type: LocalSeoType | null;
  band: number | null;
  bandSlug: string | null;
  bandLabel: string | null;
  /** Exact bedroom count — plan-verified combos only. */
  beds: number | null;
}

const TYPE_BY_SLUG = new Map(LOCAL_SEO_TYPES.map((t) => [t.slug, t]));
const BAND_BY_SLUG = new Map(LOCAL_SEO_BANDS.map((b) => [b.slug, b]));
const TYPE_SLUGS = LOCAL_SEO_TYPES.map((t) => t.slug).join('|');
const BAND_SLUGS = LOCAL_SEO_BANDS.map((b) => b.slug).join('|');

/** Parse a landing slug into a known combo, or null (unknown -> 404). */
export function parseLandingSlug(raw: string): LocalSeoCombo | null {
  const slug = (raw || '').trim().toLowerCase();
  let m = slug.match(new RegExp(`^([1-6])-bedroom-(${TYPE_SLUGS})-(${BAND_SLUGS})$`));
  if (m) {
    const t = TYPE_BY_SLUG.get(m[2])!;
    const b = BAND_BY_SLUG.get(m[3])!;
    return { kind: 'plan', slug, type: t.type, band: b.value, bandSlug: b.slug, bandLabel: b.label, beds: parseInt(m[1], 10) };
  }
  m = slug.match(new RegExp(`^(${TYPE_SLUGS})-(${BAND_SLUGS})$`));
  if (m) {
    const t = TYPE_BY_SLUG.get(m[1])!;
    const b = BAND_BY_SLUG.get(m[2])!;
    return { kind: 'type-budget', slug, type: t.type, band: b.value, bandSlug: b.slug, bandLabel: b.label, beds: null };
  }
  if (BAND_BY_SLUG.has(slug)) {
    const b = BAND_BY_SLUG.get(slug)!;
    return { kind: 'budget', slug, type: null, band: b.value, bandSlug: b.slug, bandLabel: b.label, beds: null };
  }
  if (TYPE_BY_SLUG.has(slug)) {
    const t = TYPE_BY_SLUG.get(slug)!;
    return { kind: 'type', slug, type: t.type, band: null, bandSlug: null, bandLabel: null, beds: null };
  }
  return null;
}

export function comboSlug(type: LocalSeoType | null, bandSlug: string | null, beds?: number | null): string {
  const t = type ? LOCAL_SEO_TYPES.find((x) => x.type === type)!.slug : null;
  if (beds != null && t && bandSlug) return `${beds}-bedroom-${t}-${bandSlug}`;
  if (t && bandSlug) return `${t}-${bandSlug}`;
  return (t || bandSlug) as string;
}

/** H1 / title core, e.g. "Townhomes in Brampton Under $900K". */
export function comboHeading(combo: LocalSeoCombo, cityName: string): string {
  const typeLabel = combo.type
    ? LOCAL_SEO_TYPES.find((t) => t.type === combo.type)!.plural
    : 'Homes';
  const bedsPart = combo.kind === 'plan' && combo.beds != null ? `${combo.beds}-Bedroom ` : '';
  const bandPart = combo.bandLabel ? ` ${combo.bandLabel}` : '';
  return `${bedsPart}${typeLabel} in ${cityName}${bandPart}`;
}

/** City-leading anchor text for internal links. */
export function comboAnchor(combo: LocalSeoCombo, cityName: string): string {
  return `${cityName} ${comboHeading(combo, cityName).replace(` in ${cityName}`, '')}`.replace(
    /^(\S+) (\d+-Bedroom)/,
    '$1 $2',
  );
}

// ---------------------------------------------------------------------------
// Row shapes (only the columns this module selects)
// ---------------------------------------------------------------------------

export interface LocalSeoListingRow {
  id: string;
  slug: string | null;
  title: string;
  price_text: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  image_url: string | null;
  city: string;
  developer: string | null;
  selling_status: string;
  neighborhood: string | null;
  created_at: string | null;
  deposit_list: string[] | null;
  highlights: string[] | null;
  price_basis: string | null;
}

export interface LocalSeoUnitRow {
  id: string;
  project_id: string;
  unit_label: string | null;
  floor_plan_name: string | null;
  beds: number | null;
  baths: number | null;
  sqft_min: number | null;
  sqft_max: number | null;
  price_cents: number | null;
  price_basis: string | null;
  source: string | null;
  last_verified_at: string | null;
  verification_state: string | null;
  status: string | null;
}

export function isActiveSelling(row: { selling_status?: string | null }): boolean {
  const s = (row.selling_status || '').trim().toLowerCase();
  return s === 'selling now' || s === 'selling';
}

export function isPipeline(row: { selling_status?: string | null }): boolean {
  const s = (row.selling_status || '').trim().toLowerCase();
  return s.startsWith('coming soon') || s === 'registration phase';
}

/**
 * Explicit home-type signal from the row's own title/beds/price text —
 * the category-page typeSignal policy, with semi-detached checked
 * first because "semi-detached" contains "detached" and typeSignal has
 * no semi family. Null = the listing names no type; never guessed.
 */
export function localSeoTypeSignal(row: LocalSeoListingRow): LocalSeoType | null {
  const hay = `${row.title || ''} ${row.beds_text || ''} ${row.price_text || ''}`.toLowerCase();
  if (/\bsemi[\s-]?detached\b|\bsemis\b/.test(hay)) return 'semi';
  const signal = typeSignal(row);
  if (signal === 'condo' || signal === 'town' || signal === 'detached') return signal;
  return null;
}

/** Type named inside a unit's own label / floor-plan name, or null. */
export function unitTypeSignal(unit: LocalSeoUnitRow): LocalSeoType | null {
  const hay = `${unit.unit_label || ''} ${unit.floor_plan_name || ''}`.toLowerCase();
  if (!hay.trim()) return null;
  if (/\bsemi[\s-]?detached\b|\bsemis\b/.test(hay)) return 'semi';
  if (/\bdetached\b|\bsingles?\b/.test(hay)) return 'detached';
  if (/\btown/.test(hay)) return 'town';
  if (/\bcondos?\b|\bapartments?\b|\bsuites?\b/.test(hay)) return 'condo';
  return null;
}

export function basisLabel(basis: string | null | undefined): string {
  switch ((basis || '').trim().toLowerCase()) {
    case 'net':
      return 'Net of HST rebate';
    case 'inclusive':
    case 'hst_included':
      return 'HST included';
    case 'exclusive':
    case 'hst_extra':
      return 'HST extra';
    default:
      return 'Basis not published';
  }
}

function projectBasisLabel(row: LocalSeoListingRow): string {
  const col = (row.price_basis || '').trim().toLowerCase();
  if (col === 'net' || col === 'inclusive' || col === 'exclusive') return basisLabel(col);
  const parsed = parsePriceBasis(row.price_text);
  return parsed === 'unknown' ? 'Basis not published' : basisLabel(parsed);
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

export interface LocalSeoPlanCard {
  unitId: string;
  planLabel: string;
  beds: number;
  baths: number | null;
  sqftMin: number | null;
  sqftMax: number | null;
  priceCents: number;
  basisLabel: string;
  source: string | null;
  lastVerifiedAt: string | null;
}

export interface LocalSeoCard {
  id: string;
  slug: string | null;
  title: string;
  builder: string;
  cityName: string;
  citySlug: string;
  status: string;
  imageUrl: string | null;
  /** Published price text verbatim (project starting price). */
  priceText: string;
  /** Exact published starting price in dollars, or null. */
  startingPrice: number | null;
  priceBasisLabel: string;
  bedsText: string;
  bedsRange: [number, number] | null;
  depositSummary: string;
  occupancy: string;
  sourceDateLabel: string;
  createdAt: string | null;
  /** Present only on plan-verified pages: the qualifying unit itself. */
  plan: LocalSeoPlanCard | null;
}

function money(n: number): string {
  return `$${n.toLocaleString('en-CA')}`;
}

function toCard(row: LocalSeoListingRow, cityName: string, citySlug: string, plan: LocalSeoPlanCard | null): LocalSeoCard {
  const deposits = row.deposit_list || [];
  const stated = depositStatedTotal(deposits);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title || 'Untitled project',
    builder: (row.developer || '').trim() || 'Builder not published',
    cityName,
    citySlug,
    status: row.selling_status,
    imageUrl: row.image_url || null,
    priceText: (row.price_text || '').trim() || 'Pricing TBA',
    startingPrice: parseExactLeadingPrice(row.price_text),
    priceBasisLabel: projectBasisLabel(row),
    // Placeholder beds text ("TBA", "See documents", a type word)
    // carries no bedroom figure — say so instead of echoing it.
    bedsText: parseBedsRange(row.beds_text)
      ? (row.beds_text || '').trim()
      : 'Not published',
    bedsRange: parseBedsRange(row.beds_text),
    depositSummary:
      stated !== null
        ? `${money(stated)} total stated`
        : deposits.length > 0
          ? 'Deposit details published — see project page'
          : 'Not published',
    occupancy: occupancyLine(row.highlights) || 'Not published',
    // No source / source-date column exists on the listings table.
    sourceDateLabel: 'Source date not published',
    createdAt: row.created_at,
    plan,
  };
}

// ---------------------------------------------------------------------------
// Index: every Ontario city x combo, computed once per request
// ---------------------------------------------------------------------------

export interface LocalSeoCity {
  slug: string;
  name: string;
  total: number;
  active: number;
  pipeline: number;
  /** Home types present among active rows (explicit signal only). */
  activeTypes: { type: LocalSeoType; label: string; count: number }[];
}

export interface LocalSeoLanding {
  citySlug: string;
  cityName: string;
  combo: LocalSeoCombo;
  href: string;
  heading: string;
  anchor: string;
  eligible: boolean;
  /** Active-selling matching projects (plan pages: distinct projects). */
  activeCount: number;
  /** Matching plan units (plan pages only; 0 otherwise). */
  unitCount: number;
  pipelineCount: number;
  cards: LocalSeoCard[];
  pipelineCards: LocalSeoCard[];
}

export interface LocalSeoIndex {
  cities: Map<string, LocalSeoCity>;
  landings: Map<string, LocalSeoLanding>; // key `${citySlug}/${comboSlug}`
  eligible: LocalSeoLanding[];
}

function matchesProject(row: LocalSeoListingRow, combo: LocalSeoCombo): boolean {
  if (combo.type && localSeoTypeSignal(row) !== combo.type) return false;
  if (combo.band !== null) {
    const start = parseExactLeadingPrice(row.price_text);
    if (start === null || start >= combo.band) return false;
  }
  return true;
}

function qualifyingUnits(
  units: LocalSeoUnitRow[],
  projectById: Map<string, LocalSeoListingRow>,
  citySlug: string,
  combo: LocalSeoCombo,
): { unit: LocalSeoUnitRow; project: LocalSeoListingRow }[] {
  if (combo.kind !== 'plan' || combo.beds === null || combo.band === null || !combo.type) return [];
  const out: { unit: LocalSeoUnitRow; project: LocalSeoListingRow }[] = [];
  for (const unit of units) {
    if (unit.verification_state !== 'verified' || unit.status !== 'available') continue;
    if (unit.beds !== combo.beds) continue;
    if (unit.price_cents === null || unit.price_cents >= combo.band * 100) continue;
    const project = projectById.get(unit.project_id);
    if (!project || !isActiveSelling(project)) continue;
    const labelType = unitTypeSignal(unit);
    if (labelType !== null && labelType !== combo.type) continue;
    if (labelType === null && localSeoTypeSignal(project) !== combo.type) continue;
    if (canonicalCitySlug(project.city || '') !== citySlug) continue;
    out.push({ unit, project });
  }
  return out.sort((a, b) => (a.unit.price_cents as number) - (b.unit.price_cents as number));
}

/** Pure index builder — unit-testable without the DB. */
export function buildLocalSeoIndex(
  rows: LocalSeoListingRow[],
  units: LocalSeoUnitRow[],
): LocalSeoIndex {
  const cities = new Map<string, LocalSeoCity>();
  const rowsByCity = new Map<string, LocalSeoListingRow[]>();
  for (const row of rows) {
    const slug = canonicalCitySlug(row.city || '');
    if (!slug || ALBERTA_CITY_SLUGS.has(slug)) continue;
    if (!rowsByCity.has(slug)) rowsByCity.set(slug, []);
    rowsByCity.get(slug)!.push(row);
  }
  for (const [slug, cityRows] of rowsByCity) {
    const stored =
      cityRows.map((r) => String(r.city || '')).find((c) => canonicalCitySlug(c) === slug && /[a-z]/.test(c)) ||
      displayNameForSlug(slug);
    const activeRows = cityRows.filter(isActiveSelling);
    const typeCounts = new Map<LocalSeoType, number>();
    for (const r of activeRows) {
      const t = localSeoTypeSignal(r);
      if (t) typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
    }
    cities.set(slug, {
      slug,
      name: stored,
      total: cityRows.length,
      active: activeRows.length,
      pipeline: cityRows.filter(isPipeline).length,
      activeTypes: LOCAL_SEO_TYPES.filter((t) => (typeCounts.get(t.type) || 0) > 0).map((t) => ({
        type: t.type,
        label: t.plural,
        count: typeCounts.get(t.type) as number,
      })),
    });
  }

  const projectById = new Map(rows.map((r) => [r.id, r]));
  const landings = new Map<string, LocalSeoLanding>();
  const eligible: LocalSeoLanding[] = [];

  const combos: LocalSeoCombo[] = [];
  for (const t of LOCAL_SEO_TYPES) combos.push(parseLandingSlug(t.slug)!);
  for (const b of LOCAL_SEO_BANDS) combos.push(parseLandingSlug(b.slug)!);
  for (const t of LOCAL_SEO_TYPES)
    for (const b of LOCAL_SEO_BANDS) combos.push(parseLandingSlug(`${t.slug}-${b.slug}`)!);
  for (let beds = 1; beds <= 6; beds++)
    for (const t of LOCAL_SEO_TYPES)
      for (const b of LOCAL_SEO_BANDS)
        combos.push(parseLandingSlug(`${beds}-bedroom-${t.slug}-${b.slug}`)!);

  for (const city of cities.values()) {
    const cityRows = rowsByCity.get(city.slug) || [];
    const activeRows = cityRows.filter(isActiveSelling);
    const pipelineRows = cityRows.filter(isPipeline);
    for (const combo of combos) {
      let cards: LocalSeoCard[] = [];
      let pipelineCards: LocalSeoCard[] = [];
      let unitCount = 0;
      if (combo.kind === 'plan') {
        const hits = qualifyingUnits(units, projectById, city.slug, combo);
        unitCount = hits.length;
        cards = hits.map(({ unit, project }) =>
          toCard(project, city.name, city.slug, {
            unitId: unit.id,
            planLabel: (unit.unit_label || unit.floor_plan_name || 'Verified plan').trim(),
            beds: unit.beds as number,
            baths: unit.baths,
            sqftMin: unit.sqft_min,
            sqftMax: unit.sqft_max,
            priceCents: unit.price_cents as number,
            basisLabel: basisLabel(unit.price_basis),
            source: unit.source,
            lastVerifiedAt: unit.last_verified_at,
          }),
        );
      } else {
        cards = activeRows
          .filter((r) => matchesProject(r, combo))
          .sort(
            (a, b) =>
              (parseExactLeadingPrice(a.price_text) ?? Number.MAX_SAFE_INTEGER) -
                (parseExactLeadingPrice(b.price_text) ?? Number.MAX_SAFE_INTEGER) ||
              a.title.localeCompare(b.title),
          )
          .map((r) => toCard(r, city.name, city.slug, null));
        pipelineCards = pipelineRows
          .filter((r) => matchesProject(r, combo))
          .map((r) => toCard(r, city.name, city.slug, null));
      }
      const activeCount =
        combo.kind === 'plan' ? new Set(cards.map((c) => c.id)).size : cards.length;
      const isEligible =
        combo.kind === 'plan'
          ? unitCount >= LOCAL_SEO_PLAN_MIN_UNITS && activeCount >= LOCAL_SEO_PLAN_MIN_PROJECTS
          : activeCount >= LOCAL_SEO_MIN_PROJECTS;
      const landing: LocalSeoLanding = {
        citySlug: city.slug,
        cityName: city.name,
        combo,
        href: `/cities/${city.slug}/${combo.slug}`,
        heading: comboHeading(combo, city.name),
        anchor: comboAnchor(combo, city.name),
        eligible: isEligible,
        activeCount,
        unitCount,
        pipelineCount: pipelineCards.length,
        cards,
        pipelineCards,
      };
      landings.set(`${city.slug}/${combo.slug}`, landing);
      if (isEligible) eligible.push(landing);
    }
  }
  eligible.sort((a, b) => a.href.localeCompare(b.href));
  return { cities, landings, eligible };
}

const LISTING_SELECT =
  'id, slug, title, price_text, beds_text, sqft_text, image_url, city, developer, selling_status, neighborhood, created_at, deposit_list, highlights, price_basis';
const UNIT_SELECT =
  'id, project_id, unit_label, floor_plan_name, beds, baths, sqft_min, sqft_max, price_cents, price_basis, source, last_verified_at, verification_state, status';

/** One listings fetch + one units fetch per request (React cache). */
export const fetchLocalSeoIndex = cache(async (): Promise<LocalSeoIndex> => {
  const [listingsRes, unitsRes] = await Promise.all([
    supabase.from('c21_portal_listings').select(LISTING_SELECT).limit(1000),
    supabase.from('project_units').select(UNIT_SELECT).limit(1000),
  ]);
  const rows = (listingsRes.error ? [] : listingsRes.data || []) as LocalSeoListingRow[];
  const units = (unitsRes.error ? [] : unitsRes.data || []) as LocalSeoUnitRow[];
  return buildLocalSeoIndex(rows, units);
});

/**
 * Alternatives for a below-threshold landing: the nearest eligible
 * widening of the same criteria (next band up, type-only, budget-only,
 * the project-level version of a plan combo), then the city hub.
 * Changed criteria are named in each label — never a silent swap.
 */
export function landingAlternatives(
  index: LocalSeoIndex,
  landing: LocalSeoLanding,
): { href: string; label: string }[] {
  const out: { href: string; label: string }[] = [];
  const seen = new Set<string>([landing.href]);
  const push = (slug: string | null, note: string) => {
    if (!slug) return;
    const alt = index.landings.get(`${landing.citySlug}/${slug}`);
    if (!alt || !alt.eligible || seen.has(alt.href)) return;
    seen.add(alt.href);
    out.push({
      href: alt.href,
      label: `${alt.anchor} — ${note} (${
        alt.combo.kind === 'plan'
          ? `${alt.unitCount} plan-verified units across ${alt.activeCount} projects`
          : `${alt.activeCount} active-selling projects`
      })`,
    });
  };
  const { combo } = landing;
  const bandIdx = combo.bandSlug ? LOCAL_SEO_BANDS.findIndex((b) => b.slug === combo.bandSlug) : -1;
  const nextBand = bandIdx >= 0 && bandIdx < LOCAL_SEO_BANDS.length - 1 ? LOCAL_SEO_BANDS[bandIdx + 1] : null;
  if (combo.kind === 'plan') {
    // Widen to the project-level starting-price version of the same
    // type+band, then the next band up at plan level.
    push(comboSlug(combo.type, combo.bandSlug), 'project starting prices, not plan-verified');
    if (nextBand) push(comboSlug(combo.type, nextBand.slug, combo.beds), `wider budget (${nextBand.label.toLowerCase()})`);
  }
  if (nextBand && combo.kind !== 'plan') {
    push(comboSlug(combo.type, nextBand.slug), `wider budget (${nextBand.label.toLowerCase()})`);
  }
  if (combo.type && combo.bandSlug) push(comboSlug(combo.type, null), 'any published starting price');
  if (combo.type && combo.bandSlug) push(comboSlug(null, combo.bandSlug), 'all home types');
  if (!combo.type && combo.bandSlug && nextBand) push(nextBand.slug, `wider budget (${nextBand.label.toLowerCase()})`);
  if (combo.kind === 'type') {
    for (const t of LOCAL_SEO_TYPES) {
      if (t.type !== combo.type) push(t.slug, 'different home type');
    }
  }
  out.push({
    href: `/cities/${landing.citySlug}`,
    label: `${landing.cityName} pre-construction homes — all projects in ${landing.cityName}`,
  });
  return out;
}

/** Eligible landings for one city (hub internal links), grouped sensibly. */
export function eligibleForCity(index: LocalSeoIndex, citySlug: string): LocalSeoLanding[] {
  const order = (l: LocalSeoLanding) =>
    l.combo.kind === 'plan' ? 0 : l.combo.kind === 'type' ? 1 : l.combo.kind === 'budget' ? 2 : 3;
  return index.eligible
    .filter((l) => l.citySlug === citySlug)
    .sort((a, b) => order(a) - order(b) || a.combo.slug.localeCompare(b.combo.slug));
}
