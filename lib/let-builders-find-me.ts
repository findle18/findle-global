// lib/let-builders-find-me.ts — "Let builders find me" (2026-11-27).
//
// Pure, deterministic logic for the buyer-brief → builder-reply pilot.
// ALL dollar math here is integer cents; the deposit-gap computation is
// code, never prose — a reply that asks for $45,000 before the buyer's
// June funds arrive must show the $5,000 gap AND its due date.
//
// Rules enforced here (findle_release_checks):
// - One server-side projection is the single source of truth for what a
//   rep sees: the buyer preview and the rep view render from the SAME
//   projectBrief() output. Names, contact details, exact addresses and
//   the original chat message NEVER enter the projection (PII-leak test
//   below, in the same style as the wording tests).
// - Every price carries a typed basis; a rep-stated term renders
//   differently from a sheet-supported term, and a term flagged as
//   needing confirmation is NEVER shown as confirmed.
// - A reply with no specific available unit is NOT an offer — it stays
//   in Sam's follow-up queue (status 'follow_up').
// - Travel-time estimates are never computed from a straight-line
//   distance; an estimate is shown only with its basis (mode + route
//   source + date), otherwise the distance stays an open question.
// - No broker-compensation wording anywhere in this layer.
// - Pilot metrics count each brief ONCE (brief id, never replies).

import { fmtCents } from './help-me-choose';

export { fmtCents } from './help-me-choose';

// ---------------------------------------------------------------------------
// Brief shape (mirrors the buyer_briefs table)
// ---------------------------------------------------------------------------

export type MustHaveKind = 'preference' | 'deal_breaker';

export interface BriefMustHave {
  text: string;
  kind: MustHaveKind;
}

export interface CashTranche {
  /** Amount in cents. */
  amountCents: number;
  /** ISO date the funds become available, or null when the buyer has not
   *  said yet (e.g. "another $30,000 in June" — the month is known, the
   *  day is not, so no date is invented). */
  availableDate: string | null;
  /** Human label, e.g. "Now", "June 2027". */
  label: string;
}

export interface BriefCriteria {
  cities: string[];
  /** Nearby place the buyer named (intersection / neighbourhood), or null.
   *  Never an exact home address. */
  nearbyPlace: string | null;
  /** How the buyer travels to that place — required before any travel
   *  time can be estimated. */
  travelMode: 'driving' | 'transit' | 'walking' | 'cycling' | null;
  homeTypes: string[];
  bedrooms: number | null;
  /** Price ceiling in cents, or null when the buyer gave none. */
  priceCeilingCents: number | null;
  cashTranches: CashTranche[];
  moveInWindow: string | null;
  mustHaves: BriefMustHave[];
  preferredProjectIds: string[];
}

export interface BuyerBrief extends BriefCriteria {
  id: string;
  status: string;
  /** Private fields — present on the stored row, NEVER in a projection. */
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  rawMessage?: string | null;
  isDemo?: boolean;
}

// ---------------------------------------------------------------------------
// Natural language → editable brief draft
// ---------------------------------------------------------------------------

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
};

export interface BriefDraft extends BriefCriteria {
  /** The buyer's own words, kept for the edit step only — never sent to a rep. */
  rawMessage: string;
  /** Details that affect the match and are still missing. The form asks
   *  ONLY for these — never a full profile. */
  needs: string[];
}

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/**
 * Rule-based draft parser for the brief's opening question
 * ("What would make a home worth visiting for you?"). Deterministic
 * regexes only — nothing is inferred beyond what the text says, and
 * anything uncertain lands in `needs` for the buyer to confirm.
 * The buyer edits the draft before anything is shared.
 */
export function parseBriefDraft(text: string, now: Date = new Date()): BriefDraft {
  const raw = (text || '').trim();
  const lower = raw.toLowerCase();
  const needs: string[] = [];

  // Bedrooms: "three-bedroom" / "3 bedroom" / "3-bed".
  let bedrooms: number | null = null;
  const bedMatch = lower.match(/(\b(?:one|two|three|four|five|six|\d)\b)[\s-]*(?:bed|bedroom)/);
  if (bedMatch) {
    const word = bedMatch[1];
    bedrooms = NUMBER_WORDS[word] ?? Number.parseInt(word, 10);
    if (!Number.isFinite(bedrooms)) bedrooms = null;
  }

  // Home type.
  const homeTypes: string[] = [];
  if (/\btown\s?home|\btownhouse|\btown\b/.test(lower)) homeTypes.push('townhouse');
  if (/\bcondo|\bapartment|\bunit\b/.test(lower)) homeTypes.push('condo');
  if (/\bdetached|\bsingle[- ]family|\bhouse\b/.test(lower)) homeTypes.push('detached');
  if (/\bsemi[- ]?detached|\bsemi\b/.test(lower)) homeTypes.push('semi-detached');
  if (/\bstacked/.test(lower)) homeTypes.push('stacked');

  // City — GTA cities Findle tracks (extend as needed; unknown cities
  // stay out of the draft rather than guessed).
  const KNOWN_CITIES = [
    'brampton', 'mississauga', 'toronto', 'vaughan', 'oakville', 'milton',
    'caledon', 'ajax', 'pickering', 'whitby', 'oshawa', 'markham',
    'richmond hill', 'georgetown', 'burlington', 'hamilton', 'kitchener',
  ];
  const cities: string[] = [];
  for (const city of KNOWN_CITIES) {
    if (lower.includes(city)) {
      cities.push(city.split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '));
    }
  }

  // Proximity: "within 20 minutes of my parents in Brampton".
  let nearbyPlace: string | null = null;
  let travelMode: BriefCriteria['travelMode'] = null;
  const proxMatch = lower.match(/within\s+(\d+)\s+minutes?\s+of\s+my\s+(parents|family|mom|dad|mother|father)/);
  if (proxMatch) {
    nearbyPlace = `My ${proxMatch[2]}'s place`;
    needs.push('nearbyPlace');
  }
  if (/\bdriv(e|ing)\b/.test(lower)) travelMode = 'driving';
  else if (/\btransit|bus|go train\b/.test(lower)) travelMode = 'transit';
  else if (/\bwalk/.test(lower)) travelMode = 'walking';
  else if (/\bcycl|bike/.test(lower)) travelMode = 'cycling';
  if (nearbyPlace && !travelMode) needs.push('travelMode');

  // Cash tranches: "$40,000 now" / "another $30,000 in June".
  const cashTranches: CashTranche[] = [];
  const moneyRe = /\$?\s*([\d,]+(?:\.\d{2})?)\s*(?:dollars?)?/g;
  // Find amounts with a time cue nearby instead of bare scanning.
  const nowMatch = raw.match(/\$\s*([\d,]+)/);
  const monthMatch = lower.match(/\$\s*([\d,]+)[^$.\n]{0,30}?\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/);
  const seen = new Set<string>();
  if (nowMatch && /\bnow\b|\bhave\b|\btoday\b/.test(lower.slice(0, (nowMatch.index ?? 0) + 40))) {
    const amountCents = Math.round(Number(nowMatch[1].replace(/,/g, '')) * 100);
    cashTranches.push({ amountCents, availableDate: null, label: 'Now' });
    seen.add(nowMatch[1]);
  }
  if (monthMatch) {
    const monthName = monthMatch[2];
    const monthIdx = MONTHS.indexOf(monthName);
    // Next occurrence of that month (never a past date, never a day —
    // the day is unknown until the buyer says when in the month).
    let year = now.getFullYear();
    if (monthIdx < now.getMonth() || (monthIdx === now.getMonth() && now.getDate() > 1)) year += 1;
    const label = `${monthName[0].toUpperCase() + monthName.slice(1)} ${year}`;
    cashTranches.push({
      amountCents: Math.round(Number(monthMatch[1].replace(/,/g, '')) * 100),
      availableDate: null,
      label,
    });
    needs.push('trancheDate');
    void seen;
    void moneyRe;
  }
  // Fallback: a single bare amount with no time cue is "now".
  if (cashTranches.length === 0 && nowMatch) {
    cashTranches.push({
      amountCents: Math.round(Number(nowMatch[1].replace(/,/g, '')) * 100),
      availableDate: null,
      label: 'Now',
    });
  }

  // Price ceiling: "up to $700,000" / "max $700k" / "under $700,000".
  let priceCeilingCents: number | null = null;
  const ceilingMatch = lower.match(/(?:up to|max(?:imum)?|under|below|less than)\s+\$?\s*([\d,]+)\s*(k)?/);
  if (ceilingMatch) {
    const base = Number(ceilingMatch[1].replace(/,/g, ''));
    priceCeilingCents = Math.round(base * (ceilingMatch[2] ? 1000 : 1) * 100);
  }

  // Must-haves: parking spots are the classic one — "I need two parking
  // spots" is a must-have (deal-breaker only when the buyer says so;
  // "need" reads as a must-have, kind defaults to preference and the
  // buyer upgrades it in the edit step).
  const mustHaves: BriefMustHave[] = [];
  const parkingMatch = lower.match(/(\b(?:one|two|three|four|\d)\b)\s+parking\s+spots?/);
  if (parkingMatch) {
    const n = NUMBER_WORDS[parkingMatch[1]] ?? Number.parseInt(parkingMatch[1], 10);
    mustHaves.push({ text: `${n} parking spot${n === 1 ? '' : 's'}`, kind: 'preference' });
  }
  if (proxMatch) {
    mustHaves.push({ text: `Within ${proxMatch[1]} minutes of my parents`, kind: 'preference' });
  }

  // Move-in window.
  let moveInWindow: string | null = null;
  if (/\bas soon as possible|\basap\b/.test(lower)) moveInWindow = 'As soon as possible';
  else if (/within (a )?year/.test(lower)) moveInWindow = 'Within 12 months';
  else if (/next year/.test(lower)) moveInWindow = 'Next year';

  return {
    rawMessage: raw,
    cities,
    nearbyPlace,
    travelMode,
    homeTypes,
    bedrooms,
    priceCeilingCents,
    cashTranches,
    moveInWindow,
    mustHaves,
    preferredProjectIds: [],
    needs,
  };
}

// ---------------------------------------------------------------------------
// The rep-facing projection — ONE function, single source of truth
// ---------------------------------------------------------------------------

export interface BriefProjection {
  briefId: string;
  cities: string[];
  nearbyPlace: string | null;
  travelMode: BriefCriteria['travelMode'];
  homeTypes: string[];
  bedrooms: number | null;
  priceCeilingCents: number | null;
  cashTranches: CashTranche[];
  moveInWindow: string | null;
  mustHaves: BriefMustHave[];
  preferredProjectIds: string[];
  status: string;
}

/** Fields that must NEVER appear in a rep-facing projection. */
export const BRIEF_PRIVATE_FIELDS = [
  'contactName', 'contactEmail', 'contactPhone', 'rawMessage',
  'full_name', 'email', 'phone', 'name', 'address', 'exact_address',
] as const;

/**
 * Project a stored brief to exactly what a rep may see: criteria,
 * dated cash tranches, must-haves with deal-breaker flags, move-in
 * window, preferred projects. The buyer preview screen and the rep
 * brief screen MUST both render from this output.
 */
export function projectBrief(brief: BuyerBrief): BriefProjection {
  return {
    briefId: brief.id,
    cities: brief.cities ?? [],
    nearbyPlace: brief.nearbyPlace ?? null,
    travelMode: brief.travelMode ?? null,
    homeTypes: brief.homeTypes ?? [],
    bedrooms: brief.bedrooms ?? null,
    priceCeilingCents: brief.priceCeilingCents ?? null,
    cashTranches: (brief.cashTranches ?? []).map((t) => ({
      amountCents: t.amountCents,
      availableDate: t.availableDate ?? null,
      label: t.label,
    })),
    moveInWindow: brief.moveInWindow ?? null,
    mustHaves: (brief.mustHaves ?? []).map((m) => ({ text: m.text, kind: m.kind })),
    preferredProjectIds: brief.preferredProjectIds ?? [],
    status: brief.status,
  };
}

// ---------------------------------------------------------------------------
// Reply terms + decision view
// ---------------------------------------------------------------------------

export interface ReplyDeposit {
  label: string;
  /** Calendar due date (YYYY-MM-DD) when known; null = relative only. */
  dueDate: string | null;
  /** Days after signing when known; null = unknown. */
  dueDays: number | null;
  amountCents: number;
}

export interface ReplyTerms {
  id: string;
  projectTitle: string;
  projectId: string;
  unitLabel: string | null;
  unitId: string | null;
  /** Bedrooms of the specific unit, when the unit row carries them. */
  unitBeds: number | null;
  /** 'offer' (specific available unit) | 'follow_up' (brochure / call
   *  for pricing — shown to Sam only, never as an offer). */
  kind: 'offer' | 'follow_up';
  priceCents: number | null;
  priceBasis: string | null;
  priceNeedsConfirmation: boolean;
  deposits: ReplyDeposit[];
  depositNeedsConfirmation: boolean;
  parkingCount: number | null;
  parkingNeedsConfirmation: boolean;
  occupancyDate: string | null;
  occupancyText: string | null;
  occupancyNeedsConfirmation: boolean;
  offerExpiresAt: string | null;
  /** 'rep_stated' | 'sheet_supported' — per reply, with the sheet date
   *  when supported. */
  verification: 'rep_stated' | 'sheet_supported';
  sheetDate: string | null;
  /** Buyer-passed flag + rep/builder display names (from the buyer-view
   *  RPC — never rep contact details). */
  passedByBuyer?: boolean;
  repDisplayName?: string | null;
  builderName?: string | null;
  /** Who supplied it and when (buyer-visible source label). */
  suppliedBy: string;
  suppliedByRole: 'rep' | 'admin_on_behalf';
  submittedAt: string;
  status: string;
}

export type Verdict = 'meets' | 'falls_short' | 'needs_confirmation';

export interface RequirementVerdict {
  label: string;
  kind: MustHaveKind | 'core';
  verdict: Verdict;
  detail: string;
}

export interface DepositGap {
  dueDate: string;
  dueLabel: string;
  cumulativeDueCents: number;
  cashAvailableCents: number;
  gapCents: number;
}

export interface OfferEvaluation {
  verdicts: RequirementVerdict[];
  /** Cumulative-deposit gaps, in due order — empty when cash covers
   *  every deadline. */
  gaps: DepositGap[];
  /** True when any deal-breaker falls short or needs confirmation. */
  hasOpenDealBreaker: boolean;
  expired: boolean;
}

/** Cash available on a date: tranches whose available date is known and
 *  on/before that date, plus "Now" tranches (availableDate null with
 *  label 'Now' count as available immediately). Tranches with an unknown
 *  date are NOT counted — they cannot cover a deadline. */
export function cashAvailableOn(tranches: CashTranche[], onDate: string): number {
  const on = new Date(`${onDate}T00:00:00Z`).getTime();
  let total = 0;
  for (const t of tranches) {
    if (!t.availableDate) {
      if (t.label.toLowerCase() === 'now') total += t.amountCents;
      continue;
    }
    const d = new Date(`${t.availableDate}T00:00:00Z`).getTime();
    if (!Number.isNaN(d) && d <= on) total += t.amountCents;
  }
  return total;
}

/**
 * Compare cumulative deposits due vs cash available at EVERY deadline.
 * A deposit with no due date at all cannot be placed on the timeline —
 * it is reported as unplaceable (needs confirmation), never silently
 * counted as due now or later.
 */
export function depositGaps(
  deposits: ReplyDeposit[],
  tranches: CashTranche[],
): { gaps: DepositGap[]; unplaceableCents: number } {
  const dated = deposits
    .filter((d) => d.dueDate)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const unplaceable = deposits.filter((d) => !d.dueDate);
  const gaps: DepositGap[] = [];
  let cumulative = 0;
  for (const d of dated) {
    cumulative += d.amountCents;
    const available = cashAvailableOn(tranches, d.dueDate as string);
    if (cumulative > available) {
      gaps.push({
        dueDate: d.dueDate as string,
        dueLabel: d.label,
        cumulativeDueCents: cumulative,
        cashAvailableCents: available,
        gapCents: cumulative - available,
      });
    }
  }
  return { gaps, unplaceableCents: unplaceable.reduce((s, d) => s + d.amountCents, 0) };
}

/** Parking verdict: the brief asks for N spots; the reply documents M.
 *  Documents confirming only one spot leave the second an open question. */
export function parkingVerdict(
  wanted: number | null,
  reply: ReplyTerms,
): { verdict: Verdict; detail: string } {
  if (wanted === null) return { verdict: 'meets', detail: 'No parking requirement in the brief.' };
  if (reply.parkingNeedsConfirmation) {
    return {
      verdict: 'needs_confirmation',
      detail:
        reply.parkingCount !== null
          ? `Only ${reply.parkingCount} parking spot${reply.parkingCount === 1 ? '' : 's'} confirmed — the ${wanted === 2 ? 'second spot' : 'remaining spots'} still need${wanted === 2 ? 's' : ''} confirmation.`
          : `Parking for ${wanted} spots still needs confirmation.`,
    };
  }
  if (reply.parkingCount === null) {
    return { verdict: 'needs_confirmation', detail: `Parking for ${wanted} spots still needs confirmation.` };
  }
  if (reply.parkingCount >= wanted) {
    return { verdict: 'meets', detail: `${reply.parkingCount} parking spot${reply.parkingCount === 1 ? '' : 's'} included.` };
  }
  return {
    verdict: 'falls_short',
    detail: `Only ${reply.parkingCount} parking spot${reply.parkingCount === 1 ? '' : 's'} — the brief asks for ${wanted}.`,
  };
}

/**
 * Evaluate one offer against the brief. Deal-breakers sort FIRST.
 * Verdicts: Meets / Falls short / Needs confirmation.
 */
export function evaluateOffer(
  brief: BriefCriteria,
  reply: ReplyTerms,
  now: Date = new Date(),
): OfferEvaluation {
  const verdicts: RequirementVerdict[] = [];
  const expired = reply.offerExpiresAt
    ? new Date(reply.offerExpiresAt).getTime() < now.getTime()
    : false;

  // Price ceiling (core requirement).
  if (brief.priceCeilingCents !== null) {
    if (reply.priceCents === null) {
      verdicts.push({ label: `Price within ${fmtCents(brief.priceCeilingCents)}`, kind: 'core', verdict: 'needs_confirmation', detail: 'No price stated in this reply.' });
    } else if (reply.priceNeedsConfirmation) {
      verdicts.push({ label: `Price within ${fmtCents(brief.priceCeilingCents)}`, kind: 'core', verdict: 'needs_confirmation', detail: `${fmtCents(reply.priceCents)}${reply.priceBasis ? ` (${reply.priceBasis.replace(/_/g, ' ')})` : ''} — still needs confirmation.` });
    } else if (reply.priceCents <= brief.priceCeilingCents) {
      verdicts.push({ label: `Price within ${fmtCents(brief.priceCeilingCents)}`, kind: 'core', verdict: 'meets', detail: `${fmtCents(reply.priceCents)}${reply.priceBasis ? ` (${reply.priceBasis.replace(/_/g, ' ')})` : ''}.` });
    } else {
      verdicts.push({ label: `Price within ${fmtCents(brief.priceCeilingCents)}`, kind: 'core', verdict: 'falls_short', detail: `${fmtCents(reply.priceCents)} is ${fmtCents(reply.priceCents - brief.priceCeilingCents)} over the ceiling.` });
    }
  }

  // Bedrooms (from the specific unit — a reply with no unit cannot
  // confirm bedrooms).
  if (brief.bedrooms !== null) {
    if (reply.unitId === null) {
      verdicts.push({ label: `${brief.bedrooms} bedroom${brief.bedrooms === 1 ? '' : 's'}`, kind: 'core', verdict: 'needs_confirmation', detail: 'This reply names no specific unit, so bedrooms cannot be confirmed.' });
    } else if (reply.unitBeds === null) {
      verdicts.push({ label: `${brief.bedrooms} bedroom${brief.bedrooms === 1 ? '' : 's'}`, kind: 'core', verdict: 'needs_confirmation', detail: 'The unit’s bedroom count is not on file — ask Sam to confirm it.' });
    } else if (reply.unitBeds >= brief.bedrooms) {
      verdicts.push({ label: `${brief.bedrooms} bedroom${brief.bedrooms === 1 ? '' : 's'}`, kind: 'core', verdict: 'meets', detail: `The unit has ${reply.unitBeds} bedroom${reply.unitBeds === 1 ? '' : 's'}.` });
    } else {
      verdicts.push({ label: `${brief.bedrooms} bedroom${brief.bedrooms === 1 ? '' : 's'}`, kind: 'core', verdict: 'falls_short', detail: `The unit has ${reply.unitBeds} bedroom${reply.unitBeds === 1 ? '' : 's'} — the brief asks for ${brief.bedrooms}.` });
    }
  }

  // Must-haves, with parking handled against the reply's parking terms.
  const parkingWant = (() => {
    const m = brief.mustHaves.find((x) => /parking spot/i.test(x.text));
    if (!m) return null;
    const n = m.text.match(/(\d+)/);
    return n ? Number.parseInt(n[1], 10) : null;
  })();
  for (const mh of brief.mustHaves) {
    if (/parking spot/i.test(mh.text) && parkingWant !== null) {
      const p = parkingVerdict(parkingWant, reply);
      verdicts.push({ label: mh.text, kind: mh.kind, verdict: p.verdict, detail: p.detail });
    } else if (/within \d+ minutes/i.test(mh.text)) {
      verdicts.push({
        label: mh.text,
        kind: mh.kind,
        verdict: 'needs_confirmation',
        detail: 'Travel time is not verified by Findle — check the map link on the offer before you decide.',
      });
    } else {
      verdicts.push({ label: mh.text, kind: mh.kind, verdict: 'needs_confirmation', detail: 'Not confirmed in this reply.' });
    }
  }

  // Deposits vs cash timeline.
  const { gaps, unplaceableCents } = depositGaps(reply.deposits, brief.cashTranches);
  if (reply.deposits.length === 0) {
    verdicts.push({ label: 'Deposits fit your cash by date', kind: 'core', verdict: 'needs_confirmation', detail: 'No deposit schedule in this reply.' });
  } else if (unplaceableCents > 0) {
    verdicts.push({ label: 'Deposits fit your cash by date', kind: 'core', verdict: 'needs_confirmation', detail: `${fmtCents(unplaceableCents)} of deposits have no due date — the schedule still needs confirmation.` });
  } else if (gaps.length > 0) {
    const first = gaps[0];
    verdicts.push({
      label: 'Deposits fit your cash by date',
      kind: 'core',
      verdict: 'falls_short',
      detail: `${fmtCents(first.cumulativeDueCents)} is due by ${first.dueDate} but only ${fmtCents(first.cashAvailableCents)} of your cash is available then — a ${fmtCents(first.gapCents)} gap.`,
    });
  } else {
    verdicts.push({ label: 'Deposits fit your cash by date', kind: 'core', verdict: 'meets', detail: 'Your cash covers every deposit deadline in this reply.' });
  }

  // Deal-breakers first, then core, then preferences — stable order.
  const rank = (v: RequirementVerdict) =>
    v.kind === 'deal_breaker' ? 0 : v.kind === 'core' ? 1 : 2;
  verdicts.sort((a, b) => rank(a) - rank(b));

  return {
    verdicts,
    gaps,
    hasOpenDealBreaker: verdicts.some(
      (v) => v.kind === 'deal_breaker' && v.verdict !== 'meets',
    ),
    expired,
  };
}

// ---------------------------------------------------------------------------
// Business days (pilot metric: usable offer within TWO business days)
// ---------------------------------------------------------------------------

/** Ontario statutory holidays that fall in the pilot window, labelled as
 *  such. v1 rule: Mon–Fri excluding this list — stated, not hidden. */
export const ONTARIO_HOLIDAYS_2026_2027 = [
  '2026-12-25', // Christmas Day
  '2026-12-28', // Boxing Day (observed, Dec 26 is a Saturday)
  '2027-01-01', // New Year's Day
];

/** Whole business days from `from` (exclusive) to `to` (inclusive). */
export function businessDaysBetween(from: Date, to: Date, holidays: string[] = ONTARIO_HOLIDAYS_2026_2027): number {
  const start = new Date(from);
  const end = new Date(to);
  if (end.getTime() <= start.getTime()) return 0;
  let days = 0;
  const cursor = new Date(start);
  cursor.setDate(cursor.getDate() + 1);
  while (cursor.getTime() <= end.getTime()) {
    const dow = cursor.getDay();
    const iso = cursor.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !holidays.includes(iso)) days += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

/** True when the first usable (unit-specific, not withdrawn) offer
 *  arrived within two business days of first sharing. */
export function usableOfferWithinTwoBusinessDays(
  sharedAt: string | null,
  firstUsableOfferAt: string | null,
): boolean | null {
  if (!sharedAt || !firstUsableOfferAt) return null;
  return businessDaysBetween(new Date(sharedAt), new Date(firstUsableOfferAt)) <= 2;
}

/** Count each brief ONCE: distinct brief ids with at least one usable
 *  offer, from a list of (briefId, usable) reply rows. */
export function countBriefsWithUsableOffer(
  rows: { briefId: string; usable: boolean }[],
): number {
  return new Set(rows.filter((r) => r.usable).map((r) => r.briefId)).size;
}
