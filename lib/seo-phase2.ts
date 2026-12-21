// lib/seo-phase2.ts — SEO/AI Phase 2 (Dec 14, 2026, preview).
//
// Project-page Q&A + search-intent landing definitions. Rules carried
// from the Phase 2 draft (~/workspace/your_files/findle-seo-ai-rollout/
// phase-2-on-page.md):
// - Answer-first, visible text = FAQ schema text word for word.
// - Real inventory only: a project appears on a landing only when its
//   own record matches (city / explicit type signal / exact published
//   starting price / published deposit total / its own text naming a
//   GO station). Unknowns read "Not published — confirm with the
//   builder", never estimated. No invented price/deposit/date/rebate.
// - Pre-construction only here. Resale MLS® and rentals stay separate;
//   no MLS data enters these pages or any AI surface.
// - No thinness gate (Dec 21, 2026, index-everything): every defined
//   landing is index,follow via the root layout, even at 0 matches,
//   with the honest count shown.

import { parseExactLeadingPrice, typeSignal } from './project-matching';
import { displayStatus } from './status';
import { priceBasisLabel } from './talk-helpers';

// No minimum since Dec 21, 2026 (was 6). Kept at 0 for reporting
// compatibility (admin SEO counts read it as the landing gate).
export const SEO_PHASE2_MIN_PROJECTS = 0;
export const COMPLIANCE_LINE =
  'Prices and incentives subject to change. Confirm with the builder.';
export const HST_DEADLINE_LINE =
  'Agreements signed April 1, 2026 to March 31, 2027 may qualify for enhanced HST relief on a new home, subject to primary-residence and other conditions. Eligibility is never promised on Findle — check the current rules and confirm with the builder.';

export interface Phase2Row {
  id: string;
  slug: string | null;
  title: string;
  price_text: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  image_url: string | null;
  city: string;
  developer: string | null;
  selling_status: string | null;
  neighborhood?: string | null;
  deposit_list?: string[] | null;
  highlights?: string[] | null;
  facts_list?: string[] | null;
  incentives_list?: string[] | null;
  price_basis?: string | null;
  property_type?: string | null;
}

export function money(n: number): string {
  return `$${n.toLocaleString('en-CA')}`;
}

/** SEO round 2 honest title: the middle part names only what is on
 * file — published starting price, deposit structure, floor plans.
 * None on file -> "Register for Details". Under 65 characters;
 * "by {Builder}" drops first when too long. */
export interface ProjectTitleFacts {
  hasPrice: boolean;
  hasDeposit: boolean;
  hasFloorPlans: boolean;
}
export function projectSeoTitle(
  title: string,
  developer: string | null,
  city: string | null,
  facts: ProjectTitleFacts = { hasPrice: false, hasDeposit: false, hasFloorPlans: false },
): string {
  const name = (title || 'Project').trim();
  const builder = (developer || '').trim();
  const town = (city || '').trim();
  const parts: string[] = [];
  if (facts.hasPrice) parts.push('Prices');
  if (facts.hasDeposit) parts.push('Deposits');
  if (facts.hasFloorPlans) parts.push('Floor Plans');
  const middle =
    parts.length === 0
      ? 'Register for Details'
      : parts.length === 1
        ? parts[0]
        : `${parts.slice(0, -1).join(', ')} & ${parts[parts.length - 1]}`;
  const withBuilder =
    builder && !name.toLowerCase().includes(builder.toLowerCase())
      ? `${name} by ${builder}`
      : name;
  const candidates = [
    town ? `${withBuilder} in ${town} | ${middle} | Findle` : `${withBuilder} | ${middle} | Findle`,
    town ? `${name} in ${town} | ${middle} | Findle` : `${name} | ${middle} | Findle`,
    `${name} | ${middle} | Findle`,
  ];
  for (const c of candidates) if (c.length < 65) return c;
  return candidates[candidates.length - 1].slice(0, 64).trimEnd();
}

export interface QaItem { q: string; a: string }

/**
 * Phase 2 §5.3 Q&A, built only from fields already visible on the
 * project page. Every answer is rendered visibly and reused verbatim
 * in FAQPage JSON-LD by the caller.
 */
export function buildProjectQa(input: {
  title: string;
  developer: string | null;
  city: string | null;
  priceLabel: string; // formatted published price text, or "Pricing TBA"
  priceBasis: string | null; // visible basis label, null = not published
  depositFact: string | null;
  occupancyLine: string | null;
  bedsDisplay: string | null;
  sqftDisplay: string | null;
  homeTypes: string | null;
  statusText: string;
}): QaItem[] {
  const name = input.title;
  const town = input.city || 'Ontario';
  const priced = input.priceLabel && !/pricing tba|contact for pricing/i.test(input.priceLabel);
  const basis = input.priceBasis
    ? ` Price basis: ${input.priceBasis}.`
    : ' Price basis (HST included, net of rebate, or extra) is not published — confirm with the builder.';
  return [
    {
      q: `How much does ${name} cost?`,
      a: priced
        ? `The published starting price for ${name} in ${town} is ${input.priceLabel}.${basis} A published price is not confirmed availability. ${COMPLIANCE_LINE}`
        : `A starting price for ${name} in ${town} is not published on Findle yet — confirm current pricing with the builder. ${COMPLIANCE_LINE}`,
    },
    {
      q: `What is the deposit structure at ${name}?`,
      a: input.depositFact
        ? `${input.depositFact} Deposits count toward the purchase price; builder deposits are separate from the mortgage down payment. Confirm the current schedule with the builder.`
        : 'The deposit structure is not published on Findle yet — confirm with the builder. Builder deposits are separate from the mortgage down payment.',
    },
    {
      q: `When is occupancy at ${name}?`,
      a: input.occupancyLine
        ? `${input.occupancyLine} Occupancy dates can change — confirm with the builder.`
        : `Occupancy timing is not published on Findle yet — confirm with the builder. Current status: ${input.statusText}.`,
    },
    {
      q: `Who is the builder of ${name}?`,
      a: input.developer
        ? `${name} is by ${input.developer}. See other ${input.developer} projects on Findle from the builder link on this page.`
        : `The builder for ${name} is not published on Findle yet — confirm with the builder.`,
    },
    {
      q: `What home types and sizes are at ${name}?`,
      a: [input.homeTypes, input.bedsDisplay, input.sqftDisplay]
        .filter(Boolean)
        .join(' · ') || 'Home types and sizes are not published on Findle yet — confirm with the builder.',
    },
    {
      q: `Does ${name} qualify for the HST rebate?`,
      a: HST_DEADLINE_LINE,
    },
    {
      q: `How do I compare ${name} with similar projects in ${town}?`,
      a: `Use Compare on Findle to put ${name} beside similar ${town} projects on published price, deposit schedule and cash to close, and browse the ${town} city guide linked below. Pre-construction, resale MLS® and rentals stay separate on Findle.`,
    },
  ];
}

// ---------------------------------------------------------------------------
// Landing pages (§7). 12 new routes; §7.4/§7.14 are city-guide upgrades
// (already answer-first with FAQ schema) and §7.7 is covered by the
// deposit guide + Brampton deposit answer page, so those three are
// linked, not duplicated.
// ---------------------------------------------------------------------------

export interface LandingDef {
  slug: string;
  h1: string;
  meta: string;
  /** Cities whose own records may appear (empty = all Ontario). */
  cities: string[];
  type: 'condo' | 'town' | 'detached' | null;
  maxPrice: number | null;
  /** Only rows whose own text names a GO station. */
  goStationOnly?: boolean;
  /** Only rows with a published deposit total, sorted lowest first. */
  lowDepositOnly?: boolean;
  /** Guide pages: inventory table is supporting, not the whole page. */
  guide?: 'hst' | 'assignments' | 'vs-resale' | 'investor';
  /** Only rows publishing an exact starting price (guide tables). */
  pricedOnly?: boolean;
  /** Only rows whose own text mentions assignment terms. */
  assignmentOnly?: boolean;
  intro: string;
  howToChoose: string;
  cityLinks: { label: string; href: string }[];
}

const choose = (place: string) =>
  `Start with the table: sort by published starting price, then check the price basis — HST included, net of rebate, or basis not published — because two identical numbers can mean different cash to close in ${place}. The decision is arithmetic: deposit schedule, occupancy timing, levies and closing costs beside the headline price. Use Compare to put three projects side by side, the deposit planner to map instalments against your savings, and the HST check before March 31, 2027. Where deposit or occupancy is not published, Findle says so instead of estimating.`;

export const LANDINGS: LandingDef[] = [
  {
    slug: 'pre-construction-condos-mississauga',
    h1: 'Pre-Construction Condos in Mississauga',
    meta: 'Pre-construction condos in Mississauga: published prices, deposits, occupancy and floor plans on Findle. Compare projects. Confirm with builder.',
    cities: ['Mississauga'], type: 'condo', maxPrice: null,
    intro: 'Findle tracks pre-construction condos in Mississauga inside its Ontario catalogue, with published prices where builders have released them and honest “not published” labels where they have not.',
    howToChoose: choose('Mississauga'),
    cityLinks: [{ label: 'Mississauga pre-construction homes', href: '/cities/mississauga' }, { label: 'Toronto pre-construction homes', href: '/cities/toronto' }, { label: 'Oakville pre-construction homes', href: '/cities/oakville' }],
  },
  {
    slug: 'durham-townhomes-under-900k',
    h1: 'Pre-Con Townhomes in Durham Under $900K',
    meta: 'Pre-con townhomes in Durham under $900K: Whitby, Oshawa, Ajax and Pickering published prices and deposits on Findle. Confirm with builder.',
    cities: ['Whitby', 'Oshawa', 'Ajax', 'Pickering'], type: 'town', maxPrice: 900_000,
    intro: 'Findle tracks pre-construction townhomes in Whitby, Oshawa, Ajax and Pickering. Only projects whose own record names townhomes and publishes an exact starting price under $900,000 appear below.',
    howToChoose: choose('Durham'),
    cityLinks: [{ label: 'Whitby pre-construction homes', href: '/cities/whitby' }, { label: 'Pickering pre-construction homes', href: '/cities/pickering' }, { label: 'Oshawa pre-construction homes', href: '/cities/oshawa' }, { label: 'Ajax pre-construction homes', href: '/cities/ajax' }],
  },
  {
    slug: 'pre-construction-near-go-stations',
    h1: 'Pre-Construction Homes Near GO Stations in Ontario',
    meta: 'Pre-construction homes near GO stations in Ontario: only projects whose own listing names a GO station, with published prices on Findle.',
    cities: [], type: null, maxPrice: null, goStationOnly: true,
    intro: 'Only projects whose own Findle listing text names a GO station appear below. Findle does not invent distances — the station named in each listing is shown on its project page, and the exact walk or drive should be confirmed with the builder.',
    howToChoose: choose('Ontario'),
    cityLinks: [{ label: 'Brampton pre-construction homes', href: '/cities/brampton' }, { label: 'Oakville pre-construction homes', href: '/cities/oakville' }, { label: 'Milton pre-construction homes', href: '/cities/milton' }, { label: 'Pickering pre-construction homes', href: '/cities/pickering' }],
  },
  {
    slug: 'toronto-condos-under-700k',
    h1: 'Pre-Construction Condos in Toronto Under $700K',
    meta: 'Pre-construction condos in Toronto under $700K: exact published starting prices, basis-labelled, on Findle. Confirm with builder.',
    cities: ['Toronto'], type: 'condo', maxPrice: 700_000,
    intro: 'Only Toronto condo projects whose own record publishes an exact starting price under $700,000 appear below. A starting price is project-level — it does not confirm that a specific layout is under $700,000, and a published price is not confirmed availability.',
    howToChoose: choose('Toronto'),
    cityLinks: [{ label: 'Toronto pre-construction homes', href: '/cities/toronto' }, { label: 'Mississauga pre-construction condos', href: '/pre-construction-condos-mississauga' }, { label: 'Vaughan pre-construction homes', href: '/cities/vaughan' }],
  },
  {
    slug: 'hst-rebate-new-homes-ontario',
    h1: 'Ontario HST Rebate on New Homes: March 31, 2027 Deadline',
    meta: 'Ontario HST rebate on new homes before March 31, 2027: who may qualify, price basis explained, and priced projects on Findle. Not promised.',
    cities: [], type: null, maxPrice: null, guide: 'hst', pricedOnly: true,
    intro: HST_DEADLINE_LINE,
    howToChoose: 'The price basis decides what the rebate is worth to you: a price shown net of the HST rebate already assumes relief you must qualify for, a price with HST included does not, and HST extra means tax is added on top. Every project below shows its published basis, or “basis not published” where the builder has not stated it. ' + choose('Ontario'),
    cityLinks: [{ label: 'Brampton pre-construction homes', href: '/cities/brampton' }, { label: 'Mississauga pre-construction homes', href: '/cities/mississauga' }, { label: 'Toronto pre-construction homes', href: '/cities/toronto' }],
  },
  {
    slug: 'pre-construction-assignments-ontario',
    h1: 'Pre-Construction Assignments in Ontario: Rules, Fees and HST',
    meta: 'Pre-construction assignments in Ontario: builder consent, assignment fees and HST explained, with selling projects on Findle. Confirm with builder.',
    cities: [], type: null, maxPrice: null, guide: 'assignments', assignmentOnly: true,
    intro: 'Only projects whose own Findle listing mentions assignment terms appear below. An assignment sells your purchase agreement before final closing. Whether you may assign, what the builder charges, and how HST applies depend on your agreement and the builder’s consent — none of that is promised on Findle. Read your agreement, get builder consent in writing, and take tax advice before assigning.',
    howToChoose: 'Before buying with an assignment exit in mind, check three things on the project page: whether assignment terms are published at all, the deposit schedule you must fund until an assignment closes, and the occupancy timing. Where Findle has no published assignment terms, it says so. ' + choose('Ontario'),
    cityLinks: [{ label: 'Toronto pre-construction homes', href: '/cities/toronto' }, { label: 'Mississauga pre-construction homes', href: '/cities/mississauga' }, { label: 'Brampton pre-construction homes', href: '/cities/brampton' }],
  },
  {
    slug: 'pre-construction-vs-resale-ontario',
    h1: 'Pre-Construction vs Resale in Ontario: Total Cost Compared',
    meta: 'Pre-construction vs resale in Ontario: deposits, HST, levies and cash to close compared. Inventories stay separate on Findle.',
    cities: [], type: null, maxPrice: null, guide: 'vs-resale', pricedOnly: true,
    intro: 'Pre-construction and resale are different purchases: a new build spreads deposits over construction and may attract HST and development levies at closing, while a resale home closes on a set date with land transfer tax and no HST on the price in most cases. Findle keeps the two inventories separate and never mixes new-build prices with resale MLS® listings.',
    howToChoose: 'Compare cash to close, not headline price: builder deposits plus closing costs on one side, down payment plus land transfer tax on the other. Use the Findle decision tool to compare a pre-construction project, a resale home and renting side by side. ' + choose('Ontario'),
    cityLinks: [{ label: 'Brampton pre-construction homes', href: '/cities/brampton' }, { label: 'Resale MLS® homes (separate)', href: '/mls' }, { label: 'Rental homes (separate)', href: '/rentals' }],
  },
  {
    slug: 'investor-pre-construction-toronto',
    h1: 'Best Pre-Construction Condos for Investors in Toronto',
    meta: 'Pre-construction condos for investors in Toronto: published prices and deposits on Findle, honest math, no return promises. Confirm with builder.',
    cities: ['Toronto'], type: 'condo', maxPrice: null, guide: 'investor',
    intro: 'Findle does not promise rental yield, appreciation or assignment profit. What it publishes is the arithmetic an investor can verify: published starting price and basis, deposit schedule, occupancy timing and status, project by project.',
    howToChoose: 'Underwrite from published numbers only: cash in before closing (deposits), cash at closing (levies, HST treatment, closing costs), then rent against carrying costs with your own vacancy and rate assumptions. If a figure is not published, treat the deal as unpriced, not as zero. ' + choose('Toronto'),
    cityLinks: [{ label: 'Toronto pre-construction homes', href: '/cities/toronto' }, { label: 'Toronto condos under $700K', href: '/toronto-condos-under-700k' }, { label: 'Mississauga pre-construction condos', href: '/pre-construction-condos-mississauga' }],
  },
  {
    slug: 'milton-townhomes-under-800k',
    h1: 'Pre-Construction Townhomes in Milton Under $800K',
    meta: 'Pre-construction townhomes in Milton under $800K: exact published starting prices and deposits on Findle. Confirm with builder.',
    cities: ['Milton'], type: 'town', maxPrice: 800_000,
    intro: 'Only Milton projects whose own record names townhomes and publishes an exact starting price under $800,000 appear below. A published price is not confirmed availability.',
    howToChoose: choose('Milton'),
    cityLinks: [{ label: 'Milton pre-construction homes', href: '/cities/milton' }, { label: 'Oakville pre-construction homes', href: '/cities/oakville' }, { label: 'Brampton pre-construction homes', href: '/cities/brampton' }],
  },
  {
    slug: 'oakville-homes-under-1m',
    h1: 'Pre-Construction Homes in Oakville Under $1M',
    meta: 'Pre-construction homes in Oakville under $1M: exact published starting prices, basis-labelled, on Findle. Confirm with builder.',
    cities: ['Oakville'], type: null, maxPrice: 1_000_000,
    intro: 'Only Oakville projects publishing an exact starting price under $1,000,000 appear below. A starting price is project-level and does not confirm a specific layout or availability.',
    howToChoose: choose('Oakville'),
    cityLinks: [{ label: 'Oakville pre-construction homes', href: '/cities/oakville' }, { label: 'Milton townhomes under $800K', href: '/milton-townhomes-under-800k' }, { label: 'Burlington pre-construction homes', href: '/cities/burlington' }],
  },
  {
    slug: 'low-deposit-pre-construction-ontario',
    h1: 'Lowest-Deposit Pre-Construction Homes in Ontario',
    meta: 'Lowest-deposit pre-construction homes in Ontario: only published deposit totals, sorted lowest first, on Findle. Confirm with builder.',
    cities: [], type: null, maxPrice: null, lowDepositOnly: true,
    intro: 'Only projects with a published deposit total in their own Findle record appear below, sorted by that stated total, lowest first. A low total is not a low price — check the schedule, the price basis and cash to close on each project page.',
    howToChoose: choose('Ontario'),
    cityLinks: [{ label: 'Brampton pre-construction homes', href: '/cities/brampton' }, { label: 'Deposit schedule builder', href: '/tools/deposit-schedule' }, { label: 'How deposit structures work', href: '/learn/pre-construction-deposit-schedules' }],
  },
  {
    slug: 'hamilton-kitchener-waterloo-condos',
    h1: 'Pre-Construction Condos in Hamilton and Kitchener-Waterloo',
    meta: 'Pre-construction condos in Hamilton and Kitchener-Waterloo: published prices and deposits on Findle. Confirm with builder.',
    cities: ['Hamilton', 'Kitchener', 'Waterloo'], type: 'condo', maxPrice: null,
    intro: 'Findle tracks pre-construction condos in Hamilton, Kitchener and Waterloo, with published prices where builders have released them and honest “not published” labels where they have not.',
    howToChoose: choose('Hamilton and Kitchener-Waterloo'),
    cityLinks: [{ label: 'Hamilton pre-construction homes', href: '/cities/hamilton' }, { label: 'Kitchener pre-construction homes', href: '/cities/kitchener' }, { label: 'Waterloo pre-construction homes', href: '/cities/waterloo' }],
  },
];

export function landingBySlug(slug: string): LandingDef | null {
  return LANDINGS.find((l) => l.slug === slug) ?? null;
}

export interface LandingCard {
  row: Phase2Row;
  exactPrice: number | null;
  basisLabel: string;
  depositTotal: number | null;
  statusLabel: string;
}

const GO_RE = /\bGO\s+(station|train|transit)\b|\bnear\s+[\w\s]{0,30}\bGO\b/i;

export function rowNamesGoStation(row: Phase2Row): boolean {
  const blob = [
    row.title, row.neighborhood ?? '',
    ...(row.highlights ?? []), ...(row.facts_list ?? []), ...(row.incentives_list ?? []),
  ].join(' | ');
  return GO_RE.test(blob);
}

/**
 * Filter real inventory for a landing. `depositTotalOf` is injected
 * (lib/city-page depositStatedTotal) to keep this module test-light.
 * Active-selling only; sold-out/cancelled never appear.
 */
export function filterLandingRows(
  def: LandingDef,
  rows: Phase2Row[],
  depositTotalOf: (lines: string[] | null | undefined) => number | null,
): LandingCard[] {
  const citySet = new Set(def.cities.map((c) => c.toLowerCase()));
  const cards: LandingCard[] = [];
  for (const row of rows) {
    const status = displayStatus(row.selling_status);
    if (status.status !== 'SELLING') continue;
    if (citySet.size && !citySet.has((row.city || '').trim().toLowerCase())) continue;
    if (def.type && typeSignal(row as never) !== def.type) continue;
    const exactPrice = parseExactLeadingPrice(row.price_text);
    if (def.maxPrice !== null && (exactPrice === null || exactPrice >= def.maxPrice)) continue;
    if (def.goStationOnly && !rowNamesGoStation(row)) continue;
    if (def.pricedOnly && exactPrice === null) continue;
    if (def.assignmentOnly && !/assignment/i.test([row.title, ...(row.highlights ?? []), ...(row.incentives_list ?? [])].join(' | '))) continue;
    const depositTotal = depositTotalOf(row.deposit_list);
    if (def.lowDepositOnly && depositTotal === null) continue;
    cards.push({
      row, exactPrice, depositTotal,
      basisLabel: priceBasisLabel(row.price_basis),
      statusLabel: status.label,
    });
  }
  cards.sort((a, b) => {
    if (def.lowDepositOnly) return (a.depositTotal ?? Infinity) - (b.depositTotal ?? Infinity);
    const pa = a.exactPrice ?? Infinity;
    const pb = b.exactPrice ?? Infinity;
    return pa - pb || a.row.title.localeCompare(b.row.title);
  });
  return cards;
}

export function landingFaq(def: LandingDef, cards: LandingCard[], snapshot: string): QaItem[] {
  const priced = cards.filter((c) => c.exactPrice !== null);
  const lowest = priced.length ? Math.min(...priced.map((c) => c.exactPrice as number)) : null;
  return [
    {
      q: `How many projects match “${def.h1}” on Findle?`,
      a: `${cards.length} active-selling pre-construction project${cards.length === 1 ? '' : 's'} match on Findle as of ${snapshot}. The count comes from live project records, not a hand-typed list.`,
    },
    {
      q: 'How much do these projects cost?',
      a: lowest !== null
        ? `Published starting prices below begin at ${money(lowest)}. Each card shows its price basis — HST included, net of rebate, or basis not published. A published price is not confirmed availability. ${COMPLIANCE_LINE}`
        : `Published starting prices are not available for the matching projects yet — confirm current pricing with the builder. ${COMPLIANCE_LINE}`,
    },
    {
      q: 'What deposit is required?',
      a: 'Deposit schedules are shown on each project page where the builder has published them; where Findle has no published schedule it says “not published” instead of estimating. Builder deposits are separate from the mortgage down payment.',
    },
    {
      q: 'Does the HST rebate apply?',
      a: HST_DEADLINE_LINE,
    },
    {
      q: 'Are resale and rental homes included here?',
      a: 'No. This page is pre-construction only. Resale MLS® homes and rentals live in their own separate Findle sections and are never mixed into this list.',
    },
  ];
}
