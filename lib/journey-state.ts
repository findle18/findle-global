// lib/journey-state.ts — cross-journey state for the customer journey
// (§3, 2026-11-28, Worker B). URL-param based, no new DB tables, no
// new API. Two directions:
//
// (a) Compare -> Finance -> Compare. A buyer comparing two condos taps
//     "Compare monthly costs": /finance opens with the compared ids,
//     the first project's starting price and the buyer's down payment /
//     rate / amortization carried over, and "Back to comparison" returns
//     to the SAME two condos — with the down payment as edited on
//     Finance (read from the calculator at click time, see
//     CompareReturnBanner).
// (b) Rentals -> New Projects search ("Could I buy instead?"). Carries
//     the renter's location + monthly budget into /directory as a city
//     + price-ceiling filter, so the search runs with no further input.
//     The ceiling comes from buyInsteadEstimate (rent-vs-buy.ts): the
//     largest price whose mortgage payment equals the monthly budget at
//     the stated assumptions — an upper bound for browsing, never an
//     affordability verdict. The directory already honours ?city= and
//     ?maxPrice= server-side, so this link works with no search change;
//     `from=rent` + `monthlyBudget=` let the search surface explain
//     where the ceiling came from.
//
// NOTE on the journey-carry rule (lib/journey-carry.ts, Worker D):
// "financial values never go in a URL". That rule governs /inquire and
// test-my-purchase. These two carries deliberately use URL params
// instead, because (a) the compare page ALREADY carries rate/down/
// amort in its own URL (?down=, ?rate=, ?amort= — compareUrl), so the
// Finance carry only repeats assumptions the visitor already sees in
// the address bar, and (b) the directory filter needs maxPrice
// server-side. Only planning assumptions travel this way — never a
// name, email, phone number, or any contact detail.
import { compareUrl, normalizeCompareIds } from './project-resolver';
import {
  buyInsteadEstimate,
  BUY_INSTEAD_DEFAULTS,
} from '../app/my-findle/lib/rent-vs-buy';

// ---------------------------------------------------------------------------
// Shared validation
// ---------------------------------------------------------------------------

function clampNum(
  raw: string | string[] | undefined | null,
  min: number,
  max: number,
): number | null {
  if (raw === null || raw === undefined) return null;
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(v) && v >= min && v <= max ? v : null;
}

function pickParam(
  sp: Record<string, string | string[] | undefined> | URLSearchParams,
  key: string,
): string | null {
  const raw =
    sp instanceof URLSearchParams ? sp.get(key) : sp[key];
  if (Array.isArray(raw)) return raw[0] ?? null;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

function dollarsToCents(dollars: number | null): number | null {
  return dollars === null ? null : Math.round(dollars * 100);
}

// ---------------------------------------------------------------------------
// (a) Compare -> Finance
// ---------------------------------------------------------------------------

export interface FinanceCompareCarry {
  /** Compared project ids, normalized (order preserved, max 3). */
  ids: string[];
  /** First compared project's starting price, cents (calculator prefill). */
  priceCents: number | null;
  /** Down payment, cents (calculator prefill). */
  downCents: number | null;
  ratePct: number | null;
  amortYears: number | null;
  firstTimeBuyer: boolean;
}

/**
 * Build the Finance-hub link from a comparison. `priceCents` is the
 * first priced project's starting price; `downPct` is the down payment
 * percentage the buyer is comparing at. Price/down travel as whole
 * dollars in the URL (human-readable, same units the directory uses).
 * Returns '/finance' when no valid ids remain.
 */
export function buildFinanceCompareUrl(input: {
  ids: (string | null | undefined)[];
  priceCents?: number | null;
  downPct?: number | null;
  ratePct?: number | null;
  amortYears?: number | null;
  firstTimeBuyer?: boolean | null;
}): string {
  const { ids } = normalizeCompareIds(input.ids);
  if (ids.length === 0) return '/finance';
  const params = new URLSearchParams();
  params.set('compare', ids.join(','));
  if (input.priceCents !== null && input.priceCents !== undefined && input.priceCents > 0) {
    params.set('price', String(Math.round(input.priceCents / 100)));
  }
  if (
    input.priceCents !== null && input.priceCents !== undefined && input.priceCents > 0 &&
    input.downPct !== null && input.downPct !== undefined &&
    Number.isFinite(input.downPct) && input.downPct > 0 && input.downPct < 100
  ) {
    params.set('down', String(Math.round((input.priceCents * input.downPct) / 10_000)));
  }
  if (input.ratePct !== null && input.ratePct !== undefined && Number.isFinite(input.ratePct) && input.ratePct > 0 && input.ratePct <= 25) {
    params.set('rate', String(input.ratePct));
  }
  if (input.amortYears !== null && input.amortYears !== undefined && Number.isFinite(input.amortYears) && input.amortYears >= 1 && input.amortYears <= 40) {
    params.set('amort', String(input.amortYears));
  }
  if (input.firstTimeBuyer) params.set('ftb', '1');
  return `/finance?${params.toString()}`;
}

/** Read a Finance-hub ?compare= carry back out. Null when no valid
 *  comparison is carried (the hub then shows its default example). */
export function parseFinanceCompareParams(
  sp: Record<string, string | string[] | undefined> | URLSearchParams,
): FinanceCompareCarry | null {
  const rawIds = pickParam(sp, 'compare');
  if (!rawIds) return null;
  const { ids } = normalizeCompareIds(rawIds.split(','));
  if (ids.length === 0) return null;
  return {
    ids,
    priceCents: dollarsToCents(clampNum(pickParam(sp, 'price'), 1, 100_000_000)),
    downCents: dollarsToCents(clampNum(pickParam(sp, 'down'), 1, 100_000_000)),
    ratePct: clampNum(pickParam(sp, 'rate'), 0, 25),
    amortYears: clampNum(pickParam(sp, 'amort'), 1, 40),
    firstTimeBuyer: pickParam(sp, 'ftb') === '1',
  };
}

/**
 * Down-payment percentage from the Finance calculator's live inputs:
 * down dollars / price dollars, rounded to one decimal. Falls back to
 * the carried percentage when the calculator has no usable price/down
 * (e.g. the visitor cleared a field) — the return link never drops
 * the comparison for a half-edited calculator.
 */
export function downPctFromCalculator(args: {
  downCents: number | null;
  priceCents: number | null;
  fallbackPct: number;
}): number {
  const { downCents, priceCents, fallbackPct } = args;
  if (
    downCents !== null && priceCents !== null &&
    Number.isFinite(downCents) && Number.isFinite(priceCents) &&
    priceCents > 0 && downCents > 0 && downCents < priceCents
  ) {
    const pct = Math.round((downCents / priceCents) * 1000) / 10;
    return pct > 0 && pct < 100 ? pct : fallbackPct;
  }
  return fallbackPct;
}

/**
 * The return leg: Finance -> the SAME comparison, carrying the (possibly
 * edited) down payment / rate / amortization back as the compare page's
 * own assumptions. `downPct` is the percentage at return time — the
 * banner computes it from the calculator via downPctFromCalculator.
 */
export function buildCompareReturnUrl(input: {
  ids: (string | null | undefined)[];
  downPct?: number | null;
  ratePct?: number | null;
  amortYears?: number | null;
  firstTimeBuyer?: boolean | null;
}): string {
  return compareUrl(input.ids, {
    rate: input.ratePct ?? null,
    downPct: input.downPct ?? null,
    amortYears: input.amortYears ?? null,
    ftb: input.firstTimeBuyer ?? null,
  });
}

// ---------------------------------------------------------------------------
// (b) Rentals -> New Projects search ("Could I buy instead?")
// ---------------------------------------------------------------------------

export interface BuyInsteadCarry {
  /** City carried from the rental search, as typed. */
  city: string;
  /** Purchase-price ceiling, whole dollars (directory ?maxPrice=). */
  maxPriceDollars: number;
  /** The renter's monthly budget, whole dollars (for the explainer). */
  monthlyBudgetDollars: number;
  ratePct: number;
  amortYears: number;
  downPaymentPct: number;
}

/**
 * Build the New Projects search link for a renter asking "Could I buy
 * instead?". The monthly budget becomes a price ceiling at the stated
 * assumptions (defaults: the site example rate 4.79%, 25 years, 20%
 * down — the caller must show those assumptions beside the results).
 * The ceiling is floored to the nearest $1,000 so the filter never
 * exceeds the estimate. Returns null when the city or the budget is
 * missing — the caller offers the plain search instead, never a
 * guessed city or price.
 */
export function buildBuyInsteadUrl(input: {
  city: string | null | undefined;
  monthlyBudgetCents: number | null | undefined;
  ratePct?: number;
  amortYears?: number;
  downPaymentPct?: number;
}): string | null {
  const city = typeof input.city === 'string' ? input.city.trim() : '';
  if (!city) return null;
  const estimate = buyInsteadEstimate(input.monthlyBudgetCents, {
    ratePct: input.ratePct ?? BUY_INSTEAD_DEFAULTS.ratePct,
    amortYears: input.amortYears ?? BUY_INSTEAD_DEFAULTS.amortYears,
    downPaymentPct: input.downPaymentPct ?? BUY_INSTEAD_DEFAULTS.downPaymentPct,
  });
  if (!estimate) return null;
  const maxPriceDollars = Math.floor(estimate.maxPriceCents / 100 / 1000) * 1000;
  if (maxPriceDollars <= 0) return null;
  const params = new URLSearchParams();
  params.set('city', city);
  params.set('maxPrice', String(maxPriceDollars));
  params.set('from', 'rent');
  params.set('monthlyBudget', String(Math.round(estimate.monthlyPaymentCents / 100)));
  return `/directory?${params.toString()}`;
}

/** Read a ?from=rent buy-instead carry back out (for the search surface
 *  to explain the ceiling). Null when the link is not a buy-instead
 *  carry. */
export function parseBuyInsteadParams(
  sp: Record<string, string | string[] | undefined> | URLSearchParams,
): BuyInsteadCarry | null {
  if (pickParam(sp, 'from') !== 'rent') return null;
  const city = pickParam(sp, 'city');
  const maxPrice = clampNum(pickParam(sp, 'maxPrice'), 1, 100_000_000);
  const monthlyBudget = clampNum(pickParam(sp, 'monthlyBudget'), 1, 1_000_000);
  if (!city || maxPrice === null || monthlyBudget === null) return null;
  return {
    city,
    maxPriceDollars: maxPrice,
    monthlyBudgetDollars: monthlyBudget,
    ratePct: BUY_INSTEAD_DEFAULTS.ratePct,
    amortYears: BUY_INSTEAD_DEFAULTS.amortYears,
    downPaymentPct: BUY_INSTEAD_DEFAULTS.downPaymentPct,
  };
}
