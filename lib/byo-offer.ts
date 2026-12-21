// lib/byo-offer.ts — "Bring Your Own Builder Offer" offer reader (2026-11-26).
//
// Pure, deterministic logic for reading a buyer-uploaded builder offer.
// ALL money math is integer cents (via lib/help-me-choose.ts); the reader
// never invents a figure. Every fact carries its source page + excerpt so
// the UI can show the buyer exactly where it came from.
//
// Hard rules (findle_release_checks + BYO inspect):
// - A price, deposit, or unit number that is not on the sheet stays
//   unknown — never interpolated from a neighbouring page.
// - "Parking available" does NOT establish parking is included.
// - "Selected suites" does NOT establish an incentive applies to this unit.
// - Two pages with different prices/dates are a conflict: show BOTH
//   passages, declare no winner.
// - Every extracted figure is labelled "from your uploaded sheet — not
//   yet builder-confirmed" until a builder confirms it.
// - Deposits are calculated in code from the documented unit price;
//   relative timing ("30 days after signing") until a signing date is known.

import {
  resolveInstalments,
  depositWindow,
  dueLabel,
  fmtCents,
  extractSheetDate,
  type DepositInput,
} from './help-me-choose';

export const BYO_OFFER_LABEL =
  'From your uploaded sheet — not yet builder-confirmed';

export interface ByoPage {
  documentId: string;
  fileName: string;
  /** 1-based page number within its document. */
  page: number;
  status: 'readable' | 'unreadable';
  unreadableReason?: string | null;
  /** Extracted text ('' when unreadable). */
  text: string;
}

export interface ByoExcerpt {
  documentId: string;
  fileName: string;
  page: number;
  text: string;
}

export interface ByoPriceMention {
  cents: number;
  label: string;
  excerpt: ByoExcerpt;
}

export interface ByoParking {
  /** 'included' | 'extra-cost' | 'available-only' | 'not-mentioned' */
  state: 'included' | 'extra-cost' | 'available-only' | 'not-mentioned';
  excerpts: ByoExcerpt[];
  /** Extra cost in cents when stated, else null. */
  extraCents: number | null;
}

export interface ByoIncentive {
  excerpts: ByoExcerpt[];
  /** True when the sheet limits the incentive to "selected suites". */
  selectedSuitesOnly: boolean;
}

export interface ByoOfferFacts {
  unitLabels: string[];
  prices: ByoPriceMention[];
  /** Distinct PURCHASE prices only (lines stating the purchase price).
   *  Other money mentions (parking, fees) never count here — >1 means a
   *  genuine price conflict. */
  distinctPrices: number[];
  purchasePrices: ByoPriceMention[];
  sheetDate: string | null;
  depositInputs: DepositInput[];
  parking: ByoParking;
  incentive: ByoIncentive;
  occupancyLines: ByoExcerpt[];
  assignmentLines: ByoExcerpt[];
  levyLines: ByoExcerpt[];
  inclusionLines: ByoExcerpt[];
  unreadablePages: { documentId: string; fileName: string; page: number; reason: string | null }[];
  readablePageCount: number;
  pageCount: number;
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

export function pageLines(page: ByoPage): string[] {
  return page.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export function allReadablePages(pages: ByoPage[]): ByoPage[] {
  return pages.filter((p) => p.status === 'readable');
}

/** Parse "$799,000" / "$799,000.00" into integer cents; null when no match. */
export function parseMoneyToCents(raw: string): number | null {
  const m = raw.match(/\$([\d,]+(?:\.\d{2})?)/);
  if (!m) return null;
  const dollars = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(dollars)) return null;
  return Math.round(dollars * 100);
}

export function moneyMentions(line: string): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(/\$([\d,]+(?:\.\d{2})?)/g)) {
    const dollars = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(dollars)) out.push(Math.round(dollars * 100));
  }
  return out;
}

function excerptFor(page: ByoPage, line: string): ByoExcerpt {
  return { documentId: page.documentId, fileName: page.fileName, page: page.page, text: line };
}

// ---------------------------------------------------------------------------
// Extraction (deterministic regex over extracted page text)
// ---------------------------------------------------------------------------

const UNIT_RE = /\b(?:unit|suite|apt\.?|apartment)\s*#?\s*([A-Za-z]?\d{1,4}[A-Za-z]?)\b/i;

export function extractUnitLabels(pages: ByoPage[]): string[] {
  const seen = new Map<string, number>();
  for (const page of allReadablePages(pages)) {
    for (const line of pageLines(page)) {
      const m = line.match(UNIT_RE);
      if (m) {
        const label = `Unit ${m[1].toUpperCase()}`;
        seen.set(label, (seen.get(label) ?? 0) + 1);
      }
    }
  }
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([label]) => label);
}

export function extractPrices(pages: ByoPage[]): ByoPriceMention[] {
  const out: ByoPriceMention[] = [];
  for (const page of allReadablePages(pages)) {
    for (const line of pageLines(page)) {
      // Skip the fictional-test banner line so its "$" never counts.
      if (/fictional data only/i.test(line)) continue;
      for (const cents of moneyMentions(line)) {
        out.push({
          cents,
          label: /purchase price|price:/i.test(line) ? 'Purchase price' : 'Price mentioned',
          excerpt: excerptFor(page, line),
        });
      }
    }
  }
  return out;
}

/**
 * Deposit terms from sheet text. Recognises "5% at signing", "5% in 30
 * days", "$10,000 at signing", "balance of 15% in 90 days", "10% on
 * occupancy". Unknown due points stay null (never guessed).
 */
export function extractDepositInputs(pages: ByoPage[]): DepositInput[] {
  const inputs: DepositInput[] = [];
  const seen = new Set<string>();
  for (const page of allReadablePages(pages)) {
    for (const line of pageLines(page)) {
      if (!/deposit/i.test(line)) continue;
      // Strip the thousands-separator comma INSIDE dollar amounts
      // BEFORE splitting clauses on commas: "$5,000 at signing" must
      // stay one clause, or the split turns it into "$5" + "000 at
      // signing" and the first instalment reads $5 with no due date
      // (caught on fixture 05, Nov 27 2026: showed $5 / $103,355
      // instead of $5,000 / $108,350).
      const clean = line.replace(/\$[\d,]+(?:\.\d{2})?/g, (m) => m.replace(/,/g, ''));
      // Split a deposit line on commas / "and" into per-instalment clauses.
      const clauses = clean.split(/,| and /i).map((c) => c.trim()).filter(Boolean);
      for (const clause of clauses) {
        const pct = clause.match(/(\d+(?:\.\d+)?)\s*%/);
        const fixed = parseMoneyToCents(clause);
        const dueDays = /at signing|on signing|upon signing/i.test(clause)
          ? 0
          : (clause.match(/in\s+(\d+)\s*days?/i)?.[1] ?? null);
        const onOccupancy = /on occupancy/i.test(clause);
        if (!pct && fixed === null) continue;
        const key = `${pct?.[1] ?? ''}|${fixed ?? ''}|${dueDays ?? ''}|${onOccupancy}`;
        if (seen.has(key)) continue;
        seen.add(key);
        inputs.push({
          dueDays: onOccupancy ? null : dueDays === null ? null : Number(dueDays),
          ...(fixed !== null
            ? { amountCents: fixed }
            : { percentOfPrice: Number(pct![1]) }),
          label: onOccupancy
            ? 'On occupancy'
            : dueDays === 0
              ? 'At signing'
              : dueDays !== null
                ? dueLabel(Number(dueDays))
                : 'Due date not stated',
        });
      }
    }
  }
  return inputs;
}

function linesMatching(pages: ByoPage[], re: RegExp): ByoExcerpt[] {
  const out: ByoExcerpt[] = [];
  for (const page of allReadablePages(pages)) {
    for (const line of pageLines(page)) {
      if (re.test(line)) out.push(excerptFor(page, line));
    }
  }
  return out;
}

export function extractParking(pages: ByoPage[]): ByoParking {
  const mentions = linesMatching(pages, /parking/i);
  if (mentions.length === 0) {
    return { state: 'not-mentioned', excerpts: [], extraCents: null };
  }
  const included = mentions.filter((e) => /includ/i.test(e.text));
  const extra = mentions.filter((e) => /not included|additional|extra|\$[\d,]+/i.test(e.text));
  const extraCents = extra.length > 0 ? parseMoneyToCents(extra[0].text) : null;
  if (included.length > 0 && extra.length === 0) {
    return { state: 'included', excerpts: mentions, extraCents: null };
  }
  if (extra.length > 0) {
    return { state: 'extra-cost', excerpts: mentions, extraCents };
  }
  // "Parking available." on its own establishes availability only.
  return { state: 'available-only', excerpts: mentions, extraCents: null };
}

export function extractIncentive(pages: ByoPage[]): ByoIncentive {
  const excerpts = linesMatching(pages, /credit|incentive|discount|free assignment|rebate|builder credit/i);
  return {
    excerpts,
    selectedSuitesOnly: excerpts.some((e) => /selected suites/i.test(e.text)),
  };
}

export function extractOfferFacts(pages: ByoPage[]): ByoOfferFacts {
  const prices = extractPrices(pages);
  // Purchase prices only: lines that state the purchase price. A parking
  // fee or assignment fee on the same sheet is a different figure and
  // must never look like a second purchase price (or a conflict).
  const purchasePrices = prices.filter((p) => /purchase price|price:/i.test(p.excerpt.text));
  const distinctPrices = [...new Set(purchasePrices.map((p) => p.cents))].sort((a, b) => a - b);
  const sheetDate =
    extractSheetDate(pages.map((p) => p.fileName).join(' ')) ??
    extractSheetDate(allReadablePages(pages).map((p) => p.text).join('\n'));
  const unreadablePages = pages
    .filter((p) => p.status === 'unreadable')
    .map((p) => ({
      documentId: p.documentId,
      fileName: p.fileName,
      page: p.page,
      reason: p.unreadableReason ?? null,
    }));
  return {
    unitLabels: extractUnitLabels(pages),
    prices,
    distinctPrices,
    purchasePrices,
    sheetDate,
    depositInputs: extractDepositInputs(pages),
    parking: extractParking(pages),
    incentive: extractIncentive(pages),
    occupancyLines: linesMatching(pages, /occupancy|tentative|move.?in|closing date|completion/i),
    assignmentLines: linesMatching(pages, /assignment/i),
    levyLines: linesMatching(pages, /levy|levies|development charge|capped/i),
    inclusionLines: linesMatching(pages, /includ/i),
    unreadablePages,
    readablePageCount: allReadablePages(pages).length,
    pageCount: pages.length,
  };
}

// ---------------------------------------------------------------------------
// Q&A — direct answer FIRST, then the exact supporting wording.
// ---------------------------------------------------------------------------

export interface ByoAnswer {
  /** The direct answer, in plain English. */
  direct: string;
  /** Exact supporting wording from the sheet, with page refs. */
  excerpts: ByoExcerpt[];
  /** What the sheet does NOT establish (for the "get confirmed" list). */
  notEstablished: string[];
  /** True when two pages disagree on a material figure. */
  conflict: boolean;
  /** Draft "Ask Sam to confirm" question for this answer, or null. */
  followUpDraft: string | null;
  /** Machine-readable topic, for the Ask Sam form. */
  topic: 'parking' | 'deposit' | 'inclusions' | 'incentive' | 'occupancy' | 'price' | 'assignment' | 'levies' | 'general';
}

export function draftAskSamQuestion(opts: {
  unitLabel: string | null;
  topic: ByoAnswer['topic'];
  missingDetail: string;
}): string {
  const unit = opts.unitLabel ? `For ${opts.unitLabel}, ` : '';
  switch (opts.topic) {
    case 'parking':
      return `${unit}is one parking space included in the quoted purchase price? If it costs extra, what is the price?`;
    case 'deposit':
      return `${unit}what is the full deposit schedule, and what is due first and when?`;
    case 'inclusions':
      return `${unit}what exactly is included in the quoted purchase price?`;
    case 'incentive':
      return `${unit}does the advertised incentive apply to this unit? If so, what are the conditions?`;
    case 'occupancy':
      return `${unit}what is the occupancy date, and what is the closing date after occupancy?`;
    case 'price':
      return `${unit}which purchase price applies — the sheet shows more than one?`;
    case 'assignment':
      return `${unit}is assignment permitted, and what is the assignment fee?`;
    case 'levies':
      return `${unit}are development charges and levies capped, and at what amount?`;
    default:
      return `${unit}${opts.missingDetail}`;
  }
}

function priceAnswer(pages: ByoPage[], facts: ByoOfferFacts): ByoAnswer {
  const unit = facts.unitLabels[0] ?? null;
  if (facts.distinctPrices.length > 1) {
    const excerpts = facts.purchasePrices.map((p) => p.excerpt);
    return {
      direct:
        `Your sheet shows two different purchase prices — ${facts.distinctPrices.map(fmtCents).join(' and ')} — on different pages. ` +
        `Neither one can be treated as the price for ${unit ?? 'this unit'} until Sam confirms which one applies.`,
      excerpts,
      notEstablished: ['Which purchase price applies to this unit.'],
      conflict: true,
      followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'price', missingDetail: 'which purchase price applies' }),
      topic: 'price',
    };
  }
  if (facts.distinctPrices.length === 1) {
    const price = facts.purchasePrices[0];
    return {
      direct: `The purchase price on your sheet is ${fmtCents(price.cents)}${unit ? ` for ${unit}` : ''}. ${BYO_OFFER_LABEL}.`,
      excerpts: [price.excerpt],
      notEstablished: [],
      conflict: false,
      followUpDraft: null,
      topic: 'price',
    };
  }
  return {
    direct: 'No purchase price is stated on the pages that could be read.',
    excerpts: [],
    notEstablished: ['The purchase price.'],
    conflict: false,
    followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'price', missingDetail: 'what is the purchase price for this unit' }),
    topic: 'price',
  };
}

function parkingAnswer(pages: ByoPage[], facts: ByoOfferFacts): ByoAnswer {
  const unit = facts.unitLabels[0] ?? null;
  const p = facts.parking;
  if (p.state === 'included') {
    return {
      direct: `Yes — your sheet says one parking space is included in the purchase price. ${BYO_OFFER_LABEL}.`,
      excerpts: p.excerpts,
      notEstablished: [],
      conflict: false,
      followUpDraft: null,
      topic: 'parking',
    };
  }
  if (p.state === 'extra-cost') {
    return {
      direct:
        `Parking is not included in the quoted price — your sheet prices it separately` +
        `${p.extraCents !== null ? ` at ${fmtCents(p.extraCents)}` : ''}. ${BYO_OFFER_LABEL}.`,
      excerpts: p.excerpts,
      notEstablished: [],
      conflict: false,
      followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'parking', missingDetail: 'parking cost' }),
      topic: 'parking',
    };
  }
  if (p.state === 'available-only') {
    return {
      direct:
        `Your sheet says "parking available" — that only means parking exists. It does not say parking is included in the price, or what it costs.`,
      excerpts: p.excerpts,
      notEstablished: ['Whether parking is included in the purchase price.', 'What extra parking costs, if anything.'],
      conflict: false,
      followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'parking', missingDetail: 'parking inclusion and cost' }),
      topic: 'parking',
    };
  }
  return {
    direct: 'Your sheet does not mention parking at all.',
    excerpts: [],
    notEstablished: ['Whether parking is included, and what it costs.'],
    conflict: false,
    followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'parking', missingDetail: 'parking inclusion and cost' }),
    topic: 'parking',
  };
}

function depositAnswer(pages: ByoPage[], facts: ByoOfferFacts): ByoAnswer {
  const unit = facts.unitLabels[0] ?? null;
  const priceCents = facts.distinctPrices.length === 1 ? facts.distinctPrices[0] : null;
  const { instalments, unresolvedPercent } = resolveInstalments(facts.depositInputs, priceCents);
  const excerpts = linesMatching(pages, /deposit/i);
  if (instalments.length === 0) {
    return {
      direct: unresolvedPercent
        ? 'Your sheet states percentage deposits, but no purchase price could be read, so the amounts cannot be calculated.'
        : 'No deposit schedule is stated on the pages that could be read.',
      excerpts,
      notEstablished: ['The deposit amounts and due dates.'],
      conflict: false,
      followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'deposit', missingDetail: 'the deposit schedule' }),
      topic: 'deposit',
    };
  }
  const window = depositWindow(instalments, null);
  const first = [...instalments].sort((a, b) => (a.dueDays ?? 9999) - (b.dueDays ?? 9999))[0];
  const firstDue = first.dueDays === null ? 'on a date not stated on the sheet' : dueLabel(first.dueDays).toLowerCase();
  const total = instalments.reduce((s, x) => s + x.amountCents, 0);
  return {
    direct:
      `First, you owe ${fmtCents(first.amountCents)} ${firstDue}. ` +
      `The instalments on your sheet add up to ${fmtCents(total)} in total` +
      `${priceCents !== null ? ` on a ${fmtCents(priceCents)} purchase price` : ''}. ` +
      `Timing is relative to signing until a signing date is known. ${BYO_OFFER_LABEL}.`,
    excerpts,
    notEstablished: window.incompleteTotal ? [`The ${window.incompleteTotal}.`] : [],
    conflict: false,
    followUpDraft: window.needsConfirmation
      ? draftAskSamQuestion({ unitLabel: unit, topic: 'deposit', missingDetail: 'the deposit due dates' })
      : null,
    topic: 'deposit',
  };
}

function inclusionsAnswer(pages: ByoPage[], facts: ByoOfferFacts): ByoAnswer {
  const unit = facts.unitLabels[0] ?? null;
  if (facts.inclusionLines.length === 0) {
    return {
      direct: 'Your sheet does not list what is included in the price.',
      excerpts: [],
      notEstablished: ['What is included in the purchase price.'],
      conflict: false,
      followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'inclusions', missingDetail: 'what is included' }),
      topic: 'inclusions',
    };
  }
  return {
    direct: `Your sheet lists the following as included — quoted exactly below. Anything not listed here is not established as included. ${BYO_OFFER_LABEL}.`,
    excerpts: facts.inclusionLines,
    notEstablished: ['Anything not named on the sheet is not established as included.'],
    conflict: false,
    followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'inclusions', missingDetail: 'what is included' }),
    topic: 'inclusions',
  };
}

function incentiveAnswer(pages: ByoPage[], facts: ByoOfferFacts): ByoAnswer {
  const unit = facts.unitLabels[0] ?? null;
  const inc = facts.incentive;
  if (inc.excerpts.length === 0) {
    return {
      direct: 'Your sheet mentions no incentive, credit, or discount.',
      excerpts: [],
      notEstablished: ['Whether any incentive applies to this unit.'],
      conflict: false,
      followUpDraft: null,
      topic: 'incentive',
    };
  }
  if (inc.selectedSuitesOnly) {
    return {
      direct:
        `Your sheet offers an incentive "on selected suites only". That does not establish that it applies to ${unit ?? 'this unit'} — the sheet does not say this unit is one of the selected suites.`,
      excerpts: inc.excerpts,
      notEstablished: ['Whether the incentive applies to this unit.'],
      conflict: false,
      followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'incentive', missingDetail: 'whether the incentive applies to this unit' }),
      topic: 'incentive',
    };
  }
  return {
    direct: `Your sheet mentions an incentive — quoted exactly below. ${BYO_OFFER_LABEL}.`,
    excerpts: inc.excerpts,
    notEstablished: [],
    conflict: false,
    followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'incentive', missingDetail: 'whether the incentive applies to this unit' }),
    topic: 'incentive',
  };
}

function occupancyAnswer(pages: ByoPage[], facts: ByoOfferFacts): ByoAnswer {
  const unit = facts.unitLabels[0] ?? null;
  if (facts.occupancyLines.length === 0) {
    return {
      direct: 'Your sheet states no occupancy or closing date.',
      excerpts: [],
      notEstablished: ['The occupancy date and the closing date.'],
      conflict: false,
      followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'occupancy', missingDetail: 'the occupancy and closing dates' }),
      topic: 'occupancy',
    };
  }
  return {
    direct: `Your sheet states the timing below. Dates marked tentative are not final. ${BYO_OFFER_LABEL}.`,
    excerpts: facts.occupancyLines,
    notEstablished: [],
    conflict: false,
    followUpDraft: null,
    topic: 'occupancy',
  };
}

/** Route a free-text question to the right answer, or say it is not stated. */
export function answerOfferQuestion(question: string, pages: ByoPage[], facts?: ByoOfferFacts): ByoAnswer {
  const f = facts ?? extractOfferFacts(pages);
  const q = question.toLowerCase();
  if (/park/i.test(q)) return parkingAnswer(pages, f);
  if (/deposit|\bowe\b|\bpay(ment)?\b|\bfirst\b|\bdue\b|upfront|down payment/i.test(q)) return depositAnswer(pages, f);
  if (/includ|come with|appliance|locker/i.test(q)) return inclusionsAnswer(pages, f);
  if (/incentive|credit|discount|rebate|promotion|deal|free/i.test(q)) return incentiveAnswer(pages, f);
  if (/occup|clos|move.?in|ready|completion|possession/i.test(q)) return occupancyAnswer(pages, f);
  if (/assign/i.test(q)) {
    const unit = f.unitLabels[0] ?? null;
    if (f.assignmentLines.length === 0) {
      return {
        direct: 'Your sheet says nothing about assignment.',
        excerpts: [],
        notEstablished: ['Whether assignment is permitted, and the fee.'],
        conflict: false,
        followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'assignment', missingDetail: 'assignment terms' }),
        topic: 'assignment',
      };
    }
    return {
      direct: `Your sheet states the assignment terms below. ${BYO_OFFER_LABEL}.`,
      excerpts: f.assignmentLines,
      notEstablished: [],
      conflict: false,
      followUpDraft: null,
      topic: 'assignment',
    };
  }
  if (/levy|levies|development charge|closing cost/i.test(q)) {
    const unit = f.unitLabels[0] ?? null;
    if (f.levyLines.length === 0) {
      return {
        direct: 'Your sheet says nothing about levies or development charges.',
        excerpts: [],
        notEstablished: ['Whether levies are capped, and at what amount.'],
        conflict: false,
        followUpDraft: draftAskSamQuestion({ unitLabel: unit, topic: 'levies', missingDetail: 'levy caps' }),
        topic: 'levies',
      };
    }
    return {
      direct: `Your sheet states the levy terms below. ${BYO_OFFER_LABEL}.`,
      excerpts: f.levyLines,
      notEstablished: [],
      conflict: false,
      followUpDraft: null,
      topic: 'levies',
    };
  }
  if (/price|cost|how much|worth/i.test(q)) return priceAnswer(pages, f);
  // Fallback: keyword search across the sheet; if nothing matches, say so.
  const words = q.split(/[^a-z0-9]+/i).filter((w) => w.length > 3);
  const hits = linesMatching(pages, new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i'));
  if (hits.length > 0) {
    return {
      direct: 'Your sheet mentions this — quoted exactly below. It does not answer the question directly.',
      excerpts: hits.slice(0, 3),
      notEstablished: ['A direct answer is not stated on the sheet — ask Sam to confirm.'],
      conflict: false,
      followUpDraft: draftAskSamQuestion({
        unitLabel: f.unitLabels[0] ?? null,
        topic: 'general',
        missingDetail: question.trim(),
      }),
      topic: 'general',
    };
  }
  return {
    direct: 'That is not stated on the pages that could be read from your sheet.',
    excerpts: [],
    notEstablished: ['The answer to this question is not on the sheet.'],
    conflict: false,
    followUpDraft: draftAskSamQuestion({
      unitLabel: f.unitLabels[0] ?? null,
      topic: 'general',
      missingDetail: question.trim(),
    }),
    topic: 'general',
  };
}

/** "What should I get confirmed in writing?" — the gap checklist. */
export function confirmationChecklist(pages: ByoPage[], facts?: ByoOfferFacts): string[] {
  const f = facts ?? extractOfferFacts(pages);
  const items: string[] = [];
  if (f.distinctPrices.length > 1) items.push('Which purchase price applies — your sheet shows two different prices.');
  if (f.distinctPrices.length === 0) items.push('The purchase price — it is not stated on the pages that could be read.');
  if (f.parking.state === 'available-only' || f.parking.state === 'not-mentioned') {
    items.push('Whether parking is included in the price, and what extra parking costs.');
  }
  if (f.incentive.selectedSuitesOnly) items.push('Whether the advertised incentive applies to this unit — it is offered on selected suites only.');
  if (f.depositInputs.length === 0) items.push('The full deposit schedule — amounts and due dates.');
  if (f.occupancyLines.length === 0) items.push('The occupancy date and the closing date after occupancy.');
  if (f.assignmentLines.length === 0) items.push('Whether assignment is permitted, and the assignment fee.');
  if (f.levyLines.length === 0) items.push('Whether development charges and levies are capped, and at what amount.');
  if (f.unreadablePages.length > 0) {
    items.push(
      `Retake ${f.unreadablePages.map((p) => `page ${p.page} of ${p.fileName}`).join(', ')} — ${f.unreadablePages.length === 1 ? 'it' : 'they'} could not be read.`,
    );
  }
  if (items.length === 0) items.push('The figures on your sheet are from the builder worksheet — ask Sam to confirm them in writing before you sign.');
  return items;
}

export const BYO_PRESET_QUESTIONS = [
  "What's included in this price?",
  'What do I owe first, and when?',
  'What should I get confirmed in writing?',
] as const;
