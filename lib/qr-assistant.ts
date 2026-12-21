// lib/qr-assistant.ts — QR-powered project assistant (2026-11-26).
//
// Pure, deterministic logic for the five connected QR features. ALL dollar
// math is integer cents; the AI never computes numbers. Answers are built
// ONLY from the project's listing row + dated builder documents on file —
// anything unpublished is labelled "not published" and routed to Sam.
//
// Pilot project: Arbor Grove, Royal Pine Homes, Brampton
// (slug arbor-grove-brampton, id 3cf4646d-1f8a-4470-be4d-6ac4785abd4b).
// TEST FIXTURES for the pieces that do not exist yet are labelled as such
// below (ARBOR_GROVE_FIXTURE) — they are NOT builder-confirmed data and
// must be replaced by real project_documents / project_units rows before
// any figure they carry is quoted to a buyer.
//
// Rules (findle_release_checks):
// - Every price carries a typed basis; never invent a figure.
// - Parking included-vs-purchasable is distinguished; "not published"
//   when no sheet says anything. Never infer parking from beds/price.
// - Occupancy dates are estimates until the builder confirms them.
// - No broker payout wording anywhere.

import { fmtCents, type DepositInput, type ResolvedInstalment } from './help-me-choose';

// ---------------------------------------------------------------------------
// QR placement — carried to the lead, never in leads.source
// ---------------------------------------------------------------------------

export type QrPlacement = 'qr-sign' | 'qr-brochure';

/** Valid QR placement params (?src=qr-sign / ?src=qr-brochure). Anything
 *  else is not a QR scan — the landing page renders normally. */
export function parseQrPlacement(raw: string | null | undefined): QrPlacement | null {
  if (raw === 'qr-sign' || raw === 'qr-brochure') return raw;
  return null;
}

export function placementLabel(p: QrPlacement): string {
  return p === 'qr-sign' ? 'Site sign' : 'Brochure';
}

// ---------------------------------------------------------------------------
// Pilot fixture — Arbor Grove (CLEARLY LABELLED test fixture, NOT data)
// ---------------------------------------------------------------------------
//
// What is REAL (from c21_portal_listings, verified 2026-11-26):
// - from $711,000 net, Coming Soon, Royal Pine Homes, Brampton
// - deposit: "$80,000 total — $10,000 with offer; $10,000 in 60 days;
//   $10,000 in 90 days; $10,000 in 120 days; $10,000 in 180 days;
//   $10,000 in 220 days; $10,000 in 280 days; $10,000 in 320 days
//   (per Royal Pine price list, Nov 24, 2026)" — 8 x $10,000 = $80,000.
// - highlights: 1,600-2,150 sq ft, 3-storey towns, 3-4 bedrooms,
//   Castlemore, Countryside Dr & McVean Dr, "Estimated completion 2028".
//
// What is MISSING (no rows exist — see 01-inspect.md §6):
// - NO project_units rows, NO unit_deposit_schedules rows,
//   NO builder-confirmed project_documents row, NO parking mention.
// The fixture below records exactly that absence so the UI can say
// "not published" instead of guessing. Do NOT fill these in without a
// dated builder sheet.
export const ARBOR_GROVE_FIXTURE = {
  projectId: '3cf4646d-1f8a-4470-be4d-6ac4785abd4b',
  slug: 'arbor-grove-brampton',
  title: 'Arbor Grove',
  developer: 'Royal Pine Homes',
  city: 'Brampton',
  /** Project-level deposit schedule, parsed from the listing text. */
  depositInputs: [
    { dueDays: 0, amountCents: 1_000_000, label: 'With offer' },
    { dueDays: 60, amountCents: 1_000_000, label: '60 days after signing' },
    { dueDays: 90, amountCents: 1_000_000, label: '90 days after signing' },
    { dueDays: 120, amountCents: 1_000_000, label: '120 days after signing' },
    { dueDays: 180, amountCents: 1_000_000, label: '180 days after signing' },
    { dueDays: 220, amountCents: 1_000_000, label: '220 days after signing' },
    { dueDays: 280, amountCents: 1_000_000, label: '280 days after signing' },
    { dueDays: 320, amountCents: 1_000_000, label: '320 days after signing' },
  ] as DepositInput[],
  depositTotalCents: 8_000_000,
  /** Date embedded in the deposit text — NOT a date column. */
  depositSourceText: 'per Royal Pine price list, Nov 24, 2026',
  depositSourceDate: '2026-11-24',
  hasUnits: false,
  hasBuilderConfirmedSheet: false,
  hasParkingTerms: false,
  /** Documents still needed from Royal Pine (01-inspect.md §6). */
  documentsNeeded: [
    'Builder-confirmed dated price sheet — per-unit prices + the $80,000 deposit schedule + parking terms (project_documents, kind price_sheet, verification_state builder-confirmed)',
    'Floor-plan set with dimensions (project_documents, kind floor_plan, dated, builder-confirmed) + per-plan project_units rows',
    'Per-unit deposit schedules (unit_deposit_schedules rows for each pilot unit)',
    'Parking terms in writing — included vs purchasable + extra-parking cost, per unit or per plan',
    'Occupancy/completion confirmation in writing (the "Estimated completion 2028" highlight is text-mined, not a confirmed date)',
    'Builder contact + sheet provenance — confirm the Royal Pine contact in the builders directory and that sheets come from the builder, not a buyer upload',
  ],
} as const;

// ---------------------------------------------------------------------------
// Tappable-question answers — from the listing row only
// ---------------------------------------------------------------------------

export interface QrProjectFacts {
  title: string;
  city: string | null;
  neighborhood: string | null;
  developer: string | null;
  priceText: string | null;
  priceBasis: string | null;
  statusText: string;
  depositLines: string[];
  highlights: string[];
  /** Record last update (updated_at / created_at) — "last inventory update". */
  lastUpdatedAt: string | null;
  /** Effective date of a builder-confirmed sheet, when one is on file. */
  sheetDate: string | null;
}

export interface QrAnswer {
  question: string;
  answer: string;
  /** 'published' | 'not-published' | 'estimate' */
  state: 'published' | 'not-published' | 'estimate';
  source: string;
}

const PRICE_BASIS_LABEL: Record<string, string> = {
  net: 'net of HST rebate',
  net_of_rebate: 'net of HST rebate',
  hst_included: 'HST included',
  hst_extra: 'HST extra',
};

/** The three tappable questions for a scanned project, answered from that
 *  project's records only. Parking is deliberately NOT one of the three:
 *  no parking data exists anywhere, so it is answered "not published"
 *  through the own-question path instead of pretending a tap can answer it. */
export function qrTappableAnswers(facts: QrProjectFacts): QrAnswer[] {
  const basis = facts.priceBasis ? PRICE_BASIS_LABEL[facts.priceBasis] ?? facts.priceBasis : null;
  const price: QrAnswer = {
    question: 'What does it cost?',
    answer:
      facts.priceText && !/contact for pricing/i.test(facts.priceText)
        ? `${facts.title} is listed from ${facts.priceText}${basis ? ` (${basis})` : ''}. That is a project-level starting price — per-unit prices are not published yet, so ask Sam to confirm the price for the floor plan you want.`
        : `No starting price is published for ${facts.title} yet. Ask Sales to confirm current pricing with the builder.`,
    state: facts.priceText && !/contact for pricing/i.test(facts.priceText) ? 'published' : 'not-published',
    source: 'Findle project record',
  };
  const depositText = facts.depositLines.join(' ');
  const deposit: QrAnswer = {
    question: 'What is the deposit schedule?',
    answer: depositText
      ? `The published deposit schedule is: ${depositText}. The builder deposit is separate from your mortgage down payment.`
      : `The deposit structure for ${facts.title} isn't published yet — the Sales team can confirm it with the builder.`,
    state: depositText ? 'published' : 'not-published',
    source: facts.sheetDate
      ? `Builder price sheet effective ${facts.sheetDate}`
      : 'Findle project record (deposit text as published by the builder)',
  };
  const occupancyLine = facts.highlights.find((h) => /occup|completion|move.?in|closing/i.test(h) && !/closing cost/i.test(h));
  const occupancy: QrAnswer = {
    question: 'When can I move in?',
    answer: occupancyLine
      ? `${occupancyLine.trim()} — this is an estimate. Pre-construction occupancy dates are tentative until the builder confirms them.`
      : `No occupancy or completion date is published for ${facts.title} yet. Ask Sales to confirm the current estimate with the builder.`,
    state: occupancyLine ? 'estimate' : 'not-published',
    source: 'Findle project record (builder highlight as published)',
  };
  return [price, deposit, occupancy];
}

/** Answer for the parking follow-up (and any parking question): the
 *  included-vs-purchasable distinction, or "not published". `beds` is
 *  accepted only to echo the buyer's question back — it is NEVER used
 *  to infer a parking answer. */
export function qrParkingAnswer(facts: { title: string }, beds: number | null): QrAnswer {
  return {
    question: beds ? `Is parking included for a ${beds}-bedroom home?` : 'Is parking included?',
    answer:
      `Parking terms for ${facts.title} are not published — Findle has no record of whether parking is included with a home or must be purchased separately, or what extra parking costs. ` +
      `Ask the sales team to confirm: is parking included for the floor plan you want, and if not, what does an extra spot cost?`,
    state: 'not-published',
    source: 'No parking record on file for this project',
  };
}

/** Detect a parking ask inside a free-text own question. */
export function mentionsParking(text: string): boolean {
  return /\bpark(ing|ed)?\b/i.test(text || '');
}

/** Detect a bedroom count inside a free-text own question ("three-bedroom",
 *  "3 bedroom", "3-bed"). Returns null when none is stated. */
export function mentionedBeds(text: string): number | null {
  const s = (text || '').toLowerCase();
  const word: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const m = s.match(/(\d+)[\s-]*(?:bed|br\b)/) || s.match(/(one|two|three|four|five)[\s-]*(?:bed|bedroom)/);
  if (!m) return null;
  return /^\d+$/.test(m[1]) ? Number(m[1]) : (word[m[1]] ?? null);
}

// ---------------------------------------------------------------------------
// Cash timeline — Feature 2 core (extends lib/help-me-choose.ts)
// ---------------------------------------------------------------------------

export interface CashTimelineItem {
  /** Days after signing the cash becomes available. 0 = now / at signing. */
  availableDays: number;
  amountCents: number;
}

export interface CashTimelinePoint {
  dueDays: number;
  dueLabel: string;
  /** Cumulative deposits due at this point, in cents. */
  cumulativeDueCents: number;
  /** Cash available at this point, in cents. */
  cashAvailableCents: number;
  /** Negative = shortfall. */
  gapCents: number;
  /** Calendar date of this deadline, when a signing date was given. */
  calendarDate: string | null;
}

/** Add whole days to an ISO date (YYYY-MM-DD). Null when the input is not
 *  a valid date — never a guessed date. */
export function addDaysToDate(isoDate: string | null | undefined, days: number): string | null {
  if (!isoDate) return null;
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Cumulative cash vs cumulative deposits at EVERY deadline.
 *
 * ACCEPTANCE FIXTURE: $35,000 now + $25,000 in 6 months (~day 180)
 * against $40,000 due in 30 days → at day 30: due $40,000 vs cash
 * $35,000 = $5,000 shortfall.
 */
export function evaluateCashTimeline(
  instalments: ResolvedInstalment[],
  cash: CashTimelineItem[],
  signingDate: string | null,
): { points: CashTimelinePoint[]; tightest: CashTimelinePoint | null; fits: boolean; missingPrice: boolean } {
  const dated = [...instalments]
    .filter((x) => x.dueDays !== null)
    .sort((a, b) => (a.dueDays as number) - (b.dueDays as number));
  const points: CashTimelinePoint[] = [];
  let cumulativeDue = 0;
  for (const inst of dated) {
    cumulativeDue += inst.amountCents;
    const day = inst.dueDays as number;
    const cashAvailable = cash
      .filter((c) => c.availableDays <= day)
      .reduce((s, c) => s + c.amountCents, 0);
    points.push({
      dueDays: day,
      dueLabel: inst.label,
      cumulativeDueCents: cumulativeDue,
      cashAvailableCents: cashAvailable,
      gapCents: cashAvailable - cumulativeDue,
      calendarDate: addDaysToDate(signingDate, day),
    });
  }
  let tightest: CashTimelinePoint | null = null;
  for (const p of points) {
    if (!tightest || p.gapCents < tightest.gapCents) tightest = p;
  }
  return {
    points,
    tightest,
    fits: points.every((p) => p.gapCents >= 0),
    missingPrice: instalments.length === 0,
  };
}

/** Parse a natural-language cash statement into a timeline.
 *  "I have $35,000 now and another $25,000 in six months" →
 *  [{0, $35,000}, {180, $25,000}]. Amounts without a date attach to
 *  "now". A second amount with "in N months/weeks/days" gets that day
 *  count (months = 30 days). Returns null when no amount is found. */
export function parseCashTimeline(text: string): CashTimelineItem[] | null {
  const s = (text || '').toLowerCase();
  const amounts: { index: number; cents: number }[] = [];
  const re = /\$?\s*([\d,]+(?:\.\d{2})?)\s*k?\b/g;
  // Only amounts preceded by $ or followed by k / "thousand" / "dollars"
  // count as money — bare numbers (beds, months) must not become cash.
  const moneyRe = /(?:\$|usd\s*)?([\d,]+(?:\.\d{2})?)\s*(k|thousand)?/gi;
  void re;
  let m: RegExpExecArray | null;
  while ((m = moneyRe.exec(s)) !== null) {
    const raw = m[0];
    const hasDollar = raw.includes('$');
    const hasK = !!m[2];
    const followedByMoneyWord = /^\s*(k|thousand|dollars|bucks)\b/.test(s.slice(m.index + m[0].length));
    if (!hasDollar && !hasK && !followedByMoneyWord) continue;
    let dollars = Number(m[1].replace(/,/g, ''));
    if (hasK) dollars *= 1000;
    if (!Number.isFinite(dollars) || dollars <= 0) continue;
    amounts.push({ index: m.index, cents: Math.round(dollars * 100) });
  }
  if (amounts.length === 0) return null;
  const out: CashTimelineItem[] = [];
  for (let i = 0; i < amounts.length; i++) {
    const a = amounts[i];
    const nextIndex = i + 1 < amounts.length ? amounts[i + 1].index : s.length;
    const segment = s.slice(a.index, nextIndex);
    // "now", "today", "at signing", "up front" → day 0.
    let day = 0;
    const inMatch = segment.match(/in\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(month|week|day)s?/);
    if (inMatch) {
      const word: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
      const n = /^\d+$/.test(inMatch[1]) ? Number(inMatch[1]) : (word[inMatch[1]] ?? 0);
      day = inMatch[2] === 'month' ? n * 30 : inMatch[2] === 'week' ? n * 7 : n;
    } else if (/after\s+(\d+)\s*(month|week|day)s?/.test(segment)) {
      const am = segment.match(/after\s+(\d+)\s*(month|week|day)s?/)!;
      const n = Number(am[1]);
      day = am[2] === 'month' ? n * 30 : am[2] === 'week' ? n * 7 : n;
    }
    // First amount with no timing phrase is "now" (day 0).
    out.push({ availableDays: day, amountCents: a.cents });
  }
  return out;
}

/** Parse a "due in N days" label from parseDepositLines' `when` strings
 *  ("At signing" → 0, "60 days" → 60, "in 90 days" → 90). Null when the
 *  due point is not stated. */
export function parseDueDays(when: string): number | null {
  const s = (when || '').toLowerCase();
  if (/signing|offer|closing|upon/.test(s) && !/\d/.test(s)) return 0;
  const m = s.match(/(\d+)\s*days?/);
  return m ? Number(m[1]) : null;
}

/**
 * Direct extraction of a dated instalment sequence from raw deposit
 * text — the fallback when parseDepositLines() returns no instalments
 * (e.g. Arbor Grove's single line: "$80,000 total — $10,000 with offer;
 * $10,000 in 60 days; … $10,000 in 320 days"). Only "$amount + due
 * point" pairs are extracted; the stated total (when present) is
 * checked against the instalment sum and returned alongside, never
 * silently trusted. Nothing is invented: a line with no such pairs
 * returns null.
 */
export function extractDepositInstalments(lines: string[]): {
  inputs: DepositInput[];
  statedTotalCents: number | null;
  sumMatchesTotal: boolean;
} | null {
  const text = (lines || []).join(' ');
  const pairRe = /\$([\d,]+(?:\.\d{2})?)\s*(?:with offer|at signing|on signing|upon signing|in\s+(\d+)\s*days?|at\s+(\d+)\s*days?|on day\s+(\d+))/gi;
  const inputs: DepositInput[] = [];
  let m: RegExpExecArray | null;
  while ((m = pairRe.exec(text)) !== null) {
    const amount = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const dayStr = m[2] ?? m[3] ?? m[4];
    const dueDays = dayStr !== undefined ? Number(dayStr) : 0;
    inputs.push({
      dueDays,
      amountCents: Math.round(amount * 100),
      label: dueDays === 0 ? 'With offer' : `${dueDays} days after signing`,
    });
  }
  if (inputs.length === 0) return null;
  const totalMatch = text.match(/\$\s*([\d,]+)\s*total/i);
  const statedTotalCents = totalMatch ? Math.round(Number(totalMatch[1].replace(/,/g, '')) * 100) : null;
  const sum = inputs.reduce((s, x) => s + (x.amountCents ?? 0), 0);
  return {
    inputs,
    statedTotalCents,
    sumMatchesTotal: statedTotalCents === null ? true : sum === statedTotalCents,
  };
}

/** One-line deposit-fit verdict for a result card. */
export function depositFitVerdict(tightest: CashTimelinePoint | null, fits: boolean): string {
  if (!tightest) return 'Deposit fit unconfirmed — no dated instalments are published for this home.';
  if (fits) return `Fits your cash timeline — tightest point is ${fmtCents(tightest.cashAvailableCents - tightest.cumulativeDueCents)} spare at ${tightest.dueLabel.toLowerCase()}.`;
  return `Short by ${fmtCents(-tightest.gapCents)} at ${tightest.dueLabel.toLowerCase()} — you would have ${fmtCents(tightest.cashAvailableCents)} available against ${fmtCents(tightest.cumulativeDueCents)} due.`;
}

// ---------------------------------------------------------------------------
// Floor-plan watch — duplicate suppression (Feature 3)
// ---------------------------------------------------------------------------

/** True when a re-uploaded sheet is the same version the watch already
 *  saw — no duplicate alert. Compares the sheet fingerprint (content
 *  hash or storage path + version) AND the watched values: same
 *  fingerprint + same values = nothing changed. */
export function isDuplicateSheetUpload(
  previousFingerprint: string | null | undefined,
  newFingerprint: string | null | undefined,
  previousValues: Record<string, unknown>,
  newValues: Record<string, unknown>,
): boolean {
  if (!previousFingerprint || !newFingerprint) return false;
  if (previousFingerprint !== newFingerprint) return false;
  return JSON.stringify(previousValues) === JSON.stringify(newValues);
}

/** Small-group suppression for the demand dashboard (Feature 5):
 *  cells with fewer than this many unique buyers are never shown. */
export const DEMAND_SUPPRESSION_MIN_BUYERS = 5;

// ---------------------------------------------------------------------------
// Reservation checklist — revision rule (Feature 4)
// ---------------------------------------------------------------------------

export interface ChecklistRevision {
  field: string;
  previousValue: string | null;
  updatedValue: string | null;
  changedAt: string;
  source: string;
}

/** A revised date never overwrites silently: the previous value is kept
 *  on the revision record and shown beside the updated one until the
 *  buyer reviews it. */
export function revisionForDateChange(
  field: string,
  previousValue: string | null,
  updatedValue: string | null,
  source: string,
): ChecklistRevision {
  return {
    field,
    previousValue,
    updatedValue,
    changedAt: new Date().toISOString(),
    source,
  };
}
