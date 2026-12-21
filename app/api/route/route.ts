import { NextResponse } from 'next/server';
import type { RouteResponse } from '../../../lib/places';

/**
 * POST /api/route — proxies OSRM (Open Source Routing Machine).
 *
 * Body: { from: {latitude, longitude}, to: {latitude, longitude},
 *         mode: "driving" | "walking" | "cycling" }
 * Returns: { distanceM, durationS, geometry (GeoJSON LineString), mode, source: "OSRM" }
 *
 * Transit is NOT supported by OSRM: a "transit" request gets a 400 with
 * that explanation — never an invented transit time. Distances/durations
 * come only from OSRM; nothing is estimated locally.
 */

const OSRM_BASE = 'https://router.project-osrm.org/route/v1';
// OSRM demo-server profiles: car / foot / bike.
const PROFILE_MAP = { driving: 'car', walking: 'foot', cycling: 'bike' } as const;
type ClientMode = keyof typeof PROFILE_MAP;

export async function POST(req: Request) {
  let body: {
    from?: { latitude?: number; longitude?: number };
    to?: { latitude?: number; longitude?: number };
    mode?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (body.mode === 'transit') {
    return NextResponse.json(
      {
        error:
          'Transit routing is not supported by OSRM, our routing provider. Choose driving, walking or cycling for a route, or check transit times with the local transit agency.',
      },
      { status: 400 },
    );
  }

  const mode = body.mode as ClientMode | undefined;
  if (!mode || !(mode in PROFILE_MAP)) {
    return NextResponse.json(
      { error: 'mode must be "driving", "walking" or "cycling". Transit is not supported by OSRM.' },
      { status: 400 },
    );
  }

  const { from, to } = body;
  const valid = (p?: { latitude?: number; longitude?: number }) =>
    p && typeof p.latitude === 'number' && typeof p.longitude === 'number' && !isNaN(p.latitude) && !isNaN(p.longitude);
  if (!valid(from) || !valid(to)) {
    return NextResponse.json({ error: 'from and to coordinates are required.' }, { status: 400 });
  }

  const profile = PROFILE_MAP[mode];
  const url =
    `${OSRM_BASE}/${profile}/${from!.longitude},${from!.latitude};${to!.longitude},${to!.latitude}` +
    `?overview=full&geometries=geojson`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      return NextResponse.json(
        { error: `Routing lookup failed (HTTP ${res.status}). Please try again.` },
        { status: 502 },
      );
    }
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{ distance?: number; duration?: number; geometry?: RouteResponse['geometry'] }>;
      message?: string;
    };
    const route = data.routes?.[0];
    if (data.code !== 'Ok' || !route || typeof route.distance !== 'number' || !route.geometry) {
      return NextResponse.json(
        { error: 'No route found between these points. Try a different destination or mode.' },
        { status: 404 },
      );
    }
    const result: RouteResponse = {
      distanceM: Math.round(route.distance),
      durationS: Math.round(route.duration ?? 0),
      geometry: route.geometry,
      mode,
      source: 'OSRM',
    };
    return NextResponse.json(result);
  } catch (err) {
    const aborted = (err as Error)?.name === 'AbortError';
    return NextResponse.json(
      { error: aborted ? 'Routing lookup timed out. Please try again.' : 'Could not reach the routing service. Please try again.' },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
