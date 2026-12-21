// Power of Sale & Foreclosures cards for the homepage (Sam, Dec 18,
// 2026): the homepage is hourly ISR and its build-time distress query
// can time out under parallel load, caching an empty section. The
// homepage client falls back to this endpoint so the cards still
// appear. Same public Ontario MLS® IDX data as /foreclosures —
// listing brokerage + MLS® on every card, sold/expired removed by
// the Active + freshness filters in lib/foreclosures.ts.
import { NextResponse } from "next/server";
import { loadDistressListings } from "../../../lib/foreclosures";
import { checkRateLimit, rateLimitedResponse } from "../../../lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: "api/foreclosures:get" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const { listings } = await loadDistressListings(12);
  return NextResponse.json(
    { listings },
    { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } },
  );
}
