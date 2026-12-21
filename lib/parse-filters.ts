// lib/parse-filters.ts — ONE shared natural-language → SearchFilters
// merge for /api/ask and /api/chat (Phase A, Nov 12, 2026).
//
// Extracted verbatim from /api/ask, where this logic lived alone: the
// deterministic parser (lib/project-matching) reads the latest message,
// the LLM parse only fills gaps, deterministic values win where they
// fired, and an LLM-returned city is whitelisted against real listing
// data before it is ever interpolated into a query (P2-11). Both chat
// surfaces now hold the merged filters client-side and echo them with
// every POST, so a conversation remembers "Brampton" when the visitor
// later says "under $800K" — the fix for /api/chat's last-message-only
// amnesia.

import { chatCompletion } from "./ai";
import { filterExtractionPrompt } from "./ask-prompt";
import { createClient } from "@supabase/supabase-js";
import { timedServerFetch } from "./supabase";
import {
  parseFiltersDeterministic,
  cityAliasTarget,
  emptySearchFilters,
  GTA_CITIES,
  type SearchFilters,
} from "./project-matching";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  { global: { fetch: timedServerFetch } }
);

export type { SearchFilters };

/**
 * Validate filter state arriving from a client before it is trusted as
 * the merge base. Unknown keys are dropped, wrong types are dropped,
 * strings are trimmed and length-capped. The merged result still goes
 * through whitelistCity for the city, exactly like a fresh parse.
 */
export function sanitizeFilters(raw: unknown): SearchFilters {
  const out = emptySearchFilters();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 80): string | null =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
  out.city = str(r.city);
  out.maxPrice = num(r.maxPrice);
  out.minBeds = num(r.minBeds);
  out.minBaths = num(r.minBaths);
  out.minParking = num(r.minParking);
  out.propertyType = str(r.propertyType, 40);
  out.tenure = str(r.tenure, 40);
  out.transit = r.transit === true;
  out.accessibility = r.accessibility === true;
  out.excludeDemo = r.excludeDemo === true;
  // Phase 1, item 1.5: explicit demo opt-in round-trips like the
  // exclusion flag — whitelisted boolean only.
  out.demoRequested = r.demoRequested === true;
  // Remediation 2026-11-13 (§4): strictness + legal tenure + price basis
  // round-trip through the client-held filter state like every other
  // constraint — whitelisted values only.
  out.strict = r.strict === true;
  out.legalTenure = r.legalTenure === 'freehold' || r.legalTenure === 'condo' ? r.legalTenure : null;
  out.priceBasis =
    r.priceBasis === 'net' || r.priceBasis === 'inclusive' || r.priceBasis === 'exclusive'
      ? r.priceBasis
      : null;
  // Occupancy deadline (Phase 2, Nov 27, 2026): ISO date only, validated.
  out.occupancyBefore =
    typeof r.occupancyBefore === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.occupancyBefore)
      ? r.occupancyBefore
      : null;
  out.mustHaves = Array.isArray(r.mustHaves)
    ? r.mustHaves
        .filter((m): m is string => typeof m === "string" && !!m.trim())
        .map((m) => m.trim().slice(0, 60))
        .slice(0, 8)
    : [];
  return out;
}

// P2-11: an LLM-returned city must be a real city in the listing data
// (or the curated GTA list) before it is ever interpolated into an
// `ilike` filter. Anything else — typo, hallucination, injection
// attempt — is dropped, never queried.
export async function whitelistCity(city: string | null): Promise<string | null> {
  if (!city) return null;
  const wanted = city.trim().toLowerCase();
  if (GTA_CITIES.some((c) => c.toLowerCase() === wanted)) {
    return GTA_CITIES.find((c) => c.toLowerCase() === wanted) ?? city;
  }
  // Region cleanup (Nov 11, 2026): a community/district name that was
  // normalized into its canonical municipality is a legitimate search
  // term even though no row is filed under it anymore — keep it, and
  // matching resolves it (cityPoolTerm / evaluateCandidate).
  if (cityAliasTarget(city)) return city.trim();
  const { data } = await supabase
    .from("c21_portal_listings")
    .select("city")
    .limit(1000);
  const dbCities = new Set(
    (data || []).map((c: { city: string | null }) => String(c.city || "").trim().toLowerCase()).filter(Boolean),
  );
  return dbCities.has(wanted) ? city.trim() : null;
}

async function parseFiltersLLM(query: string, prior: SearchFilters): Promise<SearchFilters> {
  // lib/ai (Nov 29, 2026): Groq 120b first, Gemini Flash-Lite fallback.
  const res = await chatCompletion(
    [
      {
        role: "system",
        content: filterExtractionPrompt(JSON.stringify(prior)),
      },
      { role: "user", content: query },
    ],
    { response_format: { type: "json_object" }, max_tokens: 300 },
  );
  try {
    const p = JSON.parse(res.content || "{}");
    return {
      city: p.city ?? prior.city,
      maxPrice: p.maxPrice ?? prior.maxPrice,
      minBeds: p.minBeds ?? prior.minBeds,
      minBaths: p.minBaths ?? prior.minBaths,
      minParking: p.minParking ?? prior.minParking,
      propertyType: p.propertyType ?? prior.propertyType,
      tenure: p.tenure ?? prior.tenure,
      transit: p.transit ?? prior.transit ?? false,
      accessibility: p.accessibility ?? prior.accessibility ?? false,
      mustHaves: [...new Set([...(prior.mustHaves || []), ...(p.mustHaves || [])])],
      excludeDemo: p.excludeDemo ?? prior.excludeDemo ?? false,
      // Demo opt-in is deterministic-only (same guardrail as tenure):
      // the LLM never sets it — prior state persists.
      demoRequested: prior.demoRequested ?? false,
      strict: p.strict ?? prior.strict ?? false,
      // Legal tenure is deterministic-only (same guardrail as channel
      // tenure, F2): the LLM never sets it.
      legalTenure: prior.legalTenure ?? null,
      priceBasis:
        p.priceBasis === 'net' || p.priceBasis === 'inclusive' || p.priceBasis === 'exclusive'
          ? p.priceBasis
          : (prior.priceBasis ?? null),
      occupancyBefore:
        typeof p.occupancyBefore === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.occupancyBefore)
          ? p.occupancyBefore
          : (prior.occupancyBefore ?? null),
    };
  } catch {
    return prior;
  }
}

/**
 * Merge the latest message into the prior filters. Deterministic
 * values win where they fired; the LLM only fills gaps; a provider
 * hiccup degrades to the deterministic merge, never a failure.
 */
export async function parseFilters(query: string, prior: SearchFilters): Promise<SearchFilters> {
  const base = parseFiltersDeterministic(query, prior);
  let parsed: SearchFilters;
  try {
    parsed = await parseFiltersLLM(query, prior);
  } catch {
    return base;
  }
  // Deterministic values win where they fired; the LLM only fills gaps.
  const merged: SearchFilters = {
    city: base.city ?? parsed.city,
    maxPrice: base.maxPrice ?? parsed.maxPrice,
    minBeds: base.minBeds ?? parsed.minBeds,
    minBaths: base.minBaths ?? parsed.minBaths,
    minParking: base.minParking ?? parsed.minParking,
    propertyType: base.propertyType ?? parsed.propertyType,
    // F2 TENURE GUARDRAIL (Phase 1 accuracy, Nov 12, 2026): tenure comes
    // ONLY from the deterministic chain — the LLM's tenure is never
    // merged. The LLM read "freehold" in "3-bed freehold towns in
    // Brampton under $900K" as tenure "resale", and evaluateCandidate
    // then marked every pre-con row does-not-match, emptying the pool
    // and producing a false "couldn't find any" (baseline D03). The
    // deterministic parser sets tenure only on explicit channel words
    // (resale / rent / pre-con / commercial) — words the visitor
    // actually typed — so a tenure in the merged filters is always one
    // the visitor asked for.
    tenure: base.tenure,
    transit: base.transit || parsed.transit,
    accessibility: base.accessibility || parsed.accessibility,
    mustHaves: [...new Set([...(base.mustHaves || []), ...(parsed.mustHaves || [])])],
    excludeDemo: base.excludeDemo || parsed.excludeDemo,
    // Demo opt-in: deterministic-only (F2-style guardrail, like
    // tenure) — the LLM never sets it, so the deterministic value
    // wins outright and prior state persists through follow-ups.
    demoRequested: base.demoRequested,
    // Strictness: an explicit relaxation in THIS message clears it
    // outright (the LLM, merging prior state, would resurrect it);
    // otherwise the deterministic value wins and the LLM may only add
    // strictness the deterministic rules missed, never remove it.
    strict: /\brelax|\bbroaden|\bwiden the search|\bshow (me )?(more|everything|all results)\b|\bnot strict\b/i.test(query)
      ? false
      : base.strict || parsed.strict,
    // Legal tenure: deterministic-only (F2-style guardrail).
    legalTenure: base.legalTenure,
    priceBasis: base.priceBasis ?? parsed.priceBasis,
    // Occupancy deadline: deterministic-only in practice (the LLM may
    // fill it when the deterministic patterns miss the phrasing, but a
    // deterministic value always wins).
    occupancyBefore: base.occupancyBefore ?? parsed.occupancyBefore,
  };
  // A freehold ask in this pre-construction catalogue is a legal-tenure
  // preference, never a resale request: if this message says "freehold"
  // and states no channel of its own, clear any tenure so the pre-con
  // pool is searched (the answer discloses that legal tenure is not a
  // published field — route-level note). This also scrubs a phantom
  // tenure a pre-guardrail client state might still be carrying.
  const thisTurn = parseFiltersDeterministic(query, emptySearchFilters());
  if (/\bfreehold\b/i.test(query) && !thisTurn.tenure) merged.tenure = null;
  merged.city = await whitelistCity(merged.city);
  return merged;
}
