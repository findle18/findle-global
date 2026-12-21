// Futuristic White — Projects map view (OpenFreeMap / MapLibre).
// Replaces the Google Maps implementation (Nov 29): no API key, no
// referrer allowlist, so the map loads identically on findle.global
// and on preview deploys. Style is OpenFreeMap Positron (light,
// fits Futuristic White), consumed via its style URL — no dated tile
// path is hardcoded. Attribution is automatic via the style's
// TileJSON and must stay enabled (no attributionControl: false).
//
// Pins are drawn as a clustered GeoJSON source (official MapLibre
// clustering pattern): navy cluster circles with a white count,
// 14px dots with a white border for single pins, TBA pins at
// 0.75 opacity, a cyan halo ring on the selected pin. Pin click
// sets `selected` and shows the existing in-DOM glass card
// (.np-map-card) — MapLibre's default Popup is never used.
//
// Map-features round (Nov 29): price tags on zoomed-in pins,
// pin colours by status (cyan selling / gold coming-soon, dashed
// white stroke on approximate pins), hover halo + hover preview
// tooltip, GeolocateControl + a custom fullscreen toggle (own
// IControl, NOT MapLibre's FullscreenControl — see the fullscreen
// diagnosis note at the control), user-location marker,
// "Search this area" on user pans/zooms, mapFocus (pan + select
// from the list), Directions link for verified pins (approximate
// pins show a "Location TBA" note instead), a pin-colour legend,
// and a map note with the city-centre / intersection counts.
//
// SSR: this component is loaded via next/dynamic ssr:false from the
// client shell (FuturisticNewProjects), and the Map is created inside
// useEffect with map.remove() on cleanup.
// Nov 29 fix round 6 (cleanup): the map was proven rendering in a
// live-browser check on the round-5 preview, so all temporary
// diagnostics are stripped — the DOM debug readout, data-*
// attributes, console.log lines, the window handle, and the 5s
// post-mount check (which clobbered the watchdog label back to
// "pending" after it had passed, by calling updateDebug without a
// watchdog value). The watchdog remains as a silent fail-safe:
// painted check (canvas dims + tiles loaded + rendered features)
// with a fail at ~8s, plus the 20s pre-load timer.
'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Map,
  NavigationControl,
  GeolocateControl,
  setWorkerUrl,
} from 'maplibre-gl';
import type { GeoJSONSource, IControl, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { NpPin } from './types';
import NpMapLoading from './NpMapLoading';

// MapLibre v6 is ESM-only: the worker must be pointed at the bundled
// worker module explicitly.
setWorkerUrl('/maplibre-gl-worker.mjs');

const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';

const GTA_CENTRE: [number, number] = [-79.45, 43.7];

const SOURCE_ID = 'np-pins';
const USER_SOURCE_ID = 'np-user';

const CYAN = '#42e5f7';
const GOLD = '#C79A3B';

function pinsToGeoJSON(pins: NpPin[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: pins.map((pin) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [pin.lng, pin.lat] },
      properties: {
        slug: pin.slug,
        isTba: pin.isTba,
        priceTag: pin.priceTag,
        status: pin.status,
        isApproximate: pin.isApproximate,
      },
    })),
  };
}

function emptyGeoJSON(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function userLocGeoJSON(loc: [number, number]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [loc[0], loc[1]] },
        properties: {},
      },
    ],
  };
}

/**
 * Dashed white ring for approximate pins, drawn on a canvas.
 * Circle layers have no stroke-dasharray in the MapLibre style spec
 * (only line layers support dasharray), so the dashed ring is a
 * symbol icon layered over the dot instead. 28px image, ring radius
 * ~12px — just outside the 7px dot + 2px stroke, so the dashes read
 * against the basemap rather than blending into the solid stroke.
 * Null when no 2d context is available; the ring layer is skipped.
 */
function makeDashRingImage(size: number): { width: number; height: number; data: Uint8Array } | null {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  ctx.stroke();
  const img = ctx.getImageData(0, 0, size, size);
  return { width: size, height: size, data: new Uint8Array(img.data) };
}

interface BoundsBox {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

function currentBounds(map: MapLibreMap): BoundsBox | null {
  const b = map.getBounds();
  if (!b) return null;
  return { minLng: b.getWest(), minLat: b.getSouth(), maxLng: b.getEast(), maxLat: b.getNorth() };
}

/** True when any bound differs from the reference by >2% of that dimension's span. */
function boundsDiffer(a: BoundsBox, b: BoundsBox): boolean {
  const latSpan = Math.max(Math.abs(b.maxLat - b.minLat), 1e-6);
  const lngSpan = Math.max(Math.abs(b.maxLng - b.minLng), 1e-6);
  return (
    Math.abs(a.minLat - b.minLat) / latSpan > 0.02 ||
    Math.abs(a.maxLat - b.maxLat) / latSpan > 0.02 ||
    Math.abs(a.minLng - b.minLng) / lngSpan > 0.02 ||
    Math.abs(a.maxLng - b.maxLng) / lngSpan > 0.02
  );
}

/**
 * appliedBounds arrives as a raw "minLat,minLng,maxLat,maxLng" string
 * (same key order as the onSearchThisArea payload). Null when absent
 * or unparseable — the button then falls back to the fitted-bounds
 * comparison only.
 */
function parseAppliedBounds(raw: string | null | undefined): BoundsBox | null {
  if (!raw) return null;
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [minLat, minLng, maxLat, maxLng] = parts;
  return { minLat, minLng, maxLat, maxLng };
}

type ApproxKind = 'city' | 'intersection' | null;

/**
 * approxKind is added to NpPin by a sibling worker (types.ts +
 * page.tsx); read it defensively so this file compiles with or
 * without the field. 'city' = city-centre pin, 'intersection' =
 * geo_status='approximate' pinned at its own coords, null = not
 * approximate. Fallback for a pin carrying no kind: every legacy
 * approximate pin is a city-centre pin (no address published).
 */
function approxKindOf(pin: NpPin): ApproxKind {
  const kind = (pin as NpPin & { approxKind?: 'city' | 'intersection' | null }).approxKind;
  if (kind === 'city' || kind === 'intersection') return kind;
  return pin.isApproximate ? 'city' : null;
}

export default function NpMap({
  pins,
  onMapUnavailable,
  userLoc,
  highlightSlug,
  mapFocus,
  appliedBounds,
  onSearchThisArea,
}: {
  pins: NpPin[];
  /**
   * Called once per mount when the map/style cannot initialise.
   * The parent switches back to list view and shows its load note.
   */
  onMapUnavailable?: (kind: 'load') => void;
  /** User's position as [lng, lat]; null clears the marker. */
  userLoc?: [number, number] | null;
  /** Slug of the list-hovered pin: draws the teal hover halo. */
  highlightSlug?: string | null;
  /** List click: pan to the pin and select it. `at` re-triggers repeats. */
  mapFocus?: { slug: string; at: number } | null;
  /** Raw bounds param currently applied by the parent. */
  appliedBounds?: string | null;
  /** User tapped "Search this area" with the map's current bounds. */
  onSearchThisArea?: (bounds: { minLat: number; minLng: number; maxLat: number; maxLng: number }) => void;
}) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<MapLibreMap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // True once the paint watchdog confirms a real paint (canvas +
  // tiles loaded + rendered features). Until then the map box shows
  // the "Loading map…" overlay instead of an empty grey rectangle —
  // map-paint fix, Nov 29.
  const [mapReady, setMapReady] = useState(false);
  const paintedRef = useRef(false);
  const [selected, setSelected] = useState<NpPin | null>(null);
  const [hovered, setHovered] = useState<{
    pin: NpPin;
    x: number;
    y: number;
    flip: boolean;
  } | null>(null);
  const [showSearchArea, setShowSearchArea] = useState(false);
  // Latest props/state for the map event handlers, which are bound
  // once at map creation and must never read a stale closure.
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const onMapUnavailableRef = useRef(onMapUnavailable);
  onMapUnavailableRef.current = onMapUnavailable;
  const userLocRef = useRef(userLoc);
  userLocRef.current = userLoc;
  const appliedBoundsRef = useRef(appliedBounds);
  appliedBoundsRef.current = appliedBounds;
  const onSearchThisAreaRef = useRef(onSearchThisArea);
  onSearchThisAreaRef.current = onSearchThisArea;
  // Bounds the map was last fitted to programmatically (fitToPins,
  // focus, locate). User moves are compared against this baseline.
  const fittedBounds = useRef<BoundsBox | null>(null);
  // The parent is notified at most once per mount.
  const notifiedRef = useRef(false);
  // Fullscreen state (custom toggle — see the control in the load
  // handler). isFullscreenRef mirrors the state for the click handler
  // and the native-failure safety timer.
  const [isFullscreen, setIsFullscreen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const pseudoFullscreenRef = useRef(false);
  const fullscreenBtnRef = useRef<HTMLButtonElement | null>(null);
  const isFullscreenRef = useRef(false);
  isFullscreenRef.current = isFullscreen;
  // A mapFocus that arrived before the map finished loading.
  const pendingFocusRef = useRef<{ slug: string; at: number } | null>(null);
  const mapFocusRef = useRef(mapFocus);
  mapFocusRef.current = mapFocus;
  // True once the style has loaded and the layers exist.
  const mapLoadedRef = useRef(false);
  function notifyUnavailable() {
    if (notifiedRef.current) return;
    notifiedRef.current = true;
    onMapUnavailableRef.current?.('load');
  }

  // Focus a pin: ease to zoom 15, above clusterMaxZoom (14), so the
  // pin is unclustered and the selected halo + card actually show.
  // Returns false when the slug is not among the current pins.
  function applyMapFocus(map: MapLibreMap, focus: { slug: string; at: number }): boolean {
    const pin = pinsRef.current.find((p) => p.slug === focus.slug);
    if (!pin) return false;
    map.easeTo({ center: [pin.lng, pin.lat], zoom: 15 });
    setSelected(pin);
    return true;
  }

  // CSS pseudo-fullscreen fallback: the wrap (map + pin card) fills
  // the viewport via .np-map-pseudo-fullscreen. Used when native
  // fullscreen is unavailable or rejects.
  function enterPseudoFullscreen() {
    const wrap = wrapRef.current ?? mapRef.current?.parentElement ?? null;
    if (!wrap || pseudoFullscreenRef.current) return;
    pseudoFullscreenRef.current = true;
    wrap.classList.add('np-map-pseudo-fullscreen');
    setIsFullscreen(true);
    const map = mapInstance.current;
    requestAnimationFrame(() => {
      if (map) map.resize();
    });
  }

  function exitPseudoFullscreen() {
    const wrap = wrapRef.current ?? mapRef.current?.parentElement ?? null;
    if (!wrap || !pseudoFullscreenRef.current) return;
    pseudoFullscreenRef.current = false;
    wrap.classList.remove('np-map-pseudo-fullscreen');
    setIsFullscreen(false);
    const map = mapInstance.current;
    requestAnimationFrame(() => {
      if (map) map.resize();
    });
  }

  // The custom fullscreen button's click handler (kept in a ref so
  // the MapLibre control created once at load always calls the
  // latest closure). Tries native requestFullscreen() first; on
  // rejection — or when native fullscreen never engages — falls back
  // to the CSS pseudo-fullscreen above. The label is driven by
  // actual state (fullscreenchange + fallback state), never assumed.
  const toggleFullscreenRef = useRef<() => void>(() => {});
  toggleFullscreenRef.current = () => {
    const wrap = wrapRef.current ?? mapRef.current?.parentElement ?? null;
    if (!wrap) return;
    if (isFullscreenRef.current) {
      if (pseudoFullscreenRef.current) {
        exitPseudoFullscreen();
        return;
      }
      if (document.fullscreenElement) {
        const p = document.exitFullscreen();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } else {
        setIsFullscreen(false);
      }
      return;
    }
    const req = (wrap as HTMLElement & { requestFullscreen?: () => Promise<void> | void })
      .requestFullscreen;
    if (typeof req === 'function') {
      let result: Promise<void> | void;
      try {
        result = req.call(wrap);
      } catch {
        result = undefined;
      }
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => enterPseudoFullscreen());
      }
      // Safety net for silent failures (no promise returned, or a
      // rejection the browser swallows): if native fullscreen never
      // engaged within 600ms, fall back to pseudo-fullscreen.
      window.setTimeout(() => {
        if (
          document.fullscreenElement !== wrap &&
          !pseudoFullscreenRef.current &&
          !isFullscreenRef.current
        ) {
          enterPseudoFullscreen();
        }
      }, 600);
    } else {
      enterPseudoFullscreen();
    }
  };

  // Keep the selected halo on the right pin without rebuilding the map.
  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !map.getLayer('np-selected')) return;
    map.setFilter('np-selected', [
      'all',
      ['!', ['has', 'point_count']],
      ['==', ['get', 'slug'], selected ? selected.slug : '\0'],
    ]);
  }, [selected]);

  // Hover halo from the list: teal ring on the hovered pin. Independent
  // of the selected halo — both can show at once.
  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !map.getLayer('np-highlight')) return;
    map.setFilter('np-highlight', [
      'all',
      ['!', ['has', 'point_count']],
      ['==', ['get', 'slug'], highlightSlug ? highlightSlug : '\0'],
    ]);
  }, [highlightSlug]);

  // Pins follow the current filters: update the source data and refit
  // without rebuilding the map. Runs after the map exists.
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;
    source.setData(pinsToGeoJSON(pins));
    if (pins.length === 0) return;
    fitToPins(map, pins);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins]);

  // User location marker: point + zoom when set, cleared when null.
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    const source = map.getSource(USER_SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;
    if (userLoc) {
      source.setData(userLocGeoJSON(userLoc));
      map.easeTo({ center: userLoc, zoom: 12 });
    } else {
      source.setData(emptyGeoJSON());
    }
  }, [userLoc]);

  // List click: pan to the pin and open its card. Ignored when null
  // or the slug is not among the current pins. When the map is not
  // built yet, or its style has not loaded (first list → map switch
  // runs this effect before the mount effect creates the map), the
  // focus is parked in pendingFocusRef and the load handler applies
  // it once the map is ready — it is never silently dropped.
  useEffect(() => {
    if (!mapFocus) return;
    const map = mapInstance.current;
    if (!map || !mapLoadedRef.current) {
      pendingFocusRef.current = mapFocus;
      return;
    }
    pendingFocusRef.current = null;
    applyMapFocus(map, mapFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapFocus]);

  // Keep the custom fullscreen button's label/icon in step with the
  // actual fullscreen state (native or pseudo).
  useEffect(() => {
    const btn = fullscreenBtnRef.current;
    if (!btn) return;
    const label = isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.classList.toggle('maplibregl-ctrl-shrink', isFullscreen);
    btn.classList.toggle('maplibregl-ctrl-fullscreen', !isFullscreen);
  }, [isFullscreen]);

  // New bounds applied by the parent: the button's job is done.
  useEffect(() => {
    setShowSearchArea(false);
  }, [appliedBounds]);

  function fitToPins(map: MapLibreMap, currentPins: NpPin[]) {
    if (currentPins.length === 0) return;
    if (currentPins.length === 1) {
      map.easeTo({ center: [currentPins[0].lng, currentPins[0].lat], zoom: 12 });
      return;
    }
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const pin of currentPins) {
      minLng = Math.min(minLng, pin.lng);
      maxLng = Math.max(maxLng, pin.lng);
      minLat = Math.min(minLat, pin.lat);
      maxLat = Math.max(maxLat, pin.lat);
    }
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 48 },
    );
  }

  function handleSearchArea() {
    const map = mapInstance.current;
    if (!map) return;
    const bounds = currentBounds(map);
    if (!bounds) return;
    onSearchThisAreaRef.current?.(bounds);
    setShowSearchArea(false);
  }

  useEffect(() => {
    const el = mapRef.current;
    if (!el || mapInstance.current) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let loadTimer: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setInterval> | undefined;
    let resizeObserver: ResizeObserver | undefined;

    // Native fullscreen state (Esc key, browser chrome exit, or the
    // toggle): the label follows this event, and the map is resized
    // once the new layout settles. Pseudo-fullscreen exits go
    // through exitPseudoFullscreen() instead, so this ignores the
    // event while the fallback is active.
    const wrapEl = el.parentElement;
    const onFullscreenChange = () => {
      const active = document.fullscreenElement === wrapEl;
      if (active) {
        setIsFullscreen(true);
      } else if (!pseudoFullscreenRef.current) {
        setIsFullscreen(false);
      }
      const m = mapInstance.current;
      if (m) requestAnimationFrame(() => m.resize());
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);

    const fail = (message: string) => {
      if (cancelled) return;
      notifyUnavailable();
      setLoadError(message);
    };

    try {
      map = new Map({
        container: el,
        style: OPENFREEMAP_STYLE,
        center: GTA_CENTRE,
        zoom: 9,
        // Attribution must stay visible (never compacted to a hidden pill).
        attributionControl: { compact: false },
      });
    } catch (err: unknown) {
      fail(err instanceof Error ? err.message : 'Map could not load.');
      return;
    }
    mapInstance.current = map;

    // Resize hardening: once on the next frame (the container may still
    // be settling after the lazy chunk load — the transient ~40px strip
    // seen on first toggle) and on every container size change.
    requestAnimationFrame(() => {
      if (!cancelled && map) map.resize();
    });
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (!cancelled && map) map.resize();
      });
      resizeObserver.observe(el);
    }

    // Log EVERY error event with its payload, regardless of load phase.
    // A tile/source error after load still fails the map if no tile
    // has ever rendered — otherwise a broken style sits as a blank
    // grey box forever with no signal at all.
    let styleLoaded = false;
    let everRendered = false;
    map.on('error', (e) => {
      const msg = e.error instanceof Error ? e.error.message : String(e.error ?? 'unknown error');
      if (!styleLoaded) {
        fail('Map style could not load.');
        return;
      }
      // Post-load error: fail only if nothing has ever rendered, so a
      // transient tile error on a working map does not kill it.
      if (!everRendered) fail(`Map error: ${msg}`);
    });
    loadTimer = setTimeout(() => {
      if (!styleLoaded) fail('Map timed out while loading.');
    }, 20000);

    map.on('load', () => {
      if (cancelled || !map) return;
      try {
      styleLoaded = true;
      mapLoadedRef.current = true;
      if (loadTimer) clearTimeout(loadTimer);
      map.resize();
      map.addControl(new NavigationControl(), 'top-right');
      // Locate-me: browser geolocation with the blue dot. Denial or
      // failure fails silently — no error box, no fallback trigger.
      const geoControl = new GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: false,
        showUserLocation: true,
      });
      geoControl.on('error', () => {
        // Swallowed deliberately: a denied/unavailable position
        // leaves the map exactly as it was.
      });
      map.addControl(geoControl, 'top-right');
      // Fullscreen: a custom IControl in the same top-right stack as
      // Navigation/Geolocate, reusing MapLibre's own fullscreen /
      // shrink icon classes so it looks identical to the old control.
      //
      // Diagnosis (Nov 29 fix round): MapLibre 6.20.0's
      // FullscreenControl calls container.requestFullscreen() and
      // DISCARDS the returned promise — when the call rejects (the
      // page is framed without allowfullscreen, as in the
      // cloud-browser check) no fullscreenchange ever fires,
      // _fullscreen stays false and the button keeps reading "Enter
      // fullscreen": a silent no-op. This toggle instead awaits the
      // promise (via .catch) and falls back to a CSS
      // pseudo-fullscreen class on .np-map-wrap
      // (.np-map-pseudo-fullscreen) when native fullscreen is
      // unavailable, rejects, or never engages — with map.resize()
      // in both paths and the label driven by actual state. The pin
      // card lives inside the wrap, so it comes along in both paths.
      const fsControl: IControl = {
        onAdd() {
          const group = document.createElement('div');
          group.className = 'maplibregl-ctrl maplibregl-ctrl-group';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'maplibregl-ctrl-fullscreen';
          btn.title = 'Enter fullscreen';
          btn.setAttribute('aria-label', 'Enter fullscreen');
          const icon = document.createElement('span');
          icon.className = 'maplibregl-ctrl-icon';
          icon.setAttribute('aria-hidden', 'true');
          btn.appendChild(icon);
          btn.addEventListener('click', () => toggleFullscreenRef.current());
          group.appendChild(btn);
          fullscreenBtnRef.current = btn;
          return group;
        },
        onRemove() {
          fullscreenBtnRef.current = null;
        },
      };
      map.addControl(fsControl, 'top-right');
      // Post-load watchdog: areTilesLoaded() is vacuously true when
      // no tile was ever requested (e.g. a 0px-tall canvas), so the
      // success test must require an actual paint: a non-zero canvas,
      // tiles loaded, AND at least one rendered feature. Otherwise a
      // blank map passes silently. If no real paint ~8s after load,
      // fall back to list view instead of staying blank. The 20s
      // pre-load timer above is unchanged.
      const loadAt = Date.now();
      watchdog = setInterval(() => {
        if (cancelled || !map) return;
        const canvas = map.getCanvas();
        let rendered = 0;
        try {
          rendered = map.queryRenderedFeatures().length;
        } catch {
          rendered = 0;
        }
        if (rendered > 0) everRendered = true;
        const painted =
          canvas.width > 0 &&
          canvas.height > 0 &&
          map.areTilesLoaded() &&
          rendered > 0;
        if (painted) {
          // First real paint: clear the loading overlay (once).
          if (!paintedRef.current) {
            paintedRef.current = true;
            setMapReady(true);
          }
          if (watchdog) clearInterval(watchdog);
          return;
        }
        if (Date.now() - loadAt >= 8000) {
          if (watchdog) clearInterval(watchdog);
          fail('Map tiles did not finish loading.');
        }
      }, 1000);
      const currentPins = pinsRef.current;
      map.addSource(SOURCE_ID, {
        type: 'geojson',
        data: pinsToGeoJSON(currentPins),
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50,
      });
      // User location: empty until the userLoc prop sets a point.
      map.addSource(USER_SOURCE_ID, {
        type: 'geojson',
        data: emptyGeoJSON(),
      });
      map.addLayer({
        id: 'np-user-dot',
        type: 'circle',
        source: USER_SOURCE_ID,
        paint: {
          'circle-color': '#2B60C4',
          'circle-radius': 8,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
      // Cluster circles: navy fill, white 2px stroke.
      map.addLayer({
        id: 'np-clusters',
        type: 'circle',
        source: SOURCE_ID,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#0B1533',
          'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 50, 26],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
      // Cluster count: white text on the navy circle.
      map.addLayer({
        id: 'np-cluster-count',
        type: 'symbol',
        source: SOURCE_ID,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
        },
        paint: { 'text-color': '#ffffff' },
      });
      // Single pins: 14px dot, white 2px border, TBA pins at 0.75
      // opacity. Fill by status — cyan selling, gold coming-soon.
      // Approximate pins keep the status fill; the dashed white ring
      // is the separate np-approx-ring symbol layer below (circle
      // layers have no stroke-dasharray in the style spec).
      map.addLayer({
        id: 'np-unclustered',
        type: 'circle',
        source: SOURCE_ID,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'case',
            ['==', ['get', 'status'], 'coming-soon'],
            GOLD,
            CYAN,
          ],
          'circle-radius': 7,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-opacity': ['case', ['get', 'isTba'], 0.75, 1],
        },
      });
      // Price tags: shown on unclustered pins once zoomed in (the
      // overview stays dots). Default collision detection applies, so
      // overlapping tags hide rather than stack.
      map.addLayer({
        id: 'np-price-tags',
        type: 'symbol',
        source: SOURCE_ID,
        filter: ['!', ['has', 'point_count']],
        minzoom: 10,
        layout: {
          'text-field': ['get', 'priceTag'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-anchor': 'top',
          'text-offset': [0, 1.4],
        },
        paint: {
          'text-color': '#0B1533',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });
      // Dashed ring over approximate pins: same status fill as the
      // dot beneath, white dashed outline so they read as approximate.
      const ringImage = makeDashRingImage(28);
      if (ringImage) {
        map.addImage('np-approx-ring', ringImage);
        map.addLayer({
          id: 'np-approx-ring',
          type: 'symbol',
          source: SOURCE_ID,
          filter: ['all', ['!', ['has', 'point_count']], ['get', 'isApproximate']],
          layout: {
            'icon-image': 'np-approx-ring',
            'icon-size': 1,
            'icon-allow-overlap': true,
          },
        });
      }
      // Selected halo: cyan ring around the selected pin.
      map.addLayer({
        id: 'np-selected',
        type: 'circle',
        source: SOURCE_ID,
        filter: [
          'all',
          ['!', ['has', 'point_count']],
          ['==', ['get', 'slug'], selectedRef.current ? selectedRef.current.slug : '\0'],
        ],
        paint: {
          'circle-color': 'rgba(66, 229, 247, 0.25)',
          'circle-radius': 12,
          'circle-stroke-color': '#42e5f7',
          'circle-stroke-width': 2,
        },
      });
      // Hover halo: teal ring around the list-hovered pin. Drawn
      // above the selected halo; both can show at once.
      map.addLayer({
        id: 'np-highlight',
        type: 'circle',
        source: SOURCE_ID,
        filter: [
          'all',
          ['!', ['has', 'point_count']],
          ['==', ['get', 'slug'], highlightSlug ? highlightSlug : '\0'],
        ],
        paint: {
          'circle-color': 'rgba(10, 142, 163, 0.15)',
          'circle-radius': 13,
          'circle-stroke-color': '#0A8EA3',
          'circle-stroke-width': 2.5,
        },
      });

      // Cluster click: zoom into the cluster.
      map.on('click', 'np-clusters', (e: MapLayerMouseEvent) => {
        if (!map) return;
        const features = map.queryRenderedFeatures(e.point, { layers: ['np-clusters'] });
        const feature = features[0];
        if (!feature || feature.geometry.type !== 'Point') return;
        const clusterId = feature.properties?.cluster_id as number | undefined;
        if (clusterId === undefined) return;
        const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
        if (!source) return;
        const coords = feature.geometry.coordinates as [number, number];
        source
          .getClusterExpansionZoom(clusterId)
          .then((zoom) => {
            if (map) map.easeTo({ center: coords, zoom });
          })
          .catch(() => {
            // Expansion zoom unavailable; leave the view as-is.
          });
      });

      // Pin click: open the in-DOM preview card for that project.
      map.on('click', 'np-unclustered', (e: MapLayerMouseEvent) => {
        const feature = e.features?.[0];
        const slug = feature?.properties?.slug as string | undefined;
        if (!slug) return;
        const pin = pinsRef.current.find((p) => p.slug === slug);
        if (pin) setSelected(pin);
      });

      // Any map click clears the hover tooltip (pin clicks open the
      // card instead; layer handlers run before this map-level one).
      map.on('click', () => setHovered(null));

      // Hover preview: compact tooltip following the cursor over a pin.
      // Touch devices never fire mousemove — tap is click, unchanged.
      map.on('mousemove', 'np-unclustered', (e: MapLayerMouseEvent) => {
        const feature = e.features?.[0];
        const slug = feature?.properties?.slug as string | undefined;
        if (!slug) return;
        const pin = pinsRef.current.find((p) => p.slug === slug);
        if (!pin) return;
        const wrapWidth = el.clientWidth || 1;
        setHovered({
          pin,
          x: e.point.x,
          y: e.point.y,
          flip: e.point.x > wrapWidth * 0.7,
        });
      });

      // Pointer cursor over clickable features.
      const setPointer = (on: boolean) => {
        if (map) map.getCanvas().style.cursor = on ? 'pointer' : '';
      };
      map.on('mouseenter', 'np-clusters', () => setPointer(true));
      map.on('mouseleave', 'np-clusters', () => setPointer(false));
      map.on('mouseenter', 'np-unclustered', () => setPointer(true));
      map.on('mouseleave', 'np-unclustered', () => {
        setPointer(false);
        setHovered(null);
      });

      // "Search this area": after a user-initiated move, show the
      // button when the bounds moved >2% off the last programmatic
      // fit (or off the bounds the parent already applied).
      // Programmatic moves have no originalEvent — they refresh the
      // fitted baseline instead, so refits never trigger the button.
      map.on('moveend', (e) => {
        if (!map) return;
        const cur = currentBounds(map);
        if (!cur) return;
        if (!e.originalEvent) {
          fittedBounds.current = cur;
          return;
        }
        const fitted = fittedBounds.current;
        if (!fitted) {
          fittedBounds.current = cur;
          return;
        }
        const applied = parseAppliedBounds(appliedBoundsRef.current);
        if (applied && !boundsDiffer(cur, applied)) {
          setShowSearchArea(false);
          return;
        }
        setShowSearchArea(boundsDiffer(cur, fitted));
      });

      fitToPins(map, currentPins);
      // If the parent already has a user location, apply it once the
      // map exists (the userLoc effect above runs before load).
      const initialUserLoc = userLocRef.current;
      if (initialUserLoc) {
        const userSource = map.getSource(USER_SOURCE_ID) as GeoJSONSource | undefined;
        if (userSource) {
          userSource.setData(userLocGeoJSON(initialUserLoc));
          map.easeTo({ center: initialUserLoc, zoom: 12 });
        }
      }
      // A list "Show on map" click that arrived before the map was
      // ready (parked by the mapFocus effect, or already present on
      // first mount): apply it last, so fitToPins / the user-location
      // ease above do not clobber the focus. Zoom 15 unclusters the
      // pin, so the card opens and the selected halo shows.
      const pendingFocus = pendingFocusRef.current ?? mapFocusRef.current;
      if (pendingFocus) {
        pendingFocusRef.current = null;
        applyMapFocus(map, pendingFocus);
      }
      } catch (err: unknown) {
        fail(err instanceof Error ? err.message : 'Map could not load.');
      }
    });

    return () => {
      cancelled = true;
      if (loadTimer) clearTimeout(loadTimer);
      if (watchdog) clearInterval(watchdog);
      if (resizeObserver) resizeObserver.disconnect();
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      // Never leave the wrap stuck in pseudo-fullscreen after unmount.
      if (wrapEl) wrapEl.classList.remove('np-map-pseudo-fullscreen');
      pseudoFullscreenRef.current = false;
      mapLoadedRef.current = false;
      if (map) map.remove();
      mapInstance.current = null;
    };
    // The map builds once; pins and selection are owned by the
    // effects above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (pins.length === 0) {
    return (
      <div className="np-map-wrap">
        <div className="np-map-fallback">
          <div>
            <span className="np-mono">
              <span className="np-dot" />
              No located projects
            </span>
            <p>
              None of the matching projects has a verified map location yet. The list view shows
              every matching project.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="np-map-wrap">
        <div className="np-map-fallback">
          <div>
            <span className="np-mono">
              <span className="np-dot" />
              Map could not load
            </span>
            <p>{loadError} The list view shows every matching project.</p>
            <a className="np-btn np-btn-dark" href="/directory">
              Back to list view
            </a>
          </div>
        </div>
      </div>
    );
  }

  const approxCount = pins.filter((p) => p.isApproximate).length;
  const cityCount = pins.filter((p) => approxKindOf(p) === 'city').length;
  const interCount = pins.filter((p) => approxKindOf(p) === 'intersection').length;

  return (
    <div>
      <div className="np-map-wrap" ref={wrapRef}>
        <div
          ref={mapRef}
          className="np-map-el"
          role="application"
          aria-label="Map of matching projects"
        />
        {!mapReady && <NpMapLoading overlay />}
        <div className="np-legend" aria-label="Map legend">
          <span>
            <i
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: CYAN,
              }}
            />
            Selling
          </span>
          <span>
            <i
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: GOLD,
              }}
            />
            Coming soon
          </span>
          <span>
            <i
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: GOLD,
                border: '2px dashed #ffffff',
                boxSizing: 'border-box',
              }}
            />
            Approximate location
          </span>
        </div>
        {showSearchArea && (
          <button type="button" className="np-search-area" onClick={handleSearchArea}>
            Search this area
          </button>
        )}
        {hovered && (
          <div
            className="np-hover-tip"
            style={{
              left: hovered.x,
              top: hovered.y,
              transform: hovered.flip
                ? 'translate(calc(-100% - 14px), -50%)'
                : 'translate(14px, -50%)',
            }}
          >
            <strong>{hovered.pin.name}</strong>{' '}
            <span>
              {hovered.pin.city} · {hovered.pin.priceLabel}
            </span>
            <a href={`/projects/${hovered.pin.slug}`}>
              View home <span className="np-arr">↗</span>
            </a>
          </div>
        )}
        {selected && (
          <div className="np-map-card np-glass" role="dialog" aria-label={`${selected.name} preview`}>
            <span className="np-mono">Map preview</span>
            <h3>{selected.name}</h3>
            <div className="np-meta">
              {selected.city}
              {selected.builder ? ` · ${selected.builder}` : ''}
            </div>
            <div className={`np-map-price${selected.isTba ? ' tba' : ''}`}>
              {selected.isTba ? 'Pricing TBA' : selected.priceLabel}
            </div>
            {selected.isApproximate && (
              <div className="np-approx-note">
                {approxKindOf(selected) === 'intersection'
                  ? 'Location TBA — shown at intersection'
                  : 'Location TBA — shown at city centre'}
              </div>
            )}
            <div className="np-map-actions">
              <a className="np-btn np-btn-dark np-btn-sm" href={`/projects/${selected.slug}`}>
                View home <span className="np-arr">↗</span>
              </a>
              {!selected.isApproximate && (
                <a
                  className="np-btn np-btn-ghost"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`}
                  target="_blank"
                  rel="noopener"
                >
                  Directions <span className="np-arr">↗</span>
                </a>
              )}
              <button type="button" className="np-btn np-btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="np-map-note">
        {approxCount > 0 ? (
          <>
            {pins.length} located {pins.length === 1 ? 'project' : 'projects'} on the map —{' '}
            {cityCount} at city centre, {interCount} at intersections (locations TBA)
          </>
        ) : (
          <>
            {pins.length} located {pins.length === 1 ? 'project' : 'projects'} on the map. Only
            projects with a verified location are pinned.
          </>
        )}
      </p>
    </div>
  );
}
