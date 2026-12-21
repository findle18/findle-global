/**
 * lib/places.ts — Places & routing provider abstraction for Findle Explore.
 *
 * The UI only ever talks to the `PlacesProvider` interface below. Today the
 * active provider is OpenStreetMap (Overpass for places, OSRM for routes)
 * served through our own `/api/places` and `/api/route` routes.
 *
 * GOOGLE MAPS SWAP (future, server-side only):
 *  - Set GOOGLE_MAPS_API_KEY in the server environment (never NEXT_PUBLIC_*,
 *    never in client code, never in a file/log).
 *  - Implement `GoogleMapsPlacesProvider` against the Places API (New) and
 *    the Routes API, then return it from `getPlacesProvider()` when the key
 *    is present. No UI component needs to change: the interface is the
 *    contract (searchPlaces / getRoute, same shapes).
 *
 * Nothing in this module invents places, routes, ratings or future
 * developments. OSM has no ratings — `rating` is always null from the OSM
 * provider. Planned/approved/proposed items are only ever listed when they
 * carry a real source + date (see VERIFIED_PLANNED_DEVELOPMENTS).
 */

// ---------------------------------------------------------------- types ---

export type PlaceCategoryId =
  | 'schools'
  | 'daycare'
  | 'grocery'
  | 'malls'
  | 'restaurants'
  | 'parks'
  | 'hospitals'
  | 'transit'
  | 'go-rail'
  | 'highway'
  | 'gyms'
  | 'banks'
  | 'libraries'
  | 'findle-projects';

export interface PlaceCategory {
  id: PlaceCategoryId;
  label: string;
  /** Emoji used as the map/list glyph for this category. */
  icon: string;
  /** Overpass `key=value` filters, e.g. ["amenity=school"]. */
  overpassTags: string[];
  /** Short note shown with the category (e.g. data caveats). */
  note?: string;
}

export interface Place {
  id: string;
  name: string;
  category: PlaceCategoryId;
  latitude: number;
  longitude: number;
  /** Straight-line distance from the project, metres. */
  distanceM: number;
  address?: string | null;
  /** OSM opening_hours tag when the place publishes one — crowd-edited,
   *  shown as-is and labelled, never treated as builder-verified. Null
   *  means OpenStreetMap lists no hours: the place is NOT claimed to be
   *  operating today. */
  openingHours?: string | null;
  /** OSM carries no ratings — always null from the OSM provider. */
  rating?: number | null;
  source: 'OpenStreetMap/Overpass';
}

export interface PlacesRequest {
  latitude: number;
  longitude: number;
  radiusKm: number;
  categories: PlaceCategoryId[];
}

export interface PlacesResponse {
  places: Place[];
  source: 'OpenStreetMap/Overpass';
  fetchedAt: string;
}

export type RouteMode = 'driving' | 'walking' | 'cycling' | 'transit';

export interface RouteRequest {
  from: { latitude: number; longitude: number };
  to: { latitude: number; longitude: number };
  mode: Exclude<RouteMode, 'transit'>;
}

export interface RouteResponse {
  distanceM: number;
  durationS: number;
  /** GeoJSON LineString geometry for drawing on the map. */
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  mode: Exclude<RouteMode, 'transit'>;
  source: 'OSRM';
}

/** Another Findle project shown on the map (read-only, coords required). */
export interface FindleProjectPin {
  id: string;
  title: string;
  city?: string | null;
  price_text?: string | null;
  latitude: number;
  longitude: number;
}

/**
 * A future development / infrastructure item. Only items with a real,
 * checkable source AND a date may be listed. Anything else must not be
 * shown — the UI renders the empty state instead.
 */
export interface PlannedDevelopment {
  id: string;
  title: string;
  kind: 'under-construction' | 'planned' | 'approved-infrastructure' | 'proposed-transit';
  latitude: number;
  longitude: number;
  source: string;
  sourceDate: string;
  sourceUrl?: string;
}

// ------------------------------------------------------- category map -----

/** Category → Overpass tags. Shared by the client UI and /api/places. */
export const PLACE_CATEGORIES: PlaceCategory[] = [
  { id: 'schools', label: 'Schools', icon: 'Sc', overpassTags: ['amenity=school'] },
  { id: 'daycare', label: 'Daycare', icon: 'Dc', overpassTags: ['amenity=kindergarten', 'amenity=childcare'] },
  { id: 'grocery', label: 'Grocery', icon: 'Gr', overpassTags: ['shop=supermarket', 'shop=grocery', 'shop=convenience'] },
  { id: 'malls', label: 'Malls', icon: 'Ma', overpassTags: ['shop=mall'] },
  { id: 'restaurants', label: 'Restaurants', icon: 'Re', overpassTags: ['amenity=restaurant', 'amenity=cafe', 'amenity=fast_food'] },
  { id: 'parks', label: 'Parks', icon: 'Pa', overpassTags: ['leisure=park', 'leisure=playground'] },
  { id: 'hospitals', label: 'Hospitals & Pharmacies', icon: 'He', overpassTags: ['amenity=hospital', 'amenity=pharmacy', 'amenity=clinic', 'amenity=doctors'] },
  { id: 'transit', label: 'Transit', icon: 'Tr', overpassTags: ['highway=bus_stop', 'amenity=bus_station', 'public_transport=station'] },
  {
    id: 'go-rail',
    label: 'GO / Rail',
    icon: 'Go',
    overpassTags: ['railway=station'],
    note: 'Rail stations from OpenStreetMap — GO Transit branding is not verified per station.',
  },
  { id: 'highway', label: 'Highway Access', icon: 'Hw', overpassTags: ['highway=motorway_junction'] },
  { id: 'gyms', label: 'Gyms', icon: 'Gy', overpassTags: ['leisure=fitness_centre'] },
  { id: 'banks', label: 'Banks', icon: 'Ba', overpassTags: ['amenity=bank', 'amenity=atm'] },
  { id: 'libraries', label: 'Libraries', icon: 'Li', overpassTags: ['amenity=library'] },
  {
    id: 'findle-projects',
    label: 'Other Findle Projects',
    icon: 'Pr',
    overpassTags: [],
    note: 'Active pre-con projects from the Findle database with verified coordinates.',
  },
];

export const CATEGORY_BY_ID: Record<string, PlaceCategory> = Object.fromEntries(
  PLACE_CATEGORIES.map((c) => [c.id, c]),
);

export const RADII_KM = [1, 3, 5, 10, 20] as const;

/** Overpass tags for one category (empty for findle-projects — DB, not OSM). */
export function overpassTagsFor(categoryId: PlaceCategoryId): string[] {
  return CATEGORY_BY_ID[categoryId]?.overpassTags ?? [];
}

// ------------------------------------------------------------- helpers ----

export function haversineM(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h} h ${mins % 60} min`;
}

// ------------------------------------------------- provider abstraction ---

/**
 * The only contract the Explore UI depends on. Swap the implementation,
 * never the UI.
 */
export interface PlacesProvider {
  readonly id: 'osm' | 'google';
  readonly attribution: string;
  searchPlaces(req: PlacesRequest): Promise<PlacesResponse>;
  getRoute(req: RouteRequest): Promise<RouteResponse>;
}

/** Current provider: OSM/Overpass + OSRM, via our own API routes. */
export class OsmPlacesProvider implements PlacesProvider {
  readonly id = 'osm' as const;
  readonly attribution = '© OpenStreetMap contributors';

  async searchPlaces(req: PlacesRequest): Promise<PlacesResponse> {
    const res = await fetch('/api/places', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error || `Places lookup failed (${res.status})`);
    }
    return (await res.json()) as PlacesResponse;
  }

  async getRoute(req: RouteRequest): Promise<RouteResponse> {
    const res = await fetch('/api/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error || `Route lookup failed (${res.status})`);
    }
    return (await res.json()) as RouteResponse;
  }
}

/**
 * Google Maps provider — STUB for the future swap. Server-side only:
 * construct with a key read from process.env.GOOGLE_MAPS_API_KEY on the
 * server (route handlers), never from client code. Methods throw until a
 * real Places API (New) + Routes API implementation lands.
 */
export class GoogleMapsPlacesProvider implements PlacesProvider {
  readonly id = 'google' as const;
  readonly attribution = '© Google';
  private apiKey: string;

  constructor(apiKey?: string) {
    if (!apiKey) {
      throw new Error(
        'GoogleMapsPlacesProvider requires GOOGLE_MAPS_API_KEY (server-side only).',
      );
    }
    this.apiKey = apiKey;
  }

  async searchPlaces(): Promise<PlacesResponse> {
    throw new Error(
      'Google Maps provider is not implemented yet — set up the Places API (New) here. OSM provider is active.',
    );
  }

  async getRoute(): Promise<RouteResponse> {
    throw new Error(
      'Google Maps provider is not implemented yet — set up the Routes API here. OSRM provider is active.',
    );
  }
}

/**
 * Active provider for the running environment. Client code always gets the
 * OSM provider (the Google key must never reach the browser). A future
 * server-side caller can pass the key to get the Google provider instead.
 */
export function getPlacesProvider(): PlacesProvider {
  return new OsmPlacesProvider();
}

export const placesProvider = getPlacesProvider();

// ------------------------------------------- verified future developments --

/**
 * Verified planned / under-construction / approved / proposed items.
 * EMPTY by design: no planned development may be listed without a real
 * source + date. Add entries here only with a checkable source (builder /
 * municipality / Metrolinx notice) and a date. The UI shows
 * "No verified planned developments listed" while this is empty.
 */
export const VERIFIED_PLANNED_DEVELOPMENTS: PlannedDevelopment[] = [];

export function getPlannedDevelopments(
  kind?: PlannedDevelopment['kind'],
): PlannedDevelopment[] {
  return kind
    ? VERIFIED_PLANNED_DEVELOPMENTS.filter((d) => d.kind === kind)
    : VERIFIED_PLANNED_DEVELOPMENTS;
}
