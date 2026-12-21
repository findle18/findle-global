// lib/answer-compose.ts — deterministic answer composition for
// /api/chat (Phase 1 accuracy, F1 — Nov 12, 2026).
//
// The baseline's central finding: /api/ask composes search and
// named-project answers DETERMINISTICALLY from the validated payload
// and is consistently close to spec; /api/chat let the LLM compose
// free text over the same payload — and every Fail in the battery
// lived there (a false "couldn't find any" beside 7 real matches, the
// "Hiccup" fallback served as the answer, a deposit question the data
// could answer left unanswered, a correction denied from the record
// itself). This module ports /api/ask's templates + blocker diagnosis
// to the chat, in chat's short texting style. The route composes from
// this module FIRST; the LLM is only a phrasing layer for turns no
// template covers, and when the LLM fails the deterministic answer is
// what ships — never the fallback string.
//
// Grounding rules held throughout: every figure comes from the row or
// the payload counts; unknown stays unknown ("isn't published");
// deposits are quoted per collection and never summed; a project with
// no published price is never presented as satisfying a budget.

import type { SearchFilters } from "./project-matching";

export const SITE = "https://www.findle.global";

/** The row fields the composers read — a c21_portal_listings row (wide select). */
export interface ProjectFacts {
  id: string;
  slug: string;
  title: string;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  price_basis: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  selling_status: string | null;
  deposit_list: string[] | null;
  incentives_list: string[] | null;
  highlights: string[] | null;
}

const link = (row: ProjectFacts) => `[${row.title}](${SITE}/projects/${row.slug})`;
const money = (n: number) => `$${n.toLocaleString("en-CA")}`;

/** True when the price line carries no published figure (TBA-style). */
export function priceUnpublished(row: ProjectFacts): boolean {
  const t = (row.price_text || "").trim();
  if (!t) return true;
  if (/tba|to be announced|coming soon|contact/i.test(t)) return true;
  return !/\d/.test(t);
}

/** "from the $700,000s" segment of a price line that names a home type, if any. */
export function priceSegmentFor(row: ProjectFacts, keyword: string): string | null {
  const t = row.price_text || "";
  const seg = t.split(";").map((s) => s.trim()).find((s) => s.toLowerCase().includes(keyword));
  return seg || null;
}

// ---------------------------------------------------------------------------
// Intent detection (deterministic — the route never asks the LLM what
// the visitor wants before it can answer from data)
// ---------------------------------------------------------------------------

export const CORRECTION_RE =
  /\byou('re| are| were) wrong\b|\byou got (it|that|this) wrong\b|\bthat('s| is| was) wrong\b|\bnot (right|correct)\b|\bactually[,.]|\bi meant\b|\bcorrection\b/i;
export const COVERAGE_RE =
  /\b(show|list|see|give|browse|display)\b[^.?!]*\b(every|all)\s+projects?\b|\bevery project you have\b|\ball (of )?(your|the) projects\b/i;
export const MEETING_RE =
  /\btalk to sam\b|\bspeak (to|with) sam\b|\bbook (a |an )?(showing|appointment|meeting|viewing|tour)\b|\bmeet (sam|with)\b|\bcall me\b|\barrange a (meeting|showing|call)\b|\bset up a (meeting|showing|call)\b/i;
export const MORTGAGE_RE =
  /\bmortgage\b|\bpre[-\s]?approv\w*\b|\bmonthly payment\b|\binterest rate\b|\bfinancing\b|\bdown payment\b|\blender\b/i;
export const VIP_RE =
  /\bregister( me)? for vip\b|\bsign (me )?up for vip\b|\bvip (access|registration|list|package)\b|\bjoin (the )?vip\b/i;
export const BEST_FOR_ME_RE = /\bbest\b[^.?!]{0,30}\bfor me\b|\bwhich (project|one) should i\b|\brecommend/i;

/**
 * Superlative / ranking intent (search-UX pass, Nov 23, 2026): the
 * visitor is not browsing, they are asking for THE cheapest / newest /
 * largest. Detected deterministically so the routes can rank the
 * candidates (lib/project-matching's sortRowsByIntent) and name the
 * winner first — an unordered list that leads with a Pricing-TBA
 * project never answers "which is the cheapest?".
 */
export type SuperlativeIntent = "cheapest" | "priciest" | "newest" | "largest";

export function detectSuperlativeIntent(text: string): SuperlativeIntent | null {
  const t = text.toLowerCase();
  if (/\bcheapest\b|\blowest[\s-]?priced?\b|\blowest price\b|\bmost affordable\b|\bleast expensive\b/.test(t)) return "cheapest";
  if (/\bmost expensive\b|\bpriciest\b|\bhighest[\s-]?priced?\b/.test(t)) return "priciest";
  if (/\bnewest\b|\bmost recent\b|\blatest (project|projects|launch|launches|listing|listings)\b/.test(t)) return "newest";
  if (/\blargest\b|\bbiggest\b|\bmost spacious\b/.test(t)) return "largest";
  return null;
}

export type FocusSubIntent = "deposit" | "incentives" | "hst" | "movein" | "price" | "cash" | "general";

export function focusSubIntent(text: string): FocusSubIntent {
  const t = text.toLowerCase();
  if (/\bdeposit/.test(t)) return "deposit";
  if (/\bincentive|\bpromotion|\bpromo\b|special offer|\bbonus\b|what do i get/.test(t)) return "incentives";
  if (/\bhst\b|tax(es)? (included|extra)|including tax/.test(t)) return "hst";
  // Phase 3 (item 15): a cash question is NOT a move-in question — check
  // it before the movein branch ("before closing" would otherwise match
  // the closing/movein pattern and the answer would quote occupancy).
  if (/\bcash\b|how much (money|do i|would i) need\b|closing costs?\b|\bupfront\b|\bbefore closing\b|\btotal cash\b/.test(t)) return "cash";
  if (/\bmove[\s-]?in\b|\boccupancy\b|\bclosing\b|when.*\bready\b|completion/.test(t)) return "movein";
  if (/\bprice\b|\bcost\b|how much/.test(t)) return "price";
  return "general";
}

// ---------------------------------------------------------------------------
// Search answers (port of /api/ask's search composition + F5 disclosure)
// ---------------------------------------------------------------------------

export interface SearchAnswerInput {
  filters: SearchFilters;
  /** Cards actually shown this turn (titles/prices for the linked shortlist). */
  shown: ProjectFacts[];
  /** Counts OF THE SHOWN CARDS (remediation 2026-11-13, S11) — the text
   * says "of these", so the counts must describe the cards in front of
   * the visitor, not the wider retrieval pool. */
  confirmedCount: number;
  possibleCount: number;
  /** Possible matches whose price is unpublished — cannot be confirmed against a budget. */
  possiblePriceUnknownCount: number;
  /** Shown possible matches carry the exact-unit price caveat. */
  unitPriceNoteApplies: boolean;
  /** The visitor asked for freehold — legal tenure is not a published field. */
  freeholdAsked: boolean;
  /** Strict mode: pool projects that failed to confirm every requirement
   * and were therefore NOT shown. Stated, never carded. */
  strictExcludedCount?: number;
  /** Superlative lead (Nov 23, 2026): when the visitor asked for the
   * cheapest / newest / largest, the route ranks the cards and names
   * the winner in this line, which replaces the generic opener. Built
   * from the winning row only — never from model memory. */
  leadLine?: string | null;
}

export function criteriaBits(f: SearchFilters): string[] {
  const bits: string[] = [];
  if (f.city) bits.push(`in ${f.city}`);
  if (f.maxPrice) bits.push(`under ${money(f.maxPrice)}`);
  if (f.minBeds) bits.push(`${f.minBeds}+ beds`);
  if (f.minBaths) bits.push(`${f.minBaths}+ baths`);
  if (f.minParking) bits.push(`${f.minParking}+ parking`);
  if (f.propertyType) bits.push(
    f.propertyType === "town" ? "townhomes"
      : f.propertyType === "semi" ? "semi-detached"
      : f.propertyType === "stacked" ? "stacked townhomes"
      : f.propertyType,
  );
  if (f.legalTenure === "freehold") bits.push("freehold");
  if (f.priceBasis === "net") bits.push("net of HST rebate");
  if (f.priceBasis === "inclusive") bits.push("HST included");
  if (f.priceBasis === "exclusive") bits.push("plus HST");
  return bits;
}

export function composeSearchAnswer(i: SearchAnswerInput): string {
  const bits = criteriaBits(i.filters);
  const lines: string[] = [];
  lines.push(i.leadLine || `Here's what I found ${bits.join(" ") || "for you"}:`);
  for (const row of i.shown.slice(0, 3)) {
    lines.push(`• ${link(row)} — ${row.price_text || "Price on request"}`);
  }
  const total = i.confirmedCount + i.possibleCount;
  if (total > i.shown.length || i.shown.length > 3) {
    lines.push(`${i.shown.length} option${i.shown.length === 1 ? "" : "s"} below — tap any card for details.`);
  } else if (i.shown.length > 0) {
    lines.push("Tap any card for details.");
  }
  if (i.possibleCount > 0) {
    lines.push(
      `${i.possibleCount} of these ${i.possibleCount === 1 ? "is a" : "are"} possible match${i.possibleCount === 1 ? "" : "es"} — some details aren't published yet, so confirm with the builder before treating ${i.possibleCount === 1 ? "it" : "them"} as a fit.`,
    );
  }
  if (i.possiblePriceUnknownCount > 0 && i.filters.maxPrice) {
    lines.push(
      `${i.possiblePriceUnknownCount} ${i.possiblePriceUnknownCount === 1 ? "has" : "have"} no published price, so I can't confirm ${i.possiblePriceUnknownCount === 1 ? "it's" : "they're"} within your ${money(i.filters.maxPrice)} budget.`,
    );
  }
  if (i.unitPriceNoteApplies) {
    lines.push("Starting prices are project-level — the exact unit price still needs verification.");
  }
  if (i.strictExcludedCount && i.strictExcludedCount > 0) {
    lines.push(
      `Strict mode: ${i.strictExcludedCount} other project${i.strictExcludedCount === 1 ? "" : "s"} didn't confirm every requirement, so ${i.strictExcludedCount === 1 ? "it isn't" : "they aren't"} shown. Say "show closest anyway" to see them as possible matches.`,
    );
  }
  if (i.freeholdAsked) {
    lines.push("One note: freehold is confirmed here only where the listing itself states it — legal tenure isn't a separately published field, so confirm tenure with the builder.");
  }
  return lines.join("\n");
}

/**
 * Strict-mode zero result (remediation 2026-11-13, S4): the buyer
 * demanded matching homes ONLY and nothing confirms every requirement.
 * The truthful answer is zero shown — with the near-misses counted and
 * the reason class named, never carded, and relaxation offered as a
 * choice rather than performed silently.
 */
export function composeStrictNoMatchAnswer(args: {
  filters: SearchFilters;
  possibleCount: number;
}): string {
  const bits = criteriaBits(args.filters);
  const lines: string[] = [];
  lines.push(
    `You asked for homes matching all of that only${bits.length ? ` (${bits.join(", ")})` : ""} — and no project I checked confirms every one of those requirements, so I'm showing none rather than dressing up close fits as matches.`,
  );
  if (args.possibleCount > 0) {
    lines.push(
      `${args.possibleCount} project${args.possibleCount === 1 ? " is" : "s are"} close, but at least one required detail is unpublished or doesn't fit — an unpublished price, unstated tenure, or a different home form — so ${args.possibleCount === 1 ? "it doesn't" : "they don't"} count as ${args.possibleCount === 1 ? "a match" : "matches"} under your instruction.`,
    );
  }
  lines.push("Tell me which constraint to relax — or say \"show closest anyway\" — and I'll bring up the nearest options, labelled as possible matches.");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// No-result answers (port of /api/ask's blocker diagnosis)
// ---------------------------------------------------------------------------

export function composeNoResultAnswer(args: {
  filters: SearchFilters;
  blockers: string[];
  namedMiss: string | null;
}): string {
  const active = criteriaBits(args.filters);
  const lines: string[] = [];
  if (args.namedMiss) lines.push(`I don't see a project called “${args.namedMiss}” on Findle.`);
  lines.push(
    `I couldn't find anything matching all of that${active.length ? ` (${active.join(", ")})` : ""}.`,
  );
  if (args.blockers.length) {
    lines.push(
      `The blocker looks like: ${args.blockers.join(" and ")} — relaxing ${args.blockers.length > 1 ? "one of those" : "that"} should unlock options.`,
    );
  } else {
    lines.push("Nothing matches that combination right now — the area may simply have no matching listings in the live pre-con data.");
  }
  lines.push("Tell me which constraint to relax and I'll search again.");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Named-project answers — composed from the row, never from model memory
// ---------------------------------------------------------------------------

function basisStatement(row: ProjectFacts): string {
  const basis = (row.price_basis || "").trim().toLowerCase();
  if (basis === "net" || basis === "net_of_rebate") {
    return `The published prices are recorded as net of the HST rebate — the figure does not include HST.`;
  }
  if (basis === "inclusive" || basis === "hst_included") {
    return `The published prices are recorded as HST-inclusive — the figure includes HST.`;
  }
  if (basis === "exclusive" || basis === "hst_extra") {
    return `The published prices are recorded as HST-extra — HST is not included in the figure.`;
  }
  if (/net of (the )?hst rebate/i.test(row.price_text || "")) {
    return `The price line itself states the prices are net of the HST rebate — the figure does not include HST.`;
  }
  return `The listing doesn't state the HST basis for this project — it needs confirming with the builder.`;
}

function highlightLines(row: ProjectFacts, re: RegExp, max = 2): string[] {
  return (row.highlights || []).filter((h) => re.test(h)).slice(0, max);
}

/** Incentive evidence: the structured list first, then the listing's own highlights. */
export function incentiveEvidence(row: ProjectFacts): { lines: string[]; fromHighlights: boolean } {
  const structured = (row.incentives_list || []).filter((s) => s && s.trim());
  if (structured.length) return { lines: structured, fromHighlights: false };
  const fromHighlights = highlightLines(
    row,
    /decor|appliance|assignment|credit|bonus|package|included/i,
    3,
  );
  return { lines: fromHighlights, fromHighlights: true };
}

export function composeFocusAnswer(args: {
  row: ProjectFacts;
  sub: FocusSubIntent;
  /** The visitor is correcting the bot (F6): acknowledge, answer from the record. */
  correction: boolean;
  /** User's message mentions this home-type segment ("detached", "town"…). */
  segmentKeyword: string | null;
  /** Labels of stated criteria the focused project fails, if any. */
  failedCriteria: string[];
}): string {
  const { row, sub } = args;
  const lines: string[] = [];
  if (args.correction) {
    lines.push(`You're right to flag that — here's what the listing itself says for ${row.title}:`);
  }
  // F6: a correction about a specific segment ("the detached price")
  // leads with that segment FROM the record — a value present in the
  // price line is never denied.
  let segmentHandled = false;
  if (args.correction && args.segmentKeyword) {
    const seg = priceSegmentFor(row, args.segmentKeyword);
    if (seg) {
      lines.push(`${row.title} — ${seg.charAt(0).toUpperCase()}${seg.slice(1)} (published price line: ${row.price_text}).`);
      segmentHandled = true;
    }
  }
  const priceLine = priceUnpublished(row)
    ? `Pricing isn't published for ${row.title} yet — it needs checking with the builder or the Sales team.`
    : `${link(row)} — ${row.price_text}.`;

  if (sub === "deposit") {
    const deposits = (row.deposit_list || []).filter((s) => s && s.trim());
    if (deposits.length) {
      lines.push(`Deposit for ${row.title}, as published (per home type/collection — they're separate options, never added together):`);
      for (const d of deposits) lines.push(`• ${d}`);
      lines.push("The builder deposit is separate from your mortgage down payment.");
    } else {
      lines.push(`The deposit structure for ${row.title} isn't published yet — the Sales team can confirm it with the builder.`);
    }
  } else if (sub === "cash") {
    // Phase 3 (item 15): "How much cash would I need before closing?" —
    // answered from the focus row's published deposit + price, with the
    // source and the assumptions stated, never an invented total.
    const deposits = (row.deposit_list || []).filter((s) => s && s.trim());
    lines.push(`Cash needed before closing for ${row.title}:`);
    if (deposits.length) {
      for (const d of deposits) lines.push(`• Published deposit: ${d}`);
      lines.push(`That deposit comes from the builder's published deposit schedule, as shown on the project's Findle page.`);
    } else {
      lines.push(`• The deposit schedule isn't published for this project yet — the Sales team can confirm it with the builder.`);
    }
    if (!priceUnpublished(row)) {
      lines.push(`• Starting price: ${row.price_text} — project-level, not a specific unit's price.`);
    } else {
      lines.push(`• No starting price is published, so a total cash figure can't be fixed from published data.`);
    }
    const occ = highlightLines(row, /occupancy|move[\s-]?in/i, 1);
    if (occ.length) lines.push(`• Occupancy: ${occ[0]} (estimated, not a confirmed date).`);
    lines.push(
      `Assumptions: the deposit above is the builder deposit only — it is separate from the mortgage down payment due at closing. HST, levies, legal fees and development charges are not in this figure unless the builder publishes them.`,
    );
  } else if (sub === "incentives") {
    const ev = incentiveEvidence(row);
    if (ev.lines.length) {
      lines.push(
        ev.fromHighlights
          ? `From ${row.title}'s published highlights (conditions may apply — confirm with the builder):`
          : `Published incentives for ${row.title}:`,
      );
      for (const l of ev.lines) lines.push(`• ${l}`);
    } else {
      lines.push(
        `No incentives are published for ${row.title} right now. Builders don't always post them — the Sales team can confirm what's currently on offer.`,
      );
    }
  } else if (sub === "hst") {
    lines.push(basisStatement(row));
  } else if (sub === "movein") {
    const hits = highlightLines(row, /occupancy|closing|move[\s-]?in|completion|possession/i, 2);
    if (hits.length) {
      lines.push(`From ${row.title}'s listing:`);
      for (const h of hits) lines.push(`• ${h}`);
      lines.push("Pre-construction occupancy dates are tentative until the builder confirms them.");
    } else {
      lines.push(
        `The move-in / occupancy timing for ${row.title} isn't published — the Sales team can confirm the builder's current estimate.`,
      );
    }
  } else if (sub === "price") {
    if (segmentHandled) {
      // The correction lead already quoted the segment + full line.
    } else if (args.segmentKeyword) {
      const seg = priceSegmentFor(row, args.segmentKeyword);
      if (seg) {
        lines.push(`${link(row)} — ${seg.charAt(0).toUpperCase()}${seg.slice(1)}.`);
        lines.push(`The full published line: ${row.price_text}.`);
      } else {
        lines.push(priceLine);
      }
    } else {
      lines.push(priceLine);
    }
    if (!priceUnpublished(row)) {
      lines.push(
        "That's the published starting price — the exact price of a specific unit or floor plan isn't published, so it needs confirming with the builder or the Sales team.",
      );
    }
  } else {
    // General "tell me about this project" (P01 shape).
    lines.push(`${link(row)} — ${row.city || "Ontario"}`);
    if (!priceUnpublished(row)) lines.push(`${row.price_text}.`);
    else lines.push("Pricing isn't published yet.");
    const detail = [row.developer, row.beds_text, row.sqft_text].filter(Boolean).join(" · ");
    if (detail) lines.push(detail);
    if (row.selling_status) lines.push(`Status: ${row.selling_status}`);
    const hl = (row.highlights || []).filter(Boolean).slice(0, 1);
    if (hl.length) lines.push(hl[0]);
    lines.push("Tap the card for floor plans, deposits and occupancy.");
  }

  if (args.failedCriteria.length) {
    lines.push(
      `Heads-up: it doesn't match your stated ${args.failedCriteria.join(", ").toLowerCase()} — I'm showing it because you asked about it by name.`,
    );
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Coverage / opener / terminal-step answers
// ---------------------------------------------------------------------------

export function composeCoverageAnswer(args: { count: number | null; shownCount: number }): string {
  const lines: string[] = [];
  if (args.count != null) {
    lines.push(`Findle currently lists ${args.count.toLocaleString("en-CA")} pre-construction projects across Ontario.`);
  } else {
    lines.push("Findle's catalogue covers pre-construction projects across Ontario.");
  }
  lines.push(
    args.shownCount > 0
      ? `Here are a few to start with — the full catalogue is in the [directory](${SITE}/directory), or tell me a city and budget and I'll narrow it down.`
      : `Browse the full catalogue in the [directory](${SITE}/directory), or tell me a city and budget and I'll narrow it down.`,
  );
  return lines.join("\n");
}

/** One useful starting question, in the guide's order (city → budget → type). */
export function composeOpenerAnswer(args: { filters: SearchFilters; bestForMe: boolean }): string {
  const lines: string[] = [];
  if (args.bestForMe) {
    lines.push("There's no single “best” project — it depends on fit. Let's narrow it down.");
  } else {
    lines.push("Happy to help you find a home.");
  }
  const f = args.filters;
  if (!f.city) lines.push("Which city are you looking in?");
  else if (!f.maxPrice) lines.push(`Great — ${f.city} it is. What's your budget range?`);
  else if (!f.propertyType) lines.push("Are you looking for a condo, a townhouse, or a detached home?");
  else if (!f.minBeds) lines.push("How many bedrooms do you need?");
  else lines.push("Tell me a bit more about what you're after and I'll search right away.");
  return lines.join("\n");
}

/** A04 — the meeting outcome, offered inside the conversation. */
export function composeMeetingAnswer(args: { focusTitle: string | null }): string {
  const lines: string[] = [];
  lines.push(
    args.focusTitle
      ? `Of course — the Sales team can go over ${args.focusTitle} with you.`
      : "Of course — you can talk to the Sales team directly.",
  );
  lines.push("Call or text 437-432-0003, or tap below to send a request and they'll confirm a time with you.");
  lines.push("A request isn't a confirmed booking until they reply.");
  return lines.join("\n");
}

/** A06 — what VIP registration is, then the real capture. */
export function composeVipAnswer(args: { projectTitle: string | null }): string {
  const lines: string[] = [];
  lines.push(
    "VIP access gets you a project's floor plans, full price list and any published incentives, sent by the Sales team. It doesn't reserve a unit or guarantee pricing.",
  );
  lines.push(
    args.projectTitle
      ? `Tap “Send me the VIP package” below and I'll set it up for ${args.projectTitle}.`
      : "Tell me which project — or which city you're looking in — and I'll set it up.",
  );
  return lines.join("\n");
}

/** Mortgage intent — the Nidhi path (Findle Finance introduction). */
export function composeFinanceAnswer(): string {
  return [
    "For the mortgage side, Findle Finance can run your numbers, and Nidhi Sharma — Mortgage Agent Level 2 with Mortgage Alliance Company of Canada Inc. (FSRA Brokerage Licence #10530) — can talk through pre-approval.",
    "Tap below to reach the mortgage help form, or keep searching here and I'll flag it when you're ready. A calculator estimate is never a mortgage approval.",
  ].join("\n");
}
