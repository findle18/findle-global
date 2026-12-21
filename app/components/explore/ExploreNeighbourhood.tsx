'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import {
  PLACE_CATEGORIES,
  RADII_KM,
  CATEGORY_BY_ID,
  formatDistance,
  formatDuration,
  placesProvider,
  getPlannedDevelopments,
  type Place,
  type PlaceCategoryId,
  type FindleProjectPin,
  type RouteMode,
  type RouteResponse,
} from '../../../lib/places';
import { supabase } from '../../../lib/supabase';
import { buildExploreShareUrl, parseExploreShareParams } from '../../../lib/explore-ai';
import AiNeighbourhoodPanel from './AiNeighbourhoodPanel';
import ComparePanel from './ComparePanel';
import DrawSearch from './DrawSearch';
import SavePlaces from './SavePlaces';

/**
 * ExploreNeighbourhood — map + list explorer for a project detail page.
 *
 * Plain Leaflet (dynamic import inside useEffect, no react-leaflet) so the
 * map only ever initialises in the browser. Tiles: OpenStreetMap.
 * Places: OpenStreetMap/Overpass via /api/places. Routes: OSRM via
 * /api/route (driving/walking/cycling only — transit is NOT supported by
 * OSRM and the UI says so). Nothing is invented: no coords → no map,
 * no ratings (OSM has none), no planned items without a verified source.
 */

export interface ExploreProject {
  id: string;
  title: string;
  city?: string | null;
  developer?: string | null;
  price_text?: string | null;
  latitude: number | null;
  longitude: number | null;
  geo_status?: string | null;
}

type View = 'split' | 'map' | 'list';

interface Destination {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  preset?: 'Work' | 'School' | 'Shopping';
}

const AMENITY_CATEGORIES = PLACE_CATEGORIES.filter((c) => c.id !== 'findle-projects');
const ALL_AMENITY_IDS = AMENITY_CATEGORIES.map((c) => c.id);

const ROUTE_COLORS = ['#151C67', '#5B5BF0', '#466BA4'];

function projectMarkerHtml(): string {
  return `<div style="width:38px;height:38px;border-radius:9999px;background:#151C67;border:3px solid #42E5F7;color:#42E5F7;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;box-shadow:0 2px 10px rgba(0,0,0,.35)">★</div>`;
}

function placeMarkerHtml(icon: string, selected: boolean): string {
  return `<div style="width:30px;height:30px;border-radius:9999px;background:${selected ? '#42E5F7' : '#ffffff'};border:2px solid ${selected ? '#151C67' : '#151C67'};display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 2px 8px rgba(0,0,0,.3);${selected ? 'transform:scale(1.25);' : ''}">${icon}</div>`;
}

function preconMarkerHtml(): string {
  return `<div style="width:30px;height:30px;border-radius:9999px;background:#141B52;border:2px solid #42E5F7;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#42E5F7;box-shadow:0 2px 8px rgba(0,0,0,.3)">Pr</div>`;
}

export default function ExploreNeighbourhood({ project }: { project: ExploreProject }) {
  const lat = project.latitude;
  const lng = project.longitude;
  const hasCoords = typeof lat === 'number' && typeof lng === 'number';

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('split');
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [selectedCats, setSelectedCats] = useState<PlaceCategoryId[]>(ALL_AMENITY_IDS);
  const [places, setPlaces] = useState<Place[]>([]);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sort, setSort] = useState<'distance' | 'name'>('distance');
  const [sheetOpen, setSheetOpen] = useState(false); // mobile bottom panel
  const [shareCopied, setShareCopied] = useState(false);

  // --- Share This Map: read public params from the URL on load --------
  // Public-only params (project, view, radius, cats, lat, lng, zoom) —
  // never user ids or saved places. Applied after mount (no SSR window).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const shared = parseExploreShareParams(window.location.search);
    if (shared.view) setView(shared.view as View);
    if (shared.radiusKm) setRadiusKm(shared.radiusKm);
    if (shared.categories?.length) {
      const valid = shared.categories.filter((c) =>
        AMENITY_CATEGORIES.some((a) => a.id === c),
      ) as PlaceCategoryId[];
      if (valid.length) setSelectedCats(valid);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyShareLink = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const url = buildExploreShareUrl(window.location.origin + window.location.pathname, {
      projectId: project.id,
      view,
      radiusKm,
      categories: selectedCats,
      lat: lat ?? undefined,
      lng: lng ?? undefined,
      zoom: mapRef.current?.getZoom(),
    });
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch {
      // Clipboard unavailable (e.g. non-secure context) — show the URL.
      window.prompt('Copy this map link:', url);
    }
  }, [project.id, view, radiusKm, selectedCats, lat, lng]);

  // Future-development layers (all empty unless verified data exists).
  const [showPrecon, setShowPrecon] = useState(true);
  const [showUnderConstruction, setShowUnderConstruction] = useState(false);
  const [showPlanned, setShowPlanned] = useState(false);
  const [showApprovedInfra, setShowApprovedInfra] = useState(false);
  const [showProposedTransit, setShowProposedTransit] = useState(false);
  const [preconProjects, setPreconProjects] = useState<FindleProjectPin[]>([]);

  // Route comparison (up to 3 destinations).
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [routeMode, setRouteMode] = useState<RouteMode>('driving');
  const [routeResults, setRouteResults] = useState<Record<string, RouteResponse | { error: string }>>({});
  const [routing, setRouting] = useState(false);

  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const LRef = useRef<typeof import('leaflet') | null>(null);
  const placesLayerRef = useRef<import('leaflet').LayerGroup | null>(null);
  const preconLayerRef = useRef<import('leaflet').LayerGroup | null>(null);
  const routeLayerRef = useRef<import('leaflet').LayerGroup | null>(null);
  const radiusCircleRef = useRef<import('leaflet').Circle | null>(null);

  const plannedItems = useMemo(() => getPlannedDevelopments(), []);
  const selectedPlace = useMemo(
    () => places.find((p) => p.id === selectedId) ?? null,
    [places, selectedId],
  );

  const visiblePlaces = useMemo(() => {
    const list = places.filter((p) => selectedCats.includes(p.category));
    return sort === 'name'
      ? [...list].sort((a, b) => a.name.localeCompare(b.name))
      : [...list].sort((a, b) => a.distanceM - b.distanceM);
  }, [places, selectedCats, sort]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of places) c[p.category] = (c[p.category] ?? 0) + 1;
    return c;
  }, [places]);

  // ---------------------------------------------------------- data fetch ---

  const fetchPlaces = useCallback(async () => {
    if (!hasCoords || lat === null || lng === null) return;
    if (selectedCats.length === 0) { setPlaces([]); return; }
    setPlacesLoading(true);
    setPlacesError(null);
    try {
      const res = await placesProvider.searchPlaces({
        latitude: lat,
        longitude: lng,
        radiusKm,
        categories: selectedCats,
      });
      setPlaces(res.places);
      setFetchedAt(res.fetchedAt);
    } catch (e) {
      setPlacesError(e instanceof Error ? e.message : 'Could not load nearby places.');
      setPlaces([]);
    } finally {
      setPlacesLoading(false);
    }
  }, [hasCoords, lat, lng, radiusKm, selectedCats]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(fetchPlaces, 350); // light client-side debounce
    return () => clearTimeout(t);
  }, [open, fetchPlaces]);

  // Other Findle projects with coordinates (read-only Supabase select).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const out: FindleProjectPin[] = [];
      const cleanId = project.id.replace(/^c21-/, '');
      for (const table of ['projects', 'c21_portal_listings']) {
        try {
          const { data, error } = await supabase
            .from(table)
            .select('id,title,city,price_text,latitude,longitude')
            .not('latitude', 'is', null)
            .not('longitude', 'is', null)
            .limit(200);
          if (error || !data) continue;
          for (const row of data as unknown as FindleProjectPin[]) {
            if (String(row.id) === cleanId || String(row.id) === project.id) continue;
            if (typeof row.latitude !== 'number' || typeof row.longitude !== 'number') continue;
            if (!out.some((o) => String(o.id) === String(row.id))) out.push(row);
          }
        } catch {
          // Coordinates may not exist on a table — layer just stays empty.
        }
      }
      if (!cancelled) setPreconProjects(out);
    })();
    return () => { cancelled = true; };
  }, [open, project.id]);

  // ------------------------------------------------------------ map init ---

  useEffect(() => {
    if (!open || !hasCoords || lat === null || lng === null || !mapElRef.current) return;
    let cancelled = false;
    let map: import('leaflet').Map | null = null;

    (async () => {
      const L = await import('leaflet');
      if (cancelled || !mapElRef.current) return;
      LRef.current = L;
      map = L.map(mapElRef.current, { scrollWheelZoom: true }).setView([lat, lng], 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      }).addTo(map);
      L.marker([lat, lng], { icon: L.divIcon({ html: projectMarkerHtml(), className: '', iconSize: [38, 38], iconAnchor: [19, 19] }) })
        .addTo(map)
        .bindPopup(`<strong>${project.title}</strong><br/>${project.city ?? ''}`);
      radiusCircleRef.current = L.circle([lat, lng], {
        radius: radiusKm * 1000, color: '#151C67', weight: 1.5, fillColor: '#151C67', fillOpacity: 0.05,
      }).addTo(map);
      placesLayerRef.current = L.layerGroup().addTo(map);
      preconLayerRef.current = L.layerGroup().addTo(map);
      routeLayerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
    })();

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      placesLayerRef.current = null;
      preconLayerRef.current = null;
      routeLayerRef.current = null;
      radiusCircleRef.current = null;
    };
    // Re-init when the explorer opens; radius/view changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Radius circle follows the radius control.
  useEffect(() => {
    radiusCircleRef.current?.setRadius(radiusKm * 1000);
  }, [radiusKm]);

  // Keep the map sized correctly when switching views.
  useEffect(() => {
    if (view === 'list') return;
    const t = setTimeout(() => mapRef.current?.invalidateSize(), 100);
    return () => clearTimeout(t);
  }, [view, open]);

  // Sync place markers with list + selection.
  useEffect(() => {
    const L = LRef.current;
    const layer = placesLayerRef.current;
    if (!L || !layer) return;
    layer.clearLayers();
    for (const p of visiblePlaces) {
      const cat = CATEGORY_BY_ID[p.category];
      const marker = L.marker([p.latitude, p.longitude], {
        icon: L.divIcon({
          html: placeMarkerHtml(cat?.icon ?? 'Pl', p.id === selectedId),
          className: '',
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
      });
      marker.on('click', () => {
        setSelectedId(p.id);
        document.getElementById(`explore-place-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      marker.bindPopup(`<strong>${p.name}</strong><br/>${cat?.label ?? ''} · ${formatDistance(p.distanceM)}`);
      marker.addTo(layer);
    }
  }, [visiblePlaces, selectedId]);

  // Sync other-Findle-project markers with the layer toggle.
  useEffect(() => {
    const L = LRef.current;
    const layer = preconLayerRef.current;
    if (!L || !layer) return;
    layer.clearLayers();
    if (!showPrecon) return;
    for (const p of preconProjects) {
      const marker = L.marker([p.latitude, p.longitude], {
        icon: L.divIcon({ html: preconMarkerHtml(), className: '', iconSize: [30, 30], iconAnchor: [15, 15] }),
      });
      marker.bindPopup(`<strong>${p.title}</strong><br/>${p.city ?? ''}${p.price_text ? ` · ${p.price_text}` : ''}`);
      marker.addTo(layer);
    }
  }, [preconProjects, showPrecon]);

  // Sync route polylines.
  useEffect(() => {
    const L = LRef.current;
    const layer = routeLayerRef.current;
    if (!L || !layer) return;
    layer.clearLayers();
    destinations.forEach((d, i) => {
      const r = routeResults[d.id];
      if (r && !('error' in r) && r.geometry) {
        const latlngs = r.geometry.coordinates.map(([lng, la]) => [la, lng] as [number, number]);
        L.polyline(latlngs, { color: ROUTE_COLORS[i % ROUTE_COLORS.length], weight: 4, opacity: 0.85 }).addTo(layer);
      }
    });
  }, [routeResults, destinations]);

  // ------------------------------------------------------------- actions ---

  const toggleCategory = (id: PlaceCategoryId) => {
    setSelectedCats((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
  };

  const focusPlace = (p: Place) => {
    setSelectedId(p.id);
    const map = mapRef.current;
    if (map) {
      map.flyTo([p.latitude, p.longitude], Math.max(map.getZoom(), 15), { duration: 0.6 });
      if (view === 'list') setView('split');
    }
  };

  const nearestByCategory = (cats: PlaceCategoryId[]): Place | null => {
    const pool = places.filter((p) => cats.includes(p.category));
    if (pool.length === 0) return null;
    return [...pool].sort((a, b) => a.distanceM - b.distanceM)[0];
  };

  const addPresetDestination = (preset: 'Work' | 'School' | 'Shopping') => {
    if (destinations.length >= 3) return;
    const target =
      preset === 'School'
        ? nearestByCategory(['schools'])
        : preset === 'Shopping'
          ? nearestByCategory(['grocery', 'malls'])
          : nearestByCategory(['transit', 'go-rail']);
    if (!target) return;
    const label = `${preset} — ${target.name}`;
    if (destinations.some((d) => d.label === label)) return;
    setDestinations((prev) => [
      ...prev,
      { id: `preset-${preset}-${target.id}`, label, latitude: target.latitude, longitude: target.longitude, preset },
    ]);
  };

  const addPlaceDestination = (p: Place) => {
    if (destinations.length >= 3) return;
    if (destinations.some((d) => d.id === `place-${p.id}`)) return;
    setDestinations((prev) => [
      ...prev,
      { id: `place-${p.id}`, label: p.name, latitude: p.latitude, longitude: p.longitude },
    ]);
  };

  const computeRoutes = useCallback(async () => {
    if (!hasCoords || lat === null || lng === null || destinations.length === 0) return;
    if (routeMode === 'transit') return; // OSRM cannot do transit — never fake it.
    setRouting(true);
    const next: Record<string, RouteResponse | { error: string }> = {};
    for (const d of destinations) {
      try {
        next[d.id] = await placesProvider.getRoute({
          from: { latitude: lat, longitude: lng },
          to: { latitude: d.latitude, longitude: d.longitude },
          mode: routeMode,
        });
      } catch (e) {
        next[d.id] = { error: e instanceof Error ? e.message : 'Route failed.' };
      }
    }
    setRouteResults(next);
    setRouting(false);
  }, [destinations, hasCoords, lat, lng, routeMode]);

  useEffect(() => {
    if (destinations.length === 0) { setRouteResults({}); return; }
    computeRoutes();
  }, [destinations, routeMode, computeRoutes]);

  // -------------------------------------------------------------- render ---

  if (!hasCoords) {
    return (
      <div className="bg-[#141B52] border border-[#466BA4] rounded-3xl p-6 sm:p-7">
        <h3 className="type-h3 text-[18px] text-[#FFFFFF] mb-2">Explore the Neighbourhood</h3>
        <p className="type-spec text-[14px] text-[#D9D9D9] leading-relaxed">
          We&apos;re confirming this project&apos;s location — the map, nearby places and routes will appear here once we&apos;ve verified it.
        </p>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-between bg-[#151C67] hover:bg-[#151C67] transition-colors rounded-3xl px-6 sm:px-8 py-6 text-left"
      >
        <span>
          <span className="type-caption text-[#42E5F7] block mb-1">Map &amp; nearby</span>
          <span className="type-h3 text-[20px] sm:text-[22px] text-white">Explore the Neighbourhood</span>
          <span className="type-spec text-[13px] text-white/70 block mt-1">
            Schools, groceries, transit, parks and routes from {project.title} — powered by OpenStreetMap.
          </span>
        </span>
        <span className="text-[#42E5F7] text-2xl shrink-0 ml-4">→</span>
      </button>
    );
  }

  const futureLayerEmpty =
    (showUnderConstruction || showPlanned || showApprovedInfra || showProposedTransit) &&
    plannedItems.length === 0;

  return (
    <div className="bg-[#0E144E] border border-[#263C6D] rounded-3xl overflow-hidden">
      {/* Header + view switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-7 pt-6 pb-4">
        <div>
          <div className="type-caption text-[#42E5F7] mb-1">Map &amp; nearby</div>
          <h3 className="type-h3 text-[20px] sm:text-[22px] text-[#FFFFFF]">Explore the Neighbourhood</h3>
          <p className="type-spec text-[13px] text-[#9A9CA8] mt-1">
            {project.title} · {project.city ?? 'Ontario'}
            {project.geo_status ? ` · Location: ${project.geo_status}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-[#263C6D] overflow-hidden" role="tablist" aria-label="Explorer view">
            {([['split', 'Map + List'], ['map', 'Full Map'], ['list', 'List View']] as [View, string][]).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`px-3 sm:px-4 py-2 text-[12px] sm:text-[13px] font-bold ${view === v ? 'bg-[#151C67] text-white' : 'bg-[#0E144E] text-[#D9D9D9] hover:bg-[#0E144E]'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={copyShareLink}
            title="Copy a link to this map — project, view, radius and categories only"
            className="px-3 py-2 text-[13px] font-bold text-[#FFFFFF] border border-[#42E5F7] rounded-full bg-[#141B52] hover:bg-[#141B52]"
          >
            {shareCopied ? '✓ Link copied' : 'Share this map'}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-3 py-2 text-[13px] font-bold text-[#9A9CA8] hover:text-[#FFFFFF]"
          >
            Close ✕
          </button>
        </div>
      </div>

      {/* Filters: categories + radius */}
      <div className="px-5 sm:px-7 pb-4">
        <div className="flex flex-wrap gap-2">
          {AMENITY_CATEGORIES.map((c) => {
            const active = selectedCats.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleCategory(c.id)}
                aria-pressed={active}
                title={c.note ?? c.label}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-bold transition-colors ${
                  active ? 'bg-[#151C67] text-white border-[#466BA4]' : 'bg-[#0E144E] text-[#D9D9D9] border-[#263C6D] hover:border-[#42E5F7]'
                }`}
              >
                <span>{c.icon}</span> {c.label}
                <span className={`text-[11px] ${active ? 'text-[#42E5F7]' : 'text-[#9A9CA8]'}`}>
                  {counts[c.id] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="type-spec text-[12px] font-bold text-[#9A9CA8]">Within</span>
          {RADII_KM.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRadiusKm(r)}
              aria-pressed={radiusKm === r}
              className={`rounded-full px-3 py-1.5 text-[12px] font-bold border ${
                radiusKm === r ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'bg-[#0E144E] text-[#D9D9D9] border-[#263C6D] hover:border-[#42E5F7]'
              }`}
            >
              {r} km
            </button>
          ))}
          <span className="type-spec text-[12px] font-bold text-[#9A9CA8] ml-1">Sort</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'distance' | 'name')}
            className="rounded-full border border-[#263C6D] bg-[#0E144E] px-3 py-1.5 text-[12px] font-bold text-[#D9D9D9]"
            aria-label="Sort places"
          >
            <option value="distance">Nearest first</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>

        {/* Future-development layers */}
        <div className="flex flex-wrap gap-x-5 gap-y-2 mt-4 border-t border-[#0E144E] pt-3">
          <span className="type-spec text-[12px] font-bold text-[#9A9CA8] w-full sm:w-auto">Map layers</span>
          <label className="flex items-center gap-1.5 text-[12px] font-bold text-[#D9D9D9] cursor-pointer">
            <input type="checkbox" checked={false} disabled className="accent-[#42E5F7]" readOnly /> Existing amenities
          </label>
          <label className="flex items-center gap-1.5 text-[12px] font-bold text-[#D9D9D9] cursor-pointer">
            <input type="checkbox" checked={showPrecon} onChange={(e) => setShowPrecon(e.target.checked)} className="accent-[#42E5F7]" />
            Active pre-con ({preconProjects.length})
          </label>
          {([
            ['under-construction', 'Under-construction', showUnderConstruction, setShowUnderConstruction],
            ['planned', 'Planned', showPlanned, setShowPlanned],
            ['approved-infra', 'Approved infrastructure', showApprovedInfra, setShowApprovedInfra],
            ['proposed-transit', 'Proposed transit', showProposedTransit, setShowProposedTransit],
          ] as const).map(([key, label, value, setter]) => (
            <label key={key} className="flex items-center gap-1.5 text-[12px] font-bold text-[#D9D9D9] cursor-pointer" title="Only verified items with a real source and date are ever shown.">
              <input type="checkbox" checked={value} onChange={(e) => setter(e.target.checked)} className="accent-[#42E5F7]" />
              {label}
            </label>
          ))}
        </div>
        {futureLayerEmpty && (
          <p className="type-spec text-[12px] text-[#9A9CA8] mt-2">
            No verified planned developments listed — future layers only show items with a real source and date, and none are on file for this project.
          </p>
        )}
      </div>

      {/* Map + list */}
      <div className={`relative ${view === 'split' ? 'md:grid md:grid-cols-[380px_1fr]' : ''}`}>
        {/* List */}
        <div
          className={`${
            view === 'map'
              ? 'absolute inset-x-0 bottom-0 z-[500] md:hidden'
              : view === 'list'
                ? 'block'
                : 'block md:block'
          } bg-[#0E144E] ${view === 'split' ? 'order-2 md:order-1 max-h-[320px] md:max-h-[560px] overflow-y-auto border-t md:border-t-0 md:border-r border-[#263C6D]' : view === 'list' ? 'max-h-[560px] overflow-y-auto' : ''}`}
        >
          {view === 'map' && (
            <button
              type="button"
              onClick={() => setSheetOpen((s) => !s)}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-[12px] font-bold text-[#FFFFFF] bg-[#141B52] border-t border-[#466BA4] md:hidden"
              aria-expanded={sheetOpen}
            >
              <span className="inline-block w-10 h-1.5 rounded-full bg-[#42E5F7]" />
              {visiblePlaces.length} places nearby — {sheetOpen ? 'hide' : 'show'}
            </button>
          )}
          <div className={`${view === 'map' && !sheetOpen ? 'hidden md:block' : 'block'} ${view === 'map' ? 'max-h-[45vh] overflow-y-auto' : ''}`}>
            {placesLoading && (
              <p className="type-spec text-[13px] text-[#9A9CA8] p-5">Loading nearby places from OpenStreetMap…</p>
            )}
            {placesError && (
              <p className="type-spec text-[13px] text-[#9A9CA8] p-5">{placesError}</p>
            )}
            {!placesLoading && !placesError && visiblePlaces.length === 0 && (
              <p className="type-spec text-[13px] text-[#9A9CA8] p-5">
                No places in the selected categories within {radiusKm} km (OpenStreetMap data). Try a larger radius or another category.
              </p>
            )}
            <ul>
              {visiblePlaces.map((p) => {
                const cat = CATEGORY_BY_ID[p.category];
                const active = p.id === selectedId;
                return (
                  <li key={p.id} id={`explore-place-${p.id}`}>
                    <button
                      type="button"
                      onClick={() => focusPlace(p)}
                      className={`w-full flex items-start gap-3 px-5 py-3.5 text-left border-b border-[#0E144E] transition-colors ${
                        active ? 'bg-[#141B52]' : 'hover:bg-[#060D36]'
                      }`}
                    >
                      <span className="text-[18px] leading-none mt-0.5">{cat?.icon ?? 'Pl'}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block type-spec text-[14px] font-bold text-[#FFFFFF] truncate">{p.name}</span>
                        <span className="block type-spec text-[12px] text-[#9A9CA8]">
                          {cat?.label ?? ''} · {formatDistance(p.distanceM)}
                          {p.address ? ` · ${p.address}` : ''}
                        </span>
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => { e.stopPropagation(); addPlaceDestination(p); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); addPlaceDestination(p); } }}
                        className="shrink-0 text-[11px] font-bold text-[#FFFFFF] border border-[#42E5F7] rounded-full px-2.5 py-1 hover:bg-[#141B52]"
                        title="Add as a route destination (up to 3)"
                      >
                        Route →
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Other Findle projects nearby */}
            {showPrecon && preconProjects.length > 0 && (
              <div className="px-5 py-4 border-t border-[#263C6D]">
                <p className="type-spec text-[12px] font-bold text-[#FFFFFF] mb-2">Other Findle projects nearby</p>
                <ul className="space-y-2">
                  {preconProjects.slice(0, 8).map((p) => (
                    <li key={p.id} className="flex items-center gap-2 type-spec text-[13px] text-[#D9D9D9]">
                      <span aria-hidden="true">Pr</span>
                      <span className="font-bold truncate">{p.title}</span>
                      <span className="text-[#9A9CA8] shrink-0">{p.city ?? ''}{p.price_text ? ` · ${p.price_text}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Map */}
        <div className={`${view === 'list' ? 'hidden' : 'block'} ${view === 'split' ? 'order-1 md:order-2' : ''} relative`}>
          <div ref={mapElRef} className="w-full h-[420px] md:h-[560px] z-0" aria-label="Neighbourhood map" />
          {view === 'map' && (
            <div className="absolute top-3 left-3 z-[500] bg-[#0E144E]/95 backdrop-blur rounded-full border border-[#263C6D] px-4 py-2 type-spec text-[12px] font-bold text-[#FFFFFF] shadow">
              ★ {project.title} · {radiusKm} km radius
            </div>
          )}
          <p className="absolute bottom-1 right-2 z-[500] text-[10px] text-[#9A9CA8] bg-[#0E144E]/80 px-1.5 py-0.5 rounded">
            © OpenStreetMap contributors
          </p>
        </div>
      </div>

      {/* Selected place panel */}
      {selectedPlace && (
        <div className="border-t border-[#263C6D] px-5 sm:px-7 py-4 bg-[#141B52]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="type-spec text-[14px] font-bold text-[#FFFFFF]">
                {CATEGORY_BY_ID[selectedPlace.category]?.icon} {selectedPlace.name}
              </p>
              <p className="type-spec text-[12px] text-[#9A9CA8] mt-0.5">
                {CATEGORY_BY_ID[selectedPlace.category]?.label} · {formatDistance(selectedPlace.distanceM)} from {project.title}
                {selectedPlace.address ? ` · ${selectedPlace.address}` : ''}
              </p>
              <p className="type-spec text-[12px] text-[#9A9CA8]">Source: OpenStreetMap/Overpass. Ratings are not available from OpenStreetMap.</p>
              <p className="type-spec text-[12px] text-[#9A9CA8] mt-0.5">
                {selectedPlace.openingHours
                  ? `Hours listed on OpenStreetMap: ${selectedPlace.openingHours} — crowd-edited, not verified by the builder.`
                  : 'Hours not listed on OpenStreetMap — this place is not verified as operating today. Announced or under-construction amenities need a builder record.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="text-[12px] font-bold text-[#9A9CA8] hover:text-[#FFFFFF]"
            >
              Dismiss ✕
            </button>
          </div>
        </div>
      )}

      {/* Route comparison */}
      <div className="border-t border-[#263C6D] px-5 sm:px-7 py-5">
        <h4 className="type-h3 text-[16px] text-[#FFFFFF] mb-1">Compare routes</h4>
        <p className="type-spec text-[12px] text-[#9A9CA8] mb-3">
          Add up to 3 destinations ({destinations.length}/3). Routes come from OSRM — driving, walking and cycling only.
          Transit routing is not supported by OSRM, so no transit times are shown.
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          {(['Work', 'School', 'Shopping'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => addPresetDestination(preset)}
              disabled={destinations.length >= 3}
              title={
                preset === 'Work'
                  ? 'Nearest transit / GO station'
                  : preset === 'School'
                    ? 'Nearest school'
                    : 'Nearest grocery or mall'
              }
              className="rounded-full border border-[#42E5F7] bg-[#141B52] px-3.5 py-1.5 text-[12px] font-bold text-[#FFFFFF] hover:bg-[#141B52] disabled:opacity-40"
            >
              + {preset}
            </button>
          ))}
          <span className="type-spec text-[12px] text-[#9A9CA8] self-center">
            …or tap “Route →” on any place in the list.
          </span>
          <span className="ml-auto flex rounded-full border border-[#263C6D] overflow-hidden self-center" role="group" aria-label="Route mode">
            {(['driving', 'walking', 'cycling', 'transit'] as RouteMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setRouteMode(m)}
                aria-pressed={routeMode === m}
                className={`px-3 py-1.5 text-[12px] font-bold capitalize ${routeMode === m ? 'bg-[#151C67] text-white' : 'bg-[#0E144E] text-[#D9D9D9]'}`}
              >
                {m}
              </button>
            ))}
          </span>
        </div>
        {routeMode === 'transit' && (
          <p className="type-spec text-[13px] text-[#D9D9D9] bg-[#141B52] border border-[#466BA4] rounded-2xl px-4 py-3 mb-3">
            Transit routing is not supported by OSRM. Pick driving, walking or cycling for a route, or check times with the local transit agency.
          </p>
        )}
        {destinations.length > 0 && routeMode !== 'transit' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="type-spec text-[12px] text-[#9A9CA8] border-b border-[#263C6D]">
                  <th className="py-2 pr-3 font-bold">Destination</th>
                  <th className="py-2 pr-3 font-bold">Distance</th>
                  <th className="py-2 pr-3 font-bold">Time ({routeMode})</th>
                  <th className="py-2 font-bold" />
                </tr>
              </thead>
              <tbody>
                {destinations.map((d, i) => {
                  const r = routeResults[d.id];
                  return (
                    <tr key={d.id} className="type-spec text-[13px] text-[#FFFFFF] border-b border-[#0E144E]">
                      <td className="py-2.5 pr-3">
                        <span
                          className="inline-block w-3 h-3 rounded-full mr-2 align-middle"
                          style={{ background: ROUTE_COLORS[i % ROUTE_COLORS.length] }}
                        />
                        {d.label}
                      </td>
                      <td className="py-2.5 pr-3">{r && !('error' in r) ? formatDistance(r.distanceM) : routing ? '…' : '—'}</td>
                      <td className="py-2.5 pr-3">
                        {r
                          ? 'error' in r
                            ? <span className="text-[#9A9CA8]">{r.error}</span>
                            : formatDuration(r.durationS)
                          : routing
                            ? '…'
                            : '—'}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDestinations((prev) => prev.filter((x) => x.id !== d.id))}
                          className="text-[12px] font-bold text-[#9A9CA8] hover:text-[#FFFFFF]"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="type-spec text-[11px] text-[#9A9CA8] mt-2">Routes: OSRM. Times are estimates from the routing engine, not guarantees.</p>
          </div>
        )}
      </div>

      {/* AI Neighbourhood Assistant + advanced features (Explore AI agent) */}
      <AiNeighbourhoodPanel projectId={project.id} lat={lat} lng={lng} />
      <ComparePanel
        currentProject={{ id: project.id, title: project.title, latitude: lat, longitude: lng }}
      />
      <DrawSearch getMap={() => mapRef.current} />
      <SavePlaces
        defaultLabel={project.title}
        lat={lat}
        lng={lng}
        placeId={`findle-project:${project.id}`}
      />

      {/* Footer / provenance */}
      <div className="border-t border-[#263C6D] px-5 sm:px-7 py-3 flex flex-wrap gap-x-4 gap-y-1">
        <span className="type-spec text-[11px] text-[#9A9CA8]">Map data © OpenStreetMap contributors · Places: OpenStreetMap/Overpass · Routes: OSRM</span>
        {fetchedAt && (
          <span className="type-spec text-[11px] text-[#9A9CA8]">
            Places refreshed {new Date(fetchedAt).toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
      </div>
    </div>
  );
}
