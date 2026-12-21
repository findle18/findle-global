import { NextResponse } from "next/server";
import { chatCompletion } from "../../../lib/ai";
import { createClient } from "@supabase/supabase-js";
import { checkRateLimit, rateLimitedResponse } from "../../../lib/rate-limit";
import { searchDemoResale, RESALE_DEMO_NOTICE, RESALE_LAST_REFRESH } from "../../../lib/demo-listings";
import {
  parseLeadingPrice,
  evaluateCandidate,
  partitionCandidates,
  criteriaFromSearchFilters,
  cityPoolTerm,
  shouldIncludeDemoResale,
  sortRowsByIntent,
  matchGroupFor,
  detailStatusLabel,
  startingPriceOf,
  maxSqftOf,
  UNIT_PRICE_NOTE,
  possibleMatchReasons,
  type SearchFilters,
  type RankIntent,
} from "../../../lib/project-matching";
import {
  detectSuperlativeIntent,
  focusSubIntent,
  priceUnpublished,
  incentiveEvidence,
  type SuperlativeIntent,
} from "../../../lib/answer-compose";
// Phase A (Nov 12, 2026): the filter merge (deterministic + LLM gap-fill
// + city whitelist) now lives in lib/parse-filters, shared with
// /api/chat so both surfaces remember a conversation the same way.
import { parseFilters, sanitizeFilters } from "../../../lib/parse-filters";
import { EDUCATIONAL_SYSTEM_PROMPT, ASK_PROMPT_VERSION } from "../../../lib/ask-prompt";
import {
  isSoldDataQuestion, SOLD_DATA_ANSWER, isFinanceCompareQuestion,
  rebuildPriorFilters, sanitizeListingLines, cardEvidence, validateCard,
  planProofFor, planProofText, financeLineFor, financeCompareAnswer,
  normalizePriceBasis, type UnitRow,
} from "../../../lib/ask-findle";
// Phase 1 accuracy (Nov 12, 2026): the project-name lookup now lives in
// lib/title-search, shared with /api/chat (baseline F3) — a pure move,
// same scoring and threshold this route always used.
import { searchByTitle, isStrongTitleMatch } from "../../../lib/title-search";
// Phase 2 (Nov 27, 2026): occupancy lines mined from highlights, so the
// shared occupancy criterion has evidence to judge — without them every
// row would read "occupancy unknown" here even when the listing
// publishes an occupancy estimate.
import { findOccupancyLines } from "../../../lib/help-me-choose";

// Phase C (§13 S02/S04): matching lives in lib/project-matching — one
// shared policy with the directory and /api/chat. A candidate is
// evaluated per criterion (confirmed / unknown / does-not-match); a
// blank bedroom field, "See documents" or placeholder text is NEVER a
// verified match, so those rows surface only as labelled possible
// matches, never under "Matches your search". A project starting price
// is a project-level signal only — never an exact-unit budget claim.

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
);
const SITE = "https://www.findle.global";

type Filters = SearchFilters;

// Shared matching policy (lib/project-matching): fetch wide, then
// partition into confirmed / possible / excluded. Unknown bedrooms or
// home type is a possible match, never a confirmed one; a row whose
// known price is over budget is excluded, never promoted.
// The pool is ordered newest-first, exactly like the directory, and
// wide enough to cover a whole city (Brampton has 50 rows): an
// unordered LIMIT 40 returned a different arbitrary subset on every
// call, so genuine matches (e.g. Rolling Woods, REVA) could vanish
// from the answer for no reason.
async function searchPrecon(f: Filters, intent: RankIntent | null = null) {
  let q = supabase
    .from("c21_portal_listings")
    .select("id, slug, title, city, developer, price_text, price_basis, beds_text, sqft_text, selling_status, neighborhood, highlights, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  // Region cleanup (Nov 11, 2026): a community/district search term
  // ("Scarborough") pools its canonical municipality ("Toronto") — the
  // partition then confirms the rows whose neighborhood names the
  // community (see cityPoolTerm / evaluateCandidate in project-matching).
  if (f.city) q = q.ilike("city", `%${cityPoolTerm(f.city)}%`);
  const { data, error } = await q;
  if (error) throw new Error(`listing lookup failed: ${error.message}`);
  // Occupancy evidence (Phase 2): the shared evaluator reads
  // occupancyLines, mined from the row's own highlights.
  const rows = (data || []).map((r) => ({
    ...r,
    occupancyLines: findOccupancyLines(r.highlights ?? [], []),
  }));
  const { confirmed, possible } = partitionCandidates(rows, criteriaFromSearchFilters(f));
  // Ranking (Nov 23, 2026): one shared ordering (sortRowsByIntent). A
  // superlative question ranks by what it asks about; a plain browse
  // puts priced projects before Pricing-TBA ones. Before this, results
  // came back in pool (newest-first) order, so "cheapest in Ajax" led
  // with a Pricing-TBA project and never named the cheapest.
  const confirmedRows = sortRowsByIntent(confirmed.map((c) => c.row), intent);
  const possibleRows = sortRowsByIntent(possible.map((c) => c.row), intent);
  const unpricedCount = [...confirmedRows, ...possibleRows].filter(
    (r) => startingPriceOf(r) === null,
  ).length;
  // The winner a superlative answer names: a CONFIRMED row only (a
  // possible match is never crowned), and for a price ranking it must
  // carry a published price; for size, a published floor-plan size.
  let winner: (typeof confirmedRows)[number] | null = null;
  if (intent === "cheapest" || intent === "priciest") {
    winner = confirmedRows.find((r) => startingPriceOf(r) !== null) ?? null;
  } else if (intent === "largest") {
    winner = confirmedRows.find((r) => maxSqftOf(r) !== null) ?? null;
  } else if (intent === "newest") {
    winner = confirmedRows[0] ?? null;
  }
  return { confirmed: confirmedRows, possible: possibleRows, unpricedCount, winner };
}

// A separate entrance is NOT proof of a legal rental unit and cannot be
// verified from listing data — never filter on it silently, never claim a
// listing has one unless the data says so.
const SEPARATE_ENTRANCE_RE = /separate.?entrance|basement.?entrance|in.?law|separate.?unit|rental unit/i;
const wantsSeparateEntrance = (f: Filters) =>
  (f.mustHaves || []).some((m) => SEPARATE_ENTRANCE_RE.test(m));
const SEPARATE_ENTRANCE_NOTE =
  `Note on separate entrance: a separate entrance is NOT proof of a legal rental unit, and it can't be verified from the listing data — no listing here is shown as having one unless the listing itself states it.`;

export async function POST(req: Request) {
  // P1-6: 30 AI requests/min per IP (Groq cost brake). P2-11: input caps.
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: "api/ask" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = (await req.json().catch(() => ({}))) as {
      messages?: { role: string; content: string }[];
      filters?: Filters;
    };
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (
      messages.length > 20 ||
      messages.some((m) => typeof m.content !== "string" || m.content.length > 2000)
    ) {
      return NextResponse.json(
        { error: "Message history too long — max 20 messages, 2000 characters each." },
        { status: 400 },
      );
    }
    if (messages.length === 0) {
      return NextResponse.json({
        answer: "Ask Findle about any project, city, or budget — for example, “Towns under $800K in Ajax” or “What is the price of Five Oaks?”",
        properties: [],
        filters: null,
        nextAction: "Try a starter question below.",
      });
    }
    const prior: Filters = rebuildPriorFilters(messages, body.filters ? sanitizeFilters(body.filters) : null);
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content || "";
    // Superlative intent (Nov 23, 2026): "cheapest / newest / largest"
    // questions rank the results and name the winner — see searchPrecon.
    const intent: SuperlativeIntent | null = detectSuperlativeIntent(lastUser);
    let rankWinner: { title: string; price_text?: string | null; sqft_text?: string | null } | null = null;
    let rankUnpriced = 0;
    // parseFilters calls Groq — a provider hiccup must degrade to an
    // unfiltered search, never fail the whole answer.
    let filters: Filters;
    try {
      filters = await parseFilters(lastUser, prior);
    } catch {
      filters = prior;
    }

    // A superlative question ("What is the cheapest project in Ajax?")
    // is a search, not an educational question — without this guard the
    // "what is" wording routed it to the general-knowledge answer,
    // which returned no projects at all (found Nov 24, 2026).
    const isEducational = !intent
      && /should i|vs|versus|how does|what is|explain|pros and cons|better/i.test(lastUser)
      && !/find|show|search|looking for|under|below/i.test(lastUser);

    let properties: any[] = [];
    let answer = "";
    let nextAction = "";
    // Sold-data guard: no authorized transactions dataset — answer
    // plainly instead of returning asking-price listings (baseline:
    // "What actually sold nearby in Brampton?" returned 4 projects).
    if (isSoldDataQuestion(lastUser)) {
      return NextResponse.json({ answer: SOLD_DATA_ANSWER, properties: [], filters, nextAction: "Ask for current asking prices by city and budget.", promptVersion: ASK_PROMPT_VERSION });
    }

    // Retrieval first: a named-project question must be answered from the
    // database, never from the model's general knowledge.
    const titleRows = await searchByTitle(supabase, lastUser);
    const hasTitleMatch = titleRows.length > 0 && (titleRows[0].matchScore ?? 0) >= 2;

    // Named-project miss: "Tell me about Moonlight Towers" must say the
    // project isn't on Findle instead of silently showing city results.
    const GENERIC_NAME_WORDS = new Set([
      'detached', 'towns', 'town', 'townhouse', 'townhouses', 'townhome', 'townhomes',
      'condo', 'condos', 'apartment', 'apartments', 'suite', 'suites', 'home', 'homes',
      'house', 'houses', 'property', 'properties', 'bedroom', 'bedrooms', 'bed', 'beds',
      'bathroom', 'bathrooms', 'bath', 'baths', 'parking', 'garage', 'backyard', 'basement',
      'under', 'below', 'over', 'above', 'with', 'near', 'looking', 'search', 'find',
      'show', 'best', 'cheap', 'cheapest', 'new', 'sale', 'rent', 'rental', 'a', 'an', 'the',
    ]);
    let namedMiss: string | null = null;
    if (!hasTitleMatch) {
      const m = lastUser.match(/(?:tell me about|what about|price of|pricing for)\s+([A-Za-z][\w'’\- ]{1,60})/i);
      if (m) {
        const cand = m[1].replace(/\s+in\s+[A-Za-z][A-Za-z ]*$/i, '').trim().replace(/[?.!]+$/, '');
        const cWords = cand.toLowerCase().split(/\s+/).filter(Boolean);
        if (cWords.length >= 2 && !cWords.some((w) => GENERIC_NAME_WORDS.has(w)) && !/\d/.test(cand)) namedMiss = cand;
      }
    }

    if (isEducational && !hasTitleMatch) {
      // lib/ai (Nov 29, 2026): Groq 120b first, Gemini Flash-Lite fallback.
      const c = await chatCompletion(
        [
          {
            role: "system",
            content: EDUCATIONAL_SYSTEM_PROMPT,
          },
          ...messages.slice(-6).map((m) => ({ role: (m.role === "assistant" ? "assistant" : "user") as "user" | "assistant", content: m.content })),
        ],
        { max_tokens: 400, temperature: 0.5 },
      );
      answer = c.content || "Let me think about that differently — could you rephrase?";
      nextAction = "Ask a follow-up, or search for homes.";
    } else {
      // Live-vs-demo scope (S04): demo resale samples are included only
      // when the buyer did not ask for pre-construction only and did not
      // explicitly exclude demo data.
      const wantResale = shouldIncludeDemoResale(filters);
      const wantPrecon = !filters.tenure || filters.tenure === "pre-con";

      const cards: any[] = [];
      // Search precision (Nov 24, 2026): a STRONG title match — the
      // project's name appears in the question as a phrase — means the
      // visitor asked about that exact project. Its answer is composed
      // from that project alone: no filter extras, no similar options
      // diluting it into a wide, generic list.
      const strongRows = hasTitleMatch
        ? titleRows.filter((r) => isStrongTitleMatch(r.matchScore))
        : [];
      let possibleCount = 0;
      // Strict mode (remediation 2026-11-13, S2): pool possible matches
      // withheld from the cards — counted for the reply text only.
      let strictExcluded = 0;
      if (wantPrecon) {
        // Title matches first (exact project the user asked about), then
        // filter-based matches. Dedupe by id.
        const seen = new Set<string>();
        const cleanField = (v?: string | null) => {
          const s = (v || '').trim();
          return !s || /coming soon|selling|active|tba|contact/i.test(s) ? null : s;
        };
        const pushRow = (r: any, kind: 'title' | 'confirmed' | 'possible') => {
          if (!r?.id || seen.has(r.id)) return;
          seen.add(r.id);
          // Occupancy evidence for title rows (Phase 2): searchPrecon
          // rows already carry it; title rows get it here from their
          // own highlights so the evaluator judges both the same way.
          const row = { ...r, occupancyLines: r.occupancyLines ?? findOccupancyLines(r.highlights ?? [], []) };
          const evaluation = evaluateCandidate(row, criteriaFromSearchFilters(filters));
          // A named project is shown because the user asked about it by
          // name; a filter result is shown only with its real verdict.
          // Possible matches never carry "Matches your search".
          const group = matchGroupFor(evaluation);
          const matchReason =
            kind === 'title'
              ? 'Matches your question'
              : group === 'confirmed-unit'
                ? 'Confirmed unit match'
                : group === 'matching-project'
                  ? 'Matching project'
                  : `Possible match — ${possibleMatchReasons(evaluation, criteriaFromSearchFilters(filters)).join('; ').toLowerCase() || 'details need confirmation'}`;
          if (evaluation.verdict === 'possible-match') possibleCount += 1;
          const detail = [r.developer, cleanField(r.beds_text), cleanField(r.sqft_text)]
            .filter(Boolean)
            .join(' · ');
          cards.push({
            id: r.id,
            title: r.title,
            city: r.city,
            priceText: r.price_text || "Price on request",
            detail: detail || r.developer || '',
            meta: r.selling_status ? `Status: ${r.selling_status}` : undefined,
            source: "Findle · builder data",
            link: `${SITE}/projects/${r.slug}`,
            matchReason,
            evidence: cardEvidence(r),
            match: {
              verdict: evaluation.verdict,
              group,
              detailLabel: detailStatusLabel(evaluation),
              missingLabels: evaluation.missingLabels,
              criteria: evaluation.criteria.map((c) => ({ key: c.key, label: c.label, status: c.status, detail: c.detail })),
              unitPriceNote: evaluation.unitPriceNote,
            },
          });
        };
        for (const r of (hasTitleMatch ? (strongRows.length ? strongRows.slice(0, 4) : titleRows.slice(0, 4)) : [])) pushRow(r, 'title');
        // A strong named match stands alone — no filter extras at all.
        // A weaker named match keeps the list tight: at most 2 extra
        // filter matches, and no demo resale noise.
        if (!strongRows.length) {
          const extraCap = hasTitleMatch ? 2 : 3;
          const { confirmed, possible, unpricedCount, winner } = await searchPrecon(filters, intent);
          rankWinner = winner;
          rankUnpriced = unpricedCount;
          for (const r of confirmed.slice(0, extraCap)) pushRow(r, 'confirmed');
          if (filters.strict) strictExcluded = possible.length;
          else for (const r of possible.slice(0, Math.max(0, 3 - cards.length))) pushRow(r, 'possible');
        }
      }
      // Strict mode never surfaces demo/sample rows as results either —
      // the buyer demanded exact matches from real inventory.
      // Phase 1, item 1.5: demo resale is opt-in only — wantResale is
      // true solely on explicit resale tenure or an explicit demo
      // request (shouldIncludeDemoResale); a plain pre-con query
      // (tenure unset) never reaches this block.
      let demoCount = 0;
      if (wantResale && !hasTitleMatch && !filters.strict) {
        const demos = searchDemoResale({
          city: filters.city,
          maxPrice: filters.maxPrice,
          minBeds: filters.minBeds,
          minBaths: filters.minBaths,
          minParking: filters.minParking,
          type: filters.propertyType,
        }).slice(0, 4);
        for (const d of demos) {
          demoCount += 1;
          cards.push({
            id: d.id,
            title: d.address,
            city: d.city,
            priceText: "$" + d.price.toLocaleString(),
            detail: `${d.type} · ${d.beds} bed · ${d.baths} bath · ${d.parking} parking`,
            meta: `${d.sqft} sqft · MLS ${d.mls}`,
            source: RESALE_DEMO_NOTICE,
            sourceDetail: RESALE_LAST_REFRESH,
            demo: true,
            matchReason: "Sample match",
            match: { verdict: 'confirmed-match', missingLabels: [], criteria: [], unitPriceNote: null },
          });
        }
      }
      properties = cards;

      if (cards.length === 0) {
        // Rentals: Findle has no rental listings yet — say so plainly
        // instead of running a search that can only come back empty.
        if (filters.tenure === "rent") {
          answer =
            `I don't have rental listings yet — Findle currently covers pre-construction projects and sample resale homes, not rentals.\n` +
            `If you're open to buying instead, tell me your budget and city and I'll search right away. Or tap "Talk to a Findle Expert" and the Sales team can help with rentals directly.`;
          nextAction = "Try a purchase search, or talk to a Findle Expert.";
        } else {
        // Diagnose which constraint blocks the search: relax one at a time
        // against the live pre-con data and demo resale and name whatever unlocks results.
        const blockers: string[] = [];
        if (wantPrecon) {
          const relaxes = async (over: Partial<Filters>) =>
            (await searchPrecon({ ...filters, ...over })).confirmed.length > 0;
          if (filters.maxPrice && (await relaxes({ maxPrice: null })))
            blockers.push(`budget (under $${filters.maxPrice.toLocaleString()})`);
          if (filters.city && (await relaxes({ city: null })))
            blockers.push(`city (${filters.city})`);
          if (filters.minBeds && (await relaxes({ minBeds: null })))
            blockers.push(`${filters.minBeds}+ beds`);
          if (filters.propertyType && (await relaxes({ propertyType: null })))
            blockers.push(`home type (${filters.propertyType})`);
        }
        if (wantResale) {
          const relaxesDemo = (over: Partial<Filters>) =>
            searchDemoResale({
              city: filters.city, maxPrice: filters.maxPrice, minBeds: filters.minBeds,
              minBaths: filters.minBaths, minParking: filters.minParking,
              type: filters.propertyType, ...over,
            }).length > 0;
          if (filters.minBaths && relaxesDemo({ minBaths: null }))
            blockers.push(`${filters.minBaths}+ baths`);
          if (filters.minParking && relaxesDemo({ minParking: null }))
            blockers.push(`${filters.minParking}+ parking spots`);
        }
        const active: string[] = [];
        if (filters.city) active.push(`in ${filters.city}`);
        if (filters.maxPrice) active.push(`under $${filters.maxPrice.toLocaleString()}`);
        if (filters.minBeds) active.push(`${filters.minBeds}+ beds`);
        if (filters.minBaths) active.push(`${filters.minBaths}+ baths`);
        if (filters.minParking) active.push(`${filters.minParking}+ parking`);
        if (filters.propertyType) active.push(filters.propertyType);
        answer =
          (namedMiss ? `I don't see a project called “${namedMiss}” on Findle.\n` : '') +
          `I couldn't find anything matching all of that${active.length ? ` (${active.join(", ")})` : ""}.\n` +
          (blockers.length
            ? `The blocker looks like: ${blockers.join(" and ")} — relaxing ${blockers.length > 1 ? "one of those" : "that"} should unlock options.\n`
            : `Nothing matches that combination right now — the area may simply have no matching listings in the live pre-con data.\n`) +
          `Tell me which constraint to relax and I'll search again.`;
        if (filters.strict && strictExcluded > 0) {
          answer += `\nStrict mode: ${strictExcluded} project${strictExcluded === 1 ? " is" : "s are"} close but didn't confirm every requirement (an unpublished price, unstated tenure, or a different home form), so ${strictExcluded === 1 ? "it isn't" : "they aren't"} shown as ${strictExcluded === 1 ? "a match" : "matches"}. Say "show closest anyway" to see them labelled as possible matches.`;
        }
        nextAction = "Adjust budget, area, or home type.";
        }
      } else if (strongRows.length) {
        // Precise named-project answer (Nov 24, 2026): composed from
        // the exact project's own record only — price, the facts the
        // question actually asked about (deposit / incentives /
        // occupancy), and its key details. Never a generic list answer.
        const top = strongRows[0];
        const sub = focusSubIntent(lastUser);
        const lines: string[] = [];
        lines.push(
          priceUnpublished(top)
            ? `${top.title} in ${top.city || 'Ontario'} — pricing isn't published yet, so it needs checking with the builder.`
            : `${top.title} in ${top.city || 'Ontario'} — ${top.price_text}.`,
        );
        if (sub === 'deposit') {
          const deposits = (top.deposit_list || []).filter((s) => s && s.trim());
          if (deposits.length) {
            lines.push(`Deposit, as published (per home type/collection — separate options, never added together):`);
            for (const d of deposits) lines.push(`• ${d}`);
          } else {
            lines.push(`The deposit structure for ${top.title} isn't published yet — the Sales team can confirm it with the builder.`);
          }
        } else if (sub === 'incentives') {
          const ev = incentiveEvidence(top);
          if (ev.lines.length) {
            lines.push(ev.fromHighlights ? `From its published highlights (conditions may apply):` : `Published incentives:`);
            for (const l of ev.lines) lines.push(`• ${l}`);
          } else {
            lines.push(`No incentives are published for ${top.title} right now — the Sales team can confirm what's currently on offer.`);
          }
        } else if (sub === 'movein') {
          const hits = sanitizeListingLines(top.highlights || []).filter((h) => /occupancy|closing|move[\s-]?in|completion|possession/i.test(h)).slice(0, 2);
          if (hits.length) {
            for (const h of hits) lines.push(`• ${h}`);
            lines.push('Pre-construction occupancy dates are tentative until the builder confirms them.');
          } else {
            lines.push(`The move-in / occupancy timing for ${top.title} isn't published — the Sales team can confirm the builder's current estimate.`);
          }
        } else {
          const detail = [top.developer, top.beds_text, top.sqft_text].filter(Boolean).join(' · ');
          if (detail) lines.push(detail);
          if (top.selling_status) lines.push(`Status: ${top.selling_status}`);
          const hl = sanitizeListingLines(top.highlights || []).slice(0, 1);
          if (hl.length) lines.push(hl[0]);
          lines.push('Tap the card below for floor plans, deposits and occupancy.');
        }
        if (strongRows.length > 1) {
          lines.push(`Also matching that name exactly: ${strongRows.slice(1).map((r) => r.title).join(', ')} — cards below.`);
        }
        answer = lines.join('\n');
        nextAction = "Save it, compare costs, or ask Findle to book a showing.";
      } else if (hasTitleMatch) {
        // Name the project and its price in the answer itself — the user
        // asked about one project, not for a list.
        const top = titleRows[0];
        const topPrice = parseLeadingPrice(top.price_text) ? top.price_text : "price on request";
        // A deposit question gets a grounded answer from the listing: the
        // real structure when published, "not published" when it isn't —
        // never a generic percentage range.
        const askedDeposit = /deposit/i.test(lastUser);
        const depositLine = askedDeposit
          ? (top.deposit_list && top.deposit_list.length
              ? `Deposit: ${top.deposit_list.join('; ')}.\n`
              : `Deposit structure isn't published for this project yet.\n`)
          : '';
        answer =
          `${top.title} in ${top.city || 'Ontario'} — ${topPrice}.\n` +
          depositLine +
          `Tap the card for floor plans, deposits and occupancy.` +
          (cards.length > 1 ? `\nA few similar options are below too.` : '');
        nextAction = "Save it, compare costs, or ask Findle to book a showing.";
      } else {
        const bits: string[] = [];
        if (filters.city) bits.push(`in ${filters.city}`);
        if (filters.maxPrice) bits.push(`under $${filters.maxPrice.toLocaleString()}`);
        if (filters.minBeds) bits.push(`${filters.minBeds}+ beds`);
        if (filters.minBaths) bits.push(`${filters.minBaths}+ baths`);
        if (filters.minParking) bits.push(`${filters.minParking}+ parking`);
        if (filters.propertyType) bits.push(filters.propertyType);
        // Superlative lead (Nov 23, 2026): the answer NAMES the winner
        // first, with its published figure, and the cards below are in
        // the same ranked order. Unpriced projects are excluded from a
        // price ranking and said so — never treated as $0.
        let superlativeLead = "";
        if (intent && rankWinner) {
          const cityBit = filters.city ? ` in ${filters.city}` : "";
          if (intent === "cheapest") {
            superlativeLead = `Cheapest${cityBit}: ${rankWinner.title} — ${rankWinner.price_text}.\n`;
          } else if (intent === "priciest") {
            superlativeLead = `Most expensive${cityBit}: ${rankWinner.title} — ${rankWinner.price_text}.\n`;
          } else if (intent === "largest") {
            superlativeLead = `Largest${cityBit}: ${rankWinner.title} — ${rankWinner.sqft_text} · ${rankWinner.price_text}.\n`;
          } else if (intent === "newest") {
            superlativeLead = `Newest${cityBit}: ${rankWinner.title} — ${rankWinner.price_text || "Pricing TBA"}.\n`;
          }
          if ((intent === "cheapest" || intent === "priciest") && rankUnpriced > 0) {
            superlativeLead += `${rankUnpriced} other project${rankUnpriced === 1 ? " has" : "s have"} no published price, so ${rankUnpriced === 1 ? "it can't" : "they can't"} be ranked by price.\n`;
          }
        }
        // Place / criteria searches name their top matches IN the
        // answer (Nov 24, 2026) — the answer itself is about the place
        // asked for, not just a count of cards somewhere below.
        const missingFields=[...new Set(cards.flatMap((c:any)=>c.match?.missingLabels||[]))];
        answer = (namedMiss ? `I don't see “${namedMiss}” on Findle — closest options below.` : superlativeLead.trim() || `${cards.length} option${cards.length===1?'':'s'} to explore${bits.length?` ${bits.join(" ")}`:''}.`)
          + (possibleCount>0 ? ` ${possibleCount} possible — ${missingFields.length?missingFields.join(', ').toLowerCase()+' needs confirmation':'model price needs confirmation'}.` : ' Model price needs confirmation.');
        if (demoCount > 0) answer += ` ${RESALE_DEMO_NOTICE}`;
        nextAction = "Lower budget · Change city · Compare homes · Check costs";
      }
    }

    // Separate entrance is never verifiable from listing data: say so
    // explicitly instead of filtering it away silently.
    if (wantsSeparateEntrance(filters)) {
      answer += `\n${SEPARATE_ENTRANCE_NOTE}`;
    }
    // Other constraints the listing data cannot verify — applied where the
    // data supports them (demo resale), disclosed where it does not.
    // (Search answers only; educational answers have no results to caveat.)
    if (!isEducational) {
      const includesPrecon = !filters.tenure || filters.tenure === "pre-con";
      if (filters.transit) {
        answer += `\nNote on transit: I can't verify distance to GO/transit from the listing data, so these results aren't filtered on it — check each project's location before deciding.`;
      }
      if (filters.accessibility) {
        answer += `\nNote on accessibility: accessibility features aren't published in the listing data, so I couldn't filter on them — confirm step-free access, elevator, and doorway widths with the builder's sales centre.`;
      }
      if (filters.minBaths && includesPrecon) {
        answer += `\nNote on baths: bath counts aren't published per pre-con project in this data, so I couldn't filter pre-con results on baths — check floor plans on the project page.`;
      }
      if (filters.minParking && includesPrecon) {
        answer += `\nNote on parking: parking isn't listed per pre-con project in this data, so I couldn't filter pre-con results on parking — confirm it with the sales centre.`;
      }
      // Live-vs-demo scope, stated before the buyer interprets results.
      if (filters.excludeDemo) {
        answer += `\nDemo listings excluded as requested — pre-construction builder data only.`;
      } else if (filters.tenure === "pre-con") {
        answer += `\nShowing pre-construction only — demo resale samples excluded.`;
      }
    }

    // Plan-level proof: one verified available unit carrying beds+price
    // together upgrades a card to plan-verified; otherwise the card
    // stays a community with project-level pricing (never exact).
    if (properties.length) {
      try {
        const ids = properties.filter((c) => !c.demo).map((c) => c.id);
        const { data: units } = await supabase
          .from("project_units")
          .select("project_id, unit_label, floor_plan_name, beds, price_cents, price_basis, last_verified_at, verification_state, status")
          .in("project_id", ids)
          .eq("verification_state", "verified")
          .eq("status", "available");
        for (const c of properties) {
          const proof = planProofFor(((units || []) as UnitRow[]).filter((u) => u.project_id === c.id),
            { minBeds: filters.minBeds, maxPrice: filters.maxPrice });
          if (proof) {
            c.planProof = planProofText(proof);
            c.evidence.entityType = "plan";
            c.matchReason = "Plan-verified match";
          }
        }
      } catch { /* units lookup failure degrades to community cards */ }
    }
    // Finance compare: compute from the same cards/bases shown.
    if (isFinanceCompareQuestion(lastUser) && properties.length) {
      const lines = properties.filter((c) => !c.demo).slice(0, 2).map((c) => {
        const price = parseLeadingPrice(c.priceText);
        return price ? financeLineFor({ title: c.title, priceDollars: price, basis: normalizePriceBasis(c.evidence?.price?.basis), city: c.city }) : null;
      }).filter(Boolean) as ReturnType<typeof financeLineFor>[];
      if (lines.length) answer += `\n${financeCompareAnswer(lines)}`;
      else answer += `\nI can't estimate cash needed — no published price on these cards to calculate from.`;
    }
    properties = properties.filter((c) => c.demo || validateCard(c));
    return NextResponse.json({ answer, properties, filters, nextAction, promptVersion: ASK_PROMPT_VERSION });
  } catch (e: any) {
    console.error("Ask API error:", e?.message || e);
    return NextResponse.json(
      { answer: "I couldn't check Findle's listings just now — the lookup failed, so I won't guess. Try again in a moment.", properties: [], filters: null, nextAction: "Retry the question.", promptVersion: ASK_PROMPT_VERSION },
      { status: 200 }
    );
  }
}
