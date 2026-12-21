import { NextResponse } from 'next/server';
import { appendFile } from 'node:fs/promises';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import { hasStreetAddress, inOntario, ONTARIO_BBOX, geoQueueBucket } from '../../../../lib/geo';
import { VERIFIED_PLANNED_DEVELOPMENTS } from '../../../../lib/places';

/**
 * Admin-only geo API for Findle Explore.
 *
 * Auth: every request needs `Authorization: Bearer <supabase access token>`
 * for a user whose app_metadata.role === 'admin' (P0-1; user_metadata is
 * user-editable and is never trusted). The gate is server-side in
 * lib/supabase.ts requireAdminUser(). No service-role key is present in
 * .env.local, so writes go through the admin user's own JWT when no
 * SUPABASE_SERVICE_ROLE_KEY is set; if one is set in the server
 * environment it is used instead. Admin writes are also allowed by the
 * RLS policies in supabase/migrations/20261105_security_rls_qa_stage34.sql.
 *
 * GET  /api/admin/geo?status=&city= — counts by geo_status, data-quality
 *   queue buckets (byBucket: verified / unverified / missing / failed /
 *   address-only — lib/geo.ts geoQueueBucket), noAddress count,
 *   topMissingCities, geo_cache / saved-places counts, and listing rows
 *   (id, title, city, selling_status, latitude, longitude, address_text,
 *   geocode_source, geocode_verified_at, geo_status). No rows are deleted
 *   or merged here.
 * POST /api/admin/geo — { action: 'correct-coords', id, latitude,
 *   longitude, address_text } — validates ranges + Ontario bbox, requires
 *   a real street address (house number + street), rejects city-centre
 *   guesses, sets geocode_source='manual-admin', geo_status='verified',
 *   geocode_verified_at=now.
 * POST /api/admin/geo — { action: 'planned-decision', id,
 *   decision: 'approve'|'reject', note? } — records the decision as one
 *   JSON line in /tmp/findle_explore_decisions.log. Only ids present in
 *   VERIFIED_PLANNED_DEVELOPMENTS can be decided on (currently empty —
 *   nothing can be approved that isn't verified first).
 */

export const dynamic = 'force-dynamic';

const DECISION_LOG = '/tmp/findle_explore_decisions.log';

function serviceClient() {
  return serviceRoleClient();
}

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const sb = serviceClient() ?? auth.sb;
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') || undefined;
  const city = searchParams.get('city') || undefined;
  // Phase D (§16): 'address-only' is a queue bucket, not a geo_status
  // value — filter the fetched rows in memory. The rows query is capped
  // at 1000 and the table holds 758 rows (Nov 10, 2026), so the filter is
  // complete today; re-check the cap if the table grows past 1000.
  const bucket = searchParams.get('bucket') || undefined;

  let q = sb
    .from('c21_portal_listings')
    .select(
      'id, title, city, selling_status, latitude, longitude, address_text, geocode_source, geocode_verified_at, geo_status',
    )
    .order('title', { ascending: true })
    .limit(1000);
  if (status) q = q.eq('geo_status', status);
  if (city) q = q.eq('city', city);
  const { data: rows, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const filteredRows = bucket
    ? (rows ?? []).filter((r) => geoQueueBucket(r as {
        geo_status: string | null;
        latitude: number | null;
        longitude: number | null;
        address_text: string | null;
      }) === bucket)
    : (rows ?? []);

  const { data: allStatuses } = await sb.from('c21_portal_listings').select('geo_status');
  const byStatus: Record<string, number> = {};
  for (const r of (allStatuses ?? []) as { geo_status: string | null }[]) {
    const k = r.geo_status ?? 'unverified';
    byStatus[k] = (byStatus[k] ?? 0) + 1;
  }

  // Phase D (§16) — data-quality queue buckets (lib/geo.ts geoQueueBucket,
  // same classifier the tests assert). addressOnly = street address on
  // file, no coords, no failed attempt: the geocode-candidate queue.
  // noAddress = no street address at all: needs builder/portal research
  // before any pin is possible. missingByCity = 'missing' rows per city
  // (top 10) so the queue can be worked city by city.
  const { data: queueRows } = await sb
    .from('c21_portal_listings')
    .select('geo_status, latitude, longitude, address_text, city');
  const byBucket: Record<string, number> = {};
  const missingByCity: Record<string, number> = {};
  for (const r of (queueRows ?? []) as {
    geo_status: string | null;
    latitude: number | null;
    longitude: number | null;
    address_text: string | null;
    city: string | null;
  }[]) {
    const bucket = geoQueueBucket(r);
    byBucket[bucket] = (byBucket[bucket] ?? 0) + 1;
    if (bucket === 'missing' && r.city) {
      missingByCity[r.city] = (missingByCity[r.city] ?? 0) + 1;
    }
  }
  const topMissingCities = Object.entries(missingByCity)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([city, count]) => ({ city, count }));
  const noAddress = (queueRows ?? []).filter(
    (r) => typeof r.address_text !== 'string' || r.address_text.trim() === '',
  ).length;
  const { count: geoCacheCount } = await sb
    .from('findle_geo_cache')
    .select('id', { count: 'exact', head: true });
  const { count: savedPlacesCount } = await sb
    .from('findle_saved_places')
    .select('id', { count: 'exact', head: true });

  return NextResponse.json({
    total: (allStatuses ?? []).length,
    byStatus,
    byBucket,
    addressOnly: byBucket['address-only'] ?? 0,
    noAddress,
    topMissingCities,
    rows: filteredRows ?? [],
    geoCacheRows: geoCacheCount ?? null,
    savedPlacesRows: savedPlacesCount ?? null,
    // Overpass/OSRM usage is NOT logged per-call anywhere yet.
    usageLogging: 'not wired — see server logs',
    source: 'c21_portal_listings',
  });
}

export async function POST(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  // --- Planned-development approve/reject (decision log only) ---
  if (body.action === 'planned-decision') {
    const id = typeof body.id === 'string' ? body.id : '';
    const decision = body.decision;
    if (decision !== 'approve' && decision !== 'reject') {
      return NextResponse.json(
        { error: "decision must be 'approve' or 'reject'." },
        { status: 400 },
      );
    }
    const item = VERIFIED_PLANNED_DEVELOPMENTS.find((d) => d.id === id);
    if (!item) {
      return NextResponse.json(
        {
          error:
            'No such verified planned development. Only items in VERIFIED_PLANNED_DEVELOPMENTS (lib/places.ts) can be decided on — the list is currently empty, so nothing can be approved.',
        },
        { status: 404 },
      );
    }
    const line = JSON.stringify({
      at: new Date().toISOString(),
      by: auth.user.id,
      developmentId: item.id,
      title: item.title,
      decision,
      note: typeof body.note === 'string' ? body.note : null,
    });
    try {
      await appendFile(DECISION_LOG, line + '\n');
    } catch (e) {
      return NextResponse.json(
        { error: `Could not write decision log: ${(e as Error).message}` },
        { status: 500 },
      );
    }
    return NextResponse.json({ recorded: true, decision, id: item.id, log: DECISION_LOG });
  }

  // --- Correct coordinates (default action) ---
  if (body.action !== undefined && body.action !== 'correct-coords') {
    return NextResponse.json({ error: `Unknown action: ${String(body.action)}.` }, { status: 400 });
  }
  const id = typeof body.id === 'string' ? body.id : '';
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const addressText = typeof body.address_text === 'string' ? body.address_text.trim() : '';
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return NextResponse.json({ error: 'latitude and longitude must be numbers.' }, { status: 400 });
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return NextResponse.json({ error: 'Coordinates out of range (lat -90..90, lng -180..180).' }, { status: 400 });
  }
  if (!inOntario({ lat: latitude, lng: longitude })) {
    return NextResponse.json(
      {
        error: `Coordinates are outside Ontario (bbox lat ${ONTARIO_BBOX.minLat}..${ONTARIO_BBOX.maxLat}, lng ${ONTARIO_BBOX.minLng}..${ONTARIO_BBOX.maxLng}).`,
      },
      { status: 400 },
    );
  }
  if (!addressText || !hasStreetAddress(addressText)) {
    return NextResponse.json(
      {
        error:
          'A verified street address is required (house number + street name + city). City-centre or intersection guesses are rejected — no pin without a real street address.',
      },
      { status: 400 },
    );
  }

  const sb = serviceClient() ?? auth.sb;
  const { data, error } = await sb
    .from('c21_portal_listings')
    .update({
      latitude,
      longitude,
      address_text: addressText,
      geocode_source: 'manual-admin',
      geo_status: 'verified',
      geocode_verified_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id, title, city, latitude, longitude, address_text, geocode_source, geo_status, geocode_verified_at')
    .single();
  if (error) {
    return NextResponse.json(
      { error: `Update failed: ${error.message} (admin write needs a Supabase policy or SUPABASE_SERVICE_ROLE_KEY).` },
      { status: 500 },
    );
  }
  return NextResponse.json({ updated: true, row: data });
}
