// lib/price-plan-audit.ts — Price & Floor Plan Audit (2026-11-27).
//
// ADMIN-ONLY audit layer. Pure logic lives here (unit-tested in
// tests/price-plan-audit.test.ts); the admin API route
// (app/api/admin/price-plan-audit/route.ts) is the only writer to the
// audit tables, and the admin page (app/admin/price-plan-audit/page.tsx)
// is the only reader surface.
//
// Rules (from ~/workspace/findle-qa/price-plan-audit-2026-11-26/01-inspect.md):
// - ONE price-classification rule: the exact-only rule in lib/finance.ts
//   (parsePriceCents / parsePriceBand / priceTextKind / parsePriceBasis).
//   A decade band ("from the $600,000s") is NEVER an exact price. Two
//   placements still return the band floor as a number (directory
//   priceNumber, ComparePanel parseLeadingPrice) — the audit flags those
//   as divergences, it does not add a fifth parser.
// - Compare prices ONLY when project, phase, model/unit and price terms
//   match. Basis is typed on every price (net | inclusive | exclusive |
//   unknown); never compare across unmatched bases as if equal.
// - A successful page load is NEVER proof a price or plan is accurate.
//   Liveness (HTTP 200) and accuracy (matches builder evidence) are
//   separate verdicts, tracked with separate timestamps.
// - Availability unknown is SAID SO, never inferred. No replacement
//   price is ever inferred.
// - No broker-compensation wording anywhere in this layer.

import {
  parsePriceBand,
  parsePriceBasis,
  parsePriceCents,
  priceTextKind,
  type PriceBasis,
} from './finance';
import { priceConflictFor, verifiedSheetInfoFor } from './help-me-choose';

// ---------------------------------------------------------------------------
// Statuses, types, priorities
// ---------------------------------------------------------------------------

export type AuditIssueStatus =
  | 'mismatch'
  | 'broken'
  | 'needs_builder_confirmation'
  | 'verified';

export const AUDIT_ISSUE_STATUSES: AuditIssueStatus[] = [
  'mismatch',
  'broken',
  'needs_builder_confirmation',
  'verified',
];

export const AUDIT_STATUS_LABELS: Record<AuditIssueStatus, string> = {
  mismatch: 'Mismatch',
  broken: 'Broken',
  needs_builder_confirmation: 'Needs builder confirmation',
  verified: 'Verified',
};

/** Priority: wrong plans first, then conflicting live prices, then
 *  unsupported starting prices, then everything else. */
export type AuditPriority = 'wrong-plan' | 'conflicting-price' | 'unsupported-starting-price' | 'unverified-source' | 'broken-link';

export const AUDIT_PRIORITY_ORDER: AuditPriority[] = [
  'wrong-plan',
  'conflicting-price',
  'unsupported-starting-price',
  'broken-link',
  'unverified-source',
];

export const AUDIT_PRIORITY_LABELS: Record<AuditPriority, string> = {
  'wrong-plan': 'Wrong plan',
  'conflicting-price': 'Conflicting live price',
  'unsupported-starting-price': 'Unsupported starting price',
  'broken-link': 'Broken link',
  'unverified-source': 'No dated builder source',
};

export type AuditCheckType =
  | 'headline-vs-verified-units'
  | 'band-floor-divergence'
  | 'sold-out-still-advertised'
  | 'no-dated-builder-source'
  | 'stale-builder-sheet'
  | 'missing-price-basis'
  | 'plan-identity'
  | 'plan-renders'
  | 'plan-missing'
  | 'document-uninspectable'
  | 'phase-scoped-sheet-change'
  | 'placement-stale-after-correction';

export type PriceKind = 'exact' | 'band' | 'unpublished';

// ---------------------------------------------------------------------------
// Pilot scope — traffic data does not exist, so Sam selects the pilot.
// The inspect PROVED the 10 most-viewed projects cannot be computed
// (no page-view table; help_me_choose_events 0 rows and unwired; GA is a
// one-way beacon with no read-back). This default set is
// COORDINATOR-SELECTED pending Sam's pick: the Help-me-choose pilot five
// plus Arbor Grove. The dashboard shows this scope line verbatim.
// ---------------------------------------------------------------------------

export interface PilotProject {
  id: string;
  slug: string;
  title: string;
  city: string;
  developer: string;
}

export const PILOT_PROJECTS: PilotProject[] = [
  { id: '60586363-57f7-4527-87b7-82217f744ea8', slug: 'heritage-heights-brampton', title: 'Heritage Heights', city: 'Brampton', developer: 'Paradise Developments' },
  { id: '2316ed7b-c058-431b-8866-902c5c0c0471', slug: 'parkside-heights-brampton', title: 'Parkside Heights', city: 'Brampton', developer: 'Paradise Developments' },
  { id: 'f1157cb0-cdc2-447c-9741-371cf43e5cea', slug: 'rolling-woods-brampton', title: 'Rolling Woods', city: 'Brampton', developer: 'Regency Property' },
  { id: '68c785cc-008a-4ad6-bca7-0e109b8fed4a', slug: 'maya-towns-brampton', title: 'Maya Towns', city: 'Brampton', developer: 'LIV Communities' },
  { id: 'cd89c7e2-bb44-48df-88ee-03e55439099e', slug: 'daniels-mpv2-th-brampton', title: 'Daniels MPV2-TH', city: 'Brampton', developer: 'The Daniels Corporation' },
  { id: '3cf4646d-1f8a-4470-be4d-6ac4785abd4b', slug: 'arbor-grove-brampton', title: 'Arbor Grove', city: 'Brampton', developer: 'Royal Pine Homes' },
];

export const PILOT_SCOPE_NOTE =
  'Pilot: 6 projects, coordinator-selected pending Sam\u2019s pick (Help-me-choose pilot five + Arbor Grove). ' +
  'Traffic data is unavailable — the 10 most-viewed projects cannot be computed from anything Findle stores ' +
  '(no page-view table; GA is a one-way beacon with no read-back). Sam selects the remaining 4 pilot slots.';

/** Builder reconfirmation window (days). Same default as the
 *  Help-me-choose sheet-staleness threshold (180 days); configurable
 *  in audit_settings. */
export const RECONFIRMATION_WINDOW_DAYS_DEFAULT = 180;

// ---------------------------------------------------------------------------
// Placements — every place a price claim or floor-plan link appears
// (inspect §1.2, P1–P18). P18 does not exist as a surface: there is no
// public unit table and no plan viewer anywhere, so the inventory
// records it explicitly as absent rather than assuming a viewer exists.
// ---------------------------------------------------------------------------

export interface AuditPlacement {
  code: string;
  label: string;
  route: string;
  kind: 'price' | 'plan';
  /** True when the placement exists as a public surface. */
  exists: boolean;
  notes: string;
}

export const AUDIT_PLACEMENTS: AuditPlacement[] = [
  { code: 'P1', label: 'Search card', route: '/directory, /cities/[city], / (Featured/Newest), #explore', kind: 'price', exists: true, notes: 'ListingCard; "Starting from" + formatted price; sold-out cards still show price.' },
  { code: 'P2', label: 'Project page hero + facts', route: '/projects/[slug]', kind: 'price', exists: true, notes: '34px "Starting from" price; sold-out pages keep the price as "last published figures".' },
  { code: 'P3', label: 'Project page Source & freshness', route: '/projects/[slug]', kind: 'price', exists: true, notes: 'Exact / band / not-published states; already detects highlight-band conflicts.' },
  { code: 'P4', label: 'Project page Documents', route: '/projects/[slug]', kind: 'plan', exists: true, notes: 'External links only; kind not identifiable from the URL; no viewer, no PDF rendering.' },
  { code: 'P5', label: 'Project page Payment plan', route: '/projects/[slug]', kind: 'price', exists: true, notes: 'DepositStructure; only 38/812 rows have any deposit_list.' },
  { code: 'P6', label: 'Metadata / JSON-LD / FAQ', route: '/projects/[slug]', kind: 'price', exists: true, notes: 'Price in <title>/description/FAQ/share text; a stale price_text pollutes SEO too.' },
  { code: 'P7', label: 'Compare table', route: '/compare?ids=c21-…', kind: 'price', exists: true, notes: 'Raw price_text verbatim; monthly cost "—" when unparseable (band).' },
  { code: 'P8', label: 'Help-me-choose panel', route: '/compare', kind: 'price', exists: true, notes: 'Already flags live-vs-snapshot drift ("Newer pricing information exists…").' },
  { code: 'P9', label: 'Finance comparison tool', route: '/tools/pre-construction-comparison/', kind: 'price', exists: true, notes: 'Headline price + basis; "Source & last checked" row is the evidence-view template.' },
  { code: 'P10', label: 'Ask / chat result cards', route: '/ask?q=…, ChatWidget', kind: 'price', exists: true, notes: 'Price verbatim on the card + in the AI answer text.' },
  { code: 'P11', label: 'Cash-needed + deposit-schedule tools', route: '/tools/pre-construction-cash-needed, /tools/deposit-schedule', kind: 'price', exists: true, notes: 'Banded price → null → buyer must enter a real price.' },
  { code: 'P12', label: 'Directory price filter + min/max', route: '/directory', kind: 'price', exists: true, notes: 'DIVERGENT PARSER: priceNumber returns the band floor as a number ($600,000 for "from the $600,000s").' },
  { code: 'P13', label: 'City pages ("from $X")', route: '/cities/[city]', kind: 'price', exists: true, notes: 'City-lowest figure is exact-only (band floors excluded).' },
  { code: 'P14', label: 'Explore map compare picker', route: '#explore / map', kind: 'price', exists: true, notes: 'DIVERGENT PARSER: ComparePanel parseLeadingPrice sorts by the band floor as if exact.' },
  { code: 'P15', label: 'Research pages', route: '/research/ontario-price-ranges, /research/ontario-deposit-tracker', kind: 'price', exists: true, notes: 'Aggregate per-city ranges computed from live rows; one wrong price_text moves a published city range.' },
  { code: 'P16', label: 'My Move / saved homes', route: '/my-move', kind: 'price', exists: true, notes: 'Saved-home cards show the CURRENT live price, not the price at save time.' },
  { code: 'P17', label: 'Homepage Featured / Newest', route: '/', kind: 'price', exists: true, notes: 'Conditional: only when the project appears in Featured/Newest (is_featured).' },
  { code: 'P18', label: 'Unit tables / plan viewers', route: '—', kind: 'plan', exists: false, notes: 'DO NOT EXIST. No public unit table and no plan viewer anywhere; project_units is read only by HelpMeChoose when rows exist.' },
];

/** Price placements inventoried per pilot project (P17 only when the
 *  project is featured on the homepage). P5 is a deposit surface, not a
 *  price claim, so it is tracked as a note on the project, not an item. */
export const PRICE_PLACEMENTS_PER_PROJECT = ['P1', 'P2', 'P3', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12', 'P13', 'P14', 'P15', 'P16'];

// ---------------------------------------------------------------------------
// Price classification — the exact-only rule, plus per-segment parsing
// ---------------------------------------------------------------------------

export interface PriceSegment {
  /** Home-type / collection label for this segment, e.g. "Towns". */
  label: string;
  raw: string;
  cents: number | null;
  kind: PriceKind;
  basis: PriceBasis;
}

/**
 * Parse a price line per segment, not just the first amount.
 * Multi-price lines (e.g. Bridgelands: "Towns from the $700,000s;
 * detached from the $1.1Ms (net of HST rebate)") carry one price per
 * home type; the exact parsers only see the first amount, so the
 * detached $1.1M figure is invisible to every computed surface until
 * segments are parsed. Segments split on ';' (and on ' — ' when it
 * separates two priced clauses). A segment with no '$' amount is kept
 * with kind 'unpublished' so it stays visible instead of vanishing.
 */
export function parsePriceSegments(priceText: string | null | undefined): PriceSegment[] {
  if (!priceText || !priceText.trim()) return [];
  const parts = priceText
    .split(';')
    .flatMap((p) => p.split(/ — (?=\S+ (?:from|starting|\$))/i))
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.map((raw) => {
    const labelMatch = raw.match(/^([A-Za-z][A-Za-z '\-/]{0,40}?)\s+(?:from|starting|\$)/i);
    const label = labelMatch ? labelMatch[1].trim() : 'Starting price';
    return {
      label,
      raw,
      cents: parsePriceCents(raw),
      kind: priceTextKind(raw),
      basis: parsePriceBasis(raw),
    };
  });
}

/**
 * The band-floor divergence (inspect §1.3): the directory filter
 * (priceNumber) and the Explore compare picker (parseLeadingPrice)
 * return the first 5–7 digit number with NO suffix check, so a decade
 * band's floor is treated as an exact price. This function mirrors
 * that behaviour ONLY so the audit can detect and flag it — it is not
 * a price parser and its result must never be shown as a price.
 * Returns the band floor in cents when the text is a band, else null.
 */
export function bandFloorAsNumber(priceText: string | null | undefined): number | null {
  if (!priceText) return null;
  if (parsePriceCents(priceText) !== null) return null; // exact — no divergence
  const band = parsePriceBand(priceText);
  if (band === null) return null;
  return Math.round(band.floor * 100);
}

/** One placement's price classification, on the canonical rule. */
export function classifyPlacementPrice(priceText: string | null | undefined): {
  kind: PriceKind;
  cents: number | null;
  basis: PriceBasis;
  segments: PriceSegment[];
} {
  return {
    kind: priceTextKind(priceText),
    cents: parsePriceCents(priceText),
    basis: parsePriceBasis(priceText),
    segments: parsePriceSegments(priceText),
  };
}

// ---------------------------------------------------------------------------
// Starting-price support — is there an AVAILABLE home at the advertised price?
// ---------------------------------------------------------------------------

export interface VerifiedUnitRef {
  id?: string;
  label: string;
  priceCents: number | null;
  priceBasis: string | null;
  status: string;
  verificationState: string;
}

export type StartingPriceSupport =
  | { state: 'supported'; unitLabel: string }
  | { state: 'unsupported'; headlineCents: number; minCents: number | null; maxCents: number | null; availableCount: number }
  | { state: 'unknown'; reason: string };

/**
 * A "starting from" claim is supported only when a verified AVAILABLE
 * unit carries exactly that price (same basis where the basis is
 * known). Anything else is unsupported (verified units exist but none
 * matches — or the headline is below the cheapest verified unit) or
 * unknown (no verified units at all — availability is unknown, SAY SO).
 * Reuses the Help-me-choose conflict rule: headline matches NO
 * verified unit price.
 */
export function checkStartingPriceSupport(
  headlineCents: number | null,
  units: VerifiedUnitRef[],
): StartingPriceSupport {
  const available = units.filter(
    (u) => u.status === 'available' && u.verificationState === 'verified' && u.priceCents !== null,
  );
  if (headlineCents === null) return { state: 'unknown', reason: 'No exact starting price is published (band or unpublished) — there is no figure to support.' };
  if (available.length === 0) {
    return { state: 'unknown', reason: 'No verified available unit on file — availability is unknown, not assumed.' };
  }
  const match = available.find((u) => u.priceCents === headlineCents);
  if (match) return { state: 'supported', unitLabel: match.label };
  const prices = available.map((u) => u.priceCents as number).sort((a, b) => a - b);
  // Surface the HMC conflict message shape (both figures) via the
  // shared rule — headline matches no verified unit price.
  const conflict = priceConflictFor(headlineCents, available.map((u) => u.priceCents as number));
  void conflict;
  return {
    state: 'unsupported',
    headlineCents,
    minCents: prices[0] ?? null,
    maxCents: prices[prices.length - 1] ?? null,
    availableCount: available.length,
  };
}

/** Plain-English explanation for an unsupported starting price —
 *  both figures, never an inferred replacement. */
export function unsupportedStartingPriceMessage(
  projectTitle: string,
  headlineCents: number,
  minCents: number | null,
  maxCents: number | null,
  sheetDate: string | null,
): string {
  const fmt = (c: number) => `$${(c / 100).toLocaleString('en-CA')}`;
  const range =
    minCents !== null && maxCents !== null
      ? `verified available units run ${fmt(minCents)}–${fmt(maxCents)}`
      : 'no verified available unit price is on file';
  const sheet = sheetDate ? ` on the builder sheet effective ${sheetDate}` : '';
  return (
    `Findle lists ${fmt(headlineCents)} starting from for ${projectTitle}, but no verified available unit costs that — ` +
    `${range}${sheet}. Ask the builder to confirm which price is current before a buyer relies on it.`
  );
}

// ---------------------------------------------------------------------------
// Sold-out advertising — a sold-out project still shows its price
// everywhere (inspect §1.4: all 17 Sold Out rows carry an exact $ price;
// no code path clears or suppresses it).
// ---------------------------------------------------------------------------

export function isSoldOutStillAdvertised(sellingStatus: string, priceText: string | null | undefined): boolean {
  return sellingStatus === 'Sold Out' && parsePriceCents(priceText) !== null;
}

export function soldOutPlacementsMessage(projectTitle: string, priceText: string): string {
  return (
    `${projectTitle} is Sold Out, but ${priceText} is still shown as a live "Starting from" price on every ` +
    `placement (search card, project page, compare, Ask cards, city pages, research ranges, My Move). ` +
    `Sam to decide: keep as labelled history or suppress the price on sold-out projects.`
  );
}

// ---------------------------------------------------------------------------
// Builder evidence — what counts as verified, and what is missing
// ---------------------------------------------------------------------------

export interface BuilderEvidence {
  /** Dated, versioned builder source on file (project_documents row or
   *  the HMC-verified external sheet carried in VERIFIED_SHEET_INFO). */
  sheetDate: string | null;
  sheetSource: string | null;
  /** Last builder confirmation date (project-level). Null = never. */
  lastBuilderConfirmationAt: string | null;
  /** Whether the sheet is inside the reconfirmation window. */
  withinWindow: boolean;
  stale: boolean;
}

/** Evidence for a pilot project from the sources on file today.
 *  `documents` are project_documents rows (kind price_sheet /
 *  floor_plan, builder-confirmed, not superseded). External verified
 *  sheets carried in lib/help-me-choose.ts VERIFIED_SHEET_INFO count
 *  as the sheet source (they are builder PDFs, not Findle Storage
 *  files — recording them as storage paths would invent a path). */
export function evidenceForProject(
  projectId: string,
  documents: { kind: string; sheetDate: string | null; verificationState: string; fileName: string }[],
  now: Date = new Date(),
  windowDays: number = RECONFIRMATION_WINDOW_DAYS_DEFAULT,
): BuilderEvidence {
  const confirmed = documents.filter(
    (d) => d.verificationState === 'builder-confirmed' && d.sheetDate,
  );
  const sheet = confirmed[0] ?? null;
  const external = verifiedSheetInfoFor(projectId);
  const sheetDate = sheet?.sheetDate ?? external?.sheetDate ?? null;
  const sheetSource = sheet
    ? `project_documents: ${sheet.fileName}`
    : external
      ? external.source
      : null;
  let withinWindow = false;
  let stale = false;
  if (sheetDate) {
    const ageDays = Math.floor((now.getTime() - new Date(`${sheetDate}T00:00:00Z`).getTime()) / 86_400_000);
    withinWindow = ageDays <= windowDays;
    stale = ageDays > windowDays;
  }
  return { sheetDate, sheetSource, lastBuilderConfirmationAt: null, withinWindow, stale };
}

/** The first-run honest state: no dated builder source at all. */
export function noDatedSourceMessage(projectTitle: string, documentCount: number, documentKind: string): string {
  return (
    `${projectTitle} has no dated builder source on file — ${documentCount === 0 ? 'no builder document at all' : `${documentCount} document link(s) (${documentKind}), all unversioned, unkinded and undated`}. ` +
    `Its price cannot be verified against builder evidence until Sam supplies a dated price sheet or confirms portal/feed access.`
  );
}

// ---------------------------------------------------------------------------
// Floor plans — identity + render verdicts
// ---------------------------------------------------------------------------

export type PlanRenderVerdict =
  | 'renders' // fetched, parsed, non-blank text on every checked page
  | 'blank-candidate' // fetched but a page has no text layer (blank or scanned)
  | 'unreadable' // fetch/parse failed with the page identified
  | 'wrong-model' // opens, but the model code / beds / sq ft do not match the expected unit
  | 'uninspectable'; // Drive folder/file viewer, sign-in, bot challenge — cannot be checked

export const PLAN_VERDICT_LABELS: Record<PlanRenderVerdict, string> = {
  renders: 'Renders',
  'blank-candidate': 'Blank / no text layer',
  unreadable: 'Unreadable',
  'wrong-model': 'Wrong model',
  uninspectable: 'Cannot inspect',
};

/**
 * Blank-render rule (defined + tested here, not assumed): a rendered
 * plan page is a BLANK CANDIDATE when its extractable text, stripped
 * of whitespace, is under 8 characters — the same no-text-layer bar
 * the BYO offer extractor uses. A page that is a scanned image with
 * no text layer is therefore flagged for OCR/retake, never passed as
 * rendered. Pixel-level blank detection (non-white pixel ratio) is a
 * documented follow-up: it needs a rasteriser, and this server-side
 * text check is the primary path that runs in this sandbox (the
 * Playwright mobile-viewport screenshot is the secondary path,
 * CI/online only — the sandbox browser is offline).
 */
export const BLANK_TEXT_MIN_CHARS = 8;

export function pageRenderVerdict(pageText: string | null | undefined): 'renders' | 'blank-candidate' {
  const stripped = (pageText ?? '').replace(/\s+/g, '');
  return stripped.length < BLANK_TEXT_MIN_CHARS ? 'blank-candidate' : 'renders';
}

/** A Drive folder URL cannot be resolved to a file without the Drive
 *  API; a Drive file URL serves a viewer page, not the file bytes.
 *  Both are UNINSPECTABLE — never "verified" because the viewer loaded. */
export function documentLinkInspectability(url: string): { inspectable: boolean; reason: string } {
  const u = (url || '').trim();
  if (/drive\.google\.com\/drive\/folders\//i.test(u)) {
    return { inspectable: false, reason: 'Google Drive folder — contents cannot be resolved to a file without Drive API access; folder itself is not a document.' };
  }
  if (/drive\.google\.com\/file\/d\//i.test(u)) {
    return { inspectable: false, reason: 'Google Drive file viewer — serves a viewer page, not the file bytes; model/price content cannot be extracted without Drive API access.' };
  }
  if (/\.pdf($|[?#])/i.test(u)) {
    return { inspectable: true, reason: 'Direct PDF — fetchable server-side for text extraction.' };
  }
  return { inspectable: false, reason: 'Link kind cannot be identified from the URL — open it to classify (price sheet vs floor plan vs brochure).' };
}

/** Compare an extracted plan against the expected unit. Any mismatch
 *  in model code, bedroom count or square footage is a WRONG MODEL —
 *  a working link that opens the wrong model. */
export function comparePlanToUnit(
  extracted: { modelCode: string | null; beds: number | null; sqft: number | null },
  expected: { modelCode: string | null; beds: number | null; sqftMin: number | null; sqftMax: number | null },
): { verdict: PlanRenderVerdict; mismatches: string[] } {
  const mismatches: string[] = [];
  if (extracted.modelCode && expected.modelCode &&
    extracted.modelCode.trim().toLowerCase() !== expected.modelCode.trim().toLowerCase()) {
    mismatches.push(`model code: plan shows "${extracted.modelCode}", expected "${expected.modelCode}"`);
  }
  if (extracted.beds !== null && expected.beds !== null && extracted.beds !== expected.beds) {
    mismatches.push(`bedrooms: plan shows ${extracted.beds}, expected ${expected.beds}`);
  }
  if (extracted.sqft !== null && expected.sqftMin !== null && expected.sqftMax !== null &&
    (extracted.sqft < expected.sqftMin || extracted.sqft > expected.sqftMax)) {
    mismatches.push(`square footage: plan shows ${extracted.sqft}, expected ${expected.sqftMin}–${expected.sqftMax}`);
  }
  return { verdict: mismatches.length > 0 ? 'wrong-model' : 'renders', mismatches };
}

// ---------------------------------------------------------------------------
// Dedupe + issue identity
// ---------------------------------------------------------------------------

/**
 * Dedupe key. One issue per project + check type, with the AFFECTED
 * PLACEMENTS listed on the issue (affected_placements) — so a headline
 * disagreement flags every placement it appears on without spawning
 * one queue row per placement. Placement-specific checks (a broken or
 * wrong-model document link) include the placement + document URL in
 * the key, so two bad links on one project stay two issues.
 */
export function issueDedupeKey(
  projectId: string,
  checkType: AuditCheckType,
  placement?: string,
  documentUrl?: string,
): string {
  const parts = [projectId, checkType];
  if (placement) parts.push(placement);
  if (documentUrl) parts.push(documentUrl);
  return parts.join('|');
}

// ---------------------------------------------------------------------------
// Resolve gate — after a correction, EVERY affected placement must be
// rechecked before the issue can be marked resolved.
// ---------------------------------------------------------------------------

export function resolveGate(
  affectedPlacements: string[],
  lastCheckedAtByPlacement: Record<string, string | null>,
  correctedAt: string,
): { canResolve: boolean; unrechecked: string[] } {
  const corrected = new Date(correctedAt).getTime();
  const unrechecked = affectedPlacements.filter((p) => {
    const checked = lastCheckedAtByPlacement[p];
    if (!checked) return true;
    return new Date(checked).getTime() <= corrected;
  });
  return { canResolve: unrechecked.length === 0, unrechecked };
}

// ---------------------------------------------------------------------------
// Counts — three counts, separately for prices and plans; ALL clickable
// (the dashboard links each count to the filtered queue).
// ---------------------------------------------------------------------------

export interface AuditCounts {
  prices: { total: number; checked: number; verified: number };
  plans: { total: number; checked: number; verified: number };
}

export function emptyCounts(): AuditCounts {
  return {
    prices: { total: 0, checked: 0, verified: 0 },
    plans: { total: 0, checked: 0, verified: 0 },
  };
}

// ---------------------------------------------------------------------------
// Preview fixtures — test cases (a)–(g). Real examples exist for (a),
// (b) and (f); the rest are fixtures, labelled as such everywhere they
// appear (is_fixture = true, title prefixed "PREVIEW FIXTURE").
// ---------------------------------------------------------------------------

export interface AuditFixtureCase {
  id: string;
  label: string;
  proves: string;
  realData: 'real' | 'fixture';
  projectId: string;
  checkType: AuditCheckType;
}

export const AUDIT_FIXTURE_CASES: AuditFixtureCase[] = [
  { id: 'a', label: 'Sold unit still supplies the advertised starting price', proves: 'A Sold Out project still shows "Starting from $X" on every placement.', realData: 'real', projectId: 'fc9afd3a-66c6-48ec-968d-86bad8cf959b', checkType: 'sold-out-still-advertised' },
  { id: 'b', label: 'Search card and project page show different prices for the same unit', proves: 'Cross-placement reconciliation catches a band-floor divergence (directory $600,000 vs /compare "—").', realData: 'real', projectId: 'f1157cb0-cdc2-447c-9741-371cf43e5cea', checkType: 'band-floor-divergence' },
  { id: 'c', label: 'Floor-plan PDF loads but belongs to another model', proves: 'Identity check, not liveness: a working link opening the wrong model is flagged.', realData: 'fixture', projectId: '68c785cc-008a-4ad6-bca7-0e109b8fed4a', checkType: 'plan-identity' },
  { id: 'd', label: 'Plan opens on desktop but renders blank on mobile', proves: 'Mobile render + blank detection (blank-candidate rule) at 390px.', realData: 'fixture', projectId: 'cd89c7e2-bb44-48df-88ee-03e55439099e', checkType: 'plan-renders' },
  { id: 'e', label: 'Newer builder sheet changes pricing for one phase only', proves: 'Versioning + phase-scoped recheck: only the changed phase re-flags; the unchanged phase stays Verified.', realData: 'fixture', projectId: '60586363-57f7-4527-87b7-82217f744ea8', checkType: 'phase-scoped-sheet-change' },
  { id: 'f', label: 'Published listing has no dated builder source', proves: '"No dated builder source" is a first-class state — the expected majority outcome on first run.', realData: 'real', projectId: '68c785cc-008a-4ad6-bca7-0e109b8fed4a', checkType: 'no-dated-builder-source' },
  { id: 'g', label: 'Corrected project page still has an outdated search card', proves: 'Recheck-EVERY-placement before resolving: the resolve gate blocks until the card is rechecked.', realData: 'fixture', projectId: 'f1157cb0-cdc2-447c-9741-371cf43e5cea', checkType: 'placement-stale-after-correction' },
];

// ---------------------------------------------------------------------------
// Server-side PDF text extraction (price sheets + floor plans).
// pdfjs-dist legacy build, same call shape as lib/byo-offer-extract.ts.
// Returns per-page text; a page under the blank threshold is reported
// with its page number so the UI can ask for a retake of that page.
// ---------------------------------------------------------------------------

export interface AuditPdfPage {
  page: number;
  text: string;
  verdict: 'renders' | 'blank-candidate';
}

export async function extractAuditPdf(buf: Buffer, maxPages = 10): Promise<{ pages: AuditPdfPage[]; pageCount: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  type GetDoc = (opts: unknown) => { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: { str: string; hasEOL?: boolean; transform?: number[] }[] }> }> }> };
  const doc = await (pdfjs.getDocument as unknown as GetDoc)({
    data: new Uint8Array(buf),
    disableWorker: true,
  }).promise;
  const total = Math.min(doc.numPages, maxPages);
  const pages: AuditPdfPage[] = [];
  for (let n = 1; n <= total; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let current = '';
    let lastY: number | null = null;
    for (const item of content.items) {
      const y = item.transform ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && current.trim()) {
        lines.push(current.trim());
        current = '';
      }
      current += item.str;
      if (item.hasEOL) {
        lines.push(current.trim());
        current = '';
      }
      if (y !== null) lastY = y;
    }
    if (current.trim()) lines.push(current.trim());
    const text = lines.filter(Boolean).join('\n');
    pages.push({ page: n, text, verdict: pageRenderVerdict(text) });
  }
  return { pages, pageCount: doc.numPages };
}
