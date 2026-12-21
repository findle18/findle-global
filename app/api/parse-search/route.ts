import { NextResponse } from "next/server";
import { chatCompletion } from "../../../lib/ai";
import { checkRateLimit, rateLimitedResponse } from "../../../lib/rate-limit";
import {
  parseFiltersDeterministic,
  emptySearchFilters,
  normalizeHomeTypeValue,
} from "../../../lib/project-matching";
import { runSearchBrain } from "../../../lib/search-brain";

export async function POST(req: Request) {
  // P1-6: 60 AI parses/min per IP (Groq cost brake). Caps the query too.
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: "api/parse-search" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const { query, prior } = await req.json();
    if (typeof query !== "string" || !query.trim() || query.length > 500) {
      return NextResponse.json(
        { error: "A query of max 500 characters is required." },
        { status: 400 },
      );
    }

    // Phase 1 search brain: deterministic first (typos, refinements,
    // chips) — recognized queries never need an AI call.
    const brain = runSearchBrain(query, prior && typeof prior === "object" ? prior : null);
    const bf = brain.filters;
    if (brain.chips.length > 0 || brain.corrections.length > 0) {
      return NextResponse.json({
        filters: {
          title: brain.corrections.length ? brain.correctedQuery : null,
          city: bf.city, maxPrice: bf.maxPrice, bedrooms: bf.minBeds,
          type: normalizeHomeTypeValue(bf.propertyType),
          occupancyBefore: bf.occupancyBefore, sellingStatus: null, developer: null,
        },
        chips: brain.chips, corrections: brain.corrections,
        recognized: brain.recognized, correctedQuery: brain.correctedQuery,
      });
    }

    // lib/ai (Nov 29, 2026): Groq 120b first, Gemini Flash-Lite fallback.
    const { content } = await chatCompletion(
      [
        {
          role: "system",
          content: `You are an AI search parser for Findle.global, a Canadian real estate platform.

Extract user intent into a valid JSON object with EXACTLY these keys:
- "title": string or null — the property/project NAME if the user seems to be searching for a specific listing by name (e.g. "Aura Lakeview", "The Well Condos"). Only set this if the query looks like a proper name, not a generic description.
- "city": string or null (e.g., "Toronto")
- "maxPrice": number or null (e.g., 900000 for 900k)
- "bedrooms": number or null (e.g., 2)
- "type": string or null — the home type when the query names one: "condo" (condos, apartments), "town" (townhomes, townhouses, towns), "detached", "semi" (semi-detached), "stacked" (stacked townhomes/towns)
- "occupancyBefore": string or null — ISO date the buyer wants occupancy before, e.g. "2028-01-01" for "occupancy before 2028" (only when the query mentions occupancy / move-in / possession with a date)
- "sellingStatus": array of strings or null (e.g., ["Selling"])
- "developer": string or null

Rules:
- If a field is not mentioned or implied, set it to null.
- Only ONE of "title" or the structured fields (city/maxPrice/bedrooms/developer) should usually be non-null at once — a query is either a name lookup OR a structured filter, rarely both.
- Return ONLY the JSON object, no preamble, no markdown fences.

Examples:

Query: "Aura Lakeview"
{"title": "Aura Lakeview", "city": null, "maxPrice": null, "bedrooms": null, "type": null, "sellingStatus": null, "developer": null}

Query: "2-bed condo under 900k"
{"title": null, "city": null, "maxPrice": 900000, "bedrooms": 2, "type": "condo", "sellingStatus": null, "developer": null}

Query: "properties in Brampton"
{"title": null, "city": "Brampton", "maxPrice": null, "bedrooms": null, "type": null, "sellingStatus": null, "developer": null}

Query: "semi-detached in Mississauga"
{"title": null, "city": "Mississauga", "maxPrice": null, "bedrooms": null, "type": "semi", "sellingStatus": null, "developer": null}

Query: "The Well Condos still selling"
{"title": "The Well Condos", "city": null, "maxPrice": null, "bedrooms": null, "type": null, "sellingStatus": ["Selling"], "developer": null}

Query: "Mattamy homes under 1.2m"
{"title": null, "city": null, "maxPrice": 1200000, "bedrooms": null, "type": null, "sellingStatus": null, "developer": "Mattamy"}`,
        },
        { role: "user", content: query },
      ],
      { response_format: { type: "json_object" } },
    );

    console.log("AI Raw Response:", content || "{}"); // Check your terminal console for this!

    const parsedFilters = JSON.parse(content || "{}");
    // Home type (Nov 23, 2026): the deterministic parser is the ground
    // truth when it fired — the same extraction /api/ask and /api/chat
    // use — and the LLM value only fills the gap, normalized onto the
    // shared type list. Without this the directory's smart search had
    // no type concept at all: "condos in Mississauga under 600k"
    // returned towns and detached too.
    const deterministic = parseFiltersDeterministic(query, emptySearchFilters());
    const type = normalizeHomeTypeValue(deterministic.propertyType) ?? normalizeHomeTypeValue(parsedFilters.type);
    // Occupancy deadline (Phase 2, Nov 27, 2026): same rule — the
    // deterministic extraction wins when it fired; the LLM value only
    // fills the gap, and only when it is a well-formed ISO date.
    const occRaw = deterministic.occupancyBefore ?? parsedFilters.occupancyBefore;
    const occupancyBefore =
      typeof occRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(occRaw) ? occRaw : null;
    return NextResponse.json({ filters: { ...parsedFilters, type, occupancyBefore } });
  } catch (error) {
    console.error("Error parsing search query:", error);
    return NextResponse.json({ error: "Failed to parse search query" }, { status: 500 });
  }
}