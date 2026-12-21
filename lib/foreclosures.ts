// Power of Sale & Foreclosures tracker (Sam, Dec 18, 2026): Ontario MLS®
// resale listings whose public remarks state power of sale / foreclosure /
// bank-owned / court-ordered / estate sale. Reads the same synced PropTx
// IDX table as /mls (display-permitted active only; sold/expired/display-off
// never enter it, and the Active + freshness filters below remove a home
// automatically once it leaves the feed). Listing brokerage + MLS® number
// on every card. MLS data never goes into FindleGPT/AI.
import { createClient } from "@supabase/supabase-js";
import { timedServerFetch } from "./supabase";
import { freshnessCutoff } from "./mls-freshness";

export const DISTRESS_KEYWORDS = [
  { label: "Power of Sale", phrases: ["power of sale", "power-of-sale"] },
  { label: "Foreclosure", phrases: ["foreclosure"] },
  { label: "Bank Owned", phrases: ["bank owned", "bank-owned"] },
  { label: "Court Ordered", phrases: ["court ordered", "court-ordered"] },
  { label: "Estate Sale", phrases: ["estate sale"] },
] as const;

export type DistressListing = {
  key: string;
  mls: string;
  address: string;
  city: string | null;
  price: string;
  beds: number | null;
  baths: number | null;
  type: string | null;
  brokerage: string;
  daysOnMarket: number | null;
  keyword: string;
  imageUrl: string | null;
  href: string;
};

const COLS =
  "listing_key,listing_id,list_price,city,address,beds,baths,property_sub_type,status,list_office_name,public_remarks,days_on_market,original_entry_ts,media,synced_at";

// Last-good cache (Sam, Dec 18, 2026 — Power of Sale missing from the
// homepage): the remarks ilike seq scan intermittently hits the DB
// statement timeout, and the homepage's hourly ISR then cached the
// empty result, hiding the whole section for up to an hour while
// /foreclosures worked. A successful load is reused for 10 minutes
// (fewer seq scans), and if every attempt below fails, the last good
// result (max 2h old — the homepage ISR is already hourly) is served
// instead of an empty section.
// Cache/perf repair: ONE shared cache entry (largest fetch wins, smaller
// requests slice it) + in-flight dedupe, so homepage(12) + page(60) +
// API(12) no longer run three competing remarks seq scans.
let lastGood: { at: number; fetchedLimit: number; listings: DistressListing[] } | null = null;
let inFlight: Promise<{ listings: DistressListing[]; total: number; configured: boolean }> | null = null;
let inFlightLimit = 0;
const FRESH_MS = 10 * 60e3;
const STALE_MS = 2 * 3600e3;
function serveCached(limit: number, maxAge: number) {
  if (lastGood && Date.now() - lastGood.at < maxAge && lastGood.fetchedLimit >= limit) {
    const listings = lastGood.listings.slice(0, limit);
    return { listings, total: listings.length, configured: true };
  }
  return null;
}

export async function loadDistressListings(limit = 24): Promise<{
  listings: DistressListing[];
  total: number;
  configured: boolean;
}> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) return { listings: [], total: 0, configured: false };
  const fresh = serveCached(limit, FRESH_MS);
  if (fresh) return fresh;
  if (inFlight && inFlightLimit >= limit) { const r = await inFlight; return { ...r, listings: r.listings.slice(0, limit) }; }
  if (inFlight) await inFlight.catch(() => undefined); // larger request waits, then fetches its size
  const again = serveCached(limit, FRESH_MS); if (again) return again;
  const run = loadDistressListingsUncached(limit, url, key);
  inFlight = run; inFlightLimit = limit;
  try { return await run; } finally { if (inFlight === run) { inFlight = null; inFlightLimit = 0; } }
}
async function loadDistressListingsUncached(limit: number, url: string, key: string): Promise<{
  listings: DistressListing[]; total: number; configured: boolean;
}> {
  try {
    const sb = createClient(url, key, {
      auth: { persistSession: false },
      global: { fetch: timedServerFetch },
    });
    const orClause = DISTRESS_KEYWORDS.flatMap((k) =>
      k.phrases.map((p) => `public_remarks.ilike.%${p}%`),
    ).join(",");
    // No count/order: remarks ilike is a seq scan and exact-count or
    // DOM ordering hits the DB statement timeout (verified Dec 18);
    // a plain limited scan returns in ~2s. Sort in JS below.
    const cutoff = await freshnessCutoff(sb, ["sale"]);
    const attempt = (or: string, lim: number) => {
      let q = sb
        .from("mls_listings")
        .select(COLS)
        .eq("status", "Active")
        .eq("listing_kind", "sale")
        .or(or);
      if (cutoff) q = q.gte("synced_at", cutoff);
      return q.limit(lim);
    };
    // Retry ladder (Dec 18, homepage section vanished): the old code
    // only retried when limit > 12, so a timed-out homepage load
    // (limit 12) rendered nothing and ISR cached the gap. Now every
    // size retries: full keyword scan at the requested size, then at
    // homepage size, then a single-phrase "power of sale" scan (one
    // ilike predicate instead of eight — a much cheaper seq scan that
    // still returns real distress homes) as the last resort.
    const attempts: [string, number][] = [
      [orClause, Math.min(limit, 60)],
      [orClause, 12],
      ["public_remarks.ilike.%power of sale%", 12],
    ];
    let data: unknown[] | null = null;
    let error: { message: string } | null = null;
    for (const [or, lim] of attempts) {
      const r = await attempt(or, lim);
      if (!r.error && r.data?.length) { data = r.data; error = null; break; }
      if (r.error) {
        error = r.error;
        console.error("foreclosures attempt failed:", r.error.message);
      }
    }
    const count = null;
    if (!data?.length) {
      if (error) console.error("foreclosures:", error.message);
      const stale = serveCached(limit, STALE_MS);
      if (stale) return stale;
      return { listings: [], total: 0, configured: true };
    }
    const seen = new Set<string>();
    const listings: DistressListing[] = [];
    for (const r of data as Record<string, unknown>[]) {
      const listingKey = String(r.listing_key);
      if (seen.has(listingKey)) continue;
      seen.add(listingKey);
      const remarks = String(r.public_remarks ?? "").toLowerCase();
      const keyword =
        DISTRESS_KEYWORDS.find((k) => k.phrases.some((p) => remarks.includes(p)))
          ?.label ?? "Power of Sale";
      const media = Array.isArray(r.media) ? (r.media as string[]) : [];
      const imageUrl =
        media.find((u) => !/\.pdf(\?|$)/i.test(u) && !/raw:true/i.test(u)) ?? null;
      const dom =
        r.days_on_market != null
          ? Number(r.days_on_market)
          : r.original_entry_ts
            ? Math.max(
                0,
                Math.floor(
                  (Date.now() - new Date(r.original_entry_ts as string).getTime()) / 86400e3,
                ),
              )
            : null;
      listings.push({
        key: listingKey,
        mls: String(r.listing_id ?? listingKey),
        address: String(r.address ?? "Address on request"),
        city: (r.city as string) ?? null,
        price: r.list_price
          ? `$${Number(r.list_price).toLocaleString("en-CA")}`
          : "Price on request",
        beds: r.beds != null ? Number(r.beds) : null,
        baths: r.baths != null ? Number(r.baths) : null,
        type: (r.property_sub_type as string) ?? null,
        brokerage: String(r.list_office_name ?? "Listing brokerage on request"),
        daysOnMarket: dom,
        keyword,
        imageUrl,
        href: `/mls/${encodeURIComponent(listingKey)}`,
      });
    }
    listings.sort(
      (a, b) => (a.daysOnMarket ?? 9999) - (b.daysOnMarket ?? 9999),
    );
    if (listings.length && (!lastGood || limit >= lastGood.fetchedLimit || Date.now() - lastGood.at >= FRESH_MS)) lastGood = { at: Date.now(), fetchedLimit: limit, listings };
    return { listings, total: count ?? listings.length, configured: true };
  } catch (e) {
    console.error("foreclosures:", e);
    const stale = serveCached(limit, STALE_MS);
    if (stale) return stale;
    return { listings: [], total: 0, configured: true };
  }
}
