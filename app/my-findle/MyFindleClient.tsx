// My Findle — the homepage client (2026-11-27: My Findle IS the homepage).
//
// One brand, one search bar, one account: Buy · Rent · Finance.
// Served at / (app/page.tsx); /my-findle 308-redirects to /.
// Quiet luxury (2026-11-28): warm cream #F8F5F0, forest green #2F4F3E,
// soft gold #C9A86C, Cormorant Garamond headlines, Manrope body —
// real logo asset /images/findle-logo-light.jpg. No Playfair, no cyan,
// no Bricolage/Geist, no pure white. Colours below read the design
// tokens (var(--findle-*)) with the brief palette as fallback, so
// Worker A's token values land underneath without another edit.
//
// Rules followed here (findle_release_checks):
// - Live pre-con figures come from c21_portal_listings via the server
//   page; typed price basis shown beside every price; "not published"
//   is never invented; occupancy is published TEXT + status — the card
//   always shows the published line verbatim (or "Occupancy not
//   published"), never a date derived from it. A coarse year-month
//   window parsed from that text is used ONLY for the before/after
//   occupancy filter decision (lib/project-matching
//   parseOccupancyWindow) and is never displayed.
// - Search-filter params (city/type/beds/max/occ/tenure) live in the
//   URL so a search is shareable and Back restores it (Phase 2, Nov 27,
//   2026; same contract the directory already uses for maxPrice). The
//   budget cap is a search filter, not a deal figure — no deal figures,
//   contact details, or tokens ever go into a URL. The only other
//   thing in a URL is an opaque ?resume=<token>; the snapshot lives
//   server-side in my_findle_pending_actions and is consumed once.
// - Rentals are SAMPLE fixtures (lib/sample-rentals.ts), labelled SAMPLE
//   on every card and figure. No live-table inserts for rentals.
// - No broker payout wording anywhere. Assistant is Findle.
// - $499 flow is SIMULATED only: no real charge, no card capture.
// - Events carry coarse metadata only (never prices/dates/contact details).
// - No broker payout wording anywhere. Assistant is Findle.
// - $499 flow is SIMULATED only: no real charge, no card capture.
// - Events carry coarse metadata only (never prices/dates/contact details).
'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { supabase } from '../../lib/supabase';
import {
  calculatePurchase,
  type PurchaseInput,
  type PurchaseResult,
  type EngineMilestone,
} from '../../lib/finance-engine';
import {
  buildComparedHome,
  resolveInstalments,
  fmtCents as hmcFmtCents,
  unitScheduleToInputs,
  type ComparedHome,
  type DepositInput,
  type VerifiedUnitOption,
} from '../../lib/help-me-choose';
import { SAMPLE_RENTALS, detectUnsupportedCity, formatRent, listerDisclosure, matchSampleRentals, mustHaveLabel, rentalCompareRows, type RentMustHave, type SampleRental } from './lib/sample-rentals';
import { buildDepositTimeline } from './lib/deposit-timeline';
import { SUGGESTED_QUESTIONS, suggestedWindow } from '../../lib/suggested-questions';
import { calculateRentSide, rentWhileWaiting, fmtCents, fmtMonthly } from './lib/rent-vs-buy';
import { formatCentsCAD, parseMentionedPriceDollars } from '../../lib/finance';
import { cashTotalLabel, hstRebateLine } from '../components/finance/finance-ui';
import { addSavedAcrossStores } from '../../lib/saved-homes';
import { compareAddedNoticeText } from '../../lib/compare-notice';
import { buildFinanceCompareUrl } from '../../lib/journey-state';
// Phase 2 search memory (Nov 27, 2026): the homepage search runs the
// SAME matching policy as /api/ask — one shared deterministic parser +
// evaluateCandidate — so the same question gives the same results in
// both places. Follow-ups merge into the active filters; the search
// state lives in the URL (see searchQueryFromFilters).
import {
  applySearchTurn,
  bestQualifyingUnit,
  clarifyingQuestionFor,
  criteriaFromSearchFilters,
  detectSearchIntent,
  emptySearchFilters,
  filtersFromSearchQuery,
  filtersToQueryText,
  formatCutoffLabel,
  hasActiveCriteria,
  noMatchChoices,
  parseFiltersDeterministic,
  parseSavingsDollars,
  partitionCandidates,
  possibleMatchReasons,
  searchQueryFromFilters,
  visibleSearchResults,
  HOME_TYPE_LABELS,
  type CandidateEvaluation,
  type ClarifyingQuestion,
  type MatchableRow,
  type MatchCriteria,
  type SearchFilters,
} from '../../lib/project-matching';
// Voice search (Sam, Nov 27, 2026): mic in the Ask Findle pill —
// Web Speech API, en-CA. Support is detected after mount (SSR has no
// window); unsupported browsers never see the mic.
import {
  isVoiceSearchSupported,
  startVoiceSearchWithMicCheck,
  voiceErrorMessage,
  type VoiceSearchHandle,
} from '../../lib/voice-search';
// Account menu (navigation plan, 2026-11-28): the items come from
// GET /api/nav/menu, resolved server-side from the session — the
// client never decides roles. Until the server answers, a signed-in
// user gets the menu with no items (Sign out only); guests get the
// plain "Sign in" pill, byte-identical to before.
import AccountMenu from '../components/AccountMenu';
import SignInPill from '../components/SignInPill';
import type { AccountMenuItem } from '../../lib/nav-menu';

export interface MyFindleDepositPlan {
  label: string;
  total: number | null;
  totalText: string | null;
  instalments: { when: string; amount: number }[] | null;
  summary: string | null;
  note: string | null;
  kind: string;
}

export interface MyFindleProject {
  id: string;
  slug: string;
  title: string;
  priceText: string | null;
  priceCents: number | null;
  priceBasis: 'net' | 'inclusive' | 'exclusive' | 'unknown';
  bedsText: string | null;
  sqftText: string | null;
  imageUrl: string | null;
  city: string | null;
  developer: string | null;
  status: string | null;
  occupancyLines: string[];
  depositPlans: MyFindleDepositPlan[];
  sheetDate: string | null;
  // Map pins (homepage redesign, 2026-11-28): coordinates + geo status
  // from c21_portal_listings. Null when unpublished/unverified.
  lat: number | null;
  lng: number | null;
  geoStatus: string | null;
}

export interface MyFindleUnit {
  id: string;
  unitLabel: string;
  floorPlanName: string | null;
  beds: number | null;
  baths: number | null;
  sqftMin: number | null;
  sqftMax: number | null;
  priceCents: number | null;
  priceBasis: string | null;
  verificationState: string | null;
  deposits: DepositInput[];
}

export interface MyFindleProps {
  projects: MyFindleProject[];
  unitsByProject: Record<string, MyFindleUnit[]>;
  liveCount: number | null;
  // metrics was the pilot-metrics feed (my_findle_preview_metrics); the
  // pilot-metrics section was stripped from the homepage 2026-11-27, so
  // the server no longer fetches it. Kept optional for compat only.
  metrics?: Record<string, unknown> | null;
}

type Tab = 'buy' | 'rent' | 'finance';
type View =
  | 'home'
  | 'buy'
  | 'buyDetail'
  | 'compare'
  | 'finance'
  | 'rent'
  | 'rentalDetail'
  | 'rentVsBuy'
  | 'my'
  | 'lease';

// Page background — quiet luxury (Sam, Nov 28, 2026 — supersedes the
// Nov 27 pure-white site and the cyan/navy system): warm cream
// #F8F5F0 site-wide, soft off-white #FDFBF7 surfaces, deep warm
// charcoal #1F1C1A text, muted warm gray #6B6560, forest green
// #2F4F3E primary, sage #8DAA91, soft gold #C9A86C sparingly,
// taupe #E8E2D9 borders. Cards lift off the cream page with a
// taupe border + soft shadow (see cardStyle). Every value reads
// the design tokens first (var(--findle-*)) with the brief palette
// as fallback — Worker A owns the token values. Applies to the
// homepage first screen AND results views (the whole client
// renders on this background).
const PAGE_BG = 'var(--findle-bg, #F8F5F0)';
const SURFACE = 'var(--findle-card, #FDFBF7)';
const CHARCOAL = 'var(--findle-ink, #1F1C1A)';
const FOREST = 'var(--findle-forest, #2F4F3E)';
const GOLD = 'var(--findle-gold, #C9A86C)';
const SAGE_TINT = 'var(--findle-sage-tint, #E9EFE7)';
const TAUPE = 'var(--findle-taupe, #D8CFC2)';
const TAUPE_SOFT = 'var(--findle-taupe-soft, #EFE9DF)';
const INK = 'var(--findle-ink, #1F1C1A)';
const MUTED = 'var(--findle-ink-muted, #6B6560)';
const FAINT = 'var(--findle-ink-faint, #8A837C)';
const FOREST_DARK = 'var(--findle-forest-dark, #243D30)';
const LINE = 'var(--findle-border, #E8E2D9)';

// Pillar tab tints — quiet luxury (2026-11-28, supersedes the
// per-pillar colours: New Projects navy / Rentals cyan / Finance
// teal). One system now: the selected pillar is forest green with
// off-white text; unselected pillars are the off-white surface
// with a taupe border and charcoal text. The hero tablist instead
// uses plain text tabs with the green logo-geometry underline
// (.findle-pillar-underline) — this map drives the compact
// results-header tablist, so the colours stay consistent wherever
// the tabs appear.
const PILLAR_TAB: Record<Tab, { selectedBg: string; selectedText: string; hintBg: string; hintBorder: string }> = {
  buy: { selectedBg: FOREST, selectedText: SURFACE, hintBg: SURFACE, hintBorder: LINE },
  rent: { selectedBg: FOREST, selectedText: SURFACE, hintBg: SURFACE, hintBorder: LINE },
  finance: { selectedBg: FOREST, selectedText: SURFACE, hintBg: SURFACE, hintBorder: LINE },
};

// One example question per service — the brief's EXACT examples
// (typography redesign §1, 2026-11-28). Each runs a real search
// against the live data (verified in tests/homepage-redesign-2026-11-28:
// buy parses to Brampton + town + 3 beds + under $900K; rent matches
// the Port Credit 2-bed sample; finance routes to the cash plan).
// The field itself stays a blank "Ask Findle…".
const EXAMPLES: Record<Tab, string> = {
  buy: '3-bedroom townhomes in Brampton under $900K',
  rent: '2-bedroom rentals near Port Credit GO',
  finance: 'How much cash do I need before closing?',
};

const PROMPTS: Record<Tab, string> = {
  buy: 'Ask Findle…',
  rent: 'Ask Findle…',
  finance: 'Ask Findle…',
};

// --- Adaptive typing (Sam, Nov 27, 2026) ----------------------------------
// The search bar predicts as the visitor types: suggested completions
// plus the questions people generally ask, so a tap lands on results
// fast. Suggestions are grounded in REAL data only — the loaded
// catalogue (real cities, project names, price bands) plus the site's
// existing suggested-question pool (lib/suggested-questions.ts) and
// the per-tab example copy. Nothing is labelled "most asked" and no
// counts are shown: these are plain suggestions, never popularity
// stats. Filtering is client-side over data already loaded — no
// network round-trip per keystroke. Tapping a suggestion runs the
// same search path as typed text (runSearch + intent routing);
// sign-up still happens only at save.
type SuggestionKind = 'project' | 'question' | 'completion';
interface Suggestion {
  text: string;
  kind: SuggestionKind;
  detail?: string;
}

// Rent hints grounded in the 6 SAMPLE rentals (Brampton 3bd $2,600 /
// 3bd $2,400 / 4bd $3,200; Mississauga 2bd $2,550 / 2bd $2,300 /
// 2bd $2,450): every hint below matches at least one sample through
// the rent filter's own parsing (beds are a minimum, city + "under
// $X" are exact). First item is the tab's example copy.
const RENT_HINTS: string[] = [
  'Two-bedroom rentals in Brampton',
  'Rentals in Brampton',
  'Rentals in Mississauga',
  'Rentals under $2,600',
  'Three-bedroom rentals in Brampton',
];

// Finance hints: all route to Finance through detectIntent (cash /
// closing / mortgage words). First item is the tab's example copy.
const FINANCE_HINTS: string[] = [
  'How much cash do I need before closing?',
  'What is my monthly mortgage payment?',
  'How much cash do I need for closing costs?',
  // Tool hints (Nov 27, 2026): point the Finance tab at the calculators.
  'How do I build a deposit schedule?',
  'What is the land transfer tax on a home?',
  'Can I compare two projects side by side?',
];

const KNOWN_CITIES = ['brampton', 'mississauga', 'vaughan', 'toronto', 'oakville', 'milton', 'caledon', 'ajax', 'pickering', 'whitby', 'oshawa', 'markham', 'richmond hill', 'burlington', 'etobicoke', 'scarborough', 'north york'];

const TYPE_WORDS: { needle: 'town' | 'condo' | 'detached' | 'semi'; label: string }[] = [
  { needle: 'town', label: 'Townhomes' },
  { needle: 'condo', label: 'Condos' },
  { needle: 'detached', label: 'Detached homes' },
  { needle: 'semi', label: 'Semi-detached homes' },
];

function titleCaseCity(c: string): string {
  return c.split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

function projectMatchesType(p: MyFindleProject, needle: string): boolean {
  return `${p.title ?? ''} ${p.bedsText ?? ''}`.toLowerCase().includes(needle);
}

function cityProjectCount(projects: MyFindleProject[], city: string): number {
  return projects.filter((p) => (p.city ?? '').toLowerCase().includes(city)).length;
}

/** Cheapest price band for a city (+ optional type), as a filter cap —
 *  only when at least one loaded project matches and the minimum is
 *  under $1M (so it formats cleanly as "under $700K"). A cap is a
 *  search filter, never a price claim. */
function capFor(projects: MyFindleProject[], city: string, needle: string | null): string | null {
  const matches = projects.filter(
    (p) =>
      (p.city ?? '').toLowerCase().includes(city) &&
      (needle ? projectMatchesType(p, needle) : true) &&
      p.priceCents !== null,
  );
  if (matches.length === 0) return null;
  const min = Math.min(...matches.map((p) => (p.priceCents as number) / 100));
  if (min >= 1_000_000) return null;
  const cap = Math.ceil(min / 50000) * 50000;
  return `under $${cap / 1000}K`;
}

function questionMatches(q: string, lq: string): boolean {
  if (q.toLowerCase().includes(lq)) return true;
  const words = lq.split(/[^a-z]+/).filter((w) => w.length > 2);
  if (words.length === 0) return false;
  const lqq = q.toLowerCase();
  return words.every((w) => lqq.includes(w));
}

function buildSuggestions(query: string, tab: Tab, projects: MyFindleProject[]): Suggestion[] {
  const q = query.trim();
  const lq = q.toLowerCase();
  const seen = new Set<string>();
  const push = (list: Suggestion[], s: Suggestion) => {
    if (!seen.has(s.text)) {
      seen.add(s.text);
      list.push(s);
    }
  };

  // Empty field: popular-question hints for the current service.
  if (!q) {
    if (tab === 'buy') {
      const out: Suggestion[] = [];
      push(out, { text: EXAMPLES.buy, kind: 'question' });
      for (const qq of suggestedWindow(0, 3)) push(out, { text: qq, kind: 'question' });
      return out;
    }
    if (tab === 'rent') return RENT_HINTS.map((text) => ({ text, kind: 'question' as const }));
    return FINANCE_HINTS.map((text) => ({ text, kind: 'question' as const }));
  }

  const out: Suggestion[] = [];
  if (tab === 'buy') {
    // (1) Search-pattern completions from real cities + types.
    const completions: Suggestion[] = [];
    const type = TYPE_WORDS.find((t) => lq.includes(t.needle));
    const cityInQ = KNOWN_CITIES.find((c) => lq.includes(c) && cityProjectCount(projects, c) > 0);
    const hasPrice = /under\s*\$?[\d,]+k?/i.test(q);
    if (cityInQ) {
      const city = titleCaseCity(cityInQ);
      if (type) {
        const cap = hasPrice ? null : capFor(projects, cityInQ, type.needle);
        push(completions, { text: `${type.label} in ${city}${cap ? ` ${cap}` : ''}`, kind: 'completion' });
      } else {
        push(completions, { text: `Projects in ${city}`, kind: 'completion' });
      }
    } else if (type) {
      const ranked = KNOWN_CITIES.map((c) => ({ c, n: projects.filter((p) => (p.city ?? '').toLowerCase().includes(c) && projectMatchesType(p, type.needle)).length }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 3);
      for (const { c } of ranked) {
        const city = titleCaseCity(c);
        const cap = hasPrice ? null : capFor(projects, c, type.needle);
        push(completions, { text: `${type.label} in ${city}${cap ? ` ${cap}` : ''}`, kind: 'completion' });
      }
    } else {
      // Partial city name (e.g. "vaug") → project completions.
      const lastWord = lq.split(/[^a-z]+/).filter(Boolean).pop() ?? '';
      if (lastWord.length >= 3) {
        for (const c of KNOWN_CITIES.filter((c) => c.startsWith(lastWord) && cityProjectCount(projects, c) > 0).slice(0, 2)) {
          push(completions, { text: `Projects in ${titleCaseCity(c)}`, kind: 'completion' });
        }
      }
    }
    // (2) Suggested questions matching the typed text.
    const questions: Suggestion[] = [];
    for (const qq of SUGGESTED_QUESTIONS) {
      if (questionMatches(qq, lq)) push(questions, { text: qq, kind: 'question' });
      if (questions.length >= 3) break;
    }
    // (3) Real project names matching the typed text.
    const projs: Suggestion[] = [];
    for (const p of projects) {
      if ((p.title ?? '').toLowerCase().includes(lq)) {
        const price = p.priceCents !== null ? `from ${money(p.priceCents / 100)}` : null;
        push(projs, {
          text: p.title,
          kind: 'project',
          detail: [p.city, price].filter(Boolean).join(' · '),
        });
      }
      if (projs.length >= 2) break;
    }
    out.push(...completions.slice(0, 3), ...questions.slice(0, 3), ...projs.slice(0, 2));
    return out.slice(0, 6);
  }

  // Rent / finance tabs: match the tab's own hint list.
  const hints = tab === 'rent' ? RENT_HINTS : FINANCE_HINTS;
  for (const h of hints) {
    if (questionMatches(h, lq)) push(out, { text: h, kind: 'question' });
    if (out.length >= 4) break;
  }
  if (out.length === 0 && tab === 'rent') {
    const cityInQ = KNOWN_CITIES.find((c) => (c === 'brampton' || c === 'mississauga') && lq.includes(c));
    if (cityInQ) push(out, { text: `Rentals in ${titleCaseCity(cityInQ)}`, kind: 'completion' });
  }
  return out.slice(0, 4);
}

// --- Phase 2 search memory (Nov 27, 2026) ---------------------------------
// The homepage search holds explicit filter state (SearchFilters) and
// evaluates it through the SAME shared policy as /api/ask
// (evaluateCandidate / partitionCandidates). The raw typed question
// stays in the input box; the chips are the source of truth for what
// is actually filtering. A follow-up merges into the active filters
// (applySearchTurn); only "new search", a suggestion/example tap, or
// Clear starts fresh.

type BuyFilterKey =
  | 'city' | 'propertyType' | 'minBeds' | 'maxPrice' | 'occupancyBefore'
  | 'tenure' | 'minBaths' | 'minParking' | 'legalTenure' | 'priceBasis' | 'transit';

interface BuySearchResult {
  /** A search with at least one active criterion is running. */
  active: boolean;
  confirmed: { project: MyFindleProject; evaluation: CandidateEvaluation | null; qualifyingUnit: { label: string; beds: number; priceCents: number } | null }[];
  possible: { project: MyFindleProject; evaluation: CandidateEvaluation | null; qualifyingUnit: { label: string; beds: number; priceCents: number } | null }[];
  excludedCount: number;
  /** "This filter couldn't be checked for some results" lines. */
  notices: string[];
}

/** One project as a matchable row, with its verified-unit evidence. */
function toMatchableRow(p: MyFindleProject, units: MyFindleUnit[]): MatchableRow {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    city: p.city,
    developer: p.developer,
    price_text: p.priceText,
    beds_text: p.bedsText,
    sqft_text: p.sqftText,
    selling_status: p.status,
    price_basis: p.priceBasis,
    occupancyLines: p.occupancyLines,
    unitLabels: units.map((u) => u.unitLabel),
  };
}

/**
 * The single verified unit that satisfies bedrooms AND price together
 * (Phase 1, item 1.5 joint gate) — the cheapest such unit, or null.
 * Selection lives in lib/project-matching.ts (bestQualifyingUnit) so
 * the plan-level rule is unit-tested in one place. Unit evidence is
 * used ONLY to confirm: when no unit satisfies both, nothing is
 * attached and the project stays a possible match with the "exact
 * unit" reason, exactly like /api/ask (which never attaches unit
 * evidence). A failing unit must never exclude a project whose
 * project-level figures are otherwise a possible match.
 */
function bestUnitEvidence(
  units: MyFindleUnit[],
  criteria: { minBeds?: number | null; maxPrice?: number | null; minPrice?: number | null },
): { unitBeds: number; unitPrice: number; unitLabel: string } | null {
  const best = bestQualifyingUnit(units, criteria);
  if (!best) return null;
  return { unitBeds: best.beds, unitPrice: best.priceCents / 100, unitLabel: best.unitLabel };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strip one criterion's wording from the typed question, so the search
 * box never claims a filter the results no longer apply after a chip
 * is removed. The chips are the source of truth; this only keeps the
 * text in sync. A dangling "with"/"in"/"and" left behind is trimmed.
 */
function stripCriterionFromQuery(q: string, key: BuyFilterKey, filters: SearchFilters): string {
  let out = q;
  const drop = (re: RegExp) => { out = out.replace(re, ' '); };
  if (key === 'maxPrice') {
    drop(/under\s*\$?\s*[\d,]+\s*k?\b/gi);
    drop(/\$\s*[\d,]+\s*k?\b/gi);
  } else if (key === 'city' && filters.city) {
    drop(new RegExp(`\\b${escapeRegExp(filters.city)}\\b`, 'gi'));
  } else if (key === 'propertyType') {
    drop(/\b(townhomes?|townhouses?|towns?|condos?|apartments?|detached|semi[\s-]?detached|stacked townhomes?|commercial)\b/gi);
  } else if (key === 'minBeds') {
    drop(/\b(\d+|one|two|three|four|five)[\s-]*(bedrooms?|beds?)\b/gi);
  } else if (key === 'occupancyBefore') {
    drop(/\b(occupancy|move[ -]?in|possession|completion)\s+(before|by|no later than)\s+([a-z]+\s+)?(20\d\d)\b/gi);
    drop(/\bbefore\s+(20\d\d)\b/gi);
  } else if (key === 'tenure') {
    drop(/\bpre[ -]?construction\b/gi);
    drop(/\bnew builds?\b/gi);
  } else if (key === 'minBaths') {
    drop(/\b(\d+|one|two|three|four|five)[\s-]*(bathrooms?|baths?)\b/gi);
  } else if (key === 'minParking') {
    drop(/\bparking\s*(?:for\s*)?(\d+|one|two|three|four)\b/gi);
    drop(/\b(\d+|one|two|three|four)\s*(?:car\s*)?parking\b/gi);
  } else if (key === 'legalTenure') {
    drop(/\bfreehold\b/gi);
  } else if (key === 'priceBasis') {
    drop(/\b(net of (the )?hst|hst included|including hst|plus hst|excluding hst)\b/gi);
  } else if (key === 'transit') {
    drop(/\bnear (the )?go( train| station)?\b/gi);
    drop(/\bnear transit\b/gi);
    drop(/\bclose to (the )?(go|transit|station)\b/gi);
    drop(/\bgo station\b/gi);
  }
  return out
    .replace(/\b(with|in|and|for|of)\s+$/gi, '')
    .replace(/^\s*(with|in|and|for|of)\b/gi, '')
    .replace(/[,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function priceBasisLabel(b: string): string {
  if (b === 'net') return 'Net of HST rebate';
  if (b === 'inclusive') return 'HST included';
  if (b === 'exclusive') return 'HST extra';
  return 'HST basis not stated';
}

function money(dollars: number | null | undefined): string {
  if (dollars === null || dollars === undefined || !Number.isFinite(dollars)) return 'Pricing TBA';
  return '$' + Math.round(dollars).toLocaleString('en-CA');
}

/** "30 days" → 30, "At signing"/"On signing" → 0, anything else → null. */
function whenToDueDays(when: string): number | null {
  const w = when.toLowerCase();
  if (/signing|with offer/.test(w)) return 0;
  const m = w.match(/(\d+)\s*days?/);
  return m ? Number(m[1]) : null;
}

function planToInputs(plan: MyFindleDepositPlan): DepositInput[] {
  if (!plan.instalments) return [];
  return plan.instalments.map((i) => ({
    dueDays: whenToDueDays(i.when),
    amountCents: Math.round(i.amount * 100),
    label: i.when,
  }));
}

function unitToVerified(u: MyFindleUnit): VerifiedUnitOption {
  return {
    id: u.id,
    unitLabel: u.unitLabel,
    priceCents: u.priceCents,
    priceBasis: u.priceBasis,
    verificationState: u.verificationState ?? 'unverified',
    deposits: unitScheduleToInputs(u.deposits),
  };
}

function basisForEngine(projectBasis: string, unitBasis: string | null): 'net' | 'inclusive' | 'exclusive' | 'unknown' {
  const b = (unitBasis ?? projectBasis ?? '').toLowerCase();
  if (b === 'net' || b === 'net_of_rebate') return 'net';
  if (b === 'inclusive' || b === 'hst_included') return 'inclusive';
  if (b === 'exclusive' || b === 'hst_extra') return 'exclusive';
  return 'unknown';
}

export interface HomeChoice {
  key: string;
  projectId: string;
  projectTitle: string;
  projectSlug: string;
  city: string | null;
  label: string;
  priceCents: number | null;
  priceBasis: 'net' | 'inclusive' | 'exclusive' | 'unknown';
  occupancyLines: string[];
  occupancyStatus: 'confirmed' | 'estimated' | 'unknown';
  deposits: DepositInput[];
  unitId: string | null;
  unitLabel: string | null;
  sheetDate: string | null;
  compared: ComparedHome | null;
}

function buildHomeChoice(
  project: MyFindleProject,
  plan: MyFindleDepositPlan | null,
  unit: MyFindleUnit | null,
  units: MyFindleUnit[],
): HomeChoice {
  const fallbackInputs = plan ? planToInputs(plan) : [];
  const compared = buildComparedHome({
    label: unit ? unit.unitLabel : project.title,
    title: project.title,
    headlinePriceCents: project.priceCents,
    fallbackInputs,
    fallbackTotalCents: plan?.total !== null && plan?.total !== undefined ? Math.round(plan.total * 100) : null,
    unit: unit ? unitToVerified(unit) : null,
    verifiedUnitPrices: units.map((x) => x.priceCents),
    sheetDate: project.sheetDate,
  });
  return {
    key: `${project.id}:${unit ? unit.id : plan ? `plan:${plan.label || 'default'}` : 'project'}`,
    projectId: project.id,
    projectTitle: project.title,
    projectSlug: project.slug,
    city: project.city,
    label: unit ? unit.unitLabel : plan && plan.label ? `${project.title} — ${plan.label}` : project.title,
    priceCents: compared.priceCents,
    priceBasis: basisForEngine(project.priceBasis, unit?.priceBasis ?? null),
    occupancyLines: project.occupancyLines,
    // Occupancy exists only as mined text — never a date. Status is
    // "estimated" when text exists, "unknown" when it does not.
    occupancyStatus: project.occupancyLines.length > 0 ? 'estimated' : 'unknown',
    deposits: unit ? unitToVerified(unit).deposits : fallbackInputs,
    unitId: unit ? unit.id : null,
    unitLabel: unit ? unit.unitLabel : null,
    sheetDate: project.sheetDate,
    compared,
  };
}

// A price-only Finance plan (redesign, 2026-11-28): the visitor's own
// entered price IN DOLLARS, no project attached. Converted to cents
// once, here — never pass cents in (an $850,000 home once landed as
// "Home at $8,500" when a caller passed dollars into a cents param).
// Deposits are empty (no published schedule for a bare price) and
// occupancy is unknown — never invented. FinanceView labels it "price
// you entered" and offers the picker.
function priceOnlyChoice(priceDollars: number): HomeChoice {
  return {
    key: `price-only:${Math.round(priceDollars * 100)}`,
    projectId: '',
    projectTitle: '',
    projectSlug: '',
    city: null,
    label: `Home at ${money(priceDollars)}`,
    priceCents: Math.round(priceDollars * 100),
    priceBasis: 'unknown',
    occupancyLines: [],
    occupancyStatus: 'unknown',
    deposits: [],
    unitId: null,
    unitLabel: null,
    sheetDate: null,
    compared: null,
  };
}

// Phase 3 defect fix: a project page's "Verified floor plans" section
// links to /?addCompare=<projectId>&unit=<unitId>. Resolve the pair
// against the loaded catalogue — never invent a choice, and never break
// the homepage when the ids don't resolve.
export function resolveCompareAdd(
  projects: MyFindleProject[],
  unitsByProject: Record<string, MyFindleUnit[]>,
  projectId: string | null,
  unitId: string | null,
): HomeChoice | null {
  if (!projectId || !unitId) return null;
  const project = projects.find((p) => p.id === projectId);
  if (!project) return null;
  const units = unitsByProject[projectId] ?? [];
  const unit = units.find((u) => u.id === unitId);
  if (!unit) return null;
  const plan = project.depositPlans[0] ?? null;
  return buildHomeChoice(project, plan, unit, units);
}

function sessionId(): string {
  try {
    const k = 'myfindle_session';
    let v = sessionStorage.getItem(k);
    if (!v) {
      v = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem(k, v);
    }
    return v;
  } catch {
    return 'anon-session';
  }
}

async function logEvent(event: string, meta?: Record<string, unknown>) {
  try {
    await fetch('/api/my-findle/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, surface: 'homepage', sessionId: sessionId(), meta: meta ?? {} }),
    });
  } catch {
    // Events must never break the journey.
  }
}

export default function MyFindleClient({ projects, unitsByProject, liveCount }: MyFindleProps) {
  const [tab, setTab] = useState<Tab>('buy');
  const [view, setView] = useState<View>('home');
  const [query, setQuery] = useState('');
  // "Try:" line (typography redesign §1, 2026-11-28): ONE fixed,
  // still example per pillar — the brief's exact example for that
  // tab. The 4.5s rotation is deliberately REMOVED: the line must
  // not move while the visitor reads it. It changes only when the
  // pillar switches (EXAMPLES[tab]).
  // Voice search (Sam, Nov 27, 2026): mic in the Ask Findle pill.
  // voiceSupported is detected after mount — SSR has no window, and
  // unsupported browsers (notably iOS Safari) simply never see the mic.
  // voiceNote carries the one-line denial message; it clears on the
  // next mic tap and is never re-prompted.
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const voiceHandleRef = useRef<VoiceSearchHandle | null>(null);
  // True while a mic tap's getUserMedia probe is in flight — a second
  // tap during the permission prompt is ignored, not queued.
  const voiceStartingRef = useRef(false);
  useEffect(() => {
    setVoiceSupported(isVoiceSearchSupported());
    return () => {
      voiceHandleRef.current?.stop();
      voiceHandleRef.current = null;
    };
  }, []);
  // Phase 2 search memory (Nov 27, 2026): the active buy filters are
  // explicit state, shared with /api/ask through the same parser and
  // evaluator. A typed turn merges into them; only "new search", a
  // suggestion/example tap, or Clear starts fresh. searchActive is
  // false on a plain browse (no criteria), so the home page still
  // shows the unfiltered first 12.
  const [activeFilters, setActiveFilters] = useState<SearchFilters>(emptySearchFilters());
  const [searchActive, setSearchActive] = useState(false);
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  // Role-filtered account menu, fetched from the server after the
  // session is known (see the import note above). Null until the
  // server answers, or when signed out.
  const [accountMenu, setAccountMenu] = useState<{ items: AccountMenuItem[]; email: string } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Adaptive typing (Sam, Nov 27, 2026): suggestion dropdown state.
  // Suggestions are recomputed client-side from the loaded catalogue
  // + the static hint lists (buildSuggestions) — no network per
  // keystroke. One shared state drives both search fields (the home
  // field and the compact results header); only one is mounted at a
  // time. Picking a suggestion runs the same search as typed text,
  // with intent taken from the suggestion itself.
  const [suggOpen, setSuggOpen] = useState(false);
  const [suggActive, setSuggActive] = useState(-1);
  const suggestions = useMemo(() => buildSuggestions(query, tab, projects), [query, tab, projects]);
  const suggLabel = query.trim() ? 'Suggestions' : 'Popular questions';
  const suggProps = {
    open: suggOpen,
    active: suggActive,
    items: suggestions,
    label: suggLabel,
    onHover: (i: number) => setSuggActive(i),
    onPick: (s: Suggestion) => pickSuggestion(s),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => handleSuggKeyDown(e),
    onFocus: () => {
      if (suggestions.length > 0) setSuggOpen(true);
    },
    onBlur: () => {
      // Delayed close so a tap on a suggestion still lands; items also
      // preventDefault on mousedown, so blur never fires first.
      window.setTimeout(() => {
        setSuggOpen(false);
        setSuggActive(-1);
      }, 150);
    },
  };
  function handleQueryChange(v: string) {
    setQuery(v);
    setTabExplicit(false);
    setSuggActive(-1);
    // Open on every keystroke; the dropdown itself only renders when
    // there is at least one suggestion to show.
    setSuggOpen(true);
  }
  function handleSuggKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!suggOpen) {
        if (suggestions.length > 0) {
          setSuggOpen(true);
          setSuggActive(0);
        }
        return;
      }
      setSuggActive((a) => (suggestions.length === 0 ? -1 : (a + 1) % suggestions.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!suggOpen) {
        if (suggestions.length > 0) {
          setSuggOpen(true);
          setSuggActive(suggestions.length - 1);
        }
        return;
      }
      setSuggActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1));
    } else if (e.key === 'Escape') {
      setSuggOpen(false);
      setSuggActive(-1);
    } else if (e.key === 'Enter' && suggOpen && suggActive >= 0 && suggestions[suggActive]) {
      // An active suggestion wins over the plain submit; otherwise the
      // form submits the typed text as usual.
      e.preventDefault();
      pickSuggestion(suggestions[suggActive]);
    }
  }
  function pickSuggestion(s: Suggestion) {
    setSuggOpen(false);
    setSuggActive(-1);
    setTabExplicit(false);
    runSearch(s.text, detectIntent(s.text), { fresh: true });
  }

  // Buy state
  const [selectedProject, setSelectedProject] = useState<MyFindleProject | null>(null);
  const [selectedPlanIdx, setSelectedPlanIdx] = useState(0);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [tray, setTray] = useState<HomeChoice[]>([]);
  const [financeHome, setFinanceHome] = useState<HomeChoice | null>(null);
  // Savings carried from a finance-first question ("I have $80,000
  // saved") into the Finance view's funds input (customer journey,
  // Nov 28, 2026). Null means "no savings stated" — the Finance view
  // keeps its blank input. Never a home price: see runSearch.
  const [financeSavings, setFinanceSavings] = useState<number | null>(null);

  // Rent state
  const [rentCity, setRentCity] = useState<'All' | 'Brampton' | 'Mississauga'>('All');
  const [rentMax, setRentMax] = useState<number>(4000);
  const [rentBeds, setRentBeds] = useState<number>(0);
  // Rentals journey (2026-11-28, brief §2): move-by date + must-haves
  // are first-class rent filters; compare picks up to 3 samples.
  const [rentMoveDate, setRentMoveDate] = useState<string>('');
  const [rentMustHaves, setRentMustHaves] = useState<RentMustHave[]>([]);
  const [rentCompareIds, setRentCompareIds] = useState<string[]>([]);
  const [rentalQuestions, setRentalQuestions] = useState<any[]>([]);
  const [selectedRental, setSelectedRental] = useState<SampleRental | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  // My Findle data
  const [savedHomes, setSavedHomes] = useState<any[]>([]);
  const [savedItems, setSavedItems] = useState<any[]>([]);
  const [viewings, setViewings] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [leases, setLeases] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [listerTokens, setListerTokens] = useState<Record<string, string>>({});
  const [myLoaded, setMyLoaded] = useState(false);

  // Rent-vs-buy state
  const [rvbRental, setRvbRental] = useState<SampleRental | null>(null);
  const [rvbProjectId, setRvbProjectId] = useState<string>('');

  const resumeHandled = useRef(false);

  const getToken = useCallback(async (): Promise<string | null> => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, []);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const t = await getToken();
    return t ? { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
  }, [getToken]);

  const loadMyData = useCallback(async () => {
    const headers = await authHeaders();
    if (!headers.Authorization) return;
    const [sh, si, vw, ap, ls, iv, rq] = await Promise.all([
      fetch('/api/save-home', { headers }).then((r) => (r.ok ? r.json() : { saved: [] })).catch(() => ({ saved: [] })),
      fetch('/api/my-findle/saved-items', { headers }).then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] })),
      fetch('/api/my-findle/viewings', { headers }).then((r) => (r.ok ? r.json() : { viewings: [] })).catch(() => ({ viewings: [] })),
      fetch('/api/my-findle/applications', { headers }).then((r) => (r.ok ? r.json() : { applications: [] })).catch(() => ({ applications: [] })),
      fetch('/api/my-findle/leases', { headers }).then((r) => (r.ok ? r.json() : { leases: [] })).catch(() => ({ leases: [] })),
      fetch('/api/my-findle/invoices', { headers }).then((r) => (r.ok ? r.json() : { invoices: [] })).catch(() => ({ invoices: [] })),
      fetch('/api/my-findle/rental-questions', { headers }).then((r) => (r.ok ? r.json() : { questions: [] })).catch(() => ({ questions: [] })),
    ]);
    setSavedHomes(sh.saved ?? []);
    setSavedItems(si.items ?? []);
    setViewings(vw.viewings ?? []);
    setApplications(ap.applications ?? []);
    setLeases(ls.leases ?? []);
    setInvoices(iv.invoices ?? []);
    setRentalQuestions(rq.questions ?? []);
    try {
      const stored = JSON.parse(sessionStorage.getItem('myfindle_lister_tokens') || '{}');
      setListerTokens(stored);
    } catch {
      /* ignore */
    }
    setMyLoaded(true);
  }, [authHeaders]);

  // --- Auth + resume (?resume=<token>) -----------------------------------
  useEffect(() => {
    let mounted = true;
    const fetchAccountMenu = () => {
      fetch('/api/nav/menu')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (mounted && d?.items) setAccountMenu({ items: d.items, email: d.email ?? '' });
        })
        .catch(() => {
          // Menu stays empty (Sign out only) — never show a link the
          // server did not authorise.
        });
    };
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const u = data.session?.user ? { id: data.session.user.id, email: data.session.user.email } : null;
      setUser(u);
      setAuthChecked(true);
      if (u) fetchAccountMenu();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      const u = session?.user ? { id: session.user.id, email: session.user.email } : null;
      setUser(u);
      if (u) fetchAccountMenu();
      else setAccountMenu(null);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authChecked || resumeHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('resume');
    if (!token) return;
    resumeHandled.current = true;
    // Phase 3 (item 12): the comparison survives the sign-in round-trip —
    // restore the tray saved by startPending, even when the resume itself
    // fails or the visitor is still signed out.
    restorePendingTray();
    if (!user) {
      setBanner('Sign in to pick up where you left off — your action is saved for 24 hours.');
      return;
    }
    (async () => {
      const headers = await authHeaders();
      const res = await fetch('/api/my-findle/pending/consume', {
        method: 'POST',
        headers,
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setBanner(`Could not resume your saved action (${data?.error ?? 'unknown reason'}). It may have expired — please try the action again.`);
        return;
      }
      await logEvent('pending_consumed', { kind: data.action, complete: true });
      await applyPending(data.action, data.payload);
      // Phase 3 (item 12): drop ONLY the resume token from the address —
      // the search query stays, so a refresh keeps the same search.
      const q = new URLSearchParams(window.location.search);
      q.delete('resume');
      const rest = q.toString();
      window.history.replaceState({}, '', rest ? `/?${rest}` : '/');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authChecked, user]);

  useEffect(() => {
    if (user) loadMyData();
  }, [user, loadMyData]);

  useEffect(() => {
    logEvent('myfindle_view', { tab: 'buy', complete: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Search state in the URL (Phase 2, Nov 27, 2026) -----------------
  // On mount, a search address (/?city=brampton&type=town&beds=3&
  // max=900000&occ=2028-01-01) restores the filters, the results, and
  // — when returning from a live project page — the list scroll
  // position (saved to sessionStorage when the project link is
  // tapped). Back/Forward re-reads the address the same way.
  const searchHydrated = useRef(false);
  useEffect(() => {
    if (searchHydrated.current) return;
    searchHydrated.current = true;
    const applyUrl = (scroll: boolean) => {
      try {
        const fromUrl = filtersFromSearchQuery(new URLSearchParams(window.location.search));
        if (!fromUrl) return;
        setActiveFilters(fromUrl);
        setSearchActive(true);
        setQuery(filtersToQueryText(fromUrl));
        setTab('buy');
        setView('buy');
        if (scroll) {
          const saved = Number(sessionStorage.getItem('myfindle_list_scroll') || '0');
          if (saved > 0) {
            const apply = () => window.scrollTo({ top: saved, behavior: 'instant' as ScrollBehavior });
            requestAnimationFrame(apply);
            setTimeout(apply, 120);
            setTimeout(apply, 400);
          }
        }
      } catch {
        // A malformed address never breaks the homepage.
      }
    };
    applyUrl(true);
    const onPop = () => {
      try {
        const fromUrl = filtersFromSearchQuery(new URLSearchParams(window.location.search));
        if (fromUrl) {
          setActiveFilters(fromUrl);
          setSearchActive(true);
          setQuery(filtersToQueryText(fromUrl));
          setTab('buy');
          setView('buy');
        } else {
          setActiveFilters(emptySearchFilters());
          setSearchActive(false);
          setQuery('');
          setView('home');
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }
      } catch {
        // Ignore.
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Phase 3 defect fix: a project page's "Verified floor plans"
  // section links here with ?addCompare=<projectId>&unit=<unitId>.
  // Add that floor plan to the tray — this is the only control that
  // adds an actual floor plan (directory controls add projects).
  // Ids that don't resolve are dropped silently; the homepage never
  // breaks. The params are stripped from the address so a refresh
  // doesn't re-add.
  const compareAddHandled = useRef(false);
  useEffect(() => {
    if (compareAddHandled.current) return;
    compareAddHandled.current = true;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(window.location.search);
    } catch {
      return;
    }
    const projectId = params.get('addCompare');
    const unitId = params.get('unit');
    if (!projectId || !unitId) return;
    const choice = resolveCompareAdd(projects, unitsByProject, projectId, unitId);
    params.delete('addCompare');
    params.delete('unit');
    const rest = params.toString();
    window.history.replaceState({}, '', rest ? `/?${rest}` : '/');
    if (choice) addToTray(choice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Pending-action plumbing -------------------------------------------
  // Phase 3 (item 12): the comparison tray survives the sign-in
  // round-trip. startPending snapshots it to sessionStorage; this rebuilds
  // the same HomeChoices (project + unit + deposit plan) from the loaded
  // catalogue when the visitor returns. A stored entry that no longer
  // resolves is skipped, never invented.
  function restorePendingTray() {
    let stored: { projectId: string; unitId: string | null; key: string }[] = [];
    try {
      stored = JSON.parse(sessionStorage.getItem('myfindle_pending_tray') || '[]');
      sessionStorage.removeItem('myfindle_pending_tray');
    } catch {
      return;
    }
    if (!Array.isArray(stored) || stored.length === 0) return;
    const rebuilt: HomeChoice[] = [];
    for (const s of stored.slice(0, 2)) {
      if (!s || typeof s.projectId !== 'string') continue;
      const p = projects.find((x) => x.id === s.projectId);
      if (!p) continue;
      const units = unitsByProject[p.id] ?? [];
      const unit = s.unitId ? units.find((u) => u.id === s.unitId) ?? null : null;
      let plan: MyFindleDepositPlan | null = null;
      const planPrefix = `${s.projectId}:plan:`;
      if (!unit && typeof s.key === 'string' && s.key.startsWith(planPrefix)) {
        const planLabel = s.key.slice(planPrefix.length);
        plan = (p.depositPlans ?? []).find((d) => d.label === planLabel) ?? null;
      }
      rebuilt.push(buildHomeChoice(p, plan, unit, units));
    }
    if (rebuilt.length > 0) setTray(rebuilt);
  }

  async function startPending(action: string, payload: Record<string, unknown>): Promise<boolean> {
    // Phase 3 (item 12): the destination is the CURRENT search address,
    // so sign-in returns to the same search (filters live in the URL —
    // Phase 2). The tray snapshot goes to sessionStorage for the restore
    // above. Exactly-once completion stays server-side (single-use
    // consume RPC) — this only decides where the visitor lands.
    const dest = searchActive ? `/?${searchQueryFromFilters(activeFilters)}` : '/';
    try {
      sessionStorage.setItem('myfindle_pending_tray', JSON.stringify(tray.map((c) => ({ projectId: c.projectId, unitId: c.unitId, key: c.key }))));
    } catch {
      // Storage unavailable — the search still returns via the URL.
    }
    const res = await fetch('/api/my-findle/pending', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, destination: dest, payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token) {
      setNotice('Could not save your place. Please sign in first, then try again.');
      return false;
    }
    await logEvent('pending_created', { kind: action, complete: false });
    window.location.href = `/sign-in?next=${encodeURIComponent(`${dest}${dest.includes('?') ? '&' : '?'}resume=${data.token}`)}`;
    return true;
  }

  async function applyPending(action: string, payload: any) {
    const headers = await authHeaders();
    try {
      if (action === 'request_viewing') {
        const res = await fetch('/api/my-findle/viewings', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            rentalId: payload.rentalId,
            rentalTitle: payload.rentalTitle,
            slotLabel: payload.slotLabel,
            slotDate: payload.slotDate ?? null,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.viewing) {
          rememberListerToken(data.viewing.id, data.listerToken);
          setBanner(`Welcome back — your viewing request for ${payload.rentalTitle} (${payload.slotLabel}) is saved and awaiting confirmation.`);
          await loadMyData();
          setView('my');
          return;
        }
        setBanner('Welcome back — but the viewing request could not be saved. Please request it again.');
      } else if (action === 'apply_rental') {
        const res = await fetch('/api/my-findle/applications', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            rentalId: payload.rentalId,
            rentalTitle: payload.rentalTitle,
            serviceConsent: true,
            marketingConsent: !!payload.marketingConsent,
            applicant: payload.applicant ?? {},
          }),
        });
        if (res.ok) {
          setBanner(`Welcome back — your rental application for ${payload.rentalTitle} is submitted.`);
          await loadMyData();
          setView('my');
          return;
        }
        setBanner('Welcome back — but the application could not be saved. Please apply again.');
      } else if (action === 'ask_rental_question') {
        const res = await fetch('/api/my-findle/rental-questions', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            rentalId: payload.rentalId,
            rentalTitle: payload.rentalTitle,
            question: payload.question,
            contactName: payload.contactName,
            contactEmail: payload.contactEmail,
            serviceConsent: true,
          }),
        });
        if (res.ok) {
          setBanner(`Welcome back — your question about ${payload.rentalTitle} is saved on your account.`);
          await loadMyData();
          setView('my');
          return;
        }
        setBanner('Welcome back — but the question could not be saved. Please ask it again.');
      } else if (action === 'save_home') {
        const res = await fetch('/api/save-home', {
          method: 'POST',
          headers,
          body: JSON.stringify({ listingId: payload.listingId, title: payload.title, source: 'my-findle' }),
        });
        if (res.ok) {
          setBanner(`Welcome back — ${payload.title ?? 'the project'} is saved to your account.`);
          await loadMyData();
          // Phase 3 (item 12): stay on the search — the save completes
          // here, exactly once (server-side single-use consume); the
          // visitor is NOT bounced to /my.
          return;
        }
        setBanner('Welcome back — but the save could not be completed. Please save again.');
      } else if (action === 'save_rental' || action === 'save_finance_scenario' || action === 'save_rent_vs_buy') {
        const res = await fetch('/api/my-findle/saved-items', {
          method: 'POST',
          headers,
          body: JSON.stringify({ kind: payload.kind, refId: payload.refId, title: payload.title, payload: payload.savedPayload ?? {} }),
        });
        if (res.ok) {
          setBanner(`Welcome back — ${payload.title ?? 'your item'} is saved to your account.`);
          await loadMyData();
          setView('my');
          return;
        }
        setBanner('Welcome back — but the save could not be completed. Please save again.');
      } else if (action === 'start_lease') {
        const res = await fetch('/api/my-findle/leases', {
          method: 'POST',
          headers,
          body: JSON.stringify({ rentalId: payload.rentalId, rentalTitle: payload.rentalTitle, monthlyRentCents: payload.monthlyRentCents }),
        });
        if (res.ok) {
          setBanner(`Welcome back — the simulated lease for ${payload.rentalTitle} is started.`);
          await loadMyData();
          setView('lease');
          return;
        }
        setBanner('Welcome back — but the lease could not be started. Please try again.');
      }
    } catch {
      setBanner('Welcome back — something went wrong resuming your action. Please try it again.');
    }
  }

  function rememberListerToken(viewingId: string, token: string | undefined) {
    if (!token) return;
    setListerTokens((prev) => {
      const next = { ...prev, [viewingId]: token };
      try {
        sessionStorage.setItem('myfindle_lister_tokens', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  // --- Buy search ----------------------------------------------------------
  // Buy search (Phase 2, Nov 27, 2026) — the SAME matching policy as
  // /api/ask: the shared deterministic parser turns the question into
  // SearchFilters, and partitionCandidates splits the loaded catalogue
  // into confirmed / possible / excluded under evaluateCandidate. The
  // old ad-hoc substring matcher is gone: it ignored bedrooms entirely
  // and dropped a city/type filter whenever it would empty the page.
  // Verified units supply the joint beds+price evidence (a 3-bed unit
  // at a verified price confirms the pair together); without one the
  // combination stays a possible match with the "exact unit" reason.
  const buyResults: BuySearchResult = useMemo(() => {
    const criteria = criteriaFromSearchFilters(activeFilters);
    const active = searchActive && hasActiveCriteria(criteria);
    if (!active) {
      return {
        active: false,
        confirmed: projects.slice(0, 12).map((project) => ({ project, evaluation: null, qualifyingUnit: null })),
        possible: [],
        excludedCount: 0,
        notices: [],
      };
    }
    const matched = projects.map((project) => {
      const units = unitsByProject[project.id] ?? [];
      const row: MatchableRow & { project: MyFindleProject; qualifyingUnit: { label: string; beds: number; priceCents: number } | null } = {
        ...toMatchableRow(project, units),
        project,
        qualifyingUnit: null,
      };
      const unit = bestUnitEvidence(units, criteria);
      if (unit) {
        row.unitBeds = unit.unitBeds;
        row.unitPrice = unit.unitPrice;
        // Plan-level proof (customer journey, Nov 28, 2026): the card
        // names the one verified floor plan that satisfies bedrooms
        // AND price together, with its verified price — the project's
        // starting price alone never qualifies a home.
        row.qualifyingUnit = { label: unit.unitLabel, beds: unit.unitBeds, priceCents: Math.round(unit.unitPrice * 100) };
      }
      return row;
    });
    const part = partitionCandidates(matched, criteria);
    const toItem = (e: { row: MatchableRow & { project: MyFindleProject; qualifyingUnit: { label: string; beds: number; priceCents: number } | null }; evaluation: CandidateEvaluation }) => ({
      project: e.row.project,
      evaluation: e.evaluation,
      qualifyingUnit: e.row.qualifyingUnit,
    });
    const confirmed = part.confirmed.map(toItem);
    const possible = part.possible.map(toItem);
    const excludedCount = part.excluded.length;
    // Visible rows + notices (defect fix, Nov 27, 2026): the notice
    // counts are computed from the rows actually shown — see
    // visibleSearchResults in lib/project-matching.ts. It also sorts
    // occupancy-confirming possible matches first, so a TBA-price
    // confirmer (Rolling Woods) is never cut off by the 24-card cap
    // while the notice still names it.
    const toDisplayable = (s: { project: MyFindleProject; evaluation: CandidateEvaluation; qualifyingUnit: { label: string; beds: number; priceCents: number } | null }) => ({
      ...s,
      title: s.project.title,
      occupancyLines: s.project.occupancyLines,
      priceCents: s.project.priceCents,
    });
    const visible = visibleSearchResults(confirmed.map(toDisplayable), possible.map(toDisplayable), criteria);
    return {
      active: true,
      confirmed: visible.confirmed.map(({ project, evaluation, qualifyingUnit }) => ({ project, evaluation, qualifyingUnit })),
      possible: visible.possible.map(({ project, evaluation, qualifyingUnit }) => ({ project, evaluation, qualifyingUnit })),
      excludedCount,
      notices: visible.notices,
    };
  }, [activeFilters, searchActive, projects, unitsByProject]);

  // Rent search over the SAMPLE fixtures — the matcher lives in
  // lib/sample-rentals.ts (matchSampleRentals) so the prompt's example
  // questions are tested against the real matcher. Beds are a minimum,
  // city + "under $X" are exact.
  const rentResults = useMemo(() => {
    return matchSampleRentals(query, SAMPLE_RENTALS, { city: rentCity, maxRent: rentMax, minBeds: rentBeds, moveDate: rentMoveDate || undefined, mustHaves: rentMustHaves });
  }, [query, rentCity, rentMax, rentBeds, rentMoveDate, rentMustHaves]);

  // The brief's Ottawa example ("two-bedroom rental in Ottawa for
  // February"): samples cover Brampton + Mississauga only, so an
  // unsupported city named in the query honestly matches nothing —
  // the Rent list says so instead of substituting another city.
  const rentNoMatchCity = useMemo(() => (tab === 'rent' ? detectUnsupportedCity(query) : null), [query, tab]);

  // --- Homepage pillar preview (redesign, 2026-11-28) -----------------
  // The numbers + cards below the search bar always reflect the SAME
  // filters as the results views: the buy preview shows the top 3 of
  // the current buy results (confirmed first, then possible; the full
  // catalogue's first 12 when no search is active), the map pins come
  // from the whole matching set (not just the 3 cards), and the rent
  // preview shows the top 3 of the current sample-rental matches.
  // No count-up animation: the figures render as the real values
  // directly (nothing to animate, nothing faked, reduced-motion safe).
  const pricedCount = useMemo(() => projects.filter((p) => p.priceCents !== null).length, [projects]);
  const previewBuyItems = useMemo(
    () => [...buyResults.confirmed, ...buyResults.possible].slice(0, 3),
    [buyResults],
  );
  const previewBuyProjects = useMemo(() => previewBuyItems.map((i) => i.project), [previewBuyItems]);
  const previewBuyPriced = useMemo(
    () => [...buyResults.confirmed, ...buyResults.possible].filter((i) => i.project.priceCents !== null).length,
    [buyResults],
  );
  const previewRentals = useMemo(() => rentResults.slice(0, 3), [rentResults]);

  // Scroll position of the results list, restored when the visitor
  // comes back from a project / rental detail.
  const listScrollY = useRef(0);
  function restoreListScroll() {
    const y = listScrollY.current;
    // Instant: the site CSS sets smooth scrolling, which leaves an
    // animated restore stranded mid-way (~130px instead of the target).
    const apply = () => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    requestAnimationFrame(apply);
    setTimeout(apply, 60);
    setTimeout(apply, 300);
  }

  // Whether the visitor explicitly picked a service. Choosing a service
  // is optional: with no explicit pick, a clear question routes itself.
  const [tabExplicit, setTabExplicit] = useState(false);
  // The ONE clarifying question (customer journey, Nov 28, 2026):
  // asked only when a buy search mentions transit/GO without a city.
  // Set in runSearch at a search start; cleared when answered,
  // skipped, or a new search runs without the trigger. Follow-up
  // turns never re-ask — one question per search, then it is done.
  const [clarify, setClarify] = useState<ClarifyingQuestion | null>(null);
  const [clarifyInput, setClarifyInput] = useState('');
  const [clarifyNote, setClarifyNote] = useState<string | null>(null);
  const [savePrompt, setSavePrompt] = useState<{ title: string; action: () => void } | null>(null);

  function focusSearch() {
    const el = (document.getElementById('myfindle-search') ?? document.getElementById('myfindle-search-compact')) as HTMLInputElement | null;
    el?.focus();
  }

  function selectTab(t: Tab) {
    setTab(t);
    setTabExplicit(true);
    focusSearch();
    // Dropdown-dismiss on pillar switch (QA, 2026-11-28): focusing the
    // field re-opens "Popular questions" via onFocus, and the open
    // dropdown then covers the example line / primary action below.
    // Runs after focusSearch(): focus fires onFocus synchronously, so
    // this close is queued last and wins; also covers the case where
    // the field already had focus and the dropdown was open.
    setSuggOpen(false);
    setSuggActive(-1);
  }

  // Intent routing lives in lib/project-matching.ts
  // (detectSearchIntent) so the three brief examples are unit-tested
  // in one place; this wrapper keeps the Tab return type.
  function detectIntent(q: string): Tab {
    return detectSearchIntent(q);
  }

  /** Write the active buy filters into the page address (push for a
   *  new search turn so Back steps through searches; replace for chip
   *  edits, which refine the same search). */
  function syncSearchUrl(f: SearchFilters, push: boolean) {
    try {
      const qs = searchQueryFromFilters(f);
      const url = qs ? `/?${qs}` : '/';
      if (push) window.history.pushState({}, '', url);
      else window.history.replaceState({}, '', url);
    } catch {
      // URL sync must never break a search.
    }
  }

  function stopVoice() {
    voiceHandleRef.current?.stop();
    voiceHandleRef.current = null;
    setVoiceListening(false);
  }

  // Mic toggle: tap to listen, tap again to stop. The final transcript
  // goes through runSearch exactly like typed text + the arrow, so
  // parsing, filters, URL and view are identical either way.
  // Mic-first (Nov 27, 2026): the tap first asks for the microphone
  // via getUserMedia — the call that makes Chrome show its real
  // permission prompt — and only then starts recognition. Each failure
  // maps to its own plain message; a service failure never reads as
  // a blocked microphone.
  function toggleVoice() {
    if (voiceListening) {
      stopVoice();
      return;
    }
    if (voiceStartingRef.current) return;
    setVoiceNote(null);
    voiceStartingRef.current = true;
    void startVoiceSearchWithMicCheck({
      onInterim: (text) => {
        // Live transcript shows in the field as they speak.
        handleQueryChange(text);
      },
      onFinal: (text) => {
        stopVoice();
        runSearch(text);
      },
      onError: (code) => {
        stopVoice();
        const note = voiceErrorMessage(code);
        if (note) setVoiceNote(note);
      },
      onEnd: () => {
        setVoiceListening(false);
        voiceHandleRef.current = null;
      },
    }).then((handle) => {
      voiceStartingRef.current = false;
      if (handle) {
        voiceHandleRef.current = handle;
        setVoiceListening(true);
      }
    });
  }

  // Savings vs home price in a finance-first question (customer
  // journey, Nov 28, 2026): "I have $80,000 saved" is funds, never
  // a home price. When both are named ("saved $80k towards a $700k
  // home"), both carry; otherwise only the one named carries. The
  // first $ figure is the savings when savings language is present,
  // so the home-price scan runs on the remainder.
  function financeCarry(q: string): { savings: number | null; price: number | null } {
    const savings = parseSavingsDollars(q);
    if (savings !== null) {
      const rest = q.replace(/\$\s*[\d,]+(?:\.\d+)?\s*(k|thousand|m|million)?/i, ' ');
      return { savings, price: parseMentionedPriceDollars(rest) };
    }
    return { savings: null, price: parseMentionedPriceDollars(q) };
  }

  // Answer the one clarifying question with a city name: the city
  // filter is set, the URL follows, and the question is done — the
  // rest of the search is untouched. An unrecognised answer keeps
  // the question open with a hint instead of guessing a city.
  function answerClarify(text: string) {
    const parsed = parseFiltersDeterministic(text, emptySearchFilters());
    if (!parsed.city) {
      setClarifyNote('I couldn\u2019t find that city — try a city name like Brampton, or search all of Ontario below.');
      return;
    }
    const next: SearchFilters = { ...activeFilters, city: parsed.city, mustHaves: [...activeFilters.mustHaves] };
    setActiveFilters(next);
    setSearchActive(true);
    syncSearchUrl(next, false);
    setClarify(null);
    setClarifyInput('');
    setClarifyNote(null);
    setView('buy');
  }

  function skipClarify() {
    setClarify(null);
    setClarifyInput('');
    setClarifyNote(null);
  }

  function runSearch(qOverride?: string, tabOverride?: Tab, opts?: { fresh?: boolean }) {
    // Any search start ends listening — the mic never keeps running
    // behind a results view.
    stopVoice();
    const q = qOverride !== undefined ? qOverride : query;
    const t = tabOverride ?? (tabExplicit ? tab : detectIntent(q));
    setSuggOpen(false);
    setSuggActive(-1);
    if (qOverride !== undefined) setQuery(qOverride);
    if (t !== tab) setTab(t);
    if (t === 'buy') {
      // Phase 2: a typed turn NARROWS the current search — the prior
      // filters persist and only what this message states changes
      // (applySearchTurn). A suggestion, an example, "new search", or
      // an empty query (Clear) starts fresh instead.
      let next: SearchFilters;
      let push = false;
      if (!q.trim()) {
        next = emptySearchFilters();
      } else if (opts?.fresh) {
        next = parseFiltersDeterministic(q, emptySearchFilters());
        push = true;
      } else {
        const turned = applySearchTurn(q, activeFilters);
        next = turned.filters;
        push = true;
      }
      setActiveFilters(next);
      setSearchActive(hasActiveCriteria(criteriaFromSearchFilters(next)));
      syncSearchUrl(next, push);
      // The ONE clarifying question (customer journey, Nov 28,
      // 2026): only at a search start (a fresh search, or the first
      // turn of a search) and only when the question would change
      // the results — a transit search with no city. Follow-up
      // turns narrowing an active search never re-ask.
      const question = clarifyingQuestionFor(next);
      if (question && (opts?.fresh || !searchActive)) {
        setClarify(question);
        setClarifyInput('');
        setClarifyNote(null);
      } else {
        setClarify(null);
      }
      logEvent('search_submitted', { tab: 'buy', complete: true });
      setView('buy');
    } else if (t === 'rent') {
      logEvent('search_submitted', { tab: 'rent', complete: true });
      setView('rent');
    } else {
      // Finance: savings named in the question ("I have $80,000
      // saved") carry into the cash plan as funds available — never
      // as a home price. A home price ("I'm looking at an $850K
      // home…") carries in as a price-only estimate, visible and
      // editable in the Finance view. Neither mentioned means the
      // visitor resumes whatever plan was open (or the project
      // picker when there is none).
      const carry = financeCarry(q);
      if (carry.savings !== null) setFinanceSavings(carry.savings);
      if (carry.price !== null) setFinanceHome(priceOnlyChoice(carry.price));
      logEvent('search_submitted', { tab: 'finance', complete: true });
      setView('finance');
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  function goTab(t: Tab) {
    setTab(t);
    setTabExplicit(true);
    focusSearch();
    // Dropdown-dismiss on pillar switch (QA, 2026-11-28): same as
    // selectTab — focusing the field re-opens "Popular questions" via
    // onFocus; close it here so it never covers the content below.
    setSuggOpen(false);
    setSuggActive(-1);
    if (t === 'buy') setView('buy');
    else if (t === 'rent') setView('rent');
    else setView('finance');
    window.scrollTo(0, 0);
  }

  // The single example under the field runs a real search for that
  // service (an explicit pick, so it routes to that service) — as a
  // FRESH search, not a follow-up narrowing of whatever came before.
  // The example is the brief's exact example for the active pillar
  // (EXAMPLES[tab]); it never rotates.
  function runExample() {
    runSearch(EXAMPLES[tab], tab, { fresh: true });
  }

  // Remove ONE criterion (chip × or "Remove price limit") — every
  // other criterion stays exactly as it was. Removing the price limit
  // from "3-bedroom townhomes in Brampton under $10,000" leaves
  // Brampton + townhome + 3 bedrooms intact. The typed question is
  // reworded to match so the box never claims a dropped filter.
  function removeFilter(key: BuyFilterKey) {
    const next: SearchFilters = { ...activeFilters, mustHaves: [...activeFilters.mustHaves] };
    if (key === 'city') next.city = null;
    else if (key === 'propertyType') next.propertyType = null;
    else if (key === 'minBeds') next.minBeds = null;
    else if (key === 'maxPrice') next.maxPrice = null;
    else if (key === 'occupancyBefore') next.occupancyBefore = null;
    else if (key === 'tenure') next.tenure = null;
    else if (key === 'minBaths') next.minBaths = null;
    else if (key === 'minParking') next.minParking = null;
    else if (key === 'legalTenure') next.legalTenure = null;
    else if (key === 'priceBasis') next.priceBasis = null;
    else if (key === 'transit') next.transit = false;
    setQuery((prev) => stripCriterionFromQuery(prev, key, activeFilters));
    setActiveFilters(next);
    setSearchActive(hasActiveCriteria(criteriaFromSearchFilters(next)));
    syncSearchUrl(next, false);
    setView('buy');
  }

  // "Remove price limit" — one-tap way to broaden an empty result set.
  function removePriceLimit() {
    removeFilter('maxPrice');
  }

  // Add a project to the compare tray straight from a results card.
  function addProjectToTray(p: MyFindleProject) {
    const plan = p.depositPlans[0] ?? null;
    addToTray(buildHomeChoice(p, plan, null, unitsByProject[p.id] ?? []));
  }

  function goCompare() {
    if (tray.length === 2) setView('compare');
    else setNotice(`Add a second ${compareNoun(tray)} to compare first.`);
  }

  function openProject(p: MyFindleProject) {
    listScrollY.current = window.scrollY;
    setSelectedProject(p);
    setSelectedPlanIdx(0);
    setSelectedUnitId(null);
    setNotice(null);
    logEvent('buy_project_opened', { complete: false });
    setView('buyDetail');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  // Cross-pillar (redesign, 2026-11-28): a price-only Finance plan —
  // the visitor's own entered price, no project attached. FinanceView
  // labels it as such and lets the visitor pick a project instead.
  // Deposits are empty (no published schedule for a bare price) and
  // occupancy is unknown — never invented.
  function openRental(r: SampleRental) {
    listScrollY.current = window.scrollY;
    setSelectedRental(r);
    setSelectedSlotId(null);
    logEvent('rental_opened', { complete: false });
    setView('rentalDetail');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  function compareRental(r: SampleRental) {
    setRvbRental(r);
    setRvbProjectId('');
    logEvent('rent_vs_buy_started', { complete: false });
    setView('rentVsBuy');
  }

  // Finance → Buy: explore projects within the chosen purchase budget.
  // The budget becomes the buy max-price filter (visible as a chip,
  // removable like any other filter) and the search box says so.
  function exploreBudget(priceCents: number) {
    const max = Math.round(priceCents / 100);
    const next = { ...emptySearchFilters(), maxPrice: max };
    setActiveFilters(next);
    setSearchActive(true);
    setQuery(`Homes under ${money(max)}`);
    syncSearchUrl(next, true);
    setTab('buy');
    setTabExplicit(true);
    logEvent('finance_explore_budget', { complete: false });
    setView('buy');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  function currentChoice(): HomeChoice | null {
    if (!selectedProject) return null;
    const units = unitsByProject[selectedProject.id] ?? [];
    const unit = selectedUnitId ? units.find((u) => u.id === selectedUnitId) ?? null : null;
    const plan = selectedProject.depositPlans[selectedPlanIdx] ?? selectedProject.depositPlans[0] ?? null;
    return buildHomeChoice(selectedProject, plan, unit, units);
  }

  function addToTray(choice: HomeChoice) {
    if (tray.some((c) => c.key === choice.key)) {
      setNotice('Already in your comparison.');
      return;
    }
    const next = [...tray, choice].slice(-2);
    setTray(next);
    if (next.length === 2) logEvent('buy_compare_completed', { complete: true });
    setNotice(compareAddedNotice(choice, next));
  }

  async function saveProject(p: MyFindleProject) {
    if (!user) {
      // Phase 3 (item 13): save on the device straight away — the home is
      // kept even if the guest never signs in. The prompt then only asks
      // for sign-in to sync it to every device.
      try {
        addSavedAcrossStores(localStorage, {
          id: `local-${Date.now()}`,
          listing_id: p.id,
          listing_title: p.title,
          source: 'my-findle',
          created_at: new Date().toISOString(),
        });
      } catch {
        // Device storage unavailable — the sign-in save still works.
      }
      // Guests explore freely; sign-in is asked for only here, with the
      // specific prompt — and the save completes after sign-in.
      setSavePrompt({
        title: p.title,
        action: () => { void startPending('save_home', { listingId: p.id, title: p.title }); },
      });
      return;
    }
    const headers = await authHeaders();
    const res = await fetch('/api/save-home', {
      method: 'POST',
      headers,
      body: JSON.stringify({ listingId: p.id, title: p.title, source: 'my-findle' }),
    });
    if (res.ok) {
      setNotice(`Saved ${p.title} to your account.`);
      await loadMyData();
    } else {
      setNotice('Could not save — please try again.');
    }
  }

  // --- Shared bits ---------------------------------------------------------
  function goHome() {
    setView('home');
    setNotice(null);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  // --- Render --------------------------------------------------------------
  // Phase 3 (item 6): the compare button names what the tray actually
  // holds — "floor plans" only when every selection so far identifies an
  // actual unit; otherwise it is a project comparison.
  const compareLabel = tray.length > 0 && tray.every((c) => c.unitId !== null)
    ? 'Compare 2 floor plans'
    : 'Compare 2 projects';
  return (
    <div style={{ background: PAGE_BG, color: INK, minHeight: '100vh', fontFamily: 'var(--font-body), Manrope, system-ui, sans-serif' }}>
      {/* Top bar — quiet luxury (2026-11-28): cream bar, taupe divider,
          official Findle logo top-left (wordmark as artwork —
          /images/findle-logo-light.jpg, same cropped-span treatment as
          SiteNavbar, never re-typeset), Sign in top-right. Signed in:
          Account menu, unchanged. */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: `1px solid ${LINE}`, background: PAGE_BG }}>
        <button onClick={goHome} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'block', flexShrink: 0 }} aria-label="Findle home">
          <span style={{ display: 'block', height: 44, width: 44, borderRadius: 10, overflow: 'hidden' }}>
            <img decoding="async" src="/images/findle-logo-light.jpg" alt="Findle" style={{ height: '100%', width: '100%', objectFit: 'cover', transform: 'scale(1.55)', display: 'block' }} />
          </span>
        </button>
        {user ? (
          <>
            <span style={{ flex: 1 }} />
            <AccountMenu items={accountMenu?.items ?? []} email={accountMenu?.email ?? user.email ?? ''} variant="pill" />
          </>
        ) : (
          <>
            <span style={{ flex: 1 }} />
            <SignInPill />
          </>
        )}
      </header>

      {savePrompt && (
        <>
          <div aria-hidden onClick={() => setSavePrompt(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(16,24,40,0.45)', zIndex: 59 }} />
          <div role="dialog" aria-label="Sign in to save" style={SAVE_SHEET_STYLE}>
            <h2 className="type-project-name" style={{ margin: '0 0 4px' }}>Saved on this phone</h2>
            <p style={{ fontSize: 14, color: MUTED, margin: '0 0 12px' }}>
              Sign in to keep it on every device. {savePrompt.title} — we will bring you straight back here.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                data-testid="save-prompt-signin"
                onClick={() => { const a = savePrompt.action; setSavePrompt(null); a(); }}
                style={{ ...primaryBtn, minHeight: 44 }}
              >
                Sign in
              </button>
              <button data-testid="save-prompt-dismiss" onClick={() => setSavePrompt(null)} style={{ ...ghostBtn, minHeight: 44 }}>Not now</button>
            </div>
          </div>
        </>
      )}

      {banner && (
        <div role="status" style={{ margin: '12px 16px 0', background: SURFACE, border: `1px solid ${FOREST}`, borderRadius: 12, padding: '12px 14px', fontSize: 14 }}>
          {banner} <button onClick={() => setBanner(null)} style={{ background: 'none', border: 'none', color: FOREST_DARK, cursor: 'pointer', float: 'right' }}>Dismiss</button>
        </div>
      )}
      {notice && (
        <div role="status" style={{ margin: '12px 16px 0', background: SAGE_TINT, borderRadius: 12, padding: '10px 14px', fontSize: 14 }}>
          {notice} <button onClick={() => setNotice(null)} style={{ background: 'none', border: 'none', color: FOREST_DARK, cursor: 'pointer', float: 'right' }}>Dismiss</button>
        </div>
      )}

      {view === 'home' && (
        <main style={{ padding: '0 0 40px', maxWidth: 860, margin: '0 auto' }}>
          {/* First screen — quiet luxury (2026-11-28, supersedes the
              typography redesign §1): "Discover Tomorrow Today" is the
              main H1 in the upper third (.type-ask-findl — Cormorant
              Garamond, generous letter-spacing, charcoal; the token
              class carries the size, never an inline size). Pillars
              directly beneath it, then one generous search field
              (~680px desktop, nearly full width on mobile), one still
              example, then the per-pillar preview — no full-viewport
              centring, so on mobile the preview sits close under the
              search and visitors can see what they'll get. The logo
              lives in the header now. */}
          <section style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', maxWidth: 720, margin: '0 auto', padding: '56px 20px 24px' }}>
            <h1 className="type-ask-findl" style={{ margin: '0 auto 24px', textAlign: 'center', maxWidth: 640 }}>Discover Tomorrow Today</h1>

            {/* Three pillars directly beneath the headline, in brief
                order: New Projects · Rentals · Finance. Plain text tabs
                (Manrope, 16px) — the ACTIVE pillar carries the forest-
                green logo-geometry line (.findle-pillar-underline) with
                a gold motif node sitting on it; unselected pillars are
                muted warm gray. Picking one preserves typed text and
                focuses the field. The compact results-header tablist
                keeps its own pill styling (PILLAR_TAB) — only the hero
                pillars change here. */}
            <div role="tablist" aria-label="Search mode" style={{ display: 'flex', gap: 28, justifyContent: 'center', marginBottom: 20 }}>
              {(['buy', 'rent', 'finance'] as Tab[]).map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  data-testid={`tab-${t}`}
                  onClick={() => selectTab(t)}
                  className={tab === t ? 'findle-pillar-underline' : undefined}
                  style={{
                    position: 'relative', padding: '6px 2px', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font-body), Manrope, system-ui, sans-serif', fontSize: 16, fontWeight: tab === t ? 700 : 500, minHeight: 32,
                    color: tab === t ? CHARCOAL : MUTED,
                  }}
                >
                  {t === 'buy' ? 'New Projects' : t === 'rent' ? 'Rentals' : 'Finance'}
                  {/* Gold motif node on the active pillar's underline —
                      the logo geometry's "one fine line + one node". */}
                  {tab === t && (
                    <span aria-hidden style={{ position: 'absolute', left: '50%', bottom: -9, marginLeft: -3, width: 6, height: 6, borderRadius: '50%', background: GOLD }} />
                  )}
                </button>
              ))}
            </div>

            {/* One generous search field — ~680px on desktop (maxWidth),
                nearly full width on mobile (section padding only).
                Forest-green submit arrow + voice search, unchanged.
                Input text uses .type-search-input (Manrope, 20px
                desktop / 17px mobile) — no inline font size. */}
            <form
              onSubmit={(e) => { e.preventDefault(); runSearch(); }}
              style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 4, border: `1px solid ${TAUPE}`, borderRadius: 999, background: SURFACE, padding: 4, boxShadow: '0 1px 4px rgba(31,28,26,0.05), 0 16px 36px -20px rgba(47,79,62,0.30)', width: '100%', maxWidth: 680, margin: '0 auto' }}
            >
              <label htmlFor="myfindle-search" style={{ position: 'absolute', left: -9999 }}>Search Findle</label>
              <input
                id="myfindle-search"
                data-testid="home-search"
                className="type-search-input"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                onKeyDown={handleSuggKeyDown}
                onFocus={() => { if (suggestions.length > 0) setSuggOpen(true); }}
                onBlur={() => {
                  window.setTimeout(() => {
                    setSuggOpen(false);
                    setSuggActive(-1);
                  }, 150);
                }}
                role="combobox"
                aria-autocomplete="list"
                aria-controls="mf-suggestions"
                aria-expanded={suggOpen && suggestions.length > 0}
                aria-activedescendant={suggActive >= 0 ? `mf-sugg-${suggActive}` : undefined}
                placeholder={PROMPTS[tab]}
                style={{ flex: 1, minWidth: 0, padding: '12px 16px', border: 'none', outline: 'none', color: CHARCOAL, background: 'transparent' }}
              />
              {/* Voice search (Sam, Nov 27, 2026): mic inside the pill, next to
                  the submit arrow. Rendered only where the browser supports
                  SpeechRecognition — iOS Safari never sees a dead button.
                  Listening turns it red + pulsing; tap again to stop. */}
              {voiceSupported && (
                <button
                  type="button"
                  data-testid="voice-search-button"
                  onClick={toggleVoice}
                  aria-label={voiceListening ? 'Stop listening' : 'Search by voice'}
                  aria-pressed={voiceListening}
                  title={voiceListening ? 'Stop listening' : 'Search by voice'}
                  style={{
                    background: voiceListening ? '#DC2626' : SURFACE,
                    color: voiceListening ? SURFACE : CHARCOAL,
                    border: `1px solid ${voiceListening ? '#DC2626' : LINE}`,
                    borderRadius: '50%', width: 52, height: 52, minWidth: 52,
                    cursor: 'pointer', flexShrink: 0, display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    animation: voiceListening ? 'mf-mic-pulse 1.2s ease-in-out infinite' : undefined,
                  }}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor" />
                    <path d="M5 11a7 7 0 0 0 14 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    <line x1="12" y1="18" x2="12" y2="21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
              )}
              <button type="submit" aria-label="Search" style={{ background: FOREST, color: SURFACE, border: 'none', borderRadius: '50%', width: 52, height: 52, minWidth: 52, fontSize: 24, fontWeight: 800, cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                →
              </button>
              <SuggestionDropdown sugg={suggProps} />
            </form>

            {/* Voice state line: listening hint or the one-line denial note. */}
            {(voiceListening || voiceNote) && (
              <p role="status" aria-live="polite" style={{ margin: '10px 0 0', textAlign: 'center', fontSize: 14, color: voiceNote ? '#B91C1C' : MUTED }}>
                {voiceNote ?? 'Listening… tap the mic to stop.'}
              </p>
            )}

            {/* ONE example per pillar (the brief's exact example for
                the selected tab); tapping it runs that real search.
                Still — no rotation, no fade — it changes only when
                the pillar switches. */}
            <button
              data-testid="home-example"
              onClick={runExample}
              style={{ background: 'none', border: 'none', cursor: 'pointer', marginTop: 16, fontSize: 15, color: FAINT, textAlign: 'center', padding: '8px 4px' }}
            >
              Try: “{EXAMPLES[tab]}”
            </button>

            {/* One primary action per pillar, directly under the
                example. Headline, tabs and search above stay steady. */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: 6 }}>
              <button
                data-testid="home-primary-action"
                onClick={() => {
                  if (tab === 'buy') { setView('buy'); window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }
                  else if (tab === 'rent') { setView('rent'); window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }
                  else {
                    // Savings named in the question carry as funds;
                    // a home price carries as a price-only estimate;
                    // with neither, the editable $850,000 default
                    // stands (see PriceOnlyEstimate).
                    const carry = financeCarry(query);
                    if (carry.savings !== null) setFinanceSavings(carry.savings);
                    setFinanceHome(priceOnlyChoice(carry.price ?? 850000));
                    setView('finance');
                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                  }
                }}
                style={{ ...primaryBtn, minHeight: 48, padding: '12px 24px', fontSize: 16 }}
              >
                {tab === 'buy' ? 'Explore Projects' : tab === 'rent' ? 'Explore sample rentals' : 'Estimate my cash needs'}
              </button>
              {tab === 'rent' && (
                <p style={{ margin: 0, fontSize: 13, color: FAINT, textAlign: 'center' }}>Sample rentals while inventory is in preview — no live listings yet.</p>
              )}
            </div>

            {/* Per-pillar preview below the search — live numbers tied
                to the same filters as the results, then the right
                visual for the pillar: project list (New Projects),
                clearly labelled sample listing (Rentals), deposit
                timeline via the cash estimate (Finance). Each keeps its
                one useful action. Gap tightened (28 → 20) so on mobile
                the preview sits close under the search. */}
            <div data-testid="pillar-preview" style={{ marginTop: 20, textAlign: 'left' }}>
              {tab === 'buy' && (
                <>
                  <p data-testid="pillar-numbers" style={{ margin: '0 0 12px', fontSize: 15, color: MUTED }}>
                    {buyResults.active
                      ? (<><strong style={{ color: INK }}>{buyResults.confirmed.length} exact match{buyResults.confirmed.length === 1 ? '' : 'es'}</strong> · {buyResults.possible.length} possible · {previewBuyPriced} with published prices</>)
                      : (<><strong style={{ color: INK }}>{liveCount !== null ? `${liveCount}+ live projects` : 'Live projects'}</strong> · {pricedCount} with published prices</>)}
                  </p>
                  {previewBuyItems.length > 0 ? (
                    <div className="mf-results-grid">
                      {previewBuyItems.map((item) => (
                        <BuyCard key={item.project.id} item={item} possible={buyResults.active && !buyResults.confirmed.some((c) => c.project.id === item.project.id)} criteria={criteriaFromSearchFilters(activeFilters)} onOpen={openProject} onSave={saveProject} onCompare={addProjectToTray} hasFloorPlans={(unitsByProject[item.project.id]?.length ?? 0) > 0} />
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 14, color: MUTED }}>No projects match that search yet — try the example above or broaden the filters.</p>
                  )}
                  <p style={{ margin: '12px 0 0', textAlign: 'center' }}>
                    <button onClick={() => { setView('buy'); window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: FOREST_DARK, fontWeight: 700, fontSize: 15, textDecoration: 'underline' }}>
                      See all {buyResults.active ? buyResults.confirmed.length + buyResults.possible.length : (liveCount !== null ? `${liveCount}+` : '')} projects →
                    </button>
                  </p>
                </>
              )}

              {tab === 'rent' && (
                <>
                  <p data-testid="pillar-numbers" style={{ margin: '0 0 4px', fontSize: 15, color: MUTED }}>
                    <strong style={{ color: INK }}>{rentResults.length} sample rental{rentResults.length === 1 ? '' : 's'}</strong> in Brampton and Mississauga
                  </p>
                  <p style={{ margin: '0 0 12px', fontSize: 13, color: FAINT }}>
                    Sample listings — inventory is in preview. No real viewing is booked from a sample card; viewing times are samples too.
                  </p>
                  {previewRentals.length > 0 ? (
                    <div className="mf-results-grid">
                      {previewRentals.map((r) => (
                        <RentalCard
                          key={r.id}
                          rental={r}
                          testId="home-rental-card"
                          primaryLabel="View rental"
                          onPrimary={() => openRental(r)}
                          secondaryLabel="Compare renting and buying"
                          onSecondary={() => compareRental(r)}
                        />
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 14, color: MUTED }}>No SAMPLE rentals match those filters.</p>
                  )}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12, alignItems: 'center' }}>
                    <button onClick={() => { setTab('rent'); setTabExplicit(true); setView('rent'); }} style={{ ...primaryBtn, minHeight: 44 }}>See all sample rentals</button>
                    <ListRentalButton
                      user={user}
                      onGuest={(payload) => startPending('save_rental', payload)}
                      onSaved={async (payload) => {
                        const headers = await authHeaders();
                        await fetch('/api/my-findle/saved-items', { method: 'POST', headers, body: JSON.stringify(payload) });
                        setNotice('Listing draft saved to your account for review. Drafts are reviewed before publishing.');
                        await loadMyData();
                      }}
                    />
                  </div>
                  <p style={{ fontSize: 13, color: FAINT, margin: '10px 0 0' }}>Owner rental fees live in the owner flow only — listing is free; renters pay no platform fee.</p>
                </>
              )}

              {tab === 'finance' && (
                <PriceOnlyEstimate
                  defaultPriceDollars={850000}
                  onOpenFullPlan={(cents) => { setFinanceHome(priceOnlyChoice(cents / 100)); setTab('finance'); setTabExplicit(true); setView('finance'); window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }}
                  onExploreBudget={exploreBudget}
                />
              )}
            </div>
          </section>

          {/* Typography redesign §1 (2026-11-28): the three explanatory
              journey cards + the "Browse rentals" row below the search
              are REMOVED — the per-pillar preview above is the only
              thing below the search now. Their destinations still exist
              (the preview's own actions + the footer links). */}
          <p style={{ fontSize: 12, color: FAINT, marginTop: 24 }}>
            Rentals and all figures marked SAMPLE are sample listings, not live inventory. The $499 rental flow is simulated — no charge. Planning estimates only — never an offer, never financial advice. Century 21 Property Zone Realty Inc., Brokerage.
          </p>
        </main>
      )}

      {view === 'buy' && (
        <BuyList
          results={buyResults}
          filters={activeFilters}
          liveCount={liveCount}
          onOpen={openProject}
          onSave={saveProject}
          onCompare={addProjectToTray}
          onBack={goHome}
          searchHeader={<CompactSearchHeader tab={tab} query={query} onTab={goTab} onQuery={handleQueryChange} onSubmit={() => runSearch()} sugg={suggProps} />}
          trayCount={tray.length}
          onCompareView={goCompare}
          onRemovePriceLimit={removePriceLimit}
          onRemoveFilter={removeFilter}
          onClearSearch={() => runSearch('', 'buy')}
          unitsByProject={unitsByProject}
          compareLabel={compareLabel}
          clarify={clarify}
          clarifyInput={clarifyInput}
          onClarifyInput={setClarifyInput}
          onAnswerClarify={answerClarify}
          onSkipClarify={skipClarify}
          clarifyNote={clarifyNote}
        />
      )}

      {view === 'buyDetail' && selectedProject && (
        <BuyDetail
          project={selectedProject}
          units={unitsByProject[selectedProject.id] ?? []}
          planIdx={selectedPlanIdx}
          setPlanIdx={setSelectedPlanIdx}
          unitId={selectedUnitId}
          setUnitId={setSelectedUnitId}
          choice={currentChoice()}
          trayCount={tray.length}
          onAddToTray={() => { const c = currentChoice(); if (c) addToTray(c); }}
          onCompare={() => { if (tray.length === 2) setView('compare'); else setNotice(`Add a second ${compareNoun(tray)} to compare first.`); }}
          onFinance={() => { const c = currentChoice(); if (c) { setFinanceHome(c); logEvent('buy_finance_started', { complete: false }); setTab('finance'); setTabExplicit(true); setView('finance'); } }}
          onSave={() => saveProject(selectedProject)}
          onBack={() => { setView('buy'); restoreListScroll(); }}
          compareLabel={compareLabel}
        />
      )}

      {view === 'compare' && (
        <CompareView
          tray={tray}
          onClear={() => setTray([])}
          onFinance={(c) => { setFinanceHome(c); logEvent('buy_finance_started', { complete: false }); setTab('finance'); setTabExplicit(true); setView('finance'); }}
          onBack={() => setView('buyDetail')}
        />
      )}

      {view === 'finance' && (
        <FinanceView
          home={financeHome}
          initialFundsDollars={financeSavings}
          projects={projects}
          searchHeader={<CompactSearchHeader tab={tab} query={query} onTab={goTab} onQuery={handleQueryChange} onSubmit={() => runSearch()} sugg={suggProps} />}
          onSaveScenario={async (payload) => {
            if (!user) {
              await startPending('save_finance_scenario', payload);
              return;
            }
            const headers = await authHeaders();
            const res = await fetch('/api/my-findle/saved-items', { method: 'POST', headers, body: JSON.stringify(payload) });
            if (res.ok) { setNotice('Finance scenario saved to your account.'); await loadMyData(); }
            else setNotice('Could not save the scenario — please try again.');
          }}
          onBack={() => setView(financeHome ? 'buyDetail' : 'home')}
          onAsk={(text) => { window.location.href = `/ask?q=${encodeURIComponent(text)}`; }}
          onExploreBudget={exploreBudget}
        />
      )}

      {view === 'rent' && (
        <RentList
          results={rentResults}
          query={query}
          noMatchCity={rentNoMatchCity}
          searchHeader={<CompactSearchHeader tab={tab} query={query} onTab={goTab} onQuery={handleQueryChange} onSubmit={() => runSearch()} sugg={suggProps} />}
          rentCity={rentCity}
          setRentCity={setRentCity}
          rentMax={rentMax}
          setRentMax={setRentMax}
          rentBeds={rentBeds}
          setRentBeds={setRentBeds}
          rentMoveDate={rentMoveDate}
          setRentMoveDate={setRentMoveDate}
          rentMustHaves={rentMustHaves}
          setRentMustHaves={setRentMustHaves}
          compareIds={rentCompareIds}
          onToggleCompare={(id) => setRentCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 3 ? prev : [...prev, id]))}
          onOpen={openRental}
          onBuyInstead={(r) => compareRental(r)}
          onBack={goHome}
        />
      )}

      {view === 'rentalDetail' && selectedRental && (
        <RentalDetail
          rental={selectedRental}
          slotId={selectedSlotId}
          setSlotId={setSelectedSlotId}
          user={user}
          onRequestViewing={async () => {
            const slot = selectedRental.viewingSlots.find((s) => s.id === selectedSlotId);
            if (!slot) { setNotice('Pick a viewing time first.'); return; }
            if (!user) {
              await startPending('request_viewing', { rentalId: selectedRental.id, rentalTitle: `${selectedRental.address}, ${selectedRental.city}`, slotLabel: slot.label, slotDate: slot.date });
              return;
            }
            const headers = await authHeaders();
            const res = await fetch('/api/my-findle/viewings', {
              method: 'POST', headers,
              body: JSON.stringify({ rentalId: selectedRental.id, rentalTitle: `${selectedRental.address}, ${selectedRental.city}`, slotLabel: slot.label, slotDate: slot.date }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.viewing) {
              rememberListerToken(data.viewing.id, data.listerToken);
              await logEvent('viewing_requested', { complete: true });
              setNotice(`Viewing requested — ${slot.label}. See it in My Findle as “Awaiting confirmation”.`);
              await loadMyData();
              setView('my');
            } else setNotice('Could not save the viewing request — please try again.');
          }}
          onSaveRental={async () => {
            const payload = { kind: 'rental', refId: selectedRental.id, title: `${selectedRental.address}, ${selectedRental.city}`, savedPayload: { monthlyRent: selectedRental.monthlyRent, city: selectedRental.city } };
            if (!user) {
              setSavePrompt({
                title: `${selectedRental.address}, ${selectedRental.city}`,
                action: () => { void startPending('save_rental', payload); },
              });
              return;
            }
            const headers = await authHeaders();
            const res = await fetch('/api/my-findle/saved-items', { method: 'POST', headers, body: JSON.stringify(payload) });
            if (res.ok) { setNotice('Rental saved to your account.'); await logEvent('rental_saved', { complete: true }); await loadMyData(); }
            else setNotice('Could not save — please try again.');
          }}
          onApply={() => {
            setView('rentalDetail');
            setNotice('Use the application form below the viewing times.');
          }}
          onRentVsBuy={() => compareRental(selectedRental)}
          onBack={() => { setView('rent'); restoreListScroll(); }}
        />
      )}

      {view === 'rentVsBuy' && rvbRental && (
        <RentVsBuyView
          rental={rvbRental}
          projects={projects}
          projectId={rvbProjectId}
          setProjectId={setRvbProjectId}
          onSave={async (payload) => {
            if (!user) { await startPending('save_rent_vs_buy', payload); return; }
            const headers = await authHeaders();
            const res = await fetch('/api/my-findle/saved-items', { method: 'POST', headers, body: JSON.stringify(payload) });
            if (res.ok) { setNotice('Rent-vs-buy scenario saved to your account.'); await logEvent('rent_vs_buy_completed', { complete: true }); await loadMyData(); }
            else setNotice('Could not save — please try again.');
          }}
          onBack={() => setView('rentalDetail')}
        />
      )}

      {view === 'my' && (
        <MyFindleHome
          user={user}
          loaded={myLoaded}
          savedHomes={savedHomes}
          savedItems={savedItems}
          viewings={viewings}
          applications={applications}
          rentalQuestions={rentalQuestions}
          leases={leases}
          invoices={invoices}
          listerTokens={listerTokens}
          onConfirmViewing={async (v) => {
            const token = listerTokens[v.id];
            if (!token) { setNotice('Lister token not found for this viewing (it lives in this browser session).'); return; }
            const res = await fetch('/api/my-findle/viewings/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: v.id, token }) });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.ok) {
              await logEvent('viewing_confirmed', { complete: true });
              setNotice(data.already ? 'This viewing was already confirmed.' : 'Viewing confirmed (simulated lister).');
              await loadMyData();
            } else setNotice('Could not confirm the viewing.');
          }}
          onOpenLease={(lease) => { setView('lease'); }}
          onBack={goHome}
        />
      )}

      {view === 'lease' && (
        <LeaseView
          user={user}
          leases={leases}
          invoices={invoices}
          rentals={SAMPLE_RENTALS}
          onRefresh={loadMyData}
          onNeedAuth={(payload) => startPending('start_lease', payload)}
          onBack={() => setView('my')}
        />
      )}

      <footer style={{ borderTop: `1px solid ${LINE}`, padding: '20px 16px 28px', maxWidth: 860, margin: '24px auto 0', fontSize: 13, color: FAINT }}>
        {/* Brand tagline lives here in the footer — and on the About
            page. The hero H1 is the same line without the comma
            ("Discover Tomorrow Today"); the footer keeps the comma
            form ("Discover Tomorrow, Today"). Brokerage info and
            disclosures below are preserved verbatim. */}
        <p style={{ margin: '0 0 10px', fontSize: 13, letterSpacing: '0.04em', color: MUTED }}>Discover Tomorrow, Today</p>
        <nav aria-label="Footer" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', marginBottom: 10 }}>
          <a href="/about" style={{ color: MUTED, textDecoration: 'none' }}>About</a>
          <a href="/contact" style={{ color: MUTED, textDecoration: 'none' }}>Contact</a>
          <a href="/faq" style={{ color: MUTED, textDecoration: 'none' }}>FAQ</a>
          <a href="/privacy" style={{ color: MUTED, textDecoration: 'none' }}>Privacy</a>
          <a href="/terms" style={{ color: MUTED, textDecoration: 'none' }}>Terms</a>
          <a href="/blogs" style={{ color: MUTED, textDecoration: 'none' }}>Blog</a>
        </nav>
        <p style={{ margin: '0 0 4px' }}>Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage</p>
        <p style={{ margin: 0 }}>
          <a href="tel:+19058054955" style={{ color: MUTED, textDecoration: 'none' }}>905-805-4955</a>
          {' · '}
          <a href="mailto:realty@samsharma.homes" style={{ color: MUTED, textDecoration: 'none' }}>realty@samsharma.homes</a>
          {' · '}
          <a href="https://www.samsharma.homes" style={{ color: MUTED, textDecoration: 'none' }}>samsharma.homes</a>
        </p>
      </footer>
    </div>
  );
}

// --- Small shared components (same file: homepage client is self-contained) ---

// --- Finance pillar preview (redesign, 2026-11-28) ------------------------
// Compact price-only calculator on the homepage: the same finance
// engine as the full cash plan (lib/finance-engine), with a bare price
// and no project — no deposits, occupancy unknown. Cash needed upfront
// + estimated monthly payment update live with the inputs, and the
// assumptions sit beside the figures. No rate is ever invented: with
// no rate entered the monthly payment says so plainly.
function PriceOnlyEstimate({ defaultPriceDollars, onOpenFullPlan, onExploreBudget }: {
  defaultPriceDollars: number;
  onOpenFullPlan: (priceCents: number) => void;
  onExploreBudget: (priceCents: number) => void;
}) {
  const [price, setPrice] = useState(String(defaultPriceDollars));
  const [downPct, setDownPct] = useState('20');
  const [rate, setRate] = useState('');
  const [amort, setAmort] = useState('25');
  const priceCents = useMemo(() => {
    const n = Number(price.replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
  }, [price]);
  const result = useMemo(() => {
    if (priceCents === null) return null;
    try {
      return calculatePurchase({
        priceCents,
        priceBasis: 'unknown',
        intent: 'END_USER',
        municipality: null,
        depositMilestones: [],
        fundsCents: null,
        fundsDate: null,
        paidDeposits: [],
        plannedDownPct: downPct ? Number(downPct) : null,
        ratePct: rate ? Number(rate) : null,
        amortYears: amort ? Number(amort) : null,
        monthlyCosts: { taxCents: null, condoFeesCents: null, utilitiesCents: null, insuranceCents: null },
        closingAdjustments: { legalCents: 200000, devChargesCents: null },
        firstTimeBuyer: false,
        occupancyDate: null,
        finalClosingDate: null,
        occupancyDateStatus: 'unknown',
        closingDateStatus: 'unknown',
        startDate: null,
      });
    } catch {
      return null;
    }
  }, [priceCents, downPct, rate, amort]);
  return (
    <div>
      <p data-testid="pillar-numbers" style={{ margin: '0 0 12px', fontSize: 15, color: MUTED }}>
        {result && result.totalPurchaseCashCents !== null ? (
          <>Cash needed upfront <strong style={{ color: INK }}>{formatCentsCAD(result.totalPurchaseCashCents)}</strong>
            {' · '}Monthly payment {result.monthlyMortgageCents !== null
              ? (<strong style={{ color: INK }}>{fmtMonthly(result.monthlyMortgageCents)}</strong>)
              : '— enter a rate below to estimate it'}</>
        ) : (
          'Enter a home price to estimate your cash needs.'
        )}
      </p>
      <div style={cardStyle}>
        <h3 className="type-project-name" style={{ margin: '0 0 10px' }}>Estimate my cash needs</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="type-label">Home price (CAD)<input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="e.g. 850000" style={inputStyle} /></label>
          <label className="type-label">Down payment (%)<input value={downPct} onChange={(e) => setDownPct(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
          <label className="type-label">Mortgage rate (%) — enter your lender’s rate<input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" placeholder="e.g. 4.79" style={inputStyle} /></label>
          <label className="type-label">Amortization (years)<input value={amort} onChange={(e) => setAmort(e.target.value)} inputMode="numeric" style={inputStyle} /></label>
        </div>
        {result && (
          <div style={{ display: 'grid', gap: 6, fontSize: 15, marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Cash needed upfront</span><strong className="findle-amount">{result.totalPurchaseCashCents !== null ? formatCentsCAD(result.totalPurchaseCashCents) : 'Not published'}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Planned down payment{result.plannedDownPct !== null ? ` (${result.plannedDownPct}%)` : ''}</span><strong className="findle-amount">{result.plannedDownCents !== null ? formatCentsCAD(result.plannedDownCents) : 'Not published'}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Monthly mortgage</span><strong className="findle-amount">{result.monthlyMortgageCents !== null ? fmtMonthly(result.monthlyMortgageCents) : 'Enter a rate above'}</strong></div>
          </div>
        )}
        <p style={{ fontSize: 12, color: FAINT, margin: '10px 0 0' }}>
          Assumptions: {priceCents !== null ? money(priceCents / 100) : 'no price'} home · {downPct || '—'}% down · {rate ? `${rate}% rate` : 'no rate entered — monthly payment not estimated'} · {amort || '—'}-year amortization · Ontario land transfer tax included · $2,000 legal estimate · Planning estimate only — never an offer.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button disabled={priceCents === null} onClick={() => { if (priceCents !== null) onOpenFullPlan(priceCents); }} style={{ ...primaryBtn, minHeight: 44, opacity: priceCents === null ? 0.55 : 1 }}>Open full cash plan →</button>
          <button disabled={priceCents === null} onClick={() => { if (priceCents !== null) onExploreBudget(priceCents); }} style={{ ...ghostBtn, minHeight: 44, opacity: priceCents === null ? 0.55 : 1 }}>See projects within this budget</button>
        </div>
        <p style={{ fontSize: 13, margin: '12px 0 0' }}>
          <a href="/finance" style={{ color: FOREST_DARK }}>More calculators: Test My Purchase, monthly payment, land transfer tax →</a>
        </p>
      </div>
    </div>
  );
}

function ListRentalButton({ user, onGuest, onSaved }: {
  user: { id: string; email?: string } | null;
  onGuest: (payload: any) => Promise<boolean>;
  onSaved: (payload: any) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Brampton');
  const [rent, setRent] = useState('');
  const [listerType, setListerType] = useState<'owner' | 'realtor'>('owner');
  const [done, setDone] = useState(false);
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} style={{ background: 'transparent', color: INK, border: `1px solid ${TAUPE}`, borderRadius: 999, padding: '10px 18px', fontWeight: 700, cursor: 'pointer' }}>
        List a rental
      </button>
    );
  }
  return (
    <div style={{ background: SURFACE, border: `1px solid ${FOREST}`, borderRadius: 16, padding: 16, width: '100%' }}>
      <h3 className="type-project-name" style={{ margin: '0 0 6px' }}>List a rental</h3>
      <p style={{ fontSize: 13, color: MUTED, margin: '0 0 12px' }}>
        Listing is free. Renters pay no platform fee. Drafts are reviewed before publishing.{' '}
        <a href="/list-rental" style={{ color: FOREST_DARK }}>Full listing form with inquiry management →</a>
      </p>
      {done ? (
        <p role="status">Draft saved. Photography booking appears here once the listing is reviewed.</p>
      ) : (
        <form onSubmit={async (e) => {
          e.preventDefault();
          const payload = { kind: 'rental_listing_draft', refId: `draft-${Date.now()}`, title: address || 'Rental draft', savedPayload: { address, city, rent, listerType } };
          if (!user) { await onGuest(payload); return; }
          await onSaved(payload);
          setDone(true);
        }}>
          <div style={{ display: 'grid', gap: 10 }}>
            <label className="type-label">Address<input value={address} onChange={(e) => setAddress(e.target.value)} required placeholder="e.g. 12 Example Street" style={inputStyle} /></label>
            <label className="type-label">City
              <select value={city} onChange={(e) => setCity(e.target.value)} style={inputStyle}>
                <option>Brampton</option><option>Mississauga</option>
              </select>
            </label>
            <label className="type-label">Monthly rent (CAD)<input value={rent} onChange={(e) => setRent(e.target.value)} required inputMode="numeric" placeholder="e.g. 2500" style={inputStyle} /></label>
            <label className="type-label">I am listing as
              <select value={listerType} onChange={(e) => setListerType(e.target.value as 'owner' | 'realtor')} style={inputStyle}>
                <option value="owner">Owner</option><option value="realtor">Realtor</option>
              </select>
            </label>
            <button type="submit" className="findle-btn-primary" style={{ width: '100%' }}>
              {user ? 'Save listing draft' : 'Sign in to save listing draft'}
            </button>
            <button type="button" onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', color: MUTED, cursor: 'pointer' }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: `1px solid ${LINE}`,
  background: SURFACE, color: CHARCOAL, fontSize: 15, marginTop: 4,
};

const darkInputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: `1px solid ${LINE}`,
  background: TAUPE_SOFT, color: INK, fontSize: 15, marginTop: 4,
};

// --- Buy -------------------------------------------------------------------

function BuyCard({ item, possible, criteria, onOpen, onSave, onCompare, hasFloorPlans }: {
  item: { project: MyFindleProject; evaluation: CandidateEvaluation | null; qualifyingUnit: { label: string; beds: number; priceCents: number } | null };
  possible: boolean;
  criteria: MatchCriteria;
  onOpen: (p: MyFindleProject) => void;
  onSave: (p: MyFindleProject) => void;
  onCompare: (p: MyFindleProject) => void;
  // Phase 3 (item 8): the button promises only what exists — "View floor
  // plans" when the project has verified floor plans on file, otherwise
  // "View project details" (the detail view has no plans section then).
  hasFloorPlans: boolean;
}) {
  const p = item.project;
  const reasons = possible && item.evaluation ? possibleMatchReasons(item.evaluation, criteria) : [];
  // Next deposit (typography redesign §3): the first instalment of the
  // first deposit plan is the next amount due; a plan with no dated
  // instalments shows its total instead, and no plan at all reads as
  // not published — never an invented date or amount. Same line, same
  // position on every card.
  const firstPlan = p.depositPlans[0] ?? null;
  const firstInstalment = firstPlan?.instalments?.[0] ?? null;
  const nextDepositText = firstInstalment
    ? `Next deposit: ${money(firstInstalment.amount)} · ${firstInstalment.when}`
    : firstPlan?.totalText
      ? `Deposit total ${firstPlan.totalText} — schedule not published`
      : 'Deposit schedule not published';
  return (
    <article style={{ ...cardStyle, display: 'flex', flexDirection: 'column' }} data-testid="buy-card">
      {p.imageUrl ? (
        <ProjectPhoto src={p.imageUrl} alt="" />
      ) : (
        <div style={{ width: '100%', aspectRatio: '4 / 3', borderRadius: 12, background: TAUPE_SOFT, display: 'flex', alignItems: 'center', justifyContent: 'center', color: FAINT, fontSize: 14 }}>Photo not published</div>
      )}
      {possible && reasons.length > 0 && (
        <p style={{ margin: '12px 0 0', fontSize: 13, color: '#92400E', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8, padding: '6px 8px' }}>
          ◐ Possible match — {reasons.join('; ')}
        </p>
      )}
      {/* Price leads the facts: featured price, typed HST basis and the
          real price-verification date on the same baseline. sheetDate is
          the verified builder sheet's effective date; when no sheet is
          on file no label renders — never an invented date. */}
      <p style={{ margin: '12px 0 2px', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 8px' }}>
        <span className="type-featured-price">{p.priceCents !== null ? money(p.priceCents / 100) : 'Pricing TBA'}</span>
        {p.priceCents !== null && <span className="type-label" style={{ color: FOREST_DARK }}>starting from · {priceBasisLabel(p.priceBasis)}</span>}
        {p.sheetDate ? <span className="type-label">{`Verified ${p.sheetDate}`}</span> : null}
      </p>
      {/* Plan-level proof (customer journey, Nov 28, 2026): the one
          verified floor plan that satisfies bedrooms AND price
          together, named with its verified price. A confirmed match
          always names its plan; a possible match never claims one. */}
      {!possible && item.qualifyingUnit && (
        <p style={{ margin: '6px 0 0', fontSize: 14, color: FOREST_DARK }}>
          Verified plan: <strong>{item.qualifyingUnit.label}</strong> — {item.qualifyingUnit.beds} bed · {money(item.qualifyingUnit.priceCents / 100)}
        </p>
      )}
      <h2 className="type-project-name" style={{ margin: '0 0 2px' }}>{p.title}</h2>
      <p className="type-label" style={{ margin: '0 0 6px', color: MUTED }}>
        {[p.city, p.developer].filter(Boolean).join(' · ')} {p.bedsText ? `· ${p.bedsText}` : ''} {p.sqftText ? `· ${p.sqftText}` : ''}
      </p>
      <p className="type-label" style={{ margin: '0 0 6px', color: MUTED }}>
        Occupancy: {p.occupancyLines.length > 0 ? `${p.occupancyLines[0]} (estimated)` : 'Not published'}
      </p>
      <p className="type-label" style={{ margin: '0 0 12px', color: MUTED }}>
        {nextDepositText}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto' }}>
        <button onClick={() => onOpen(p)} className="findle-btn-primary">{hasFloorPlans ? 'View floor plans' : 'View project details'}</button>
        <button onClick={() => onSave(p)} className="findle-btn-secondary">Save</button>
        <button onClick={() => onCompare(p)} className="findle-btn-secondary">Compare</button>
        {p.slug && <a href={`/projects/${p.slug}`} onClick={() => { try { sessionStorage.setItem('myfindle_list_scroll', String(window.scrollY)); } catch { /* ignore */ } }} className="findle-btn-secondary">Live project page ↗</a>}
      </div>
    </article>
  );
}

function BuyList({ results, filters, liveCount, onOpen, onSave, onCompare, onBack, searchHeader, trayCount, onCompareView, onRemovePriceLimit, onRemoveFilter, onClearSearch, unitsByProject, compareLabel, clarify, clarifyInput, onClarifyInput, onAnswerClarify, onSkipClarify, clarifyNote }: {
  results: BuySearchResult;
  filters: SearchFilters;
  liveCount: number | null;
  onOpen: (p: MyFindleProject) => void;
  onSave: (p: MyFindleProject) => void;
  onCompare: (p: MyFindleProject) => void;
  onBack: () => void;
  searchHeader: React.ReactNode;
  trayCount: number;
  onCompareView: () => void;
  onRemovePriceLimit: () => void;
  onRemoveFilter: (key: BuyFilterKey) => void;
  onClearSearch: () => void;
  unitsByProject: Record<string, MyFindleUnit[]>;
  compareLabel: string;
  // The ONE clarifying question (customer journey, Nov 28, 2026) —
  // asked only for a transit search with no city; null otherwise.
  clarify: ClarifyingQuestion | null;
  clarifyInput: string;
  onClarifyInput: (v: string) => void;
  onAnswerClarify: (text: string) => void;
  onSkipClarify: () => void;
  clarifyNote: string | null;
}) {
  // Editable chips (Phase 2): the active criteria, each removable on
  // its own — removing one never touches the others.
  const criteria = criteriaFromSearchFilters(filters);
  const chipLabel = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const appliedChips: { key: BuyFilterKey; label: string }[] = [];
  if (filters.city) appliedChips.push({ key: 'city', label: filters.city });
  if (filters.propertyType) appliedChips.push({ key: 'propertyType', label: chipLabel(HOME_TYPE_LABELS[filters.propertyType as keyof typeof HOME_TYPE_LABELS] ?? filters.propertyType) });
  if (filters.minBeds) appliedChips.push({ key: 'minBeds', label: `${filters.minBeds}+ bedrooms` });
  if (filters.maxPrice !== null) appliedChips.push({ key: 'maxPrice', label: `Under $${filters.maxPrice.toLocaleString('en-CA')}` });
  if (filters.occupancyBefore) appliedChips.push({ key: 'occupancyBefore', label: `Occupancy before ${formatCutoffLabel(filters.occupancyBefore)}` });
  if (filters.tenure === 'pre-con') appliedChips.push({ key: 'tenure', label: 'Pre-construction' });
  if (filters.minBaths) appliedChips.push({ key: 'minBaths', label: `${filters.minBaths}+ baths` });
  if (filters.minParking) appliedChips.push({ key: 'minParking', label: `${filters.minParking}+ parking` });
  if (filters.legalTenure) appliedChips.push({ key: 'legalTenure', label: filters.legalTenure === 'freehold' ? 'Freehold' : 'Condo' });
  if (filters.priceBasis) appliedChips.push({ key: 'priceBasis', label: filters.priceBasis === 'net' ? 'Net of HST rebate' : filters.priceBasis === 'inclusive' ? 'HST included' : 'HST extra' });
  // Transit is not a matchable criterion (GO-station distance is not
  // published per project), but it is part of the search — so it
  // shows as a removable chip like the rest, instead of vanishing.
  if (filters.transit) appliedChips.push({ key: 'transit', label: 'Near GO / transit' });
  const chipText = appliedChips.map((c) => c.label).join(' · ');
  return (
    <main style={{ padding: '12px 16px 40px', maxWidth: 1240, margin: '0 auto' }}>
      {searchHeader}
      {/* The ONE clarifying question (customer journey, Nov 28, 2026):
          a transit search with no city. One question, one answer box,
          and a skip — the search underneath already ran Ontario-wide,
          so skipping never loses the results. */}
      {clarify && (
        <div role="group" aria-label="One question before results" data-testid="buy-clarify" style={{ ...cardStyle, marginBottom: 12, borderColor: GOLD }}>
          <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>{clarify.question}</p>
          <p style={{ margin: '0 0 10px', fontSize: 14, color: MUTED }}>{clarify.hint}</p>
          <form onSubmit={(e) => { e.preventDefault(); onAnswerClarify(clarifyInput); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input value={clarifyInput} onChange={(e) => onClarifyInput(e.target.value)} placeholder="City or GO station — e.g. Brampton" aria-label="City or GO station" style={{ ...inputStyle, flex: '1 1 220px', marginTop: 0 }} />
            <button type="submit" style={{ ...primaryBtn, padding: '10px 16px' }}>Search there</button>
            <button type="button" onClick={onSkipClarify} style={{ background: 'none', border: 'none', cursor: 'pointer', color: FOREST_DARK, textDecoration: 'underline', fontSize: 14, padding: '10px 4px' }}>Search all of Ontario</button>
          </form>
          {clarifyNote && <p role="status" style={{ margin: '8px 0 0', fontSize: 14, color: '#92400E' }}>{clarifyNote}</p>}
        </div>
      )}
      {/* Applied filters sit beneath the compact header — each chip
          removes only its own criterion. */}
      {appliedChips.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' }}>
          {appliedChips.map((c) => (
            <span key={c.key} style={{ background: TAUPE_SOFT, border: `1px solid ${LINE}`, borderRadius: 999, padding: '5px 6px 5px 10px', fontSize: 14, color: MUTED, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {c.label}
              <button
                onClick={() => onRemoveFilter(c.key)}
                aria-label={`Remove ${c.label} filter`}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, color: MUTED, padding: '2px 4px', lineHeight: 1 }}
              >
                ×
              </button>
            </span>
          ))}
          {filters.maxPrice !== null && (
            <button onClick={onRemovePriceLimit} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, color: FOREST_DARK, textDecoration: 'underline', padding: '5px 4px' }}>
              Remove price limit
            </button>
          )}
          <button onClick={onClearSearch} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, color: FOREST_DARK, textDecoration: 'underline', padding: '5px 4px' }}>
            Clear search
          </button>
        </div>
      )}
      {results.notices.length > 0 && (
        <div style={{ marginBottom: 12, background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12, padding: '10px 12px' }}>
          {results.notices.map((n) => (
            <p key={n} style={{ fontSize: 14, color: '#92400E', margin: '2px 0' }}>{n}</p>
          ))}
        </div>
      )}
      {trayCount > 0 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, background: SAGE_TINT, border: `1px solid ${LINE}`, borderRadius: 12, padding: '8px 12px' }}>
          <span style={{ fontSize: 14 }}>Compare: {trayCount}/2 selected</span>
          <button onClick={onCompareView} disabled={trayCount < 2} style={{ ...primaryBtn, padding: '8px 14px', opacity: trayCount < 2 ? 0.55 : 1 }}>{compareLabel}</button>
        </div>
      )}
      <button onClick={onBack} style={backBtn}>← Back</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>Buy — pre-construction</h1>
      <p style={{ color: MUTED, fontSize: 15, margin: '0 0 16px' }}>
        {results.active
          ? `${results.confirmed.length} exact match${results.confirmed.length === 1 ? '' : 'es'} · ${results.possible.length} possible match${results.possible.length === 1 ? '' : 'es'}`
          : liveCount !== null ? `${liveCount}+ live projects` : 'Live projects'} from the Findle catalogue. Prices carry their typed HST basis. Occupancy is shown as published — never a made-up date.
      </p>
      <div className="mf-buy-layout">
        <div className="mf-buy-list">
      {results.active && results.confirmed.length === 0 && results.possible.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <h2 className="type-project-name" style={{ margin: '0 0 4px' }}>0 exact matches</h2>
          <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>Nothing confirms every part of your question yet. The closest results are below — each says what still needs confirmation.</p>
        </div>
      )}
      {results.confirmed.length > 0 && (
        <>
          {results.active && <h2 className="type-project-name" style={{ margin: '0 0 10px' }}>Matches your search ({results.confirmed.length})</h2>}
          <div className="mf-results-grid">
            {results.confirmed.map((item) => (
              <BuyCard key={item.project.id} item={item} possible={false} criteria={criteria} onOpen={onOpen} onSave={onSave} onCompare={onCompare} hasFloorPlans={(unitsByProject[item.project.id]?.length ?? 0) > 0} />
            ))}
          </div>
        </>
      )}
      {results.possible.length > 0 && (
        <>
          <h2 className="type-project-name" style={{ margin: '16px 0 4px' }}>◐ Possible matches ({results.possible.length})</h2>
          <p style={{ fontSize: 14, color: MUTED, margin: '0 0 10px' }}>Close, but something isn&apos;t verified from published data — confirm it with the builder before treating it as a fit. Project starting prices are project-level; the exact unit price still needs verification.</p>
          <div className="mf-results-grid">
            {results.possible.map((item) => (
              <BuyCard key={item.project.id} item={item} possible criteria={criteria} onOpen={onOpen} onSave={onSave} onCompare={onCompare} hasFloorPlans={(unitsByProject[item.project.id]?.length ?? 0) > 0} />
            ))}
          </div>
        </>
      )}
      {results.active && results.confirmed.length === 0 && results.possible.length === 0 && (
        <div style={{ ...cardStyle, textAlign: 'left' }} data-testid="buy-no-match">
          <h2 className="type-project-name" style={{ margin: '0 0 6px' }}>No verified matches yet</h2>
          <p style={{ fontSize: 14, color: MUTED, margin: '0 0 6px' }}>
            Nothing in the catalogue verifies every part of your search: {chipText ? chipText : 'none'}.
          </p>
          <p style={{ fontSize: 14, color: MUTED, margin: '0 0 12px' }}>Your search is saved — pick one change below. Everything else stays exactly as it is; nothing is substituted for a different city or an over-budget home.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
            {noMatchChoices(filters).map((c) => (
              <button key={c.key} onClick={() => onRemoveFilter(c.key)} className="findle-btn-primary" style={{ textAlign: 'left' }}>
                {c.label} — {c.detail}
              </button>
            ))}
            {noMatchChoices(filters).length === 0 && (
              <button onClick={onClearSearch} className="findle-btn-secondary">Clear search</button>
            )}
          </div>
        </div>
      )}
        </div>
      </div>
    </main>
  );
}

function BuyDetail({ project, units, planIdx, setPlanIdx, unitId, setUnitId, choice, trayCount, onAddToTray, onCompare, onFinance, onSave, onBack, compareLabel }: {
  project: MyFindleProject;
  units: MyFindleUnit[];
  planIdx: number;
  setPlanIdx: (i: number) => void;
  unitId: string | null;
  setUnitId: (id: string | null) => void;
  choice: HomeChoice | null;
  trayCount: number;
  onAddToTray: () => void;
  onCompare: () => void;
  onFinance: () => void;
  onSave: () => void;
  onBack: () => void;
  compareLabel: string;
}) {
  const c = choice?.compared;
  const resolved = choice ? resolveInstalments(choice.deposits, choice.priceCents) : null;
  const depositTotal = resolved ? resolved.instalments.reduce((s, x) => s + x.amountCents, 0) : null;
  // Running totals per step (redesign, 2026-11-28): each instalment
  // shows the payment due AND the total deposits due by then.
  const runningTotals: number[] = [];
  if (resolved) {
    let running = 0;
    for (const ins of resolved.instalments) { running += ins.amountCents; runningTotals.push(running); }
  }
  return (
    <main style={{ padding: '20px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      <button onClick={onBack} style={backBtn}>← Back to results</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>{project.title}</h1>
      <p className="type-label" style={{ margin: '0 0 16px', color: MUTED }}>
        {[project.city, project.developer, project.status].filter(Boolean).join(' · ')}
      </p>

      {project.imageUrl && <ProjectPhoto src={project.imageUrl} alt={project.title} />}

      <section style={{ ...cardStyle, marginTop: 12 }}>
        <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Price &amp; occupancy</h2>
        <p style={{ margin: '0 0 6px', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 8px' }}>
          <span className="type-featured-price">{project.priceCents !== null ? money(project.priceCents / 100) : 'Pricing TBA'}</span>
          {project.priceCents !== null && <span className="type-label" style={{ color: FOREST_DARK }}>starting from, project-level · {priceBasisLabel(project.priceBasis)}</span>}
        </p>
        <p className="type-label" style={{ margin: 0, color: MUTED }}>
          Occupancy: {project.occupancyLines.length > 0
            ? `${project.occupancyLines.join('; ')} — as published (estimated, not a confirmed date)`
            : 'Not published — occupancy status unknown.'}{' '}
          Final closing date: not published.
        </p>
        {project.sheetDate ? (
          <p className="type-label" style={{ margin: '6px 0 0', color: MUTED }}>{`Verified builder sheet effective ${project.sheetDate}.`}</p>
        ) : null}
      </section>

      {units.length > 0 && (
        <section style={{ ...cardStyle, marginTop: 12 }}>
          <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Verified floor plans ({units.length})</h2>
          <div style={{ display: 'grid', gap: 8 }}>
            {units.map((u) => (
              <button
                key={u.id}
                onClick={() => setUnitId(unitId === u.id ? null : u.id)}
                style={{
                  textAlign: 'left', padding: 12, borderRadius: 10, cursor: 'pointer', fontSize: 14,
                  background: unitId === u.id ? SAGE_TINT : SURFACE,
                  border: `1px solid ${unitId === u.id ? FOREST : LINE}`, color: INK,
                }}
              >
                <strong>{u.unitLabel}</strong> — {u.priceCents !== null ? money(u.priceCents / 100) : 'Pricing TBA'}{' '}
                <span style={{ color: FOREST_DARK }}>({priceBasisLabel(basisForEngine(project.priceBasis, u.priceBasis))})</span>
                <br />
                <span style={{ color: MUTED }}>
                  {u.beds !== null ? `${u.beds} bed` : ''} {u.baths !== null ? `· ${u.baths} bath` : ''} {u.sqftMin ? `· ${u.sqftMin}${u.sqftMax ? `–${u.sqftMax}` : ''} sq ft` : ''} · {u.verificationState ?? 'unverified'}
                </span>
                <br />
                <span style={{ color: MUTED, fontSize: 13 }}>
                  {u.verificationState === 'verified'
                    ? project.sheetDate
                      ? `Source: verified builder sheet effective ${project.sheetDate}`
                      : 'Source: verified builder sheet — verification date not published'
                    : 'Source: project-level listing — unit price not verified'}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section style={{ ...cardStyle, marginTop: 12 }}>
        <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Deposit schedule</h2>
        {project.depositPlans.length === 0 && <p style={{ fontSize: 14 }}>Deposit terms not published for this project — needs confirmation with the builder.</p>}
        {project.depositPlans.length > 1 && (
          <label className="type-label" style={{ display: 'block', marginBottom: 10 }}>
            Deposit plan (one per collection — plans are alternatives, never added together)
            <select value={planIdx} onChange={(e) => setPlanIdx(Number(e.target.value))} style={darkInputStyle}>
              {project.depositPlans.map((p, i) => (
                <option key={i} value={i}>{p.label || `Plan ${i + 1}`}{p.total ? ` — ${money(p.total)} total` : ''}</option>
              ))}
            </select>
          </label>
        )}
        {c && (
          <div style={{ fontSize: 14 }}>
            <p style={{ margin: '0 0 6px' }}>
              Selected: <strong>{choice?.label}</strong> — {c.priceIsStartingFrom ? 'project-level starting price' : 'verified unit price'} · verification: {c.verification}
              {c.priceConflict && <span style={{ display: 'block', color: '#B45309', marginTop: 4 }}>{c.priceConflict.message}</span>}
            </p>
            {resolved && resolved.instalments.length > 0 ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead><tr style={{ textAlign: 'left', color: FAINT }}><th style={{ padding: '4px 0' }}>Due</th><th style={{ padding: '4px 0', textAlign: 'right' }}>Payment due</th><th style={{ padding: '4px 0', textAlign: 'right' }}>Total due by then</th></tr></thead>
                <tbody>
                  {resolved.instalments.map((ins, i) => (
                    <tr key={i} style={{ borderTop: `1px solid ${LINE}` }}>
                      <td style={{ padding: '6px 0' }}>{ins.label}</td>
                      <td className="findle-amount" style={{ padding: '6px 0', textAlign: 'right' }}>{hmcFmtCents(ins.amountCents)}</td>
                      <td className="findle-amount" style={{ padding: '6px 0', textAlign: 'right' }}>{hmcFmtCents(runningTotals[i])}</td>
                    </tr>
                  ))}
                  <tr style={{ borderTop: `1px solid ${FOREST}` }}>
                    <td style={{ padding: '6px 0' }}><strong>Total of listed instalments</strong></td>
                    <td style={{ padding: '6px 0', textAlign: 'right' }} />
                    <td className="findle-amount" style={{ padding: '6px 0', textAlign: 'right' }}><strong>{depositTotal !== null ? hmcFmtCents(depositTotal) : '—'}</strong></td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p>{project.depositPlans[planIdx]?.summary ?? 'Deposit instalments not published in dated form — needs confirmation.'}</p>
            )}
            {c.depositWindow?.needsConfirmation && <p style={{ color: '#B45309' }}>Needs confirmation: the schedule above is incomplete — confirm the full deposit total with the builder before you decide.</p>}
            <p style={{ fontSize: 13, color: MUTED }}>
              Due within 90 days of signing: {c.dueWithin90Cents !== null ? hmcFmtCents(c.dueWithin90Cents) : 'cannot be computed from the published terms'}.
            </p>
          </div>
        )}
      </section>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
        <button onClick={onAddToTray} className="findle-btn-primary">Add to compare ({trayCount}/2)</button>
        <button onClick={onCompare} className="findle-btn-primary" disabled={trayCount < 2}>{compareLabel}</button>
        <button onClick={onFinance} className="findle-btn-secondary">See my deposit timeline →</button>
        <button onClick={onSave} className="findle-btn-secondary">Save project</button>
      </div>
    </main>
  );
}

// Phase 3 (2026-11-27, audit items 6–7): the comparison is "floor plans"
// only when BOTH selections identify an actual unit (unitId set); a
// project-level selection makes it a project comparison. And an
// unpublished deposit total is "Not published" — $0 is reserved for a
// documented zero amount, never for an unknown.
function compareIsFloorPlans(tray: HomeChoice[]): boolean {
  return tray.length === 2 && tray.every((c) => c.unitId !== null);
}
// Phase 3 defect fix round 2: the save sheet ("Saved on this phone") is
// a FLOATING card, not a flush bottom sheet. Round 1 capped maxHeight,
// but the dialog was still anchored flush at bottom: 0 with square bottom
// corners and no bottom border — at desktop width it read as white running
// off the viewport edge, with no bottom edge visible at all. The card now
// floats 16px inside the viewport on every side (bottom edge + rounded
// corners visible), and tall content scrolls inside it instead of pushing
// it past the viewport. Exported so the geometry is regression-tested
// (tests/phase3-defect-fix.test.ts) — a unit test cannot measure pixels,
// but it can pin the style values that make the card float.
export const SAVE_SHEET_STYLE: CSSProperties = {
  position: 'fixed',
  left: 16,
  right: 16,
  bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
  zIndex: 60,
  maxWidth: 560,
  margin: '0 auto',
  background: SURFACE,
  border: `1px solid ${LINE}`,
  borderRadius: 16,
  padding: '16px 16px calc(16px + env(safe-area-inset-bottom, 0px))',
  boxShadow: '0 -4px 24px rgba(17,24,39,0.18)',
  maxHeight: 'calc(100dvh - 32px)',
  overflowY: 'auto',
};

export function compareHeading(tray: HomeChoice[]): string {
  if (tray.length === 2) return compareIsFloorPlans(tray) ? 'Compare two floor plans' : 'Compare two projects';
  if (tray.length === 1) return tray[0].unitId !== null ? 'Compare floor plans' : 'Compare projects';
  return 'Compare projects';
}
function compareNoun(tray: HomeChoice[]): 'floor plan' | 'project' | 'home' {
  if (tray.length === 1) return tray[0].unitId !== null ? 'floor plan' : 'project';
  return 'home';
}

// Phase 3 defect fix: the toast after adding to Compare said "Pick a
// second floor plan" even when a PROJECT was added. The copy names what
// was actually added, and says when the pair is complete. The wording
// lives in lib/compare-notice (shared with the navigation-surviving
// toast on /compare) so the in-page and post-navigation toasts can never
// drift apart.
export function compareAddedNotice(added: HomeChoice, nextTray: HomeChoice[]): string {
  return compareAddedNoticeText(added.unitId !== null ? 'floor plan' : 'project', nextTray.length);
}
export function depositTotalLabel(c: ComparedHome | null | undefined): string {
  const w = c?.depositWindow;
  if (!w || w.cumulative.length === 0) return 'Not published';
  return hmcFmtCents(w.cumulative[w.cumulative.length - 1].cumulativeCents);
}

/**
 * Cash due in the first 30 days, from the compared home's deposit
 * window (customer journey §2, 2026-11-28): the running total at the
 * last instalment due on or before day 30. The window's cumulative
 * list is already deduped by construction — a signing deposit listed
 * twice is one payment — and undated instalments never enter it, so
 * this figure can only come from dated, published instalments.
 * 'Confirm with builder' when no dated instalment falls in the window.
 */
export function first30DaysLabel(c: ComparedHome | null | undefined): string {
  const w = c?.depositWindow;
  if (!w) return 'Confirm with builder';
  const within30 = w.cumulative.filter((x) => x.dueDays !== null && x.dueDays <= 30);
  if (within30.length === 0) return 'Confirm with builder';
  return hmcFmtCents(within30[within30.length - 1].cumulativeCents);
}

/** Later deposits: dated instalments due after day 30, from the same
 *  window. 'Confirm with builder' when the window has no dated
 *  instalments at all; 'None' when the whole schedule falls in the
 *  first 30 days. */
export function laterDepositsLabel(c: ComparedHome | null | undefined): string {
  const w = c?.depositWindow;
  if (!w || w.cumulative.length === 0) return 'Confirm with builder';
  const last = w.cumulative[w.cumulative.length - 1];
  const within30 = w.cumulative.filter((x) => x.dueDays !== null && x.dueDays <= 30);
  const first30 = within30.length > 0 ? within30[within30.length - 1].cumulativeCents : 0;
  const later = last.cumulativeCents - first30;
  return later > 0 ? hmcFmtCents(later) : 'None — the full schedule falls in the first 30 days';
}

function CompareView({ tray, onClear, onFinance, onBack }: {
  tray: HomeChoice[];
  onClear: () => void;
  onFinance: (c: HomeChoice) => void;
  onBack: () => void;
}) {
  if (tray.length < 2) {
    return (
      <main style={{ padding: '20px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
        <button onClick={onBack} style={backBtn}>← Back</button>
        <h1 className="type-page-title">{compareHeading(tray)}</h1>
        <p>Add two {tray.length === 1 && tray[0].unitId !== null ? 'floor plans' : 'projects'} from project pages to compare them here. You have {tray.length} of 2.</p>
      </main>
    );
  }
  const [a, b] = tray;
  // `money` marks the rows whose values are dollar amounts: those
  // right-align with tabular numerals so prices and deposits compare
  // at a glance (typography redesign §3).
  const rows: { label: string; a: string; b: string; money?: boolean }[] = [
    // Customer journey §2: the FIRST answer is cash due in the first
    // 30 days, from the builder's published deposit schedule — never
    // an estimate. Deposits count toward the down payment, not extra.
    { label: 'Cash needed in the first 30 days', money: true, a: first30DaysLabel(a.compared), b: first30DaysLabel(b.compared) },
    { label: 'Later deposits (after day 30)', money: true, a: laterDepositsLabel(a.compared), b: laterDepositsLabel(b.compared) },
    { label: 'Price', money: true, a: `${a.priceCents !== null ? money(a.priceCents / 100) : 'Pricing TBA'} (${priceBasisLabel(a.priceBasis)})`, b: `${b.priceCents !== null ? money(b.priceCents / 100) : 'Pricing TBA'} (${priceBasisLabel(b.priceBasis)})` },
    { label: 'Price type', a: a.compared?.priceIsStartingFrom ? 'Project-level starting price' : 'Verified unit price', b: b.compared?.priceIsStartingFrom ? 'Project-level starting price' : 'Verified unit price' },
    { label: 'Deposit total (listed instalments)', money: true, a: depositTotalLabel(a.compared), b: depositTotalLabel(b.compared) },
    { label: 'Due within 90 days', money: true, a: a.compared?.dueWithin90Cents !== null && a.compared?.dueWithin90Cents !== undefined ? hmcFmtCents(a.compared.dueWithin90Cents) : 'Cannot be computed', b: b.compared?.dueWithin90Cents !== null && b.compared?.dueWithin90Cents !== undefined ? hmcFmtCents(b.compared.dueWithin90Cents) : 'Cannot be computed' },
    { label: 'Occupancy', a: a.occupancyLines.length ? `${a.occupancyLines[0]} (estimated)` : 'Not published (unknown)', b: b.occupancyLines.length ? `${b.occupancyLines[0]} (estimated)` : 'Not published (unknown)' },
    { label: 'Verification', a: a.compared?.verification ?? '—', b: b.compared?.verification ?? '—' },
  ];
  return (
    <main style={{ padding: '20px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      <button onClick={onBack} style={backBtn}>← Back</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>{compareHeading(tray)}</h1>
      <p style={{ color: MUTED, fontSize: 14 }}>Deposit schedules are compared per plan — never added across collections. Occupancy is published text, not a confirmed date.</p>
      {/* Property names stay visible while scrolling the comparison
          (typography redesign §3): the name row sticks to the top of
          the viewport on every width, most valuably on mobile. */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, position: 'sticky', top: 0, zIndex: 5, background: SURFACE, padding: '8px 0' }}>
        {[a, b].map((c) => (
          <div key={c.key} style={cardStyle}>
            <h2 className="type-project-name" style={{ margin: '0 0 4px' }}>{c.label}</h2>
            <p style={{ fontSize: 13, color: MUTED, margin: 0 }}>{c.projectTitle} · {c.city ?? ''}</p>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
        {rows.map((r) => (
          <div key={r.label} style={{ background: SURFACE, border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px', fontSize: 14 }}>
            <strong className="type-label" style={{ color: FOREST_DARK, textTransform: 'uppercase', letterSpacing: 1 }}>{r.label}</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
              <span className={r.money ? 'findle-amount' : undefined} style={r.money ? { textAlign: 'right' } : undefined}>{r.a}</span>
              <span className={r.money ? 'findle-amount' : undefined} style={r.money ? { textAlign: 'right' } : undefined}>{r.b}</span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
        <button onClick={() => onFinance(a)} className="findle-btn-primary">Cash needed for {a.unitLabel ?? 'Plan A'} →</button>
        <button onClick={() => onFinance(b)} className="findle-btn-primary">Cash needed for {b.unitLabel ?? 'Plan B'} →</button>
        {/* Cross-journey (§3): Finance opens with these two projects and
            the default 20% down / 4.79% rate, and returns to this same
            comparison. The in-app "Cash needed" buttons above stay the
            per-plan finance path. */}
        <a
          href={buildFinanceCompareUrl({
            ids: [a.projectId, b.projectId],
            priceCents: a.priceCents ?? b.priceCents,
            downPct: 20,
            ratePct: 4.79,
            amortYears: 25,
          })}
          className="findle-btn-secondary"
        >
          Compare monthly costs →
        </a>
        <button onClick={onClear} className="findle-btn-secondary">Clear compare</button>
      </div>
      <p style={{ fontSize: 13, color: MUTED, marginTop: 12, lineHeight: 1.5 }}>
        Cash in the first 30 days comes from each builder&apos;s published deposit schedule; deposits
        count toward your down payment, not on top of it. “Confirm with builder” means the schedule
        or its due dates are not published — no figure is estimated. Monthly figures on Finance are
        estimates from the numbers you enter.
      </p>
    </main>
  );
}

// Cards lift off the warm-cream page (quiet luxury, 2026-11-28)
// via a taupe border + soft shadow — soft 18px corners, never a
// grey tint. Primary actions are soft forest green with off-white
// text; secondary actions are the off-white surface with a taupe
// border. (The comment above previously said pure white / #E8E2D9.)
const cardStyle: React.CSSProperties = { background: SURFACE, border: `1px solid ${LINE}`, borderRadius: 18, padding: 16, boxShadow: '0 1px 3px rgba(31,28,26,0.05), 0 12px 28px -18px rgba(47,79,62,0.25)' };
const primaryBtn: React.CSSProperties = { background: FOREST, color: SURFACE, border: 'none', borderRadius: 999, padding: '10px 16px', fontWeight: 700, cursor: 'pointer', fontSize: 15 };
const ghostBtn: React.CSSProperties = { background: SURFACE, color: INK, border: `1px solid ${LINE}`, borderRadius: 999, padding: '10px 16px', cursor: 'pointer', fontSize: 15 };
const backBtn: React.CSSProperties = { background: 'none', border: 'none', color: FOREST_DARK, cursor: 'pointer', fontSize: 14, padding: '4px 0', minHeight: 44 };

// Project photo with a graceful fallback: if the builder photo fails
// to load, show a labelled placeholder — never a broken-image box and
// never a branded card as a photo.
function ProjectPhoto({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div style={{ width: '100%', aspectRatio: '4 / 3', borderRadius: 12, background: TAUPE_SOFT, display: 'flex', alignItems: 'center', justifyContent: 'center', color: FAINT, fontSize: 13 }}>
        Photo not available
      </div>
    );
  }
  return <img decoding="async" src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 12, display: 'block' }} />;
}

// Compact header used on results views: the search field moves here
// after a search, with the original question visible and editable.
// --- Adaptive typing dropdown (Sam, Nov 27, 2026) -------------------------
// Shared by the home search field and the compact results header.
// Renders only when open AND there is at least one suggestion.
// Off-white card on the cream page: taupe border + soft shadow
// lifts it; the active row gets a sage tint.
// Plain suggestions only — no "most asked" labels, no counts.
interface SuggProps {
  open: boolean;
  active: number;
  items: Suggestion[];
  label: string;
  onHover: (i: number) => void;
  onPick: (s: Suggestion) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onFocus: () => void;
  onBlur: () => void;
}

function SuggestionDropdown({ sugg }: { sugg: SuggProps }) {
  if (!sugg.open || sugg.items.length === 0) return null;
  return (
    <div
      id="mf-suggestions"
      role="listbox"
      aria-label={sugg.label}
      style={{
        position: 'absolute', top: 'calc(100% + 8px)', left: 0, right: 0, zIndex: 30,
        background: SURFACE, border: `1px solid ${LINE}`, borderRadius: 16,
        boxShadow: '0 12px 32px rgba(31,28,26,0.16)', overflow: 'hidden',
        maxHeight: 'min(320px, 50vh)', overflowY: 'auto',
      }}
    >
      <div style={{ padding: '10px 16px 4px', fontSize: 12, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: FAINT }}>
        {sugg.label}
      </div>
      {sugg.items.map((s, i) => (
        <button
          key={`${s.kind}-${s.text}`}
          id={`mf-sugg-${i}`}
          role="option"
          aria-selected={sugg.active === i}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => sugg.onPick(s)}
          onMouseEnter={() => sugg.onHover(i)}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1,
            width: '100%', textAlign: 'left', padding: '10px 16px', cursor: 'pointer',
            background: sugg.active === i ? SAGE_TINT : SURFACE, border: 'none',
            fontSize: 15, color: INK,
          }}
        >
          <span>{s.kind === 'project' ? '⌂ ' : s.kind === 'completion' ? '→ ' : ''}{s.text}</span>
          {s.detail && <span style={{ fontSize: 13, color: FAINT }}>{s.detail}</span>}
        </button>
      ))}
    </div>
  );
}

function CompactSearchHeader({ tab, query, onTab, onQuery, onSubmit, sugg }: {
  tab: Tab;
  query: string;
  onTab: (t: Tab) => void;
  onQuery: (q: string) => void;
  onSubmit: () => void;
  sugg: SuggProps;
}) {
  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 20, background: PAGE_BG, padding: '10px 0 12px', borderBottom: `1px solid ${LINE}`, marginBottom: 14 }}>
      <div role="tablist" aria-label="Search mode" style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        {(['buy', 'rent', 'finance'] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            data-testid={`tab-${t}`}
            onClick={() => onTab(t)}
            style={{
              padding: '8px 16px', borderRadius: 999, cursor: 'pointer', fontSize: 14, fontWeight: 700, minHeight: 38,
              background: tab === t ? PILLAR_TAB[t].selectedBg : PILLAR_TAB[t].hintBg,
              color: tab === t ? PILLAR_TAB[t].selectedText : INK,
              border: `1px solid ${tab === t ? PILLAR_TAB[t].selectedBg : PILLAR_TAB[t].hintBorder}`,
              transition: 'background-color 150ms ease, color 150ms ease, border-color 150ms ease',
            }}
          >
            {t === 'buy' ? 'Buy' : t === 'rent' ? 'Rent' : 'Finance'}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
        style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 4, border: `1px solid ${LINE}`, borderRadius: 999, background: SURFACE, padding: 3, boxShadow: '0 1px 4px rgba(31,28,26,0.05)' }}
      >
        <label htmlFor="myfindle-search-compact" style={{ position: 'absolute', left: -9999 }}>Search Findle</label>
        <input
          id="myfindle-search-compact"
          data-testid="compact-search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={sugg.onKeyDown}
          onFocus={sugg.onFocus}
          onBlur={sugg.onBlur}
          role="combobox"
          aria-autocomplete="list"
          aria-controls="mf-suggestions"
          aria-expanded={sugg.open && sugg.items.length > 0}
          aria-activedescendant={sugg.active >= 0 ? `mf-sugg-${sugg.active}` : undefined}
          placeholder={PROMPTS[tab]}
          style={{ flex: 1, minWidth: 0, padding: '8px 12px', border: 'none', outline: 'none', fontSize: 16, color: CHARCOAL, background: 'transparent' }}
        />
        <button type="submit" style={{ background: FOREST, color: SURFACE, border: 'none', borderRadius: 999, padding: '8px 16px', fontWeight: 800, fontSize: 15, cursor: 'pointer', minHeight: 40, flexShrink: 0 }}>
          Search
        </button>
        <SuggestionDropdown sugg={sugg} />
      </form>
    </div>
  );
}

// --- Finance (Buy → Finance) ------------------------------------------------

function FinanceView({ home, projects, onSaveScenario, onBack, onAsk, onExploreBudget, searchHeader, initialFundsDollars }: {
  home: HomeChoice | null;
  projects: MyFindleProject[];
  onSaveScenario: (payload: any) => Promise<void>;
  onBack: () => void;
  onAsk: (text: string) => void;
  onExploreBudget?: (priceCents: number) => void;
  searchHeader?: React.ReactNode;
  // Savings carried from a finance-first question ("I have $80,000
  // saved") — pre-fills the funds input, editable like any other
  // assumption. Null/absent keeps the blank input (unchanged).
  initialFundsDollars?: number | null;
}) {
  const [localHome, setLocalHome] = useState<HomeChoice | null>(home);
  const [pickerQ, setPickerQ] = useState('');
  const [funds, setFunds] = useState(initialFundsDollars != null ? String(initialFundsDollars) : '');
  const [fundsDate, setFundsDate] = useState('');
  const [downPct, setDownPct] = useState('20');
  const [rate, setRate] = useState('');
  const [amort, setAmort] = useState('25');
  const [ftb, setFtb] = useState(false);
  const [intent, setIntent] = useState<'END_USER' | 'INVESTOR'>('END_USER');
  const [startDate, setStartDate] = useState('');
  const [paidRows, setPaidRows] = useState<{ amount: string; date: string; receipt: string }[]>([]);
  const [tax, setTax] = useState('');
  const [condo, setCondo] = useState('');
  const [utils, setUtils] = useState('');
  const [ins, setIns] = useState('');
  const [legal, setLegal] = useState('2000');
  const [devCharges, setDevCharges] = useState('');
  const [question, setQuestion] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  // Price-only plan (redesign, 2026-11-28): the visitor's entered price
  // stays editable here until a project is picked.
  const [priceEdit, setPriceEdit] = useState('');

  useEffect(() => { setLocalHome(home); }, [home]);
  useEffect(() => {
    if (initialFundsDollars != null) setFunds(String(initialFundsDollars));
  }, [initialFundsDollars]);
  useEffect(() => {
    if (home && home.projectId === '') setPriceEdit(home.priceCents !== null ? String(Math.round(home.priceCents / 100)) : '');
  }, [home]);

  const pickerResults = useMemo(() => {
    const q = pickerQ.trim().toLowerCase();
    if (!q) return [];
    return projects.filter((p) => [p.title, p.city, p.developer].filter(Boolean).join(' ').toLowerCase().includes(q)).slice(0, 8);
  }, [pickerQ, projects]);

  const result: PurchaseResult | null = useMemo(() => {
    if (!localHome) return null;
    const milestones: EngineMilestone[] = localHome.deposits.map((d) => {
      const resolved = resolveInstalments([d], localHome.priceCents).instalments[0];
      return {
        label: d.label ?? 'Deposit instalment',
        dueKind: 'days' as const,
        dueDays: d.dueDays ?? undefined,
        dueDate: null,
        dueLabel: d.label ?? 'Deposit instalment',
        amountCents: resolved ? resolved.amountCents : null,
        kind: 'dollars' as const,
        basisNote: localHome.unitId ? 'Verified unit schedule' : 'Project-level deposit schedule (as published)',
        paid: false,
      };
    });
    const input: PurchaseInput = {
      priceCents: localHome.priceCents,
      priceBasis: localHome.priceBasis,
      intent,
      municipality: localHome.city,
      depositMilestones: milestones,
      fundsCents: funds ? Math.round(Number(funds) * 100) : null,
      fundsDate: fundsDate || null,
      paidDeposits: paidRows
        .filter((r) => r.amount && Number(r.amount) > 0)
        .map((r) => ({ amountCents: Math.round(Number(r.amount) * 100), date: r.date || null, deductedFromFunds: false, label: r.receipt ? `Receipt: ${r.receipt}` : undefined })),
      plannedDownPct: downPct ? Number(downPct) : null,
      ratePct: rate ? Number(rate) : null,
      amortYears: amort ? Number(amort) : null,
      monthlyCosts: {
        taxCents: tax ? Math.round(Number(tax) * 100) : null,
        condoFeesCents: condo ? Math.round(Number(condo) * 100) : null,
        utilitiesCents: utils ? Math.round(Number(utils) * 100) : null,
        insuranceCents: ins ? Math.round(Number(ins) * 100) : null,
      },
      closingAdjustments: {
        legalCents: legal ? Math.round(Number(legal) * 100) : null,
        devChargesCents: devCharges ? Math.round(Number(devCharges) * 100) : null,
      },
      firstTimeBuyer: ftb,
      occupancyDate: null,
      finalClosingDate: null,
      occupancyDateStatus: localHome.occupancyStatus,
      closingDateStatus: 'unknown',
      startDate: startDate || null,
    };
    try {
      return calculatePurchase(input);
    } catch {
      return null;
    }
  }, [localHome, funds, fundsDate, downPct, rate, amort, ftb, intent, startDate, paidRows, tax, condo, utils, ins, legal, devCharges]);

  // Deposit timeline (redesign, 2026-11-28): each step shows the
  // payment due at that milestone AND the total deposits due by then.
  // Builder wording ("30 days after signing") is preserved until a
  // signing date turns the steps into real dates.
  const depositTimeline = useMemo(
    () => (localHome ? buildDepositTimeline(localHome.deposits, localHome.priceCents, startDate || null) : { rows: [], totalCents: 0 }),
    [localHome, startDate],
  );

  // Paid vs still due (typography redesign §3): deposits are paid in
  // schedule order, so the credited amount covers the earliest steps
  // first. A step is Paid when its running total sits inside what is
  // already credited, Partly paid when the credited amount lands
  // mid-step, Still due otherwise. The first not-fully-paid step is
  // the selected deposit date — it carries the motif node.
  const timelineStatuses = useMemo(() => {
    if (!result) return [] as ('Paid' | 'Partly paid' | 'Still due')[];
    const credited = result.creditedDepositsCents;
    let prev = 0;
    return depositTimeline.rows.map((row) => {
      const status: 'Paid' | 'Partly paid' | 'Still due' =
        row.runningTotalCents <= credited ? 'Paid' : prev >= credited ? 'Still due' : 'Partly paid';
      prev = row.runningTotalCents;
      return status;
    });
  }, [result, depositTimeline]);
  const nextDueTimelineIdx = timelineStatuses.findIndex((s) => s !== 'Paid');

  useEffect(() => {
    if (result) logEvent('buy_finance_completed', { complete: true, has_price: localHome?.priceCents !== null, has_deposits: (localHome?.deposits.length ?? 0) > 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result !== null]);

  // Phase 1 (Nov 27, 2026): cash-plan display values. The HST line is one
  // shared helper (no rebate amount when the basis is not stated).
  // Future scheduled deposits = the published schedule minus what is
  // already paid — due during construction, before closing day.
  const hstLine = result ? hstRebateLine(result) : null;
  const futureScheduledCents =
    result && result.depositTotalCents !== null
      ? result.depositTotalCents - result.creditedDepositsCents
      : null;

  return (
    <main style={{ padding: '12px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      {searchHeader}
      <button onClick={onBack} style={backBtn}>← Back</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>What cash do I need?</h1>
      <p style={{ color: MUTED, fontSize: 14, margin: '0 0 16px' }}>
        Planning estimates only — never an offer. Cash is shown by date; deposits already paid are credited. Occupancy and final closing dates are carried as <strong>unknown / estimated</strong> until the builder confirms them — nothing here invents a date.
      </p>

      {!localHome && (
        <section style={cardStyle}>
          <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Pick a project first</h2>
          <input value={pickerQ} onChange={(e) => setPickerQ(e.target.value)} placeholder="Search live projects — e.g. Brampton townhome" style={inputStyle} />
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {pickerResults.map((p) => (
              <button key={p.id} onClick={() => {
                const plan = p.depositPlans[0] ?? null;
                setLocalHome(buildHomeChoice(p, plan, null, []));
                setPickerQ('');
              }} style={{ textAlign: 'left', padding: 10, borderRadius: 10, background: SURFACE, border: `1px solid ${LINE}`, color: INK, cursor: 'pointer' }}>
                <strong>{p.title}</strong> — {p.priceCents !== null ? money(p.priceCents / 100) : 'Pricing TBA'} ({priceBasisLabel(p.priceBasis)})
              </button>
            ))}
          </div>
          <p style={{ fontSize: 13, color: FAINT }}>Or find a project from Buy search and tap “See my deposit timeline” — the plan, price, deposits and occupancy status carry over automatically.</p>
        </section>
      )}

      {localHome && (
        <>
          <section style={cardStyle}>
            <h2 className="type-project-name" style={{ margin: '0 0 6px' }}>{localHome.label}</h2>
            {localHome.projectId === '' ? (
              <>
                <p style={{ fontSize: 14, margin: '0 0 8px' }}>Price you entered — no project selected yet. Deposits and occupancy come from a project once you pick one.</p>
                <label className="type-label" style={{ display: 'block', marginBottom: 8 }}>Purchase price (CAD)
                  <span style={{ display: 'flex', gap: 8 }}>
                    <input value={priceEdit} onChange={(e) => setPriceEdit(e.target.value)} inputMode="decimal" placeholder="e.g. 850000" style={{ ...inputStyle, marginTop: 0, flex: 1 }} />
                    <button
                      onClick={() => {
                        const n = Number(priceEdit.replace(/[^0-9.]/g, ''));
                        if (Number.isFinite(n) && n > 0) {
                          setLocalHome({ ...localHome, priceCents: Math.round(n * 100), key: `price-only:${Math.round(n * 100)}`, label: `Home at ${money(n)}` });
                        }
                      }}
                      style={{ ...ghostBtn, alignSelf: 'center' }}
                    >
                      Update price
                    </button>
                  </span>
                </label>
                <button onClick={() => setLocalHome(null)} style={ghostBtn}>Pick a project instead</button>
              </>
            ) : (
              <p style={{ fontSize: 14, margin: '0 0 4px' }}>
                Price: <strong>{localHome.priceCents !== null ? money(localHome.priceCents / 100) : 'Pricing TBA'}</strong> ({priceBasisLabel(localHome.priceBasis)})
                {localHome.unitLabel ? ' — verified unit' : ' — project-level starting price'}
              </p>
            )}
            {localHome.sheetDate && (
              <p style={{ fontSize: 14, margin: '0 0 4px' }}>Source: verified builder sheet effective {localHome.sheetDate}.</p>
            )}
            <p style={{ fontSize: 14, margin: 0 }}>
              Occupancy: {localHome.occupancyLines.length ? `${localHome.occupancyLines[0]} — status: estimated (published text, not a confirmed date)` : 'Not published — status: unknown'} · Final closing: unknown.
            </p>
          </section>

          {/* Answer first (typography redesign §3): one question, one
              prominent answer — the same `result` memo as the full cash
              plan below, so the answer and the chart update together
              whenever an input changes. Assumptions sit directly
              beneath the result; calculation logic is untouched. */}
          {result && (
            <section style={{ ...cardStyle, marginTop: 12, borderColor: FOREST }} aria-label="Cash needed by closing">
              <p className="type-label" style={{ margin: '0 0 4px' }}>Cash needed by closing — {cashTotalLabel(result)}{result.incompleteTotal ? ' (incomplete estimate)' : ''}</p>
              <p className="type-featured-price" style={{ margin: '0 0 4px' }}>{result.totalPurchaseCashCents !== null ? formatCentsCAD(result.totalPurchaseCashCents) : 'Not published'}</p>
              <p style={{ fontSize: 15, margin: '0 0 10px' }}>Monthly mortgage {fmtMonthly(result.monthlyMortgageCents)}{result.monthlyMortgageCents === null ? ' — enter a rate below to estimate it' : ''}</p>
              {result.assumptions.map((a, i) => (
                <p key={i} className="type-label" style={{ margin: '2px 0' }}>Assumption: {a}</p>
              ))}
              {result.incompleteTotal && (
                <p style={{ color: '#B45309', fontSize: 14, margin: '6px 0 0' }}>Excluded costs: {result.incompleteCostReasons.join('; ')}</p>
              )}
            </section>
          )}

          <section style={{ ...cardStyle, marginTop: 12 }}>
            <h2 className="type-project-name" style={{ margin: '0 0 10px' }}>Your numbers</h2>
            <div style={{ display: 'grid', gap: 10 }}>
              <label className="type-label">Savings available now (CAD)<input value={funds} onChange={(e) => setFunds(e.target.value)} inputMode="decimal" placeholder="e.g. 150000" style={inputStyle} /></label>
              <label className="type-label">Balance measured on<input type="date" value={fundsDate} onChange={(e) => setFundsDate(e.target.value)} style={inputStyle} /></label>
              <label className="type-label">Planned down payment (%)<input value={downPct} onChange={(e) => setDownPct(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
              <label className="type-label">Mortgage rate (%) — enter the rate your lender quoted (illustrative only)<input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" placeholder="e.g. 4.79" style={inputStyle} /></label>
              <label className="type-label">Amortization (years)<input value={amort} onChange={(e) => setAmort(e.target.value)} inputMode="numeric" style={inputStyle} /></label>
              <label className="type-label">Signing / schedule start date (turns “30 days after signing” into real dates)<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={inputStyle} /></label>
              <label className="type-label" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={ftb} onChange={(e) => setFtb(e.target.checked)} /> First-time buyer
              </label>
              <label className="type-label">Buying as
                <select value={intent} onChange={(e) => setIntent(e.target.value as 'END_USER' | 'INVESTOR')} style={inputStyle}>
                  <option value="END_USER">To live in</option><option value="INVESTOR">Investment</option>
                </select>
              </label>
            </div>
          </section>

          <section style={{ ...cardStyle, marginTop: 12 }}>
            <h2 className="type-project-name" style={{ margin: '0 0 6px' }}>Deposits already paid</h2>
            <p style={{ fontSize: 13, color: MUTED, margin: '0 0 10px' }}>Credited toward the purchase — enter each with its date and receipt reference. (Or leave empty; deal-file deposits can be linked later.)</p>
            {paidRows.map((r, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                <input value={r.amount} onChange={(e) => setPaidRows((rows) => rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} inputMode="decimal" placeholder="Amount (CAD)" style={inputStyle} />
                <input type="date" value={r.date} onChange={(e) => setPaidRows((rows) => rows.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} style={inputStyle} />
                <input value={r.receipt} onChange={(e) => setPaidRows((rows) => rows.map((x, j) => (j === i ? { ...x, receipt: e.target.value } : x)))} placeholder="Receipt / reference" style={{ ...inputStyle, gridColumn: '1 / -1' }} />
              </div>
            ))}
            <button onClick={() => setPaidRows((rows) => [...rows, { amount: '', date: '', receipt: '' }])} style={ghostBtn}>+ Add a paid deposit</button>
          </section>

          <section style={{ ...cardStyle, marginTop: 12 }}>
            <h2 className="type-project-name" style={{ margin: '0 0 10px' }}>Monthly costs &amp; closing (CAD / month unless noted)</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="type-label">Property tax<input value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal" placeholder="e.g. 450" style={inputStyle} /></label>
              <label className="type-label">Condo fees<input value={condo} onChange={(e) => setCondo(e.target.value)} inputMode="decimal" placeholder="e.g. 0" style={inputStyle} /></label>
              <label className="type-label">Utilities<input value={utils} onChange={(e) => setUtils(e.target.value)} inputMode="decimal" placeholder="e.g. 200" style={inputStyle} /></label>
              <label className="type-label">Insurance<input value={ins} onChange={(e) => setIns(e.target.value)} inputMode="decimal" placeholder="e.g. 120" style={inputStyle} /></label>
              <label className="type-label">Legal (closing, estimate)<input value={legal} onChange={(e) => setLegal(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
              <label className="type-label">Development charges<input value={devCharges} onChange={(e) => setDevCharges(e.target.value)} inputMode="decimal" placeholder="if known" style={inputStyle} /></label>
            </div>
          </section>

          {result && (
            <section style={{ ...cardStyle, marginTop: 12, borderColor: FOREST }}>
              <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Your cash plan {result.incompleteTotal && <span style={{ color: '#B45309', fontSize: 14 }}>(Incomplete estimate)</span>}</h2>
              {result.incompleteTotal && <p style={{ color: '#B45309', fontSize: 14 }}>Excluded costs: {result.incompleteCostReasons.join('; ')}</p>}
              {/* Phase 1 (Nov 27, 2026): every figure is exact cents
                  (formatCentsCAD) so the lines below sum to the total.
                  Unknowns read "Not published", never $0 and never "—".
                  Deposits already paid are credited once: the remaining
                  down payment excludes them, and the closing-day figure
                  excludes future scheduled deposits (paid during
                  construction, before closing day). */}
              <div style={{ display: 'grid', gap: 8, fontSize: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}><span>{cashTotalLabel(result)}</span><strong className="type-featured-price">{result.totalPurchaseCashCents !== null ? formatCentsCAD(result.totalPurchaseCashCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Planned down payment{result.plannedDownPct !== null ? ` (${result.plannedDownPct}%)` : ''}</span><strong className="findle-amount">{result.plannedDownCents !== null ? formatCentsCAD(result.plannedDownCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Deposits already paid (credited)</span><strong className="findle-amount">{formatCentsCAD(result.creditedDepositsCents)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Remaining down payment</span><strong className="findle-amount">{result.additionalDownCents !== null ? formatCentsCAD(result.additionalDownCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Deposit total (scheduled)</span><strong className="findle-amount">{result.depositTotalCents !== null ? formatCentsCAD(result.depositTotalCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Future scheduled deposits (due before closing)</span><strong className="findle-amount">{futureScheduledCents !== null ? formatCentsCAD(futureScheduledCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Cash still to pay from today</span><strong className="findle-amount">{result.additionalClosingCashCents !== null ? formatCentsCAD(result.additionalClosingCashCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Cash due on closing day</span><strong className="findle-amount">{result.closingDayCashCents !== null ? formatCentsCAD(result.closingDayCashCents) : 'Not published'}</strong></div>
                {result.closingDayCashCents !== null && result.closingDayDownBalanceCents !== null && (
                  <p style={{ fontSize: 13, color: MUTED, margin: 0 }}>On closing day: down-payment balance {formatCentsCAD(result.closingDayDownBalanceCents)} + closing costs {formatCentsCAD(result.closingCosts.estimatedClosingCents)}. Future deposits are paid during construction, before closing day — never counted twice.</p>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Monthly mortgage</span><strong className="findle-amount">{fmtMonthly(result.monthlyMortgageCents)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Monthly cost of owning</span><strong className="findle-amount">{fmtMonthly(result.monthlyOwnership.totalCents)}{result.monthlyOwnership.partial ? ' (partial — some costs missing)' : ''}</strong></div>
              </div>

              <h3 className="type-label" style={{ fontWeight: 700, margin: '16px 0 6px' }}>How this adds up</h3>
              <div style={{ display: 'grid', gap: 6, fontSize: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Planned down payment</span><strong className="findle-amount">{result.plannedDownCents !== null ? formatCentsCAD(result.plannedDownCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Land transfer tax (Ontario)</span><strong className="findle-amount">{formatCentsCAD(result.closingCosts.landTransferTaxCents)}</strong></div>
                {result.closingCosts.lttRebateCents > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Less: first-time buyer LTT rebate</span><strong className="findle-amount">−{formatCentsCAD(result.closingCosts.lttRebateCents)}</strong></div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Legal &amp; disbursements</span><strong className="findle-amount">{formatCentsCAD(result.closingCosts.legalAndDisbursementsCents)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Development charges</span><strong className="findle-amount">{result.closingCosts.devChargesCents !== null ? formatCentsCAD(result.closingCosts.devChargesCents) : 'Not published'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Other closing adjustments</span><strong className="findle-amount">{result.closingCosts.otherAdjustmentsCents !== null ? formatCentsCAD(result.closingCosts.otherAdjustmentsCents) : 'Not published'}</strong></div>
                {result.closingCosts.municipalLttCents !== null && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Toronto municipal land transfer tax</span><strong className="findle-amount">{formatCentsCAD(result.closingCosts.municipalLttCents)}</strong></div>
                )}
                {result.closingCosts.creditsCents > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Less: credits</span><strong className="findle-amount">−{formatCentsCAD(result.closingCosts.creditsCents)}</strong></div>
                )}
                {result.countedIncentivesCents > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Less: confirmed incentives</span><strong className="findle-amount">−{formatCentsCAD(result.countedIncentivesCents)}</strong></div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${LINE}`, paddingTop: 6 }}><span><strong>{cashTotalLabel(result)}</strong></span><strong className="findle-amount">{result.totalPurchaseCashCents !== null ? formatCentsCAD(result.totalPurchaseCashCents) : 'Not published'}</strong></div>
              </div>
              <p style={{ fontSize: 13, color: MUTED, margin: '8px 0 0' }}>Unknown items are counted as $0 in the arithmetic above and listed under Excluded costs — the total is a subtotal until they are confirmed.</p>

              <h3 className="type-label" style={{ fontWeight: 700, margin: '16px 0 6px' }}>HST rebate</h3>
              <p style={{ fontSize: 14, margin: 0 }}>{hstLine ? hstLine.text : ''}</p>

              {/* Deposit timeline (redesign, 2026-11-28): a cash-needed-
                  by-date graph when a documented schedule exists, with
                  a readable table beneath it. Each step shows the
                  payment due at that milestone AND the total deposits
                  due by then. Builder wording is kept until a signing
                  date is entered above — then the steps resolve to
                  real dates. */}
              <h3 className="type-label" style={{ fontWeight: 700, margin: '16px 0 6px' }}>Deposit timeline</h3>
              {depositTimeline.rows.length === 0 ? (
                <p style={{ fontSize: 14, margin: '0 0 6px' }}>No published deposit schedule for this home — deposit steps will appear here once a project with a published schedule is picked. The cash plan below still covers the down payment and closing costs.</p>
              ) : (
                <>
                  <p className="type-label" style={{ margin: '0 0 8px' }}>
                    Paid so far <strong className="findle-amount">{formatCentsCAD(result.creditedDepositsCents)}</strong> · Still due <strong className="findle-amount">{futureScheduledCents !== null ? formatCentsCAD(futureScheduledCents) : 'Not published'}</strong>
                  </p>
                  <div style={{ display: 'grid', gap: 8, marginBottom: 10 }} role="img" aria-label={`Deposit timeline: ${depositTimeline.rows.length} steps totalling ${hmcFmtCents(depositTimeline.totalCents)}`}>
                    {depositTimeline.rows.map((row, i) => (
                      <div key={i}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {i === nextDueTimelineIdx && <span className="findle-motif-node is-selected" aria-hidden />}
                            {row.dueText} · {timelineStatuses[i]}
                          </span>
                          <span className="findle-amount" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{hmcFmtCents(row.amountCents)} due · <strong>{hmcFmtCents(row.runningTotalCents)}</strong> total</span>
                        </div>
                        <div style={{ height: 10, background: TAUPE_SOFT, borderRadius: 999, overflow: 'hidden', marginTop: 2 }}>
                          <div style={{ height: '100%', width: `${Math.max(2, (row.runningTotalCents / Math.max(1, depositTimeline.totalCents)) * 100)}%`, background: FOREST, borderRadius: 999 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                    <thead><tr style={{ textAlign: 'left', color: FAINT }}><th style={{ padding: '4px 0' }}>Due</th><th style={{ padding: '4px 0' }}>Status</th><th style={{ padding: '4px 0', textAlign: 'right' }}>Payment due</th><th style={{ padding: '4px 0', textAlign: 'right' }}>Total due by then</th></tr></thead>
                    <tbody>
                      {depositTimeline.rows.map((row, i) => (
                        <tr key={i} style={{ borderTop: `1px solid ${LINE}` }}>
                          <td style={{ padding: '6px 0' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              {i === nextDueTimelineIdx && <span className="findle-motif-node is-selected" aria-hidden />}
                              {row.dueText}
                            </span>
                          </td>
                          <td style={{ padding: '6px 0' }}>{timelineStatuses[i]}</td>
                          <td className="findle-amount" style={{ padding: '6px 0', textAlign: 'right' }}>{hmcFmtCents(row.amountCents)}</td>
                          <td className="findle-amount" style={{ padding: '6px 0', textAlign: 'right' }}>{hmcFmtCents(row.runningTotalCents)}</td>
                        </tr>
                      ))}
                      <tr style={{ borderTop: `1px solid ${FOREST}` }}>
                        <td style={{ padding: '6px 0' }}><strong>Total deposits</strong></td>
                        <td style={{ padding: '6px 0' }} />
                        <td style={{ padding: '6px 0', textAlign: 'right' }} />
                        <td className="findle-amount" style={{ padding: '6px 0', textAlign: 'right' }}><strong>{hmcFmtCents(depositTimeline.totalCents)}</strong></td>
                      </tr>
                    </tbody>
                  </table>
                  <p style={{ fontSize: 13, color: MUTED, margin: '6px 0 0' }}>
                    {startDate ? 'Dates above are the signing date plus each step’s due days.' : 'Due wording is the builder’s own (“30 days after signing”) until you enter a signing date above — then these steps become real dates.'}
                  </p>
                </>
              )}

              <h3 className="type-label" style={{ fontWeight: 700, margin: '16px 0 6px' }}>Cash due by date</h3>
              {result.ledger.length === 0 && <p style={{ fontSize: 14 }}>No dated cash events yet — enter a signing date and savings to build the timeline.</p>}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <tbody>
                  {result.ledger.map((row, i) => (
                    <tr key={i} style={{ borderTop: `1px solid ${LINE}` }}>
                      <td style={{ padding: '6px 0' }}>{row.dateLabel}</td>
                      <td style={{ padding: '6px 0' }}>{row.label}</td>
                      <td style={{ padding: '6px 0', textAlign: 'right' }}>{row.amountCents !== null ? formatCentsCAD(row.amountCents) : 'Not published'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.completeness.missing.length > 0 && (
                <p style={{ fontSize: 13, color: MUTED }}>Still needed for a complete plan: {result.completeness.missing.join('; ')}.</p>
              )}
              {result.warnings.map((w, i) => (<p key={i} style={{ fontSize: 13, color: '#B45309' }}>{w}</p>))}
              {result.assumptions.map((a, i) => (<p key={i} style={{ fontSize: 12, color: FAINT }}>Assumption: {a}</p>))}
              {localHome.priceCents !== null && onExploreBudget && (
                <button onClick={() => onExploreBudget(localHome.priceCents as number)} style={{ ...ghostBtn, marginTop: 12 }}>
                  See projects within this budget ({money(localHome.priceCents / 100)}) →
                </button>
              )}
            </section>
          )}

          <section style={{ ...cardStyle, marginTop: 12 }}>
            <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Ask about this specific plan</h2>
            <form onSubmit={(e) => { e.preventDefault(); if (question.trim()) { onAsk(question.trim()); setQuestion(''); } }}>
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={`e.g. Is the deposit schedule for ${localHome.unitLabel ?? localHome.label} still current?`}
                style={inputStyle}
              />
              <button type="submit" style={{ ...primaryBtn, marginTop: 10 }}>Ask a Findle Expert</button>
            </form>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button
                onClick={async () => {
                  await onSaveScenario({
                    kind: 'finance_scenario',
                    refId: `fin-${localHome.key}-${Date.now()}`,
                    title: `Cash plan — ${localHome.label}`,
                    savedPayload: {
                      projectId: localHome.projectId, projectTitle: localHome.projectTitle,
                      priceCents: localHome.priceCents, priceBasis: localHome.priceBasis,
                      occupancyStatus: localHome.occupancyStatus,
                      occupancyLines: localHome.occupancyLines,
                      totalPurchaseCashCents: result?.totalPurchaseCashCents ?? null,
                    },
                  });
                  setSavedMsg('Scenario saved to your account.');
                }}
                style={primaryBtn}
              >
                Save this scenario
              </button>
              {savedMsg && <span style={{ fontSize: 13, color: FOREST_DARK, alignSelf: 'center' }}>{savedMsg}</span>}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

// --- Rent --------------------------------------------------------------------

// One shared sample-rental card (typography redesign §3, used by the
// home preview and the full Rent list so the two can never drift):
// monthly rent leads — featured price with /month smaller on the same
// baseline — then address + neighbourhood, beds / baths / parking on
// one row, availability on its own line. "Sample listing" is visible
// on EVERY sample property in the neutral .type-sample-label treatment
// — never cyan. Flex column + margin-top:auto pins the action to the
// card foot, so "Request a showing" stays aligned even when an address
// wraps to two lines.
function RentalCard({ rental, testId, primaryLabel, onPrimary, secondaryLabel, onSecondary }: {
  rental: SampleRental;
  testId?: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  const r = rental;
  return (
    <article style={{ ...cardStyle, display: 'flex', flexDirection: 'column' }} data-testid={testId}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, display: 'flex', alignItems: 'baseline', gap: 4 }}>
          <span className="type-featured-price">${r.monthlyRent.toLocaleString('en-CA')}</span>
          <span className="type-label">/month</span>
        </p>
        <span className="type-sample-label" style={{ border: `1px solid ${LINE}`, borderRadius: 6, padding: '3px 7px', whiteSpace: 'nowrap' }}>Sample listing</span>
      </div>
      <h3 className="type-project-name" style={{ margin: '10px 0 2px' }}>{r.address}</h3>
      <p className="type-label" style={{ margin: '0 0 6px', color: MUTED }}>{r.area}, {r.city} · {r.type} · {r.sqft.toLocaleString()} sq ft</p>
      <p className="type-label" style={{ margin: '0 0 2px', color: MUTED }}>{r.beds} bed · {r.baths} bath · {r.parking}</p>
      <p className="type-label" style={{ margin: '0 0 6px', color: MUTED }}>Available {r.availableDate}</p>
      <p className="type-label" style={{ margin: '0 0 12px', color: MUTED }}>
        {r.listerType === 'realtor' ? 'Listed by a Realtor' : 'Listed by the owner'} · {r.pets}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto' }}>
        <button onClick={onPrimary} className="findle-btn-primary">{primaryLabel}</button>
        {secondaryLabel && onSecondary && <button onClick={onSecondary} className="findle-btn-secondary">{secondaryLabel}</button>}
      </div>
    </article>
  );
}

function RentList({ results, query, noMatchCity, rentCity, setRentCity, rentMax, setRentMax, rentBeds, setRentBeds, rentMoveDate, setRentMoveDate, rentMustHaves, setRentMustHaves, compareIds, onToggleCompare, onOpen, onBuyInstead, onBack, searchHeader }: {
  results: SampleRental[];
  query: string;
  noMatchCity: string | null;
  rentCity: 'All' | 'Brampton' | 'Mississauga';
  setRentCity: (c: 'All' | 'Brampton' | 'Mississauga') => void;
  rentMax: number;
  setRentMax: (n: number) => void;
  rentBeds: number;
  setRentBeds: (n: number) => void;
  rentMoveDate: string;
  setRentMoveDate: (d: string) => void;
  rentMustHaves: RentMustHave[];
  setRentMustHaves: (h: RentMustHave[]) => void;
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  onOpen: (r: SampleRental) => void;
  onBuyInstead: (r: SampleRental) => void;
  onBack: () => void;
  searchHeader: React.ReactNode;
}) {
  const toggleMustHave = (h: RentMustHave) => setRentMustHaves(rentMustHaves.includes(h) ? rentMustHaves.filter((x) => x !== h) : [...rentMustHaves, h]);
  const compared = results.filter((r) => compareIds.includes(r.id));
  const activeCriteria = [
    query.trim() ? `“${query.trim()}”` : null,
    rentCity !== 'All' ? rentCity : null,
    rentBeds > 0 ? `${rentBeds}+ beds` : null,
    rentMax < 4000 ? `under ${formatRent(rentMax)}` : null,
    rentMoveDate ? `move by ${rentMoveDate}` : null,
    ...rentMustHaves.map((h) => mustHaveLabel(h)),
  ].filter((c): c is string => c !== null);
  return (
    <main style={{ padding: '12px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      {searchHeader}
      <button onClick={onBack} style={backBtn}>← Back</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>Rent — fixed-rent homes</h1>
      <p style={{ color: MUTED, fontSize: 15, margin: '0 0 16px' }}>
        <span className="type-sample-label">Sample listings</span> — invented sample data for Brampton and Mississauga. Fixed rent only; no bidding. Listing is free; renters pay no platform fee.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, alignItems: 'end' }}>
        <div>
          <span className="type-label" style={{ display: 'block', marginBottom: 4 }}>City</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['All', 'Brampton', 'Mississauga'] as const).map((c) => (
              <button key={c} onClick={() => setRentCity(c)} aria-pressed={rentCity === c} style={{ padding: '8px 14px', borderRadius: 999, cursor: 'pointer', fontWeight: 700, minHeight: 44, background: rentCity === c ? FOREST : SURFACE, color: rentCity === c ? SURFACE : INK, border: `1px solid ${rentCity === c ? FOREST : LINE}` }}>{c}</button>
            ))}
          </div>
        </div>
        <label className="type-label">Bedrooms
          <select value={rentBeds} onChange={(e) => setRentBeds(Number(e.target.value))} aria-label="Bedrooms" style={{ ...inputStyle, width: 'auto', marginTop: 4 }}>
            <option value={0}>Any beds</option><option value={2}>2+ beds</option><option value={3}>3+ beds</option><option value={4}>4+ beds</option>
          </select>
        </label>
        <label className="type-label">Max rent
          <select value={rentMax} onChange={(e) => setRentMax(Number(e.target.value))} aria-label="Max rent" style={{ ...inputStyle, width: 'auto', marginTop: 4 }}>
            <option value={4000}>Any rent</option><option value={2400}>Under $2,400</option><option value={2600}>Under $2,600</option><option value={3000}>Under $3,000</option>
          </select>
        </label>
        <label className="type-label">Move by
          <input type="date" value={rentMoveDate} onChange={(e) => setRentMoveDate(e.target.value)} aria-label="Move by date" style={{ ...inputStyle, width: 'auto', marginTop: 4 }} />
        </label>
        <div>
          <span className="type-label" style={{ display: 'block', marginBottom: 4 }}>Must-haves</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['parking', 'pets', 'utilities-included'] as const).map((h) => (
              <button key={h} onClick={() => toggleMustHave(h)} aria-pressed={rentMustHaves.includes(h)} style={{ padding: '8px 14px', borderRadius: 999, cursor: 'pointer', fontWeight: 700, minHeight: 44, background: rentMustHaves.includes(h) ? FOREST : SURFACE, color: rentMustHaves.includes(h) ? SURFACE : INK, border: `1px solid ${rentMustHaves.includes(h) ? FOREST : LINE}` }}>{mustHaveLabel(h)}</button>
            ))}
          </div>
        </div>
      </div>
      {(rentMoveDate || rentMustHaves.length > 0) && (
        <p style={{ fontSize: 13, color: MUTED, margin: '0 0 12px' }}>
          {rentMoveDate ? `Showing homes available on or before ${rentMoveDate}. ` : ''}
          {rentMustHaves.length > 0 ? `Must-haves: ${rentMustHaves.map((h) => mustHaveLabel(h)).join(', ')} — taken from each listing's own published details. ` : ''}
          <button onClick={() => { setRentMoveDate(''); setRentMustHaves([]); }} style={{ background: 'none', border: 'none', color: FOREST_DARK, cursor: 'pointer', fontWeight: 700, padding: 0 }}>Clear move date &amp; must-haves</button>
        </p>
      )}
      {results.length === 0 ? (
        <section style={cardStyle} aria-live="polite">
          <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>No sample rentals match — your search is kept</h2>
          {noMatchCity ? (
            <p style={{ fontSize: 14, margin: '0 0 8px' }}>
              No sample rentals in <strong>{noMatchCity}</strong> yet. Samples cover Brampton and Mississauga only, and there is no live rental inventory yet — so nothing in {noMatchCity} can be shown instead of substituting a different city.
            </p>
          ) : (
            <p style={{ fontSize: 14, margin: '0 0 8px' }}>No SAMPLE rentals match those filters. Nothing was substituted — no over-budget home, no different city.</p>
          )}
          <p style={{ fontSize: 14, color: MUTED, margin: '0 0 12px' }}>
            Your search: {activeCriteria.length > 0 ? activeCriteria.join(' · ') : 'all sample rentals'}.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => { setRentCity('All'); setRentBeds(0); setRentMax(4000); setRentMoveDate(''); setRentMustHaves([]); }} style={{ ...primaryBtn, minHeight: 44 }}>See all sample rentals</button>
            {rentMax < 4000 && <button onClick={() => setRentMax(4000)} style={{ ...ghostBtn, minHeight: 44 }}>Raise the budget cap</button>}
            {rentBeds > 0 && <button onClick={() => setRentBeds(0)} style={{ ...ghostBtn, minHeight: 44 }}>Drop the bedroom minimum</button>}
            {rentMoveDate && <button onClick={() => setRentMoveDate('')} style={{ ...ghostBtn, minHeight: 44 }}>Drop the move-by date</button>}
          </div>
          <p style={{ fontSize: 13, color: FAINT, margin: '12px 0 0' }}>
            Live rentals in {noMatchCity ?? 'more Ontario cities'} need the PropTx live inventory feed — not connected yet. When it arrives, this same search will run against live listings.
          </p>
        </section>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>{results.length} sample rental{results.length === 1 ? '' : 's'} match{results.length === 1 ? 'es' : ''}.</p>
            <button onClick={() => { if (results[0]) onBuyInstead(results[0]); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: FOREST_DARK, fontWeight: 700, fontSize: 14, textDecoration: 'underline' }}>Could I buy instead? →</button>
            <a href="/list-rental" style={{ color: FOREST_DARK, fontWeight: 700, fontSize: 14 }}>List a rental →</a>
          </div>
          <div className="mf-results-grid">
            {results.map((r) => (
              <div key={r.id} style={{ display: 'flex', flexDirection: 'column' }}>
                <RentalCard rental={r} primaryLabel="Request a showing" onPrimary={() => onOpen(r)} />
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginTop: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={compareIds.includes(r.id)} onChange={() => onToggleCompare(r.id)} disabled={!compareIds.includes(r.id) && compareIds.length >= 3} />
                  Compare this rental {compareIds.length >= 3 && !compareIds.includes(r.id) ? '(pick up to 3)' : ''}
                </label>
              </div>
            ))}
          </div>
          {compared.length >= 2 && (
            <section style={{ ...cardStyle, marginTop: 16 }} aria-live="polite">
              <h2 className="type-project-name" style={{ margin: '0 0 4px' }}>Compare rentals</h2>
              <p style={{ fontSize: 13, color: MUTED, margin: '0 0 12px' }}>
                <span className="type-sample-label">Sample listings</span> — every figure below is the listing's own published sample value.
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: '8px 10px 8px 0', borderBottom: `1px solid ${LINE}` }}> </th>
                      {compared.map((r) => (
                        <th key={r.id} style={{ textAlign: 'left', padding: '8px 10px', borderBottom: `1px solid ${LINE}` }}>{r.address}<br /><span style={{ fontWeight: 400, color: MUTED, fontSize: 13 }}>{r.area}, {r.city}</span></th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rentalCompareRows(compared).map((row) => (
                      <tr key={row.label}>
                        <th style={{ textAlign: 'left', padding: '8px 10px 8px 0', borderBottom: `1px solid ${LINE}`, color: MUTED, fontWeight: 600 }}>{row.label}</th>
                        {row.values.map((v, i) => (
                          <td key={i} style={{ padding: '8px 10px', borderBottom: `1px solid ${LINE}`, verticalAlign: 'top' }}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p style={{ fontSize: 13, color: FAINT, margin: '10px 0 0' }}>Availability, utility inclusions and parking are as published on each sample — anything not published says so on the listing, never guessed.</p>
            </section>
          )}
          {compared.length === 1 && (
            <p style={{ fontSize: 13, color: MUTED }}>Tick one more rental to compare rent, utilities, parking and availability side by side.</p>
          )}
        </>
      )}
    </main>
  );
}

function RentalDetail({ rental, slotId, setSlotId, user, onRequestViewing, onSaveRental, onApply, onRentVsBuy, onBack }: {
  rental: SampleRental;
  slotId: string | null;
  setSlotId: (id: string | null) => void;
  user: { id: string; email?: string } | null;
  onRequestViewing: () => void;
  onSaveRental: () => void;
  onApply: () => void;
  onRentVsBuy: () => void;
  onBack: () => void;
}) {
  const [showApply, setShowApply] = useState(false);
  return (
    <main style={{ padding: '20px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      <button onClick={onBack} style={backBtn}>← Back to rentals</button>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
        <h1 className="type-page-title" style={{ margin: 0 }}>{rental.address}</h1>
        <span className="type-sample-label" style={{ border: `1px solid ${LINE}`, borderRadius: 6, padding: '3px 7px' }}>Sample listing</span>
      </div>
      <p className="type-label" style={{ color: MUTED }}>{rental.area}, {rental.city} · {rental.type} · {rental.beds} bed · {rental.baths} bath · {rental.sqft.toLocaleString()} sq ft</p>
      <p style={{ margin: '6px 0', display: 'flex', alignItems: 'baseline', gap: 4 }}>
        <span className="type-featured-price">${rental.monthlyRent.toLocaleString('en-CA')}</span>
        <span className="type-label">/month</span>
      </p>
      <p className="type-label" style={{ color: MUTED }}>Available {rental.availableDate}</p>
      <p style={{ fontSize: 14, background: SAGE_TINT, border: `1px solid ${FOREST}`, borderRadius: 10, padding: '10px 12px' }}>{listerDisclosure(rental)}</p>

      <section style={cardStyle}>
        <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>About this home</h2>
        <p style={{ fontSize: 14, margin: '0 0 6px' }}>Parking: {rental.parking} · Pets: {rental.pets}</p>
        <p style={{ fontSize: 14, margin: '0 0 6px' }}>Utilities: {rental.utilitiesIncluded}</p>
        <p style={{ fontSize: 14, margin: 0 }}>Amenities: {rental.amenities.join(' · ')}</p>
        <p className="type-sample-label" style={{ margin: '8px 0 0' }}>Sample photo placeholder — no photo was supplied for this sample listing. Real listings will carry real photos, never a branded card as a photo.</p>
      </section>

      <section style={{ ...cardStyle, marginTop: 12 }}>
        <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Preview a viewing</h2>
        <p style={{ fontSize: 13, color: MUTED, margin: '0 0 10px' }}>Sample times for this preview listing — requesting one is simulated; no real viewing is booked and no one is contacted.</p>
        <div style={{ display: 'grid', gap: 8 }}>
          {rental.viewingSlots.map((s) => (
            <button
              key={s.id}
              onClick={() => setSlotId(slotId === s.id ? null : s.id)}
              aria-pressed={slotId === s.id}
              style={{
                textAlign: 'left', padding: 12, borderRadius: 10, cursor: 'pointer', fontSize: 15,
                background: slotId === s.id ? SAGE_TINT : SURFACE,
                border: `1px solid ${slotId === s.id ? FOREST : LINE}`, color: INK,
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button onClick={onRequestViewing} className="findle-btn-primary">Request this viewing</button>
          <button onClick={onSaveRental} className="findle-btn-secondary">Save rental</button>
          <button onClick={onRentVsBuy} className="findle-btn-secondary">Compare renting vs buying →</button>
        </div>
        <p style={{ fontSize: 13, color: FAINT, margin: '10px 0 0' }}>
          {user ? 'Signed in — your request goes straight to My Findle.' : 'Guest — we will ask you to sign in, then bring you back here with this time still picked.'}
        </p>
      </section>

      <section style={{ ...cardStyle, marginTop: 12 }}>
        <h2 className="type-project-name" style={{ margin: '0 0 6px' }}>Apply for this rental</h2>
        <p style={{ fontSize: 13, color: MUTED, margin: '0 0 10px' }}>
          Draft application — the question set is pending Ontario legal review (tenancy, human-rights, privacy). No SIN, no card details, ever.
        </p>
        {!showApply ? (
          <button onClick={() => { setShowApply(true); onApply(); }} className="findle-btn-primary">Start application</button>
        ) : (
          <RentalApplicationForm rental={rental} user={user} />
        )}
      </section>

      <section style={{ ...cardStyle, marginTop: 12 }}>
        <h2 className="type-project-name" style={{ margin: '0 0 6px' }}>Ask a question</h2>
        <p style={{ fontSize: 13, color: MUTED, margin: '0 0 10px' }}>
          A question is not a reservation, and not a confirmed showing — it is a question, saved on your account. This is a sample listing, so no lister is notified; a reply becomes possible once live listings and the lister inbox arrive.
        </p>
        <RentalQuestionForm rental={rental} user={user} />
      </section>
    </main>
  );
}

function RentalQuestionForm({ rental, user }: { rental: SampleRental; user: { id: string; email?: string } | null }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [question, setQuestion] = useState('');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sent, setSent] = useState<{ rentalTitle: string; question: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!serviceConsent) { setMsg('Service consent is required — without it no question is sent.'); return; }
    const payload = {
      rentalId: rental.id,
      rentalTitle: `${rental.address}, ${rental.city}`,
      question,
      contactName: name,
      contactEmail: email,
      serviceConsent: true,
    };
    if (!user) {
      const res = await fetch('/api/my-findle/pending', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ask_rental_question', destination: '/', payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.token) {
        window.location.href = `/sign-in?next=${encodeURIComponent(`/?resume=${data.token}`)}`;
      } else setMsg('Could not save your question. Please sign in first, then try again.');
      return;
    }
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const res = await fetch('/api/my-findle/rental-questions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok) {
      setSent({ rentalTitle: payload.rentalTitle, question });
      setMsg('Question saved on your account — see it in My Findle.');
    } else setMsg(out?.error ?? 'Could not send the question.');
  }

  if (sent) {
    return (
      <div role="status" style={{ fontSize: 14 }}>
        <p style={{ margin: '0 0 6px' }}><strong>Sent — what was sent:</strong></p>
        <p style={{ margin: '0 0 6px' }}>About <strong>{sent.rentalTitle}</strong> (SAMPLE listing)</p>
        <p style={{ margin: '0 0 6px' }}>“{sent.question}”</p>
        <p style={{ margin: 0, color: MUTED, fontSize: 13 }}>Next step: your question is saved on your account. No lister was notified — this is a sample listing. A reply becomes possible once live listings and the lister inbox arrive.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
      <label className="type-label">Full name<input value={name} onChange={(e) => setName(e.target.value)} required style={inputStyle} /></label>
      <label className="type-label">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={inputStyle} /></label>
      <label className="type-label">Your question<textarea value={question} onChange={(e) => setQuestion(e.target.value)} required rows={3} placeholder="e.g. Is hydro included in the rent, and is the parking spot assigned?" style={{ ...inputStyle, resize: 'vertical' }} /></label>
      <label className="type-label" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={serviceConsent} onChange={(e) => setServiceConsent(e.target.checked)} />
        <span>I consent to Findle contacting me about this question (service consent — required).</span>
      </label>
      <button type="submit" className="findle-btn-primary">Send question</button>
      {msg && <p role="status" style={{ fontSize: 14, margin: 0 }}>{msg}</p>}
    </form>
  );
}

function RentalApplicationForm({ rental, user }: { rental: SampleRental; user: { id: string; email?: string } | null }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState('');
  const [employment, setEmployment] = useState('Employed full-time');
  const [incomeBand, setIncomeBand] = useState('$5,000–$7,500 / month');
  const [moveIn, setMoveIn] = useState('');
  const [occupants, setOccupants] = useState('2');
  const [pets, setPets] = useState('No pets');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!serviceConsent) { setMsg('Service consent is required — without it no application is created.'); return; }
    const payload = {
      rentalId: rental.id,
      rentalTitle: `${rental.address}, ${rental.city}`,
      serviceConsent: true,
      marketingConsent,
      applicant: { name, email, phone, employment, incomeBand, moveInDate: moveIn, occupants, pets },
    };
    if (!user) {
      const res = await fetch('/api/my-findle/pending', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply_rental', destination: '/', payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.token) {
        window.location.href = `/sign-in?next=${encodeURIComponent(`/?resume=${data.token}`)}`;
      } else setMsg('Could not save your application. Please sign in first, then try again.');
      return;
    }
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const res = await fetch('/api/my-findle/applications', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok) setMsg(`Application received for ${rental.address}. See it in My Findle.`);
    else setMsg(out?.error ?? 'Could not submit the application.');
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
      <label className="type-label">Full name<input value={name} onChange={(e) => setName(e.target.value)} required style={inputStyle} /></label>
      <label className="type-label">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={inputStyle} /></label>
      <label className="type-label">Phone<input value={phone} onChange={(e) => setPhone(e.target.value)} required style={inputStyle} /></label>
      <label className="type-label">Employment
        <select value={employment} onChange={(e) => setEmployment(e.target.value)} style={inputStyle}>
          <option>Employed full-time</option><option>Employed part-time</option><option>Self-employed</option><option>Student</option><option>Other</option>
        </select>
      </label>
      <label className="type-label">Monthly household income (band)
        <select value={incomeBand} onChange={(e) => setIncomeBand(e.target.value)} style={inputStyle}>
          <option>Under $5,000 / month</option><option>$5,000–$7,500 / month</option><option>$7,500–$10,000 / month</option><option>Over $10,000 / month</option>
        </select>
      </label>
      <label className="type-label">Preferred move-in date<input type="date" value={moveIn} onChange={(e) => setMoveIn(e.target.value)} style={inputStyle} /></label>
      <label className="type-label">Occupants<input value={occupants} onChange={(e) => setOccupants(e.target.value)} inputMode="numeric" style={inputStyle} /></label>
      <label className="type-label">Pets<input value={pets} onChange={(e) => setPets(e.target.value)} style={inputStyle} /></label>
      <label className="type-label" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={serviceConsent} onChange={(e) => setServiceConsent(e.target.checked)} />
        <span>I consent to Findle contacting me about this application (service consent — required).</span>
      </label>
      <label className="type-label" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} />
        <span>Also send me new rental matches (marketing — optional, separate from service consent).</span>
      </label>
      <button type="submit" className="findle-btn-primary">Submit application</button>
      {msg && <p role="status" style={{ fontSize: 14 }}>{msg}</p>}
    </form>
  );
}

// --- Rent vs Buy --------------------------------------------------------------

function RentVsBuyView({ rental, projects, projectId, setProjectId, onSave, onBack }: {
  rental: SampleRental;
  projects: MyFindleProject[];
  projectId: string;
  setProjectId: (id: string) => void;
  onSave: (payload: any) => Promise<void>;
  onBack: () => void;
}) {
  const [savings, setSavings] = useState('');
  const [downPct, setDownPct] = useState('20');
  const [rate, setRate] = useState('');
  const [amort, setAmort] = useState('25');
  const [tax, setTax] = useState('');
  const [condo, setCondo] = useState('');
  const [utils, setUtils] = useState('');
  const [ins, setIns] = useState('');
  const [waitMonths, setWaitMonths] = useState('12');
  const [tenantIns, setTenantIns] = useState('40');
  const [pickerQ, setPickerQ] = useState('');

  const project = projects.find((p) => p.id === projectId) ?? null;
  const pickerResults = useMemo(() => {
    const q = pickerQ.trim().toLowerCase();
    if (!q) return [];
    return projects.filter((p) => [p.title, p.city, p.developer].filter(Boolean).join(' ').toLowerCase().includes(q)).slice(0, 8);
  }, [pickerQ, projects]);

  const rentSide = useMemo(() => calculateRentSide({
    monthlyRentCents: rental.monthlyRent * 100,
    tenantInsuranceCents: tenantIns ? Math.round(Number(tenantIns) * 100) : 0,
    utilitiesCents: 0,
    parkingCents: 0,
  }), [rental, tenantIns]);

  const waiting = useMemo(() => rentWhileWaiting(rental.monthlyRent * 100, Number(waitMonths) || 0), [rental, waitMonths]);

  const buyResult: PurchaseResult | null = useMemo(() => {
    if (!project) return null;
    const plan = project.depositPlans[0] ?? null;
    const home = buildHomeChoice(project, plan, null, []);
    const milestones: EngineMilestone[] = home.deposits.map((d) => {
      const resolved = resolveInstalments([d], home.priceCents).instalments[0];
      return {
        label: d.label ?? 'Deposit instalment', dueKind: 'days' as const, dueDays: d.dueDays ?? undefined,
        dueDate: null, dueLabel: d.label ?? 'Deposit instalment',
        amountCents: resolved ? resolved.amountCents : null, kind: 'dollars' as const,
        basisNote: 'Project-level deposit schedule (as published)', paid: false,
      };
    });
    try {
      return calculatePurchase({
        priceCents: home.priceCents,
        priceBasis: home.priceBasis,
        intent: 'END_USER',
        municipality: home.city,
        depositMilestones: milestones,
        fundsCents: savings ? Math.round(Number(savings) * 100) : null,
        fundsDate: null,
        paidDeposits: [],
        plannedDownPct: downPct ? Number(downPct) : null,
        ratePct: rate ? Number(rate) : null,
        amortYears: amort ? Number(amort) : null,
        monthlyCosts: {
          taxCents: tax ? Math.round(Number(tax) * 100) : null,
          condoFeesCents: condo ? Math.round(Number(condo) * 100) : null,
          utilitiesCents: utils ? Math.round(Number(utils) * 100) : null,
          insuranceCents: ins ? Math.round(Number(ins) * 100) : null,
        },
        closingAdjustments: { legalCents: 200000, devChargesCents: null },
        firstTimeBuyer: false,
        occupancyDate: null,
        finalClosingDate: null,
        occupancyDateStatus: home.occupancyStatus,
        closingDateStatus: 'unknown',
        startDate: null,
      });
    } catch {
      return null;
    }
  }, [project, savings, downPct, rate, amort, tax, condo, utils, ins]);

  return (
    <main style={{ padding: '20px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      <button onClick={onBack} style={backBtn}>← Back to rental</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>Renting vs buying</h1>
      <p style={{ color: MUTED, fontSize: 14, margin: '0 0 16px' }}>
        Planning estimates only — no appreciation is assumed, and renting is not framed as wasted money. Your actual rent of <strong>{formatRent(rental.monthlyRent)}</strong> for <strong>{rental.address}, {rental.city}</strong> (SAMPLE) is carried over below.
      </p>

      <section style={cardStyle}>
        <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>The rental side</h2>
        <div style={{ display: 'grid', gap: 6, fontSize: 15 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Monthly rent (actual, from the rental)</span><strong className="findle-amount">{fmtMonthly(rentSide.monthlyRentCents)}</strong></div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>First + last month&rsquo;s rent</span><strong className="findle-amount">{fmtCents(rentSide.firstLastCents)}</strong></div>
          <label className="type-label">Tenant insurance ($/mo)<input value={tenantIns} onChange={(e) => setTenantIns(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Monthly cost of renting (rent + insurance)</span><strong className="findle-amount">{fmtMonthly(rentSide.monthlyTotalCents)}</strong></div>
        </div>
      </section>

      <section style={{ ...cardStyle, marginTop: 12 }}>
        <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>The buying side — pick a purchase to compare</h2>
        {!project ? (
          <>
            <input value={pickerQ} onChange={(e) => setPickerQ(e.target.value)} placeholder="Search live projects — e.g. Brampton townhome" style={inputStyle} />
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              {pickerResults.map((p) => (
                <button key={p.id} onClick={() => { setProjectId(p.id); setPickerQ(''); }} style={{ textAlign: 'left', padding: 10, borderRadius: 10, background: SURFACE, border: `1px solid ${LINE}`, color: INK, cursor: 'pointer' }}>
                  <strong>{p.title}</strong> — {p.priceCents !== null ? money(p.priceCents / 100) : 'Pricing TBA'} ({priceBasisLabel(p.priceBasis)})
                </button>
              ))}
            </div>
          </>
        ) : (
          <div>
            <p style={{ fontSize: 15, margin: '0 0 4px' }}><strong>{project.title}</strong> — {project.priceCents !== null ? money(project.priceCents / 100) : 'Pricing TBA'} ({priceBasisLabel(project.priceBasis)})</p>
            <p style={{ fontSize: 14, margin: '0 0 10px' }}>
              Occupancy: {project.occupancyLines.length ? `${project.occupancyLines[0]} — status: estimated (published text, not a confirmed date)` : 'Not published — status: unknown'}
            </p>
            <button onClick={() => setProjectId('')} style={ghostBtn}>Change purchase</button>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
              <label className="type-label">Savings (CAD)<input value={savings} onChange={(e) => setSavings(e.target.value)} inputMode="decimal" placeholder="e.g. 150000" style={inputStyle} /></label>
              <label className="type-label">Down payment (%)<input value={downPct} onChange={(e) => setDownPct(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
              <label className="type-label">Mortgage rate (%)<input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" placeholder="e.g. 4.79" style={inputStyle} /></label>
              <label className="type-label">Amortization (yrs)<input value={amort} onChange={(e) => setAmort(e.target.value)} inputMode="numeric" style={inputStyle} /></label>
              <label className="type-label">Property tax ($/mo)<input value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
              <label className="type-label">Condo fees ($/mo)<input value={condo} onChange={(e) => setCondo(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
              <label className="type-label">Utilities ($/mo)<input value={utils} onChange={(e) => setUtils(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
              <label className="type-label">Insurance ($/mo)<input value={ins} onChange={(e) => setIns(e.target.value)} inputMode="decimal" style={inputStyle} /></label>
            </div>
            <label className="type-label" style={{ display: 'block', marginTop: 10 }}>
              Months of rent while waiting for occupancy — you enter this. Occupancy is {project.occupancyLines.length ? `published as “${project.occupancyLines[0]}” (estimated)` : 'unknown'}, so no date is derived from it.
              <input value={waitMonths} onChange={(e) => setWaitMonths(e.target.value)} inputMode="numeric" style={inputStyle} />
            </label>
          </div>
        )}
      </section>

      {project && buyResult && (
        <section style={{ ...cardStyle, marginTop: 12, borderColor: FOREST }}>
          <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Side by side {buyResult.incompleteTotal && <span style={{ color: '#B45309', fontSize: 14 }}>(Incomplete estimate)</span>}</h2>
          <div style={{ display: 'grid', gap: 8, fontSize: 15 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Monthly cost — renting</span><strong className="findle-amount">{fmtMonthly(rentSide.monthlyTotalCents)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Monthly cost — owning</span><strong className="findle-amount">{fmtMonthly(buyResult.monthlyOwnership.totalCents)}{buyResult.monthlyOwnership.partial ? ' (partial)' : ''}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Cash to move in — renting (first + last)</span><strong className="findle-amount">{fmtCents(rentSide.firstLastCents)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Cash needed — buying (from today)</span><strong className="findle-amount">{fmtCents(buyResult.totalPurchaseCashCents)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Rent paid while waiting ({waiting.months} months — your planning horizon)</span><strong className="findle-amount">{fmtCents(waiting.totalCents)}</strong></div>
          </div>
          {buyResult.completeness.missing.length > 0 && <p style={{ fontSize: 13, color: MUTED }}>Still needed: {buyResult.completeness.missing.join('; ')}.</p>}
          <p style={{ fontSize: 13, color: MUTED }}>This comparison is a planning estimate. It does not assume the home gains value, and it does not treat rent as wasted — renting buys flexibility and time while you wait.</p>
          <button
            onClick={async () => {
              await onSave({
                kind: 'rent_vs_buy',
                refId: `rvb-${rental.id}-${project.id}-${Date.now()}`,
                title: `Rent vs buy — ${rental.address} vs ${project.title}`,
                savedPayload: {
                  rentalId: rental.id, monthlyRent: rental.monthlyRent,
                  projectId: project.id, projectTitle: project.title,
                  priceCents: project.priceCents,
                  monthlyRentCents: rentSide.monthlyTotalCents,
                  monthlyOwnCents: buyResult.monthlyOwnership.totalCents,
                  totalPurchaseCashCents: buyResult.totalPurchaseCashCents,
                  waitMonths: waiting.months,
                },
              });
            }}
            style={{ ...primaryBtn, marginTop: 10 }}
          >
            Save this comparison
          </button>
        </section>
      )}
    </main>
  );
}

// --- My Findle home ------------------------------------------------------------

function MyFindleHome({ user, loaded, savedHomes, savedItems, viewings, applications, rentalQuestions, leases, invoices, listerTokens, onConfirmViewing, onOpenLease, onBack }: {
  user: { id: string; email?: string } | null;
  loaded: boolean;
  savedHomes: any[];
  savedItems: any[];
  viewings: any[];
  applications: any[];
  rentalQuestions: any[];
  leases: any[];
  invoices: any[];
  listerTokens: Record<string, string>;
  onConfirmViewing: (v: any) => void;
  onOpenLease: (l: any) => void;
  onBack: () => void;
}) {
  const rentals = savedItems.filter((i) => i.kind === 'rental');
  const scenarios = savedItems.filter((i) => i.kind === 'finance_scenario' || i.kind === 'rent_vs_buy');
  const drafts = savedItems.filter((i) => i.kind === 'rental_listing_draft');
  const submissions = savedItems.filter((i) => i.kind === 'rental_listing_submission');
  return (
    <main style={{ padding: '20px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      <button onClick={onBack} style={backBtn}>← Back</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>My Findle</h1>
      {!user ? (
        <section style={cardStyle}>
          <p style={{ fontSize: 15, margin: '0 0 10px' }}>
            One account for Buy, Rentals and Finance. Saved homes, project inquiries, viewing requests, rental applications and finance scenarios live here — on your account, so they open on any device you sign in on.
          </p>
          <a href="/sign-in?next=/" style={{ ...primaryBtn, textDecoration: 'none', display: 'inline-block' }}>Sign in</a>
          <p style={{ fontSize: 13, color: FAINT, margin: '12px 0 0' }}>
            Finance details stay private unless you explicitly choose what to share and with whom.
          </p>
        </section>
      ) : (
        <>
          <p style={{ color: MUTED, fontSize: 14 }}>Signed in as {user.email ?? user.id}. Saves live on your account — open My Findle on a second device under this account to see the same items.</p>
          {!loaded && <p>Loading your items…</p>}
          <Section title="Saved homes (Buy — canonical store: saved_homes)">
            {savedHomes.length === 0 ? <Empty text="No projects saved yet." /> : savedHomes.map((s) => (
              <Row key={s.id} text={s.listing_title ?? s.listing_id} sub={new Date(s.created_at).toLocaleDateString('en-CA')} />
            ))}
          </Section>
          <Section title="Saved rentals (SAMPLE)">
            {rentals.length === 0 ? <Empty text="No rentals saved yet." /> : rentals.map((s) => (
              <Row key={s.id} text={s.title ?? s.ref_id} sub={`Saved ${new Date(s.created_at).toLocaleDateString('en-CA')}`} />
            ))}
          </Section>
          <Section title="Viewing requests">
            {viewings.length === 0 ? <Empty text="No viewing requests yet." /> : viewings.map((v) => (
              <div key={v.id} style={rowStyle}>
                <div>
                  <strong style={{ fontSize: 14 }}>{v.rental_title}</strong>
                  <div style={{ fontSize: 13, color: MUTED }}>{v.slot_label} · {v.status === 'confirmed' ? 'Confirmed' : 'Awaiting confirmation — a requested showing is not a confirmed appointment'}</div>
                </div>
                {v.status !== 'confirmed' && listerTokens[v.id] && (
                  <button onClick={() => onConfirmViewing(v)} style={{ ...ghostBtn, fontSize: 12, padding: '6px 10px' }}>Simulated lister: confirm</button>
                )}
              </div>
            ))}
            {viewings.some((v) => v.status !== 'confirmed' && !listerTokens[v.id]) && (
              <p style={{ fontSize: 12, color: FAINT }}>The simulated-lister confirm button appears for viewings created in this browser session (the lister token is session-scoped in this browser).</p>
            )}
          </Section>
          <Section title="Rental applications">
            {applications.length === 0 ? <Empty text="No applications yet." /> : applications.map((a) => (
              <Row key={a.id} text={a.rental_title} sub={`${a.status} — a submitted application is not an approval · ${new Date(a.created_at).toLocaleDateString('en-CA')}`} />
            ))}
          </Section>
          <Section title="Questions I've asked">
            {rentalQuestions.length === 0 ? <Empty text="No questions yet." /> : rentalQuestions.map((q) => (
              <Row key={q.id} text={q.title ?? q.payload?.rentalTitle ?? q.refId} sub={`${q.payload?.status ?? 'sent — awaiting a reply'} · ${new Date(q.createdAt ?? q.created_at).toLocaleDateString('en-CA')}`} />
            ))}
            {rentalQuestions.length > 0 && (
              <p style={{ fontSize: 12, color: FAINT }}>A question is not a reservation and not a confirmed showing. Sample listings have no lister to reply — replies arrive with live listings and the lister inbox.</p>
            )}
          </Section>
          <Section title="Finance scenarios">
            {scenarios.length === 0 ? <Empty text="No finance scenarios saved yet." /> : scenarios.map((s) => (
              <Row key={s.id} text={s.title ?? s.ref_id} sub={`${s.kind === 'rent_vs_buy' ? 'Rent vs buy' : 'Cash plan'} · ${new Date(s.created_at).toLocaleDateString('en-CA')}`} />
            ))}
          </Section>
          <Section title="Leases & $499 sample invoices (SIMULATED)">
            {leases.length === 0 ? <Empty text="No simulated leases yet — start one from the Lease view." /> : leases.map((l) => (
              <div key={l.id} style={rowStyle}>
                <div>
                  <strong style={{ fontSize: 14 }}>{l.rental_title}</strong>
                  <div style={{ fontSize: 13, color: MUTED }}>{fmtMonthly(l.monthly_rent_cents)} · {l.status}</div>
                </div>
                <button onClick={() => onOpenLease(l)} style={{ ...ghostBtn, fontSize: 12, padding: '6px 10px' }}>Open lease</button>
              </div>
            ))}
            {invoices.map((inv) => (
              <Row key={inv.id} text={`Sample invoice ${inv.invoice_no} — ${fmtCents(inv.total_cents)}`} sub={`Payer: ${inv.payer} · ${inv.status} · ${new Date(inv.created_at).toLocaleDateString('en-CA')}`} />
            ))}
          </Section>
          {drafts.length > 0 && (
            <Section title="Rental listing drafts">
              {drafts.map((d) => (<Row key={d.id} text={d.title ?? d.ref_id} sub="Draft — reviewed before publishing" />))}
            </Section>
          )}
          {submissions.length > 0 && (
            <Section title="Rental listings submitted">
              {submissions.map((d) => (<Row key={d.id} text={d.title ?? d.ref_id} sub={`${d.payload?.status ?? 'submitted — under review'} · ${new Date(d.created_at).toLocaleDateString('en-CA')} — nothing published yet`} />))}
              <p style={{ fontSize: 12, color: FAINT }}>Manage them at <a href="/list-rental" style={{ color: FOREST_DARK }}>/list-rental</a> — withdraw a submission, or see what still needs an integration before it can go live.</p>
            </Section>
          )}
          <p style={{ fontSize: 12, color: FAINT }}>
            Canonical saved store: saved_homes (Buy). /my is the canonical My Findle home; /my-move redirects to /my (Sam-reversible decision — see the build notes). Finance details are private to your account unless you choose to share them.
          </p>
        </>
      )}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ ...cardStyle, marginTop: 12 }}>
      <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>{title}</h2>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p style={{ fontSize: 14, color: FAINT, margin: 0 }}>{text}</p>;
}

function Row({ text, sub }: { text: string; sub?: string }) {
  return (
    <div style={rowStyle}>
      <div><strong style={{ fontSize: 14 }}>{text}</strong>{sub && <div style={{ fontSize: 13, color: MUTED }}>{sub}</div>}</div>
    </div>
  );
}

const rowStyle: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', padding: '8px 0', borderTop: `1px solid ${LINE}` };

// --- Lease + $499 simulated flow ------------------------------------------------

function LeaseView({ user, leases, invoices, rentals, onRefresh, onNeedAuth, onBack }: {
  user: { id: string; email?: string } | null;
  leases: any[];
  invoices: any[];
  rentals: SampleRental[];
  onRefresh: () => void;
  onNeedAuth: (payload: any) => Promise<boolean>;
  onBack: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(leases[0]?.id ?? null);
  const [newRentalId, setNewRentalId] = useState(rentals[0]?.id ?? '');
  const [payer, setPayer] = useState<'owner' | 'brokerage'>('owner');
  const [payerAuth, setPayerAuth] = useState(false);
  const [payerName, setPayerName] = useState('');
  const [invoiceMsg, setInvoiceMsg] = useState<string | null>(null);
  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const [renterConfirm, setRenterConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const lease = leases.find((l) => l.id === selectedId) ?? leases[0] ?? null;
  const leaseInvoice = lease ? invoices.find((i) => i.lease_id === lease.id) ?? null : null;

  async function authedHeaders(): Promise<Record<string, string>> {
    const { data } = await supabase.auth.getSession();
    const t = data.session?.access_token;
    return t ? { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
  }

  async function startLease() {
    const rental = rentals.find((r) => r.id === newRentalId);
    if (!rental) return;
    const payload = { rentalId: rental.id, rentalTitle: `${rental.address}, ${rental.city}`, monthlyRentCents: rental.monthlyRent * 100 };
    if (!user) { await onNeedAuth(payload); return; }
    setBusy(true);
    const res = await fetch('/api/my-findle/leases', { method: 'POST', headers: await authedHeaders(), body: JSON.stringify(payload) });
    setBusy(false);
    if (res.ok) { await onRefresh(); setInvoiceMsg('Simulated lease started. Complete the checklist below.'); }
    else setInvoiceMsg('Could not start the lease.');
  }

  async function flip(flag: string, value: boolean | string) {
    if (!lease) return;
    setBusy(true);
    const res = await fetch('/api/my-findle/leases', {
      method: 'PATCH', headers: await authedHeaders(),
      body: JSON.stringify({ id: lease.id, updates: { [flag]: value } }),
    });
    setBusy(false);
    if (res.ok) await onRefresh();
  }

  async function issueInvoice() {
    if (!lease) return;
    setInvoiceMsg(null);
    if (!payerAuth || !payerName.trim()) { setInvoiceMsg('Record the payer’s authorization (name + tick the box) before invoicing.'); return; }
    setBusy(true);
    const res = await fetch('/api/my-findle/invoices', {
      method: 'POST', headers: await authedHeaders(),
      body: JSON.stringify({ leaseId: lease.id, payer, payerAuthorized: true }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && data?.ok) {
      await logEvent('lease_invoice_issued', { complete: true });
      setInvoiceMsg(data.already
        ? `Already issued — repeat confirmation returned the SAME invoice ${data.invoice_no}. No duplicate was created.`
        : `Sample invoice ${data.invoice_no} issued — ${fmtCents(data.total_cents)} (SIMULATED, no charge).`);
      await onRefresh();
    } else {
      const missing: string[] = [];
      if (!lease.tenant_signed || !lease.owner_signed || !lease.brokerage_signed) missing.push('signatures');
      if (!lease.conditions_cleared) missing.push('outstanding conditions');
      if (!lease.verified) missing.push('Findle verification');
      setInvoiceMsg(`Not ready to invoice yet — still missing: ${missing.join(', ') || data?.error || 'unknown'}. The invoice is generated only after all parties have signed, conditions are cleared, and Findle has verified the deal.`);
    }
  }

  const allSigned = lease ? lease.tenant_signed && lease.owner_signed && lease.brokerage_signed : false;

  return (
    <main style={{ padding: '20px 16px 40px', maxWidth: 860, margin: '0 auto' }}>
      <button onClick={onBack} style={backBtn}>← Back</button>
      <h1 className="type-page-title" style={{ margin: '8px 0 4px' }}>$499 rental model — simulated</h1>
      <p style={{ color: MUTED, fontSize: 14, margin: '0 0 6px' }}>
        <strong style={{ color: FOREST_DARK }}>SIMULATED / SAMPLE — no real charge, no card capture.</strong> Listing is free; renters pay no platform fee. $499 CAD per verified completed lease, payable by the designated owner or brokerage. Private bidding and live billing stay DISABLED pending Ontario legal review.
      </p>
      <p style={{ color: FAINT, fontSize: 13, margin: '0 0 16px' }}>
        Fee, tax treatment, refund terms and who pays are Sam/legal decisions still to confirm in writing — this flow shows tax as $0.00 in the sample (not a tax determination).
      </p>

      {!user && <p style={{ ...cardStyle, fontSize: 14 }}>Sign in to start a simulated lease — your place is saved and you return here afterwards.</p>}

      <section style={cardStyle}>
        <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Start a simulated lease</h2>
        <label className="type-label">Rental (SAMPLE)
          <select value={newRentalId} onChange={(e) => setNewRentalId(e.target.value)} style={inputStyle}>
            {rentals.map((r) => (<option key={r.id} value={r.id}>{r.address}, {r.city} — {formatRent(r.monthlyRent)}</option>))}
          </select>
        </label>
        <button onClick={startLease} disabled={busy} style={{ ...primaryBtn, marginTop: 10 }}>{user ? 'Start simulated lease' : 'Sign in to start lease'}</button>
      </section>

      {leases.length > 1 && (
        <label style={{ fontSize: 13, display: 'block', marginTop: 12 }}>Lease
          <select value={selectedId ?? ''} onChange={(e) => setSelectedId(e.target.value)} style={inputStyle}>
            {leases.map((l) => (<option key={l.id} value={l.id}>{l.rental_title}</option>))}
          </select>
        </label>
      )}

      {lease && (
        <>
          <section style={{ ...cardStyle, marginTop: 12 }}>
            <h2 className="type-project-name" style={{ margin: '0 0 4px' }}>{lease.rental_title}</h2>
            <p style={{ fontSize: 14, margin: '0 0 10px' }}>Rent {fmtMonthly(lease.monthly_rent_cents)} · Status: {lease.status} · Tenant introduction, signatures, conditions and verification are tracked against this same lease.</p>
            <div style={{ display: 'grid', gap: 8 }}>
              {([
                ['tenant_signed', 'Tenant signed (simulated)'],
                ['owner_signed', 'Owner signed (simulated)'],
                ['brokerage_signed', 'Brokerage signed (simulated)'],
                ['conditions_cleared', 'Outstanding conditions cleared'],
                ['verified', 'Findle verified the deal'],
              ] as const).map(([flag, label]) => (
                <label key={flag} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 15, background: SURFACE, borderRadius: 10, padding: '10px 12px' }}>
                  <input type="checkbox" checked={!!lease[flag]} disabled={busy} onChange={(e) => flip(flag, e.target.checked)} />
                  {label} {lease[flag] ? <span style={{ color: FOREST_DARK }}>✓</span> : <span style={{ color: FAINT }}>— pending</span>}
                </label>
              ))}
            </div>
          </section>

          <section style={{ ...cardStyle, marginTop: 12, borderColor: FOREST }}>
            <h2 className="type-project-name" style={{ margin: '0 0 8px' }}>Before the lease is sent — fee &amp; billing</h2>
            <div style={{ display: 'grid', gap: 6, fontSize: 15 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Fee per verified completed lease</span><strong>$499.00 CAD</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Applicable tax</span><strong>$0.00 (sample — tax treatment to be confirmed)</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Total</span><strong>$499.00 CAD</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Billing trigger</span><strong>Only after all signatures + conditions cleared + Findle verification</strong></div>
            </div>
            <label style={{ fontSize: 13, display: 'block', marginTop: 10 }}>Payer (designated owner or brokerage)
              <select value={payer} onChange={(e) => setPayer(e.target.value as 'owner' | 'brokerage')} style={inputStyle}>
                <option value="owner">Owner</option><option value="brokerage">Brokerage</option>
              </select>
            </label>
            <label style={{ fontSize: 13, display: 'block', marginTop: 10 }}>Payer name (authorization record)
              <input value={payerName} onChange={(e) => setPayerName(e.target.value)} placeholder="e.g. Sample Owner" style={inputStyle} />
            </label>
            <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10 }}>
              <input type="checkbox" checked={payerAuth} onChange={(e) => setPayerAuth(e.target.checked)} />
              <span>{payer === 'owner' ? 'The owner' : 'The brokerage'} authorizes the $499 fee on a verified completed lease (simulated authorization — no charge).</span>
            </label>
            <button onClick={issueInvoice} disabled={busy || !allSigned} style={{ ...primaryBtn, marginTop: 12 }}>
              {allSigned ? 'Generate sample invoice' : 'Generate sample invoice (needs all signatures first)'}
            </button>
            {leaseInvoice && (
              <p style={{ fontSize: 14, marginTop: 10 }}>
                Sample invoice <strong>{leaseInvoice.invoice_no}</strong> — {fmtCents(leaseInvoice.total_cents)} · payer: {leaseInvoice.payer} · status: {leaseInvoice.status}. Press “Generate sample invoice” again: the same invoice is returned, never a second one.
              </p>
            )}
            {invoiceMsg && <p role="status" style={{ fontSize: 14, marginTop: 10 }}>{invoiceMsg}</p>}
          </section>

          <section style={{ ...cardStyle, marginTop: 12 }}>
            <h2 className="type-project-name" style={{ margin: '0 0 6px' }}>Lease signed elsewhere?</h2>
            <p style={{ fontSize: 14, margin: '0 0 10px' }}>Upload the signed lease and confirm as the renter — mismatches go to manual review. (The file is read for its name and size and is not stored.)</p>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setUploadInfo(f ? `Upload received: ${f.name} (${Math.round(f.size / 1024)} KB) — not stored.` : null);
              }}
              style={{ fontSize: 14 }}
            />
            {uploadInfo && <p style={{ fontSize: 14 }}>{uploadInfo}</p>}
            <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10 }}>
              <input type="checkbox" checked={renterConfirm} onChange={(e) => setRenterConfirm(e.target.checked)} />
              <span>I confirm I am the renter on this lease (simulated confirmation).</span>
            </label>
            {uploadInfo && renterConfirm && (
              <p style={{ fontSize: 14, marginTop: 10 }}>
                Routed to <strong>manual review</strong> — a lease signed elsewhere is verified by Findle before any invoice can be generated.
              </p>
            )}
          </section>
        </>
      )}
    </main>
  );
}
