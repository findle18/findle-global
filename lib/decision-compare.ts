// lib/decision-compare.ts — 3-way decision compare (Phase 2, Sam Dec 14).
//
// Up to 4 homes side by side across the three doors — pre-construction,
// MLS® resale, MLS® rental — on one deterministic decision sheet: cash
// needed, monthly cost, timeline, deposit schedule, HST note, and
// risks/unknowns. No AI, no scores, no invented figures:
//
//   - Purchase math uses the shared example assumptions (20% down,
//     4.79% example rate, 25-year amortization) unless the buyer changes
//     them in the URL; every figure is labelled with those assumptions.
//   - Monthly purchase cost is mortgage principal + interest only
//     (Canadian semi-annual compounding). Property tax, condo fees,
//     heat and insurance are NOT in the feed, so they are named as
//     excluded unknowns — never estimated.
//   - Cash needed is a known-cash floor: down payment + Ontario land
//     transfer tax (+ Toronto municipal LTT in Toronto) + HST on top
//     when the price basis says HST is extra. Legal, development
//     charges beyond any cap, interim occupancy and adjustments are
//     excluded and named. No first-time-buyer rebate is assumed.
//   - Rent is rent: monthly = the listed rent, exactly. Cash to move
//     in is "at least first month" with the deposit labelled unknown.
//   - Sold / VOW listings never enter this sheet (enforced by the page:
//     IDX active listings only).
import {
  monthlyMortgagePaymentCents,
  ontarioLandTransferTaxCents,
  torontoLandTransferTaxCents,
} from './finance';
import {
  EXAMPLE_AMORT_YEARS,
  EXAMPLE_DOWN_PCT,
  EXAMPLE_RATE_PCT,
} from './finance-assumptions';
import type { NormalizedPriceBasis } from './normalized-project';

export const DECISION_MAX = 4;

export interface DecisionAssumptions {
  downPct: number;
  ratePct: number;
  amortYears: number;
  /** True when every value is still the shared example. */
  isExample: boolean;
}

export function parseAssumptions(sp: Record<string, string | undefined>): DecisionAssumptions {
  const num = (v: string | undefined, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return v !== undefined && Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  };
  const downPct = num(sp.down, 0, 100, EXAMPLE_DOWN_PCT);
  const ratePct = num(sp.rate, 0, 30, EXAMPLE_RATE_PCT);
  const amortYears = Math.floor(num(sp.amort, 1, 40, EXAMPLE_AMORT_YEARS));
  return {
    downPct,
    ratePct,
    amortYears,
    isExample:
      downPct === EXAMPLE_DOWN_PCT && ratePct === EXAMPLE_RATE_PCT && amortYears === EXAMPLE_AMORT_YEARS,
  };
}

export function assumptionsLabel(a: DecisionAssumptions): string {
  const base = `${a.downPct}% down · ${a.ratePct}% rate · ${a.amortYears}-year amortization`;
  return a.isExample
    ? `${base} — example assumptions, not a live rate or lender quote. Change them above.`
    : `${base} — your assumptions, not a live rate or lender quote.`;
}

/** Canadian mortgage payment: nominal rate compounded semi-annually. */
export function monthlyMortgageDollars(
  principalDollars: number,
  ratePct: number,
  amortYears: number,
): number | null {
  if (!(principalDollars > 0) || !(amortYears > 0) || ratePct < 0) return null;
  const cents = monthlyMortgagePaymentCents(Math.round(principalDollars * 100), ratePct, amortYears);
  return cents > 0 ? cents / 100 : null;
}

export type DecisionKind = 'precon' | 'resale' | 'rental';

export interface DecisionInput {
  kind: DecisionKind;
  title: string;
  city: string | null;
  /** Exact price (purchase) or monthly rent (rental); null = unknown. */
  priceDollars: number | null;
  priceLabel: string;
  /** Precon only; resale/rental ignore. */
  priceBasis?: NormalizedPriceBasis;
  depositLines: string[];
  timeline: string | null;
  hstNote: string;
  risks: string[];
  /** MLS® brokerage attribution line, when this is an MLS® listing. */
  attribution: string | null;
  href: string;
}

export interface DecisionResult {
  kind: DecisionKind;
  title: string;
  city: string | null;
  priceLabel: string;
  /** Known-cash floor in dollars; null when price unknown. */
  cashDollars: number | null;
  cashLabel: string;
  cashDetail: string;
  monthlyDollars: number | null;
  monthlyLabel: string;
  monthlyDetail: string;
  timeline: string;
  depositLines: string[];
  hstNote: string;
  risks: string[];
  attribution: string | null;
  href: string;
}

const fmt = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;

export function decide(input: DecisionInput, a: DecisionAssumptions): DecisionResult {
  const base = {
    kind: input.kind,
    title: input.title,
    city: input.city,
    priceLabel: input.priceLabel,
    timeline: input.timeline ?? 'Unknown — confirm before deciding.',
    depositLines: input.depositLines,
    hstNote: input.hstNote,
    risks: input.risks,
    attribution: input.attribution,
    href: input.href,
  };

  if (input.kind === 'rental') {
    const rent = input.priceDollars;
    return {
      ...base,
      cashDollars: rent,
      cashLabel: rent != null ? `At least ${fmt(rent)}` : 'Unknown',
      cashDetail:
        rent != null
          ? 'First month’s rent. Any rent deposit or other move-in amount is not stated in the listing — confirm with the landlord/lease. No down payment, no land transfer tax.'
          : 'Rent not stated in the listing — cash to move in is unknown.',
      monthlyDollars: rent,
      monthlyLabel: rent != null ? `${fmt(rent)}/month rent` : 'Unknown',
      monthlyDetail:
        'The listed rent, exactly. Utilities, parking and tenant insurance are included only if the lease says so — confirm.',
    };
  }

  const price = input.priceDollars;
  if (price == null || !(price > 0)) {
    return {
      ...base,
      cashDollars: null,
      cashLabel: 'Unknown — no exact price published',
      cashDetail:
        'Cash needed cannot be calculated without an exact price. A price band is never used as a price here.',
      monthlyDollars: null,
      monthlyLabel: 'Unknown — no exact price published',
      monthlyDetail: 'Monthly mortgage cost needs an exact price first.',
    };
  }

  const down = (price * a.downPct) / 100;
  const priceCents = Math.round(price * 100);
  const ltt = ontarioLandTransferTaxCents(priceCents) / 100;
  const torontoLtt =
    (input.city ?? '').trim().toLowerCase() === 'toronto'
      ? torontoLandTransferTaxCents(priceCents) / 100
      : 0;

  let hstExtra = 0;
  let hstUnknown = false;
  if (input.kind === 'precon') {
    if (input.priceBasis === 'hst_extra') hstExtra = price * 0.13;
    else if (!input.priceBasis || input.priceBasis === 'unknown') hstUnknown = true;
  }

  const cash = down + ltt + torontoLtt + hstExtra;
  const cashParts = [
    `${fmt(down)} down payment (${a.downPct}%)`,
    `${fmt(ltt)} Ontario land transfer tax`,
    ...(torontoLtt > 0 ? [`${fmt(torontoLtt)} Toronto municipal land transfer tax`] : []),
    ...(hstExtra > 0 ? [`${fmt(hstExtra)} HST on top of the price (13%)`] : []),
  ];
  const excluded =
    input.kind === 'precon'
      ? 'Excludes legal fees, development charges/levies beyond any cap, interim occupancy and closing adjustments — amounts unknown unless the Truth Sheet states them. Builder deposits count toward the down payment, not on top of it. No first-time-buyer rebate assumed.'
      : 'Excludes legal fees and closing adjustments. No first-time-buyer rebate assumed.';

  const principal = price - down;
  const monthly = monthlyMortgageDollars(principal, a.ratePct, a.amortYears);

  return {
    ...base,
    cashDollars: cash,
    cashLabel: `${fmt(cash)}${hstUnknown ? ' + HST unknown' : ''}`,
    cashDetail: `Known-cash floor: ${cashParts.join(' + ')}. ${excluded}${
      hstUnknown ? ' HST treatment is unpublished, so HST may apply on top of this figure.' : ''
    }`,
    monthlyDollars: monthly,
    monthlyLabel: monthly != null ? `${fmt(monthly)}/month mortgage` : 'Unknown',
    monthlyDetail: `Principal + interest on a ${fmt(principal)} mortgage at ${a.ratePct}% over ${a.amortYears} years${
      a.isExample ? ' (example rate — not a lender quote)' : ' (your rate assumption)'
    }. Excludes property tax, condo fees, heat and insurance — not stated here, never estimated.`,
  };
}

/** Parse ?precon=slug,slug&mls=key&rent=key into an ordered, deduped,
 *  capped selection. Order: precon, then resale, then rental. */
export interface DecisionSelection {
  precon: string[];
  mls: string[];
  rent: string[];
  total: number;
  dropped: number;
}

export function parseSelection(sp: Record<string, string | undefined>): DecisionSelection {
  const list = (v: string | undefined) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const seen = new Set<string>();
  const take = (items: string[], prefix: string, room: () => number) => {
    const out: string[] = [];
    let dropped = 0;
    for (const item of items) {
      const key = `${prefix}:${item.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (out.length >= room()) {
        dropped += 1;
        continue;
      }
      out.push(item);
    }
    return { out, dropped };
  };
  let used = 0;
  const p = take(list(sp.precon), 'precon', () => DECISION_MAX - used);
  used += p.out.length;
  const m = take(list(sp.mls), 'mls', () => DECISION_MAX - used);
  used += m.out.length;
  const r = take(list(sp.rent), 'rent', () => DECISION_MAX - used);
  used += r.out.length;
  return {
    precon: p.out,
    mls: m.out,
    rent: r.out,
    total: used,
    dropped: p.dropped + m.dropped + r.dropped,
  };
}

/** Build a /decision URL from a selection + assumptions (+ optional add). */
export function decisionHref(
  sel: { precon: string[]; mls: string[]; rent: string[] },
  a?: DecisionAssumptions,
  add?: { kind: DecisionKind; id: string },
): string {
  const precon = [...sel.precon];
  const mls = [...sel.mls];
  const rent = [...sel.rent];
  if (add) {
    const target = add.kind === 'precon' ? precon : add.kind === 'resale' ? mls : rent;
    if (!target.some((x) => x.toLowerCase() === add.id.toLowerCase())) target.push(add.id);
  }
  const params = new URLSearchParams();
  if (precon.length) params.set('precon', precon.join(','));
  if (mls.length) params.set('mls', mls.join(','));
  if (rent.length) params.set('rent', rent.join(','));
  if (a && !a.isExample) {
    params.set('down', String(a.downPct));
    params.set('rate', String(a.ratePct));
    params.set('amort', String(a.amortYears));
  }
  const qs = params.toString();
  return qs ? `/decision?${qs}` : '/decision';
}
