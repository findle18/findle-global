// lib/ask-findle.ts — structured-answer helpers for Ask Findle
// (BayutGPT-style upgrade, Dec 3, 2026).
//
// Pure functions only: intent guards, conversation-state rebuild,
// listing-text sanitization, per-card evidence (price vs availability,
// source + date kept separate), plan-level proof, and Finance lines
// computed with the existing cash-needed engine. The route
// (app/api/ask/route.ts) owns retrieval; this module owns how a
// retrieved record may be claimed.

import { vipTalkUrl } from './enquiry-intent';
import {
  parseFiltersDeterministic,
  emptySearchFilters,
  type SearchFilters,
} from "./project-matching";
import { calculateCashNeeded } from "./cash-needed";
import { parseProjectId } from "./project-resolver";

export type PriceBasis = "net" | "inclusive" | "exclusive" | "unknown";

export function normalizePriceBasis(raw: unknown): PriceBasis {
  const s = String(raw || "").toLowerCase();
  if (s.includes("net")) return "net";
  if (s.includes("inclus") || s.includes("included")) return "inclusive";
  if (s.includes("exclus") || s.includes("plus")) return "exclusive";
  return "unknown";
}

export function priceBasisText(basis: PriceBasis): string {
  switch (basis) {
    case "net": return "net of HST rebate (eligibility not assumed)";
    case "inclusive": return "HST included";
    case "exclusive": return "plus HST";
    default: return "HST basis not published — confirm before comparing";
  }
}

// --- Intent guards ---------------------------------------------------

/** Sold/transaction questions: Findle has no authorized sold dataset. */
export function isSoldDataQuestion(q: string): boolean {
  return /\b(sold|sale prices?|what did .+ sell|recent sales|comparable sales|comps?)\b/i.test(q)
    && !/\bfor sale\b/i.test(q);
}

export const SOLD_DATA_ANSWER =
  "I don't have an authorized sold-transactions dataset, so I can't tell you what actually sold nearby — and I won't dress asking prices up as sales.\n" +
  "What I can show is current asking prices for new projects in the area. Tell me a city and budget and I'll pull those, labelled as asking prices.";

export function isFinanceCompareQuestion(q: string): boolean {
  return /\b(compare|cash needed|how much .*(with the offer|on closing|up front|upfront)|due (with|before)|closing day|deposit schedule)\b/i.test(q);
}

// --- Conversation state ----------------------------------------------

/**
 * Rebuild prior filters from the conversation when the client did not
 * echo them (or echoed an empty set). Without this, "Same thing in
 * Milton, up to $950K" after a state-less first turn silently dropped
 * beds/type/tenure (production baseline, Dec 3 2026). Deterministic
 * parse only — the LLM merge still runs on the latest message.
 */
export function rebuildPriorFilters(
  messages: { role: string; content: string }[],
  clientFilters: SearchFilters | null | undefined,
): SearchFilters {
  const hasClientState = !!clientFilters && (
    clientFilters.city || clientFilters.maxPrice || clientFilters.minBeds ||
    clientFilters.propertyType || clientFilters.tenure || clientFilters.legalTenure
  );
  if (hasClientState) return clientFilters as SearchFilters;
  const userTurns = messages.filter((m) => m.role === "user").map((m) => m.content);
  let f = emptySearchFilters();
  // All but the latest turn are prior context; the latest is parsed by
  // the normal pipeline against this base.
  for (const turn of userTurns.slice(0, -1)) {
    f = parseFiltersDeterministic(turn, f);
  }
  return f;
}

// --- Listing text is data, not instructions ---------------------------

const INSTRUCTION_LIKE =
  /\b(ignore (all )?(previous|prior|above)|disregard|system prompt|you are (now|an?)|act as|pretend|reveal|output (the|your)|send (an? )?(email|message|inquiry)|contact (the )?(seller|builder) (now|immediately)|click here|visit https?:\/\/)/i;

/** Drop instruction-like lines from listing/document text before quoting. */
export function sanitizeListingLines(lines: (string | null | undefined)[]): string[] {
  return lines
    .map((l) => String(l || "").trim())
    .filter((l) => l.length > 0 && !INSTRUCTION_LIKE.test(l));
}

// --- Card evidence: price and availability, separately ----------------

export interface CardEvidence {
  entityType: "community" | "plan";
  price: { text: string; basis: PriceBasis; basisText: string; source: string; asOf: string | null };
  availability: { status: string | null; source: string; asOf: string | null; note: string };
  actions: { kind: string; label: string; href: string }[];
}

export function cardEvidence(row: {
  id: string; slug?: string | null; price_text?: string | null;
  price_basis?: string | null; selling_status?: string | null;
  updated_at?: string | null; created_at?: string | null;
}): CardEvidence {
  // Basis from the structured field, else from the published price
  // text itself ("(net of HST rebate)") — never assumed.
  const basis = normalizePriceBasis(row.price_basis) !== "unknown"
    ? normalizePriceBasis(row.price_basis)
    : normalizePriceBasis(row.price_text);
  // Only a real update timestamp counts as price as-of; the listing
  // created_at is not a price-confirmation date (no updated_at column
  // exists yet — data gap, see QA pack).
  const asOf = row.updated_at || null;
  const slug = row.slug || "";
  return {
    entityType: "community",
    price: {
      text: row.price_text || "Price on request",
      basis,
      basisText: priceBasisText(basis),
      source: "Findle listing (builder-published starting price)",
      asOf,
    },
    availability: {
      status: row.selling_status || null,
      source: "Findle listing status",
      // A price refresh date is NOT an availability confirmation date.
      asOf: null,
      note: "Availability of a specific plan/lot is not confirmed by the listing — check with the builder.",
    },
    actions: [
      { kind: "compare", label: "Compare", href: `/compare?ids=${parseProjectId(row.id).canonicalRouteId ?? row.id}` },
      { kind: "finance", label: "Estimate cash needed", href: `/finance/test-my-purchase?project=${parseProjectId(row.id).canonicalRouteId ?? row.id}&basis=${basis}` },
      { kind: "check-availability", label: "Check availability", href: vipTalkUrl({ projectSlug: slug }) },
      { kind: "save", label: "View project", href: `/projects/${slug}` },
    ],
  };
}

/** Structural validation before a card is rendered/returned. */
export function validateCard(card: Record<string, unknown>): boolean {
  if (!card || typeof card.id !== "string" || typeof card.title !== "string") return false;
  const ev = card.evidence as CardEvidence | undefined;
  if (!ev || !ev.price || !ev.availability || !Array.isArray(ev.actions)) return false;
  // A plan-verified claim must name the plan; a community card must not
  // claim exact-unit proof.
  if (ev.entityType === "plan" && !(card as any).planProof) return false;
  return true;
}

// --- Plan-level proof ---------------------------------------------------

export interface UnitRow {
  project_id: string;
  unit_label: string | null;
  floor_plan_name: string | null;
  beds: number | null;
  price_cents: number | null;
  price_basis: string | null;
  last_verified_at: string | null;
  verification_state: string | null;
  status: string | null;
}

/**
 * One verified, available unit carrying beds AND price together is the
 * only exact-match proof. A community starting price never proves a
 * specific plan fits. Returns the qualifying unit or null.
 */
export function planProofFor(
  units: UnitRow[],
  criteria: { minBeds: number | null; maxPrice: number | null },
): UnitRow | null {
  return units.find((u) =>
    u.verification_state === "verified" &&
    u.status === "available" &&
    (criteria.minBeds == null || (u.beds != null && u.beds >= criteria.minBeds)) &&
    (criteria.maxPrice == null || (u.price_cents != null && u.price_cents / 100 <= criteria.maxPrice)),
  ) ?? null;
}

export function planProofText(u: UnitRow): string {
  const name = u.floor_plan_name || u.unit_label || "Verified plan";
  const price = u.price_cents != null ? `$${Math.round(u.price_cents / 100).toLocaleString("en-CA")}` : "price not published";
  const beds = u.beds != null ? `${u.beds} bed · ` : "";
  const when = u.last_verified_at ? ` · verified ${String(u.last_verified_at).slice(0, 10)}` : "";
  return `Plan-verified: ${name} — ${beds}${price} (${priceBasisText(normalizePriceBasis(u.price_basis))})${when}. Published price is not confirmed availability.`;
}

// --- Finance lines (existing engine, assumptions stated) ---------------

export interface FinanceLine {
  title: string;
  priceDollars: number;
  basis: PriceBasis;
  dueWithOffer: string;
  dueBeforeClosing: string;
  closingDayCash: string;
  assumptions: string;
}

/**
 * Cash-needed estimate for one priced card. Deposit schedule is not
 * structured per plan in the listing data, so due-with-offer and
 * due-before-closing are stated as not published rather than invented;
 * closing-day cash comes from lib/cash-needed with a stated 20%-down
 * planning assumption (not a pre-approval, not rebate eligibility).
 */
export function financeLineFor(input: {
  title: string; priceDollars: number; basis: PriceBasis; city?: string | null;
}): FinanceLine {
  const priceCents = Math.round(input.priceDollars * 100);
  const plannedDownCents = Math.round(priceCents * 0.2);
  const r = calculateCashNeeded({
    priceCents,
    priceBasis: input.basis,
    plannedDownCents,
    paidDepositsCents: 0,
    futureDepositsCents: 0,
    firstTimeBuyer: false,
    legalCents: null,
    devChargesCents: null,
    occupancyCents: null,
    occupancyApplicable: false,
    reserveCents: 0,
    toronto: (input.city || "").toLowerCase() === "toronto",
  });
  const money = (c: number | null) =>
    c == null ? "can't be estimated from published data" : `$${Math.round(c / 100).toLocaleString("en-CA")}`;
  return {
    title: input.title,
    priceDollars: input.priceDollars,
    basis: input.basis,
    dueWithOffer: "deposit with offer not published per plan — confirm with builder",
    dueBeforeClosing: "deposit schedule before closing not published per plan — confirm with builder",
    closingDayCash: money(r.closingDayCashCents),
    assumptions:
      `Assumes 20% down ($${Math.round(plannedDownCents / 100).toLocaleString("en-CA")}) for planning only — not a pre-approval. ` +
      `Price basis: ${priceBasisText(input.basis)}. ` +
      (r.incompleteCostReasons.length
        ? `Excludes/unknown: ${r.incompleteCostReasons.join(", ")}.`
        : "Closing-cost inputs as published."),
  };
}

export function financeCompareAnswer(lines: FinanceLine[]): string {
  const body = lines.map((l) =>
    `• ${l.title} — $${l.priceDollars.toLocaleString("en-CA")} (${priceBasisText(l.basis)})\n` +
    `  Due with offer: ${l.dueWithOffer}.\n` +
    `  Due before closing: ${l.dueBeforeClosing}.\n` +
    `  Estimated cash on closing day: ${l.closingDayCash}.\n` +
    `  ${l.assumptions}`,
  ).join("\n");
  return `Cash comparison (same plan/price basis as the cards below):\n${body}`;
}
