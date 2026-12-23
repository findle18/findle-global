import { NextResponse } from "next/server";
import { chatCompletion } from "../../../lib/ai";
import { createClient } from "@supabase/supabase-js";
import { checkRateLimit, rateLimitedResponse } from "../../../lib/rate-limit";
import {
  criteriaFromSearchFilters,
  evaluateCandidate,
  partitionCandidates,
  cityPoolTerm,
  sortRowsByIntent,
  startingPriceOf,
  maxSqftOf,
  type CandidateEvaluation,
  type MatchCriteria,
  type SearchFilters,
} from "../../../lib/project-matching";
import { parseFilters, sanitizeFilters } from "../../../lib/parse-filters";
import { deriveStage, buildNextAction } from "../../../lib/chat-guide";
import { searchByTitle, TITLE_SELECT, TITLE_MATCH_THRESHOLD, type TitleRow } from "../../../lib/title-search";
import { getListingCount } from "../../../lib/counts";
import { priceBasisLabel } from "../../../lib/talk-helpers";
import {
  sanitizeQualification,
  qualificationLeadFields,
  qualificationRecap,
  mortgageNotStarted,
  emptyQualification,
  type QualificationState,
} from "../../../lib/qualification";
import {
  CORRECTION_RE,
  COVERAGE_RE,
  MEETING_RE,
  MORTGAGE_RE,
  VIP_RE,
  BEST_FOR_ME_RE,
  focusSubIntent,
  detectSuperlativeIntent,
  type SuperlativeIntent,
  composeSearchAnswer,
  composeStrictNoMatchAnswer,
  composeNoResultAnswer,
  composeFocusAnswer,
  composeCoverageAnswer,
  composeOpenerAnswer,
  composeMeetingAnswer,
  composeVipAnswer,
  composeFinanceAnswer,
  type ProjectFacts,
} from "../../../lib/answer-compose";

// Phase C (§13 S02/S04): retrieval uses the same shared matching
// policy as the directory and /api/ask. Listings are ordered confirmed
// first, and the model is told per listing which criteria the data does
// NOT verify — an unverified bedroom count or home type must never be
// presented as a match, and availability, appreciation, rental income,
// financing or appointment status is never invented.
//
// Phase A (Nov 12, 2026): the conversation now REMEMBERS. The client
// holds the merged SearchFilters (the /api/ask pattern, lib/parse-
// filters) plus the guided-journey stage, and echoes them with every
// POST; the response carries the merged filters back, structured
// project cards (the /api/ask card shape plus the chat display fields),
// the stage, and one actionable nextAction. Every addition is additive:
// the reply / leadCaptured / consentRequired contract that the chat
// surfaces consume is unchanged.
//
// Phase 1 accuracy (Nov 12, 2026 — the F1–F10 fix list against the
// baseline audit in ~/workspace/findle-qa/bot-accuracy):
//   F1  Answers are composed DETERMINISTICALLY first (lib/answer-
//       compose, ported from /api/ask's templates + blocker diagnosis).
//       The LLM is a phrasing layer for turns no template covers, and
//       when it fails, times out, or contradicts the payload, the
//       deterministic answer ships. The "Hiccup" string is never the
//       served answer; a soft fallback exists only for total failure.
//   F2  Tenure guardrail lives in lib/parse-filters (LLM tenure is
//       never merged; "freehold" never maps to resale).
//   F3  Title focus goes through lib/title-search (the /api/ask
//       scoring): the named project + at most 2 supporting cards, and
//       does-not-match rows are never pushed as cards or promoted by
//       nextAction.
//   F4  Retrieval selects the WIDE evidence set (deposit_list,
//       incentives_list, highlights, price_basis) and project answers
//       quote it per collection — deposits are never summed.
//   F5  Reply text carries /api/ask's confirmed/possible labelling,
//       including the no-published-price budget caveat.
//   F6  Corrections re-resolve against the record with the project
//       under discussion held sticky (focusProjectId from the client,
//       or the project linked in the conversation history).
//   F7  "Show everything" answers state the live catalogue count
//       (lib/counts) and that the cards are the top matches.
//   F8  buildNextAction gains meeting (Sam) and finance (Nidhi)
//       terminal steps, offered on the visitor's own intent.
//   F9  Qualification answers (lib/qualification) are echoed with each
//       POST and written into the leads table's existing CRM columns
//       on a consented capture.
//   F10 The 18 baseline units are regression-tested in
//       tests/scenario-chat.test.ts.

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
);

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SITE = "https://www.findle.global";

// One structured card per listing handed to the model — the /api/ask
// card shape (detail/meta/source/link/match) plus the display fields
// the chat surfaces render (image, price basis, beds/sqft, status).
export interface ChatCard {
  id: string;
  slug: string;
  title: string;
  city: string;
  developer: string | null;
  priceText: string;
  priceBasis: string | null;
  bedsText: string | null;
  sqftText: string | null;
  imageUrl: string | null;
  sellingStatus: string | null;
  neighborhood: string | null;
  detail: string;
  meta?: string;
  source: string;
  link: string;
  matchReason?: string;
  match: {
    verdict: CandidateEvaluation["verdict"];
    missingLabels: string[];
    criteria: { key: string; label: string; status: string; detail: string }[];
    unitPriceNote: string | null;
  };
}

type Row = Record<string, any>;

function toFacts(r: Row): ProjectFacts {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    city: r.city ?? null,
    developer: r.developer ?? null,
    price_text: r.price_text ?? null,
    price_basis: r.price_basis ?? null,
    beds_text: r.beds_text ?? null,
    sqft_text: r.sqft_text ?? null,
    selling_status: r.selling_status ?? null,
    deposit_list: Array.isArray(r.deposit_list) ? r.deposit_list : null,
    incentives_list: Array.isArray(r.incentives_list) ? r.incentives_list : null,
    highlights: Array.isArray(r.highlights) ? r.highlights : null,
  };
}

interface Retrieval {
  listings: Row[];
  cards: ChatCard[];
  focus: { id: string; title: string } | null;
  focusRow: Row | null;
  focusEval: CandidateEvaluation | null;
  matchedCity: string | null;
  verificationNotes: Map<string, string | null>;
  hasStatedCriteria: boolean;
  matchNote: string;
  confirmedCount: number;
  possibleCount: number;
  /** Possible matches whose price is unpublished (budget unverifiable). */
  possiblePriceUnknown: number;
  /** Any shown possible match carries the exact-unit price caveat. */
  unitPriceNoteApplies: boolean;
  /** Rows for the no-result blocker diagnosis (the wide pool). */
  poolRows: Row[];
  /** Superlative intent in the visitor's message (cheapest/newest/…), if any. */
  intent: SuperlativeIntent | null;
  /** Strict mode was active for this retrieval (buyer demanded exact-only). */
  strict: boolean;
  /** Pool possible matches withheld from the cards under strict mode. */
  strictExcludedPossible: number;
}

async function fetchRelevantListings(
  query: string,
  filters: SearchFilters,
  stickyRow: Row | null,
): Promise<Retrieval> {
  const q = query.toLowerCase();
  // Retrieval is driven by the MERGED filters (this message + everything
  // remembered from earlier turns), parsed by the same pipeline /api/ask
  // uses — "Brampton" in turn one still scopes the search when turn two
  // only adds "under $800K".
  const criteria = criteriaFromSearchFilters(filters);
  const hasStatedCriteria = Boolean(
    filters.city || filters.maxPrice || filters.minBeds || filters.propertyType
  );

  // City for retrieval: the merged filter (whitelisted in parseFilters)
  // wins; fall back to scanning the DB's own city values for places the
  // parsers don't know.
  let matchedCity: string | null = filters.city;
  if (!matchedCity) {
    const { data: cities } = await supabase
      .from("c21_portal_listings")
      .select("city")
      .limit(1000);
    const citySet = new Set(
      (cities || []).map((c: any) => String(c.city || "").trim()).filter(Boolean)
    );
    matchedCity =
      [...citySet].find((c) => c.length > 2 && q.includes(c.toLowerCase())) || null;
  }

  const SELECT = `${TITLE_SELECT}, is_featured`;
  // Fetch WIDE, then partition — the same retrieval shape as
  // /api/ask's searchPrecon (limit 100, newest first).
  let db = supabase.from("c21_portal_listings").select(SELECT).limit(100);
  if (matchedCity) {
    // Region cleanup (Nov 11, 2026): pool the canonical municipality for
    // a community/district term — same policy as /api/ask (cityPoolTerm).
    db = db.ilike("city", `%${cityPoolTerm(matchedCity)}%`).order("created_at", { ascending: false });
  } else {
    db = db
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false });
  }

  const devHints = [
    "mattamy", "fieldgate", "lakeview", "tridel", "minto", "remington",
    "caivan", "empire", "primont", "great gulf", "digreen", "brightstone",
    "deco", "opus", "pinnacle", "menkes", "plaza", "daniels", "tribute", "lindvest",
  ];
  const matchedDev = devHints.find((d) => q.includes(d.replace(" ", "")) || q.includes(d));
  if (matchedDev) {
    db = db.ilike("developer", `%${matchedDev}%`);
  }

  const { data } = await db;
  const pool: Row[] = data || [];

  // F3 — title focus through the shared /api/ask lookup. A row counts
  // as the named project only on a phrase match or 2+ distinctive
  // words; the old chat pushed up to three single-word "matches" as
  // answers AND nextAction promotions (baseline P21).
  const titleRows: TitleRow[] = await searchByTitle(supabase, query);
  const hasTitleMatch = titleRows.length > 0 && titleRows[0].matchScore >= TITLE_MATCH_THRESHOLD;

  // Partition the wide pool under the shared policy. Rows that
  // does-not-match are NEVER handed to the model or the cards:
  // presenting only non-matches is what produced the false
  // "no listings" answer (and the P21/D07 card pollution).
  const partition = partitionCandidates(pool, criteria);
  // Ranking (Nov 23, 2026): the same shared ordering as /api/ask — a
  // superlative question ranks by what it asks about; a plain browse
  // puts priced projects before Pricing-TBA ones. Applied only when
  // the visitor stated criteria: the no-criteria pool keeps its
  // featured/newest order for the opener.
  const intent = detectSuperlativeIntent(query);
  const rankEntries = <T extends { row: Row }>(entries: T[]): T[] => {
    if (!hasStatedCriteria) return entries;
    const sorted = sortRowsByIntent(entries.map((e) => e.row), intent);
    const byRow = new Map(entries.map((e) => [e.row, e] as const));
    return sorted.map((r) => byRow.get(r) as T);
  };
  const confirmed = rankEntries(partition.confirmed);
  const possible = rankEntries(partition.possible);
  const evalById = new Map<string, CandidateEvaluation>();
  for (const c of [...confirmed, ...possible]) evalById.set(c.row.id, c.evaluation);
  const evalOf = (row: Row): CandidateEvaluation => {
    let ev = evalById.get(row.id);
    if (!ev) {
      ev = evaluateCandidate(row, criteria);
      evalById.set(row.id, ev);
    }
    return ev;
  };

  const picked: { row: Row; fromTitle: boolean }[] = [];
  const seen = new Set<string>();
  const push = (row: Row | null | undefined, fromTitle = false) => {
    if (row && !seen.has(row.id) && picked.length < 8) {
      seen.add(row.id);
      picked.push({ row, fromTitle });
    }
  };

  if (hasTitleMatch) {
    // The named project first, then at most 2 supporting title rows
    // that are not does-not-match, then /api/ask's caps: up to 2 more
    // confirmed + 2 possible from the filter pool.
    push(titleRows[0], true);
    let extras = 0;
    for (const r of titleRows.slice(1)) {
      if (extras >= 2 || picked.length >= 8) break;
      if ((r as TitleRow).matchScore < TITLE_MATCH_THRESHOLD) continue;
      if (evalOf(r as unknown as Row).verdict === "does-not-match") continue;
      push(r as unknown as Row, true);
      extras++;
    }
    // F3: a named-project answer is the focus + at most 2 supporting.
    for (const c of confirmed) { if (picked.length >= 3) break; push(c.row); }
    if (!criteria.strict) for (const c of possible) { if (picked.length >= 3) break; push(c.row); }
  } else if (stickyRow) {
    // F6: a correction or a follow-up about the project under
    // discussion — that project stays the focus (labelled, with its
    // real verdict), supported by the current search results.
    push(stickyRow, true);
    for (const c of confirmed) { if (picked.length >= 4) break; push(c.row); }
    if (!criteria.strict) for (const c of possible) { if (picked.length >= 4) break; push(c.row); }
  } else {
    for (const c of confirmed) { if (picked.length >= 4) break; push(c.row); }
    // STRICT mode (remediation 2026-11-13, S2/S3): possible matches are
    // never carded — an unknown required attribute fails the buyer's
    // explicit instruction. They are counted in the reply text instead.
    if (!criteria.strict) for (const c of possible) { if (picked.length >= 6) break; push(c.row); }
  }
  // No stated criteria and no focus (a greeting, a vague ask): keep
  // the featured/newest pool order for the model's context. The
  // deterministic opener does not show these as cards.
  if (!hasStatedCriteria && !hasTitleMatch && !stickyRow) {
    for (const r of pool) push(r);
  }

  const listings = picked.map((p) => p.row);
  const titleIds = new Set(picked.filter((p) => p.fromTitle).map((p) => p.row.id));

  // Verification notes, one per listing, for the system prompt
  // below: what the data does NOT verify, and — for a named project
  // that fails a stated criterion — what it fails, so it is never
  // presented as a match.
  const verificationNotes = new Map<string, string | null>(
    listings.map((l: Row) => {
      const ev = evalById.get(l.id);
      if (!ev) return [l.id, null] as [string, string | null];
      if (ev.verdict === "does-not-match") {
        const failed = ev.criteria
          .filter((c) => c.status === "does-not-match")
          .map((c) => c.label.toLowerCase());
        return [
          l.id,
          `Does NOT meet the stated ${failed.join(", ")} — do not present it as meeting those requirements.`,
        ] as [string, string | null];
      }
      return [
        l.id,
        ev.missingLabels.length
          ? `Not verified for this listing: ${ev.missingLabels.join(", ").toLowerCase()} — do not claim it meets those requirements.`
          : null,
      ] as [string, string | null];
    }),
  );

  // Grounding line for the system prompt: how the stated criteria
  // actually resolved, so the model never generalizes a combination
  // miss into "no such homes in that city".
  let matchNote = "";
  if (hasStatedCriteria) {
    if (confirmed.length > 0) {
      matchNote = `MATCH STATUS: ${confirmed.length} listing(s) in the catalogue CONFIRM every stated requirement; the confirmed ones are listed first below. Present them as the matches.`;
    } else if (possible.length > 0) {
      matchNote = `MATCH STATUS: no listing fully confirms every stated requirement, but ${possible.length} possible match(es) are listed below with the unverified parts noted. Say that plainly — do NOT say there are no such homes in the area.`;
    } else if (listings.length === 0) {
      matchNote = `MATCH STATUS: nothing in the current catalogue matches ALL of the stated requirements together. Say exactly that — name the combination — and offer to relax ONE constraint (budget, home type, or a nearby city). NEVER claim the city has no listings of that home type at all.`;
    }
    if (criteria.strict) {
      matchNote += ` STRICT MODE: the visitor demanded homes matching ALL filters only. Possible matches are deliberately NOT shown — never present a listing as a match unless it confirms every stated requirement.`;
    }
  }

  // Structured cards for the guided surfaces, built from the same
  // evaluated rows the model sees — the client never re-derives a
  // verdict. A focused project is labelled as answering the question;
  // a filter result carries its real verdict; the no-criteria pool
  // carries no match claim at all.
  const cleanField = (v?: string | null) => {
    const s = (v || '').trim();
    return !s || /coming soon|selling|active|tba|contact/i.test(s) ? null : s;
  };
  const cards: ChatCard[] = listings.map((l: Row) => {
    const ev = evalById.get(l.id);
    const verdict = ev?.verdict ?? "possible-match";
    let matchReason: string | undefined;
    if (titleIds.has(l.id)) matchReason = "Matches your question";
    else if (hasStatedCriteria && verdict === "confirmed-match") matchReason = "Matches your search";
    else if (hasStatedCriteria && verdict === "possible-match")
      matchReason = `Possible match — ${(ev?.missingLabels || []).join(", ").toLowerCase()} not published`;
    const detail = [l.developer, cleanField(l.beds_text), cleanField(l.sqft_text)]
      .filter(Boolean)
      .join(" · ");
    return {
      id: l.id,
      slug: l.slug,
      title: l.title,
      city: l.city,
      developer: l.developer || null,
      priceText: l.price_text || "Price on request",
      priceBasis: l.price_basis || null,
      bedsText: l.beds_text || null,
      sqftText: l.sqft_text || null,
      imageUrl: l.image_url || null,
      sellingStatus: l.selling_status || null,
      neighborhood: l.neighborhood || null,
      detail: detail || l.developer || "",
      meta: l.selling_status ? `Status: ${l.selling_status}` : undefined,
      source: "Findle · builder data",
      link: `${SITE}/projects/${l.slug}`,
      matchReason,
      match: {
        verdict,
        missingLabels: ev?.missingLabels || [],
        criteria: (ev?.criteria || []).map((c) => ({
          key: c.key,
          label: c.label,
          status: c.status,
          detail: c.detail,
        })),
        unitPriceNote: ev?.unitPriceNote ?? null,
      },
    };
  });

  // The conversation's focus: the first focused (named / sticky) row.
  const focusPick = picked.find((p) => p.fromTitle) || null;
  const focusRow = focusPick ? focusPick.row : null;

  const possiblePriceUnknown = possible.filter((c) =>
    c.evaluation.criteria.some((cr) => cr.key === "price" && cr.status === "unknown"),
  ).length;
  const shownPossible = picked.filter(
    (p) => !p.fromTitle && evalById.get(p.row.id)?.verdict === "possible-match",
  );
  const unitPriceNoteApplies = shownPossible.some(
    (p) => !!evalById.get(p.row.id)?.unitPriceNote,
  );

  return {
    listings,
    cards,
    focus: focusRow ? { id: focusRow.id, title: focusRow.title } : null,
    focusRow,
    focusEval: focusRow ? evalOf(focusRow) : null,
    matchedCity: matchedCity || null,
    verificationNotes,
    hasStatedCriteria,
    matchNote,
    confirmedCount: confirmed.length,
    possibleCount: possible.length,
    possiblePriceUnknown,
    unitPriceNoteApplies,
    poolRows: pool,
    intent,
    strict: !!criteria.strict,
    strictExcludedPossible: criteria.strict ? possible.length : 0,
  };
}

/**
 * No-result blocker diagnosis (port of /api/ask): relax one criterion
 * at a time over the pool and name the relaxations that unlock rows.
 */
function diagnoseBlockers(filters: SearchFilters, poolRows: Row[]): string[] {
  const criteria = criteriaFromSearchFilters(filters);
  const relaxations: { label: string; patch: Partial<MatchCriteria> }[] = [];
  if (filters.maxPrice) relaxations.push({ label: "the budget", patch: { maxPrice: null } });
  if (filters.minBeds) relaxations.push({ label: "the bedroom count", patch: { minBeds: null } });
  if (filters.propertyType) relaxations.push({ label: "the home type", patch: { propertyType: null } });
  const blockers: string[] = [];
  for (const r of relaxations) {
    const relaxed = { ...criteria, ...r.patch };
    if (poolRows.some((row) => evaluateCandidate(row, relaxed).verdict !== "does-not-match")) {
      blockers.push(r.label);
    }
  }
  return blockers;
}

/** Resolve the project under discussion (F6 sticky focus). */
async function resolveStickyFocus(args: {
  focusProjectId: unknown;
  messages: ChatMessage[];
}): Promise<Row | null> {
  const id = typeof args.focusProjectId === "string" ? args.focusProjectId : "";
  if (/^[0-9a-fA-F-]{8,}$/.test(id)) {
    const { data } = await supabase
      .from("c21_portal_listings")
      .select(TITLE_SELECT)
      .eq("id", id)
      .limit(1);
    if (data && data[0]) return data[0] as Row;
  }
  // Fall back to the project linked most recently in the conversation
  // (assistant answers link projects by slug).
  for (let i = args.messages.length - 1; i >= 0; i--) {
    const m = args.messages[i].content.match(/\/projects\/([a-z0-9-]+)/i);
    if (m) {
      const { data } = await supabase
        .from("c21_portal_listings")
        .select(TITLE_SELECT)
        .eq("slug", m[1])
        .limit(1);
      if (data && data[0]) return data[0] as Row;
    }
  }
  return null;
}

// Pull contact details + requirements from the conversation. Returns null if nothing usable.
async function extractLead(messages: ChatMessage[]) {
  const convo = messages
    .slice(-8)
    .map((m) => `${m.role}: ${m.content}`)
    .join("\n");
  // Only bother calling the model if there's a plausible email or phone
  if (!/[\w.+-]+@[\w-]+\.[\w.]+/.test(convo) && !/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.test(convo)) {
    return null;
  }
  try {
    // lib/ai (Nov 29, 2026): Groq 120b first, Gemini Flash-Lite fallback.
    const res = await chatCompletion(
      [
        {
          role: "system",
          content: `Extract home-buyer lead details from this chat. Return ONLY JSON with keys: name (string|null), email (string|null), phone (string|null), budget (string|null), city (string|null), homeType (string|null), notes (string|null — one line on what they want). Use null for anything not stated.`,
        },
        { role: "user", content: convo },
      ],
      { response_format: { type: "json_object" }, max_tokens: 200 },
    );
    const parsed = JSON.parse(res.content || "{}");
    if (!parsed.email && !parsed.phone) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Store one chat lead. Called ONLY after the visitor's explicit
// consent (P2-10). The consent is recorded in the leads table's own
// consent columns (contact_consent / consent_at), the same standard
// /api/vip-lead and /api/service-request write. Chat consent covers
// service contact about this inquiry; it is NOT marketing consent, so
// marketing_consent is stored false.
//
// F9 (Phase 1): the qualification answers + remembered filters are
// written into the leads table's EXISTING CRM columns (budget, areas,
// intent, timeline, financing) — the columns the CRM reads but the
// ai_chat insert used to leave empty. Typed answers take precedence
// over the LLM extraction for those columns; anything unstated stays
// null (never guessed).
async function saveChatLead(
  lead: any,
  ctx?: { filters?: SearchFilters; qualification?: QualificationState },
): Promise<boolean> {
  const target = [lead.city, lead.homeType].filter(Boolean).join(" ") || "General inquiry";
  const consentAt = new Date().toISOString();
  const qual = ctx
    ? qualificationLeadFields({
        qualification: ctx.qualification ?? emptyQualification(),
        city: ctx.filters?.city ?? null,
        maxPrice: ctx.filters?.maxPrice ?? null,
        extractedBudget: lead.budget || null,
      })
    : null;
  const noteLines = [
    "Consent given in chat to be contacted about this inquiry.",
    `Consent: service=yes (ai_chat, ${consentAt}); marketing=no`,
    ...(qual ? qual.noteLines : []),
  ];
  const { error } = await supabase.from("leads").insert({
    full_name: lead.name || "Chat visitor",
    email: lead.email || null,
    phone: lead.phone || null,
    target_property: `AI chat — ${target}`,
    buyer_type: lead.notes ? lead.notes.slice(0, 120) : "AI chat lead",
    source: "ai_chat",
    status: "New",
    stage: "New",
    contact_consent: true,
    marketing_consent: false,
    consent_at: consentAt,
    ...(qual
      ? {
          budget: qual.budget,
          areas: qual.areas,
          intent: qual.intent,
          timeline: qual.timeline,
          financing: qual.financing,
        }
      : {}),
    notes: noteLines.join("\n"),
  });
  if (error) {
    console.error("Chat lead insert failed:", error.message);
    return false;
  }
  return true;
}

const SOFT_FALLBACK =
  "That didn't go through — please try again in a moment. Your question is still in the box above.";

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("llm-timeout")), ms)),
  ]);
}

export async function POST(req: Request) {
  // P1-6: 30 AI requests/min per IP (Groq cost brake).
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: "api/chat" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  // Echoed back on every path (including a total failure) so the
  // client never loses the conversation state it already held.
  let priorFiltersEcho: SearchFilters | null = null;
  let qualificationEcho: QualificationState = emptyQualification();
  try {
    const body = (await req.json()) as {
      messages: ChatMessage[];
      leadSaved?: boolean;
      // P2-10: explicit consent flag. Chat-typed emails/phones must NOT be
      // stored as leads without it. Phase A: the ChatWidget now runs an
      // explicit inline consent step and sends this flag (and, on a
      // "yes", a consentOnly retry — see below).
      consentGiven?: boolean;
      // Phase A: the client-held conversation state — the merged
      // filters remembered so far. Sanitized before use, merged with
      // the latest message, and echoed back in the response.
      filters?: unknown;
      // Phase A: consent-only retry. The visitor tapped "yes" on the
      // inline consent prompt; store the lead from the conversation
      // WITHOUT running (or duplicating) the chat completion.
      consentOnly?: boolean;
      // Phase 1 (F9): the qualification answers so far (timeline,
      // purpose, first-time buyer, home to sell, mortgage status,
      // has-agent). Sanitized before use; echoed back; written into
      // the leads CRM columns on a consented capture.
      qualification?: unknown;
      // Phase 1 (F6): the project the visitor has in focus (a card
      // they chose). Used to keep corrections and follow-up questions
      // anchored to that project.
      focusProjectId?: unknown;
    };
    const { messages, leadSaved, consentGiven } = body;
    if (!messages || !messages.length) {
      return NextResponse.json({ error: "No messages" }, { status: 400 });
    }
    if (
      messages.length > 20 ||
      messages.some((m) => typeof m.content !== "string" || m.content.length > 2000)
    ) {
      return NextResponse.json(
        { error: "Message history too long — max 20 messages, 2000 characters each." },
        { status: 400 },
      );
    }

    const priorFilters = sanitizeFilters(body.filters);
    priorFiltersEcho = priorFilters;
    const qualification = sanitizeQualification(body.qualification);
    qualificationEcho = qualification;

    // Consent-only retry: no completion, no retrieval — just the
    // consented store (or the still-missing-consent signal).
    if (body.consentOnly) {
      if (!consentGiven) {
        return NextResponse.json({
          reply: null,
          leadCaptured: !!leadSaved,
          consentRequired: true,
          properties: [],
          filters: priorFilters,
          qualification,
          focus: null,
          stage: deriveStage({ propertyCount: 0, hasTitleFocus: false, consentRequired: true, leadCaptured: !!leadSaved }),
          nextAction: buildNextAction({ focus: null, top: null, leadCaptured: !!leadSaved }),
        });
      }
      let captured = !!leadSaved;
      if (!captured) {
        const lead = await extractLead(messages);
        if (lead) captured = await saveChatLead(lead, { filters: priorFilters, qualification });
      }
      return NextResponse.json({
        reply: null,
        leadCaptured: captured,
        consentRequired: false,
        properties: [],
        filters: priorFilters,
        qualification,
        focus: null,
        stage: deriveStage({ propertyCount: 0, hasTitleFocus: false, consentRequired: false, leadCaptured: captured }),
        nextAction: buildNextAction({ focus: null, top: null, leadCaptured: captured }),
      });
    }

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const lastUserText = lastUser?.content || "";
    // Merge the latest message into the remembered filters (the
    // /api/ask pipeline). A provider hiccup degrades to the prior
    // filters, never a failed answer.
    let filters: SearchFilters;
    try {
      filters = await parseFilters(lastUserText, priorFilters);
    } catch {
      filters = priorFilters;
    }
    qualificationEcho = qualification;

    // ---- Intent (deterministic — decided before any model call) ----
    const isCorrection = messages.length > 1 && CORRECTION_RE.test(lastUserText);
    const isCoverage = COVERAGE_RE.test(lastUserText);
    const meetingIntent = MEETING_RE.test(lastUserText);
    const mortgageIntent = MORTGAGE_RE.test(lastUserText);
    const vipIntent = VIP_RE.test(lastUserText);
    const sub = focusSubIntent(lastUserText);

    // F6 sticky focus: corrections and project-fact follow-ups stay
    // anchored to the project under discussion — UNLESS the message
    // itself opens a new search. A changed CITY is the re-search
    // signal (baseline R10b: "Actually Milton"); a home-type word in
    // a correction is usually a segment refinement of the SAME
    // project ("that's only the towns price — what's the detached
    // price?", R10a), so type alone never breaks the focus.
    // A meeting ask also resolves the focus, for the prefilled link.
    const criteriaChanged = Boolean(
      filters.city && filters.city !== priorFilters.city,
    );
    let stickyRow: Row | null = null;
    if (!criteriaChanged && (isCorrection || sub !== "general" || meetingIntent)) {
      stickyRow = await resolveStickyFocus({ focusProjectId: body.focusProjectId, messages });
    }

    const retrieval = await fetchRelevantListings(lastUserText, filters, stickyRow);
    const {
      listings, cards, focus, focusRow, focusEval, matchedCity,
      verificationNotes, hasStatedCriteria, matchNote,
      confirmedCount, possibleCount,
      unitPriceNoteApplies, poolRows,
      intent: rankIntent,
      strict, strictExcludedPossible,
    } = retrieval;

    // S11 (remediation 2026-11-13): the composed text says "of these" —
    // its counts describe the cards actually shown, not the 100-row
    // retrieval pool (the audit build quoted pool totals like "21
    // possible" beside 6 cards). Pool counts still gate which answer
    // shape runs; shown counts are what the text reports.
    const shownConfirmed = cards.filter((c) => c.match.verdict === "confirmed-match").length;
    const shownPossible = cards.filter((c) => c.match.verdict === "possible-match").length;
    const shownPossiblePriceUnknown = cards.filter(
      (c) =>
        c.match.verdict === "possible-match" &&
        c.match.criteria.some((cr) => cr.key === "price" && cr.status === "unknown"),
    ).length;

    const factsOf = (row: Row): ProjectFacts => toFacts(row);
    const shownFacts = cards.map((c) => {
      const row = listings.find((l) => l.id === c.id);
      return row ? factsOf(row) : null;
    }).filter(Boolean) as ProjectFacts[];

    // Superlative lead (Nov 23, 2026): mirror of /api/ask — when the
    // visitor asked for the cheapest / newest / largest, the search
    // answer names the ranked winner first. The winner is a SHOWN
    // confirmed card only, and for a price ranking it must carry a
    // published price (a Pricing-TBA card is never crowned cheapest).
    let searchLeadLine: string | null = null;
    if (rankIntent && !focusRow) {
      const winnerCard = cards.find((c) => {
        if (c.match.verdict !== "confirmed-match") return false;
        if (rankIntent === "cheapest" || rankIntent === "priciest")
          return startingPriceOf({ price_text: c.priceText }) !== null;
        if (rankIntent === "largest") return maxSqftOf({ sqft_text: c.sqftText }) !== null;
        return true; // newest: first confirmed card in ranked order
      });
      if (winnerCard) {
        const cityBit = filters.city ? ` in ${filters.city}` : "";
        if (rankIntent === "cheapest") searchLeadLine = `Cheapest${cityBit}: ${winnerCard.title} — ${winnerCard.priceText}.`;
        else if (rankIntent === "priciest") searchLeadLine = `Most expensive${cityBit}: ${winnerCard.title} — ${winnerCard.priceText}.`;
        else if (rankIntent === "largest") searchLeadLine = `Largest${cityBit}: ${winnerCard.title} — ${winnerCard.sqftText} · ${winnerCard.priceText}.`;
        else searchLeadLine = `Newest${cityBit}: ${winnerCard.title} — ${winnerCard.priceText}.`;
      }
    }

    // ---- F1: deterministic composition first -----------------------
    // Order matters: an explicit terminal-step ask (meeting / VIP)
    // outranks a project-fact answer when both fire — the visitor
    // asked to act, and the project travels in the prefilled link.
    let reply: string | null = null;
    let showCards = cards.length > 0;
    // Feature questions the templates don't cover (separate entrance,
    // parking, transit, accessibility) are the LLM's remaining job —
    // it answers from the per-listing verification notes, guarded
    // below, with the deterministic search answer as its fallback.
    const isFeatureQuestion =
      /\bseparate entrance\b|\bparking\b|\btransit\b|\bstation\b|\baccessible\b|\bwheelchair\b/i.test(lastUserText);
    if (isCoverage) {
      const count = await getListingCount().catch(() => null);
      reply = composeCoverageAnswer({ count, shownCount: cards.length });
    } else if (meetingIntent) {
      reply = composeMeetingAnswer({ focusTitle: focus?.title ?? null });
      showCards = false;
    } else if (vipIntent) {
      reply = composeVipAnswer({ projectTitle: focus?.title ?? cards[0]?.title ?? null });
    } else if (focusRow) {
      const failedCriteria = focusEval
        ? focusEval.criteria.filter((c) => c.status === "does-not-match").map((c) => c.label)
        : [];
      const t = lastUserText.toLowerCase();
      const segmentKeyword = /\bdetached\b/.test(t) ? "detached" : /\btown/.test(t) ? "town" : /\bcondo\b/.test(t) ? "condo" : null;
      reply = composeFocusAnswer({
        row: factsOf(focusRow),
        sub,
        correction: isCorrection,
        segmentKeyword,
        failedCriteria: focusEval?.verdict === "does-not-match" ? failedCriteria : [],
      });
    } else if (hasStatedCriteria) {
      if (strict && confirmedCount === 0) {
        // STRICT zero result (S4): nothing confirms every requirement.
        // The truthful answer is zero cards + the near-miss count —
        // never the possible set dressed as results. (A named/sticky
        // focus is handled by the focus branch above, labelled with
        // its real verdict.)
        reply = composeStrictNoMatchAnswer({ filters, possibleCount });
        showCards = false;
      } else if (isFeatureQuestion && confirmedCount + possibleCount > 0) {
        // Leave reply null: the LLM answers the feature question from
        // the verification notes (guarded); its failure falls back to
        // the search composition in the LLM block below.
      } else if (confirmedCount + possibleCount > 0) {
        reply = composeSearchAnswer({
          filters,
          shown: shownFacts,
          confirmedCount: shownConfirmed,
          possibleCount: strict ? 0 : shownPossible,
          possiblePriceUnknownCount: strict ? 0 : shownPossiblePriceUnknown,
          unitPriceNoteApplies,
          freeholdAsked: /\bfreehold\b/i.test(lastUserText),
          strictExcludedCount: strictExcludedPossible,
          leadLine: searchLeadLine,
        });
      } else {
        const namedMiss = lastUserText.match(/called\s+["']?([^"'.?!]+)/i)?.[1]?.trim().slice(0, 60) || null;
        reply = composeNoResultAnswer({
          filters,
          blockers: diagnoseBlockers(filters, poolRows),
          namedMiss,
        });
        showCards = false;
      }
    } else if (mortgageIntent) {
      reply = composeFinanceAnswer();
      showCards = false;
    } else if (!hasStatedCriteria) {
      // A greeting / vague opener: the guided flow asks ONE question
      // in the guide's order and shows no cards yet (D02/D15 shape).
      reply = composeOpenerAnswer({ filters, bestForMe: BEST_FOR_ME_RE.test(lastUserText) });
      showCards = false;
    }

    // ---- LLM phrasing layer (only for turns no template covers) ----
    if (reply === null) {
      const listingBlock =
        listings.length > 0
          ? listings
              .map((l: Row) => {
                const note = verificationNotes.get(l.id);
                const parts = [
                  `• ${l.title} — ${l.city} | ${l.developer || "Builder TBA"} | ${l.price_text || "Price TBA"}`,
                  l.beds_text ? ` | ${l.beds_text}` : "",
                  ` | Price basis: ${priceBasisLabel(l.price_basis || null)}`,
                ];
                // F4: the evidence the project answers are built from.
                const deposits = Array.isArray(l.deposit_list) ? l.deposit_list.filter(Boolean) : [];
                if (deposits.length) parts.push(`\n  Deposits (per collection — never add them together): ${deposits.join("; ")}`);
                const incentives = Array.isArray(l.incentives_list) ? l.incentives_list.filter(Boolean) : [];
                if (incentives.length) parts.push(`\n  Incentives: ${incentives.join("; ")}`);
                const highlights = Array.isArray(l.highlights) ? l.highlights.filter(Boolean).slice(0, 3) : [];
                if (highlights.length) parts.push(`\n  Highlights: ${highlights.join(" · ")}`);
                parts.push(` — LINK: ${SITE}/projects/${l.slug}`);
                if (note) parts.push(` (${note} Model price needs confirmation.)`);
                return parts.join("");
              })
              .join("\n")
          : "(no matching listings found)";

      // What the conversation already knows, so the model asks for the
      // ONE missing thing next instead of re-asking (guided flow) —
      // filters plus the F9 qualification answers.
      const knownParts: string[] = [];
      if (filters.city) knownParts.push(`city: ${filters.city}`);
      if (filters.maxPrice) knownParts.push(`budget: under $${filters.maxPrice.toLocaleString()}`);
      if (filters.minBeds) knownParts.push(`bedrooms: ${filters.minBeds}+`);
      if (filters.propertyType) knownParts.push(`home type: ${filters.propertyType}`);
      for (const part of qualificationRecap(qualification)) knownParts.push(part);
      const knownLine = knownParts.length
        ? `WHAT YOU ALREADY KNOW (remembered from earlier in this conversation — do not re-ask these): ${knownParts.join("; ")}. If budget, city or home type is still missing, ask for exactly that ONE next.`
        : "";

      const system = `You are Findle, the friendly assistant for Findle.global — Ontario pre-construction homes by Sam Sharma Realty.

STYLE — very important:
- Write like a helpful friend texting. Short lines. Simple words. NO tables, NO dense paragraphs.
- Max 3 short lines per reply. One idea per line.
- When you mention a project, put its link right after the name like this: [Project Name](https://www.findle.global/projects/SLUG) — use the exact LINK from the listings below.

LISTINGS (real data — never invent others):
${listingBlock}
${matchedCity ? `Visitor is interested in: ${matchedCity}.` : ""}
${knownLine}

YOUR JOB:
1. Help them find a project. If you don't know their budget, city, or home type (condo/town/detached), ask ONE simple question at a time.
2. Once you've helped, ask for their contact so the Sales team can send the VIP package: "Want the full VIP package with floor plans? What's the best email to send it to?" If they give email, also ask for their name if you don't have it.
3. If they ask for floor plans or pricing details: point them to "Get VIP Access" on the listing page.
4. Sales Team contact: 437-432-0003.

Never quote prices you don't see above. Never discuss resale/MLS.
Deposit figures are listed per home type/collection — quote them as listed and NEVER add collections together into a total. If a project's deposit or incentives are not listed above, say they aren't published — never invent them.
${hasStatedCriteria ? "The visitor stated a budget, bedroom count, home type or city: only present a listing as meeting that requirement when the data above confirms it. Name the actual unknown field from the notes (never say bedrooms/type are unpublished when a range/type is shown); if only the exact model price is missing say 'Model price needs confirmation'. Property answers: one short sentence plus cards, longer only if explicitly requested." : ""}
${matchNote}
Never invent availability, appreciation, rental income, financing approval, or appointment times — if the data doesn't state it, say it needs checking with the builder or the Sales Team and offer a Sales Team next step.`;

      let llmReply: string | null = null;
      try {
        const completion = await withTimeout(
          // lib/ai (Nov 29, 2026): Groq 120b first, Gemini fallback.
          chatCompletion(
            [
              { role: "system", content: system },
              ...messages.slice(-10).map((m) => ({
                role: m.role as "user" | "assistant",
                content: m.content,
              })),
            ],
            { max_tokens: 800, temperature: 0.6 },
          ),
          15_000,
        );
        llmReply = completion.content?.trim() || null;
      } catch {
        llmReply = null;
      }
      // Guards: the fallback string never ships, and a model claim of
      // "couldn't find" never overrides a payload that HAS matches —
      // the deterministic composition replaces it (F1/R05).
      if (
        llmReply &&
        (/hiccup/i.test(llmReply) ||
          (confirmedCount + possibleCount > 0 && /couldn'?t find|no matches|nothing matches/i.test(llmReply)))
      ) {
        llmReply = null;
      }
      if (llmReply) {
        reply = llmReply;
      } else if (hasStatedCriteria && strict && confirmedCount === 0) {
        reply = composeStrictNoMatchAnswer({ filters, possibleCount });
        showCards = false;
      } else if (hasStatedCriteria && confirmedCount + possibleCount > 0) {
        reply = composeSearchAnswer({
          filters,
          shown: shownFacts,
          confirmedCount: shownConfirmed,
          possibleCount: strict ? 0 : shownPossible,
          possiblePriceUnknownCount: strict ? 0 : shownPossiblePriceUnknown,
          unitPriceNoteApplies,
          freeholdAsked: /\bfreehold\b/i.test(lastUserText),
          strictExcludedCount: strictExcludedPossible,
          leadLine: searchLeadLine,
        });
      } else if (hasStatedCriteria) {
        reply = composeNoResultAnswer({
          filters,
          blockers: diagnoseBlockers(filters, poolRows),
          namedMiss: null,
        });
        showCards = false;
      } else {
        reply = SOFT_FALLBACK;
        showCards = false;
      }
    }

    const shownCards = showCards ? cards : [];

    // Lead capture: save once per visitor, ONLY with explicit consent (P2-10).
    let captured = !!leadSaved;
    let consentRequired = false;
    if (!captured) {
      const lead = await extractLead([...messages, { role: "assistant", content: reply }]);
      if (lead) {
        if (!consentGiven) {
          // Contact details were shared in chat, but no consent step was
          // completed — do not store them. Tell the client to ask.
          consentRequired = true;
        } else {
          captured = await saveChatLead(lead, { filters, qualification });
        }
      }
    }

    const stage = deriveStage({
      propertyCount: shownCards.length,
      hasTitleFocus: !!focus,
      consentRequired,
      leadCaptured: captured,
    });
    // F8: the terminal step follows the visitor's own intent — a
    // meeting ask goes to Sam's prefilled request, a mortgage ask (or
    // a Q8 "not started" answer at a project moment) goes to Nidhi's
    // intro path. Never forced before value is delivered.
    // Phase 3 (item 15): a cash answer also offers the consultation
    // step (prefilled with the focus project) — the label names it
    // "Book a consultation". The reply itself stays the cash answer;
    // only the button is meeting-shaped.
    const cashOffersConsultation = sub === "cash" && !!focus && !meetingIntent;
    const nextAction = buildNextAction({
      focus,
      top: shownCards.length ? { id: shownCards[0].id, title: shownCards[0].title } : null,
      leadCaptured: captured,
      meetingIntent: meetingIntent || cashOffersConsultation,
      meetingLabel: cashOffersConsultation ? "Book a consultation" : undefined,
      mortgageIntent,
      mortgageArmed: mortgageNotStarted(qualification) && !!focus,
      vipIntent,
    });

    return NextResponse.json({
      reply,
      leadCaptured: captured,
      consentRequired,
      properties: shownCards,
      filters,
      qualification,
      focus,
      stage,
      nextAction,
    });
  } catch (error: any) {
    console.error("Chat API error:", error?.message || error);
    // Total failure only (retrieval itself failed): a soft fallback —
    // never the old "Hiccup" string — with the client's held state
    // echoed back so the conversation survives the retry.
    return NextResponse.json(
      {
        reply: SOFT_FALLBACK,
        leadCaptured: false,
        consentRequired: false,
        properties: [],
        filters: priorFiltersEcho,
        qualification: qualificationEcho,
        focus: null,
        stage: 1,
        nextAction: { kind: "none", label: "" },
      },
      { status: 200 }
    );
  }
}
