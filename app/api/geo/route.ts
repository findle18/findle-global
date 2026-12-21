import { NextResponse } from 'next/server';
import { supabase } from '../../../lib/supabase';
import { geocodeAddress, hasStreetAddress } from '../../../lib/geo';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';

/**
 * GET /api/geo — Findle Explore geo inventory.
 * Returns counts by geo_status plus the verified project pins
 * (id, title, city, lat, lng, address_text). Never returns a city-centre
 * fallback: rows without verified coords are simply absent from `pins`.
 *
 * POST /api/geo — geocode one supplied street address with Nominatim
 * (1 req/sec policy, identifying User-Agent). Body: { address: string }.
 * The address must contain a house number + street name; anything else
 * is rejected with 400. This endpoint does NOT write to the database —
 * writes go through scripts/geocode.mjs so a human reviews matches.
 */

export const dynamic = 'force-dynamic';

interface PinRow {
  id: string;
  title: string;
  city: string | null;
  latitude: number;
  longitude: number;
  address_text: string | null;
  geocode_verified_at: string | null;
}

export async function GET(req: Request) {
  // P1-6: 60 inventory reads/min per IP.
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: "api/geo:get" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const { data: pins, error: pinsError } = await supabase
    .from('c21_portal_listings')
    .select('id, title, city, latitude, longitude, address_text, geocode_verified_at')
    .eq('geo_status', 'verified')
    .not('latitude', 'is', null)
    .not('longitude', 'is', null)
    .order('city', { ascending: true })
    .limit(1000);

  if (pinsError) {
    return NextResponse.json({ error: pinsError.message }, { status: 500 });
  }

  const { data: counts, error: countsError } = await supabase
    .from('c21_portal_listings')
    .select('geo_status');

  if (countsError) {
    return NextResponse.json({ error: countsError.message }, { status: 500 });
  }

  const byStatus: Record<string, number> = {};
  for (const row of counts as { geo_status: string | null }[]) {
    const key = row.geo_status ?? 'unverified';
    byStatus[key] = (byStatus[key] ?? 0) + 1;
  }

  return NextResponse.json({
    total: counts.length,
    byStatus,
    verifiedPins: (pins as PinRow[]).length,
    pins: pins as PinRow[],
    source: 'c21_portal_listings',
  });
}

export async function POST(req: Request) {
  // P1-6: 10 Nominatim geocodes/min per IP (upstream 1 req/sec policy).
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: "api/geo:post" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  let body: { address?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (!address || !hasStreetAddress(address)) {
    return NextResponse.json(
      {
        error:
          'A verified street address is required (house number + street name + city). City-only or intersection queries are not geocoded.',
      },
      { status: 400 },
    );
  }

  const result = await geocodeAddress(address);
  if (!result) {
    return NextResponse.json(
      { error: 'No trustworthy match found for that address.' },
      { status: 404 },
    );
  }
  return NextResponse.json(result);
}
