'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from './mls.module.css';
import { cardId, searchAreaHref } from '../../lib/map-bbox';
import { SaveHeart } from './search';
import { monthlyBreakdown, parsePriceDollars } from '../../lib/phase2-bayut';
import { ensureMapLibreWorker, MAP_STYLE_FALLBACKS } from '../../lib/map-fallback';

// OpenFreeMap preview (Sam Dec 18): free Liberty tiles are the ONLY street
// map. No Google script, key or auth path exists, so no InvalidKey error
// box is possible. Esri satellite toggle kept; clusters/draw/tiers kept.
// Phase 2 pin modes: price (default) / monthly estimate / location-match tier.
function pinModeLabel(p: MapPin, mode: string): string {
  if (mode === 'match') return pinTier(p) === 'exact' ? 'Exact' : pinTier(p) === 'postal' ? '~Postal' : '~City';
  if (mode === 'monthly') { const price = parsePriceDollars(p.label); const b = price ? monthlyBreakdown(price) : null; return b ? `$${(b.payment/1000).toFixed(1)}k/mo` : p.label; }
  return p.label;
}

export type PinTier = 'exact' | 'postal' | 'city';
/** Env keys pasted into Vercel often carry whitespace/quotes; trim them.
 *  Never log the value. Empty after trim = no Google, Liberty fallback. */
export function cleanMapsKey(raw?: string | null): string {
  return (raw ?? '').trim().replace(/^["']|["']$/g, '').trim();
}
/** Loop bounds — Math.min(...pins) stack-overflows at ~19k pins. */
export function pinBounds(list: MapPin[]): [[number,number],[number,number]] | null {
  if (!list.length) return null;
  let minLng=Infinity,minLat=Infinity,maxLng=-Infinity,maxLat=-Infinity;
  for (const p of list) { if(p.lng<minLng)minLng=p.lng; if(p.lng>maxLng)maxLng=p.lng; if(p.lat<minLat)minLat=p.lat; if(p.lat>maxLat)maxLat=p.lat; }
  return [[minLng,minLat],[maxLng,maxLat]];
}
export type MapPin = { key: string; lat: number; lng: number; label: string; href: string; title: string; precision?: 'exact' | 'approximate'; tier?: PinTier; brokerage?: string; price?: number; address?: string; city?: string; beds?: number; baths?: number; type?: string; mls?: string; photo?: string; sqft?: number; days?: number };
export const pinTier = (p: MapPin): PinTier => p.tier ?? (p.precision === 'approximate' ? 'city' : 'exact');

const CENTRES: Record<string, [number, number]> = { Brampton: [-79.76, 43.73], Mississauga: [-79.64, 43.59], Toronto: [-79.38, 43.7], Caledon: [-79.83, 43.87], Oakville: [-79.69, 43.47], Milton: [-79.88, 43.52], Vaughan: [-79.5, 43.84], Whitby: [-78.94, 43.9], Pickering: [-79.09, 43.84], Markham: [-79.34, 43.86], Burlington: [-79.8, 43.33], Hamilton: [-79.87, 43.26] };

// Mapbox GL and MapLibre GL share the API surface used here; one structural
// type lets the same component drive either without recreating the map.
type LngLatBoundsLike = { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number };
type GeoJsonSourceLike = {
  setData(data: unknown): void;
  getClusterExpansionZoom(id: number, cb?: (err: unknown, zoom?: number) => void): Promise<number> | void;
};
type MapLike = {
  addControl(control: unknown, position?: string): void;
  on(type: string, layerOrHandler: string | ((e: never) => void), handler?: (e: never) => void): void;
  addSource(id: string, source: unknown): void;
  getSource(id: string): GeoJsonSourceLike | undefined;
  addLayer(layer: unknown): void;
  queryRenderedFeatures(point: unknown, opts: { layers: string[] }): { properties?: Record<string, unknown>; geometry?: { coordinates?: [number, number] } }[];
  fitBounds(bounds: [[number, number], [number, number]], opts: Record<string, unknown>): void;
  easeTo(opts: Record<string, unknown>): void;
  flyTo(opts: Record<string, unknown>): void;
  getBounds(): LngLatBoundsLike;
  getCanvas(): HTMLCanvasElement;
  resize(): void;
  loaded(): boolean;
  isStyleLoaded?: () => boolean;
  setStyle(style: unknown): void;
  getStyle(): { layers?: { id: string; type: string }[] } | undefined;
  setPaintProperty(layer: string, prop: string, value: unknown): void;
  hasImage(id: string): boolean;
  addImage(id: string, image: unknown, opts?: Record<string, unknown>): void;
  remove(): void;
};
type MapLibLike = {
  Map: new (opts: Record<string, unknown>) => MapLike;
  NavigationControl: new (opts: Record<string, unknown>) => unknown;
  accessToken: string;
  setWorkerUrl?: (url: string) => void;
};

export function spiderfy(pins: MapPin[]): MapPin[] {
  // Same-coordinate stacks (city-area pins) spread in a small ring so
  // zooming in separates homes instead of one arbitrary pin (Dec 19).
  const groups = new Map<string, MapPin[]>();
  for (const p of pins) { const k = `${p.lat},${p.lng}`; const g = groups.get(k) ?? []; g.push(p); groups.set(k, g); }
  const out: MapPin[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]); continue; }
    g.forEach((p, i) => {
      const a = (i / g.length) * Math.PI * 2;
      const r = 0.00045 + Math.floor(i / 12) * 0.00045;
      out.push({ ...p, lat: p.lat + Math.sin(a) * r, lng: p.lng + Math.cos(a) * r * 1.4 });
    });
  }
  return out;
}
function featureCollection(pins: MapPin[], selectedKey: string | null) {
  return {
    type: 'FeatureCollection',
    features: spiderfy(pins).map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: {
        key: p.key, label: p.label, href: p.href, title: p.title,
        precision: p.precision ?? 'exact', tier: pinTier(p), selected: p.key === selectedKey,
        pill: pillImageId(p.label, p.key === selectedKey ? 'selected' : pinTier(p)),
      },
    })),
  };
}


// Price pins: canvas navy pill + pointer tail (see makePill).
function pillImageId(label: string, kind: string) { return `pill-${kind}-${label.replace(/[^a-z0-9]/gi, '')}`; }
function makePill(label: string, kind: 'exact' | 'postal' | 'city' | 'selected'): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  // Navy #0B1533 pill, white price, cyan #42E5F7 edge + pointer tail to the
  // home (PropertyZone-style, Findle colours). Selected flips cyan/navy.
  // Honest tiers: postal = white/amber ring, city = white/dashed grey, both
  // carry the ~ prefix in the label; only exact pins get the solid navy fill.
  const scale = 2, padX = 20, h = 48, tail = 13;
  const c = document.createElement('canvas'); const ctx = c.getContext('2d'); if (!ctx) return null;
  ctx.font = '800 25px system-ui, sans-serif';
  const w = Math.ceil(ctx.measureText(label).width) + padX * 2;
  c.width = w * scale; c.height = (h + tail + 8) * scale; ctx.scale(scale, scale);
  const fill = kind === 'selected' ? '#42E5F7' : kind === 'exact' ? '#0B1533' : '#FFFFFF';
  const edge = kind === 'selected' ? '#0B1533' : kind === 'exact' ? '#42E5F7' : kind === 'postal' ? '#B45309' : '#94A3B8';
  ctx.shadowColor = 'rgba(11,21,51,.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, h - 3); ctx.lineTo(w / 2, h + tail); ctx.lineTo(w / 2 + 9, h - 3); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.beginPath(); ctx.roundRect(2, 2, w - 4, h - 4, (h - 4) / 2);
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = kind === 'postal' || kind === 'city' ? 3 : 2.5;
  ctx.strokeStyle = edge;
  if (kind === 'city') ctx.setLineDash([6, 5]);
  ctx.stroke(); ctx.setLineDash([]);
  // Tail edges over the pill's bottom border so the pointer reads as one pin.
  ctx.beginPath(); ctx.moveTo(w / 2 - 9, h - 4); ctx.lineTo(w / 2, h + tail); ctx.lineTo(w / 2 + 9, h - 4);
  ctx.lineWidth = 2.5; ctx.strokeStyle = edge; ctx.stroke();
  ctx.font = '800 25px system-ui, sans-serif';
  ctx.fillStyle = kind === 'selected' ? '#0B1533' : kind === 'exact' ? '#FFFFFF' : kind === 'postal' ? '#B45309' : '#64748B';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 1);
  return c;
}
function ensurePillImages(map: MapLike, pins: MapPin[]) {
  // Dedupe by label+kind: 9k pins share ~hundreds of price labels. Generating
  // a canvas per pin blocked first paint and clusters never showed (Dec 15).
  const done = new Set<string>();
  for (const pin of pins) {
    const kind = pinTier(pin);
    for (const k of [kind, 'selected'] as const) {
      const id = pillImageId(pin.label, k);
      if (done.has(id) || map.hasImage(id)) continue;
      done.add(id);
      const img = makePill(pin.label, k);
      if (img) { try { const ctx=img.getContext('2d'); const data=ctx?ctx.getImageData(0,0,img.width,img.height):img; map.addImage(id, data, { pixelRatio: 2 }); } catch { /* dup */ } }
    }
  }
}
// Liberty contrast tune: darker roads, stronger labels (free style only).
function tuneLiberty(map: MapLike) {
  try {
    for (const layer of map.getStyle()?.layers ?? []) {
      const id = layer.id.toLowerCase();
      if (layer.type === 'line' && /(road|street|highway|motorway|trunk|primary|secondary|tertiary)/.test(id)) {
        try { map.setPaintProperty(layer.id, 'line-opacity', 1); } catch { /* casing */ }
      }
      if (layer.type === 'symbol' && /(label|place|road|poi)/.test(id)) {
        try { map.setPaintProperty(layer.id, 'text-color', '#16233C'); } catch { /* no text */ }
        try { map.setPaintProperty(layer.id, 'text-halo-color', 'rgba(255,255,255,.95)'); } catch { /* */ }
        try { map.setPaintProperty(layer.id, 'text-halo-width', 1.6); } catch { /* */ }
      }
      if (layer.type === 'fill' && /water/.test(id)) {
        try { map.setPaintProperty(layer.id, 'fill-color', '#A8D8EA'); } catch { /* */ }
      }
    }
  } catch { /* style tune is cosmetic */ }
}

export type MapKind = 'sale' | 'rental' | 'sold';
export const MAP_COLOURS = { sale: '#0B1533', rental: '#0A8EA3', precon: '#6D28D9', sold: '#64748B', approx: '#B45309' } as const;
export function MapLegend({ kind, exact, postal = 0, city = 0, total }: { kind: MapKind; exact: number; postal?: number; city?: number; total: number }) {
  const [open, setOpen] = useState(false);
  return <div className={styles.mapLegend} aria-label="Map legend">
    <span><i style={{ background: MAP_COLOURS.sale }} />Sale</span>
    <span><i style={{ background: MAP_COLOURS.rental }} />Lease</span>
    <a href="/directory"><i style={{ background: MAP_COLOURS.precon }} />Pre-con</a>
    <a href="/mls/sold"><i style={{ background: MAP_COLOURS.sold }} />Sold · sign in</a>
    {open && <span className={styles.legendNote}>{total ? `${total.toLocaleString('en-CA')} homes in view · ${exact.toLocaleString('en-CA')} exact · ${postal.toLocaleString('en-CA')} ~postal-area · ${city.toLocaleString('en-CA')} ~city-area (pin at area centre, not the home) · tap cluster to zoom` : 'Pins being added — browse the list'}</span>}
    <button type="button" className={styles.legendInfo} aria-expanded={open} aria-label="Pin accuracy info" onClick={() => setOpen(!open)}>{open ? '×' : 'ⓘ'} {total.toLocaleString('en-CA')} in view · ~ = approx area</button>
    <span className={styles.legendActive}>{kind === 'rental' ? 'Showing: Lease' : kind === 'sold' ? 'Showing: Sold (members)' : 'Showing: Sale'}</span>
  </div>;
}
export function MlsMap({ pins: initialPins, city, searchArea = false, kind = 'sale', pinsUrl, initialCenter, initialZoom }: { pins: MapPin[]; city?: string; searchArea?: boolean; kind?: MapKind; pinsUrl?: string; initialCenter?: [number, number]; initialZoom?: number }) {
  const [allPins, setAllPins] = useState<MapPin[] | null>(null);
  const pins = allPins ?? initialPins;
  const [satellite, setSatellite] = useState(false);
  const satelliteRef = useRef(false);
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLike | null>(null);
  const pinsRef = useRef(pins);
  const selectedRef = useRef<string | null>(null);
  const loadedRef = useRef(false);
  const fittedRef = useRef(false);
  const cityRef = useRef(city);
  const [visible, setVisible] = useState(false);
  const [err, setErr] = useState('');
  const [mapAttempt, setMapAttempt] = useState(0);
  const [near, setNear] = useState('');
  const [showSearchArea, setShowSearchArea] = useState(false);
  const [, setSelectedKey] = useState<string | null>(null);
  const [sel, setSel] = useState<MapPin | null>(null);
  const [draw, setDraw] = useState(false);
  const [pinMode, setPinMode] = useState<'price'|'monthly'|'match'>('price');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [bbox, setBbox] = useState('');
  const [rect, setRect] = useState<{x:number;y:number;w:number;h:number}|null>(null);
  const drawRef = useRef(false); drawRef.current = draw;
  const hasGoogleKey = false; // OpenFreeMap only: never load a Google script or key.

  // All matching listings, not just the 18 list rows (Sam Dec 15).
  useEffect(() => {
    // Speed Dec 16: pins payload is ~2.5MB/19.5k tuples — only fetch
    // when the map is actually near the viewport, not on every list view.
    if (!pinsUrl || !visible || !bbox) return;
    let live = true;
    const ctrl = new AbortController();
    const loadPins = async (attempt: number): Promise<{ pins?: [string, string, number, number, number, number, number][] }> => {
      try { const r = await fetch(`${pinsUrl}${pinsUrl.includes('?') ? '&' : '?'}bbox=${bbox}`, { signal: ctrl.signal }); if (!r.ok) throw new Error('pins'); return await r.json(); }
      catch (e) { if (attempt < 1 && live && !ctrl.signal.aborted) return loadPins(attempt + 1); throw e; }
    };
    const t = setTimeout(() => loadPins(0).then((d) => {
      if (!live || !d.pins) return;
      setAllPins(d.pins.map(([key, label, lat, lng, approx, tierCode, price]) => ({
        key, label, lat, lng, title: '', precision: approx ? 'approximate' as const : 'exact' as const,
        tier: (tierCode === 0 ? 'exact' : tierCode === 1 ? 'postal' : 'city') as PinTier,
        href: `/mls/${encodeURIComponent(key)}`, price: price || undefined,
      })));
    }).catch(() => undefined), 350);
    return () => { live = false; clearTimeout(t); ctrl.abort(); };
  }, [pinsUrl, visible, bbox]);

  useEffect(() => { if (!near || near === 'Locating…') return; const t = setTimeout(() => setNear(''), 3500); return () => clearTimeout(t); }, [near]);

  // Lazy load: only fetch the map library once the map is near the viewport.
  useEffect(() => {
    if (!(wrap.current instanceof Element) || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
    }, { rootMargin: '240px' });
    io.observe(wrap.current);
    return () => io.disconnect();
  }, []);

  const fitToPins = (map: MapLike, list: MapPin[]) => {
    const b = pinBounds(list); if (!b) return;
    map.fitBounds(b, { padding: 48, maxZoom: 13, duration: 0 });
    fittedRef.current = true;
  };

  const pushPins = () => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    ensurePillImages(map, pinsRef.current);
    map.getSource('mls-pins')?.setData(featureCollection(pinsRef.current, selectedRef.current));
  };

  // Pin source/layers must be (re)added on every style load: setStyle
  // (fallback chain or satellite toggle) wipes them, and the one-time
  // 'load' event never refires — that left a street map with no pins.
  const addPinLayers = (map: MapLike) => {
    try {
      if (map.getSource('mls-pins')) return;
      ensurePillImages(map, pinsRef.current);
      map.addSource('mls-pins', { type: 'geojson', cluster: true, clusterRadius: 56, clusterMaxZoom: 15, data: featureCollection(pinsRef.current, selectedRef.current) });
      map.addLayer({ id: 'clusters', type: 'circle', source: 'mls-pins', filter: ['has', 'point_count'], paint: { 'circle-color': '#0B1533', 'circle-radius': ['step', ['get', 'point_count'], 17, 10, 21, 50, 26, 200, 32], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 } });
      map.addLayer({ id: 'cluster-count', type: 'symbol', source: 'mls-pins', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 17, 'text-font': ['Noto Sans Bold'] }, paint: { 'text-color': '#fff' } });
      map.addLayer({ id: 'pin-dot', type: 'circle', source: 'mls-pins', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ['case', ['get', 'selected'], '#42E5F7', ['==', ['get', 'tier'], 'postal'], '#B45309', ['==', ['get', 'tier'], 'city'], '#94A3B8', '#0B1533'], 'circle-radius': 4, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
      map.addLayer({ id: 'pin-label', type: 'symbol', source: 'mls-pins', filter: ['!', ['has', 'point_count']], layout: { 'icon-image': ['get', 'pill'], 'icon-anchor': 'bottom', 'icon-offset': [0, 2], 'icon-allow-overlap': true, 'text-allow-overlap': false, 'icon-size': ['case', ['get', 'selected'], 0.78, 0.68], 'symbol-sort-key': ['case', ['get', 'selected'], 0, 1] } });
    } catch { /* style mid-swap; next style.load retries */ }
  };

  // Pin click selects the matching card (scroll + outline); it never
  // navigates away — the card's own link opens the listing.
  const selectPin = (key: string) => {
    if (drawRef.current) return;
    selectedRef.current = key;
    const base = pinsRef.current.find((p) => p.key === key) ?? null;
    setSel(base);
    if (base && !base.brokerage) {
      fetch(`/api/mls/pin-card?key=${encodeURIComponent(key)}&kind=${kind === 'rental' ? 'rental' : 'sale'}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((c) => { if (c && selectedRef.current === key) setSel({ ...base, ...c, title: c.address || base.title, days: c.days >= 0 ? c.days : undefined }); })
        .catch(() => undefined);
    }
    setSelectedKey(key);
    pushPins();
    document.querySelectorAll(`.${styles.cardSelected}`).forEach((n) => n.classList.remove(styles.cardSelected));
    // Bottom listing card opens over the map; stay on the map (mobile-first).
    // The matching list card is outlined for when the user scrolls to it.
    document.getElementById(cardId(key))?.classList.add(styles.cardSelected);
  };

  // Single map instance: created once when visible, never recreated on
  // pin/filter/toggle changes — those update the GeoJSON source via setData.
  useEffect(() => {
    if (!visible || !el.current || mapRef.current) return;
    let cancelled = false;
    let map: MapLike | null = null;
    let ro: ResizeObserver | null = null;

    // OpenFreeMap Liberty (free) is the only street style; Esri satellite
    // is the toggle. No Google/Mapbox key is read or loaded.
    const initGL = async () => {
      try {
        const maplibre = await import('maplibre-gl') as unknown as MapLibLike;
        await import('maplibre-gl/dist/maplibre-gl.css');
        ensureMapLibreWorker(maplibre); // public/ worker copy; bare-specifier URL 404s under Next = blank canvas
        const lib = maplibre;
        const usingFallback = true;
        // OpenFreeMap Liberty primary; MAP_STYLE_FALLBACKS chain on tile failure.
        const style = 'https://tiles.openfreemap.org/styles/liberty';
        if (cancelled || !el.current) return;
        // Attribution stays on (compact) for both providers.
        map = new lib.Map({
          container: el.current, style,
          center: initialCenter ?? CENTRES[cityRef.current ?? ''] ?? [-79.55, 43.68],
          zoom: initialZoom ?? (cityRef.current ? 11 : 9),
          attributionControl: { compact: true },
        });
        mapRef.current = map;
        map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
        ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map?.resize()) : null;
        if (ro && el.current) ro.observe(el.current);
        let styleStage = 0;
        let tileErrCount = 0;
        map.on('error', ((e: { error?: { message?: string }; sourceId?: string }) => {
          if (!map) return;
          const msg = e?.error?.message ?? '';
          // Glyph/sprite/font misses are cosmetic (labels render locally);
          // they must never walk the fallback chain or raise the banner.
          if (/glyph|sprite|font/i.test(msg)) return;
          const styleReady = map.isStyleLoaded ? map.isStyleLoaded() : map.loaded();
          if (styleReady) {
            // Style is up: single tile failures self-heal on pan/zoom.
            // Only a sustained failure earns the banner + Retry.
            tileErrCount += 1;
            if (tileErrCount >= 6) setErr('Some map tiles failed to load — pins and list still work.');
            return;
          }
          // Style itself failed: walk the fallback chain (Positron ->
          // Bright -> OSM raster), then honest error + Retry.
          const chain = MAP_STYLE_FALLBACKS.filter((s) => !(typeof s === 'string' && s.includes('liberty')));
          if (usingFallback && styleStage < chain.length) { try { map.setStyle(chain[styleStage++]); return; } catch { /* fall through */ } }
          setErr('Map tiles could not load — list view still works.');
        }) as never);
        // Every style load (first, fallback, satellite) re-adds pins and
        // clears any stale error banner.
        map.on('style.load', () => {
          if (!map) return;
          loadedRef.current = true;
          tileErrCount = 0;
          setErr('');
          if (!satelliteRef.current) tuneLiberty(map);
          addPinLayers(map);
        });
        // "Search this area" appears only after a real user pan/zoom
        // (originalEvent), not after programmatic fit/fly moves.
        const syncBbox = () => { if (!map) return; const b = map.getBounds(); const lo = (n: number) => Math.floor(n * 20) / 20; const hi = (n: number) => Math.ceil(n * 20) / 20;
          setBbox(`${lo(b.getWest())},${lo(b.getSouth())},${hi(b.getEast())},${hi(b.getNorth())}`); };
        const onUserMove = (e: { originalEvent?: unknown }) => { syncBbox(); if (searchArea && e?.originalEvent) setShowSearchArea(true); };
        map.on('moveend', onUserMove as never);
        map.on('zoomend', onUserMove as never);
        map.on('load', () => {
          if (!map) return;
          loadedRef.current = true;
          setErr('');
          map.resize();
          if (usingFallback) tuneLiberty(map);
          addPinLayers(map);
          if (cityRef.current && !initialCenter) fitToPins(map, pinsRef.current); else fittedRef.current = true;
          syncBbox();
          map.on('click', 'clusters', (e: { point: unknown }) => {
            if (!map) return;
            const f = map.queryRenderedFeatures(e.point, { layers: ['clusters'] })[0];
            const src = map.getSource('mls-pins');
            const coords = f?.geometry?.coordinates;
            if (!f || !src || !coords) return;
            const zoomTo = (z?: number) => { if (z != null) map?.easeTo({ center: coords, zoom: z, duration: 650 }); };
            const maybePromise = src.getClusterExpansionZoom(Number(f.properties?.cluster_id), (_err, z) => zoomTo(z));
            if (maybePromise && typeof (maybePromise as Promise<number>).then === 'function') {
              (maybePromise as Promise<number>).then(zoomTo).catch(() => undefined);
            }
          });
          const onPin = (e: { point: unknown }) => {
            if (!map) return;
            const f = map.queryRenderedFeatures(e.point, { layers: ['pin-label', 'pin-dot'] })[0];
            const key = f?.properties?.key;
            if (typeof key === 'string' && key) selectPin(key);
          };
          map.on('click', 'pin-dot', onPin as never);
          map.on('click', 'pin-label', onPin as never);
          for (const layer of ['pin-dot', 'pin-label', 'clusters']) {
            map.on('mouseenter', layer, () => { if (map) map.getCanvas().style.cursor = 'pointer'; });
            map.on('mouseleave', layer, () => { if (map) map.getCanvas().style.cursor = ''; });
          }
        });
      } catch {
        if (!cancelled) setErr('Map could not load — list view still works.');
      }
    };
    void initGL();
    return () => {
      cancelled = true;
      ro?.disconnect();
      map?.remove();
      if (mapRef.current === map) mapRef.current = null;
      loadedRef.current = false;
    };
    // Init once when visible; pins/city flow through refs + setData below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, mapAttempt]);

  // Filter/toggle changes: update pins in place, never recreate the map.
  useEffect(() => {
    pinsRef.current = pinMode === 'price' ? pins : pins.map((p) => ({ ...p, label: pinModeLabel(p, pinMode) }));
    if (selectedRef.current && !pins.some((p) => p.key === selectedRef.current)) {
      selectedRef.current = null;
      setSelectedKey(null);
      setSel(null);
      document.querySelectorAll(`.${styles.cardSelected}`).forEach((n) => n.classList.remove(styles.cardSelected));
    }
    pushPins();
    const map = mapRef.current;
    if (map && loadedRef.current && pins.length && (!fittedRef.current || city !== cityRef.current)) {
      fitToPins(map, pins);
    }
    cityRef.current = city;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, city, pinMode]);

  const searchThisArea = () => {
    const map = mapRef.current;
    if (!map) return;
    const b = map.getBounds();
    const href = searchAreaHref(window.location.pathname, window.location.search, {
      minLng: b.getWest(), minLat: b.getSouth(), maxLng: b.getEast(), maxLat: b.getNorth(),
    });
    setShowSearchArea(false);
    router.push(href, { scroll: false });
  };

  useEffect(() => {
    const node = wrap.current; if (!node || !draw) return;
    let start: {x:number;y:number}|null = null;
    const pos = (e: PointerEvent) => { const r = node.getBoundingClientRect(); return { x: e.clientX-r.left, y: e.clientY-r.top }; };
    const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('button,a')) return; start = pos(e); setRect({...start,w:0,h:0}); };
    const move = (e: PointerEvent) => { if (!start) return; const q = pos(e); setRect({x:Math.min(start.x,q.x),y:Math.min(start.y,q.y),w:Math.abs(q.x-start.x),h:Math.abs(q.y-start.y)}); };
    const up = (e: PointerEvent) => { if (!start) return; const q = pos(e); const box={x1:Math.min(start.x,q.x),y1:Math.min(start.y,q.y),x2:Math.max(start.x,q.x),y2:Math.max(start.y,q.y)}; start=null; setRect(null); setDraw(false);
      if (box.x2-box.x1<24||box.y2-box.y1<24){setNear('Drag a wider area on the map.');return;}
      const m=mapRef.current as unknown as {project(c:[number,number]):{x:number;y:number};unproject(c:[number,number]):{lng:number;lat:number};fitBounds(b:unknown,o:unknown):void}|null;
      let insidePins: MapPin[]=[];
      if (m) { insidePins=pinsRef.current.filter(pin=>{const pt=m.project([pin.lng,pin.lat]);return pt.x>=box.x1&&pt.x<=box.x2&&pt.y>=box.y1&&pt.y<=box.y2;});
        const sw=m.unproject([box.x1,box.y2]), ne=m.unproject([box.x2,box.y1]); m.fitBounds([[sw.lng,sw.lat],[ne.lng,ne.lat]],{padding:48,maxZoom:15}); }
      const tc={exact:0,postal:0,city:0}; insidePins.forEach(pin=>{tc[pinTier(pin)]+=1;});
      setNear(`${insidePins.length} mapped home${insidePins.length===1?'':'s'} in your drawn area (${tc.exact} exact · ${tc.postal} ~postal-area · ${tc.city} ~city-area) — map zoomed there; list and filters unchanged. Use Search this area to filter the list.`); };
    node.addEventListener('pointerdown',down); node.addEventListener('pointermove',move); node.addEventListener('pointerup',up);
    return ()=>{node.removeEventListener('pointerdown',down);node.removeEventListener('pointermove',move);node.removeEventListener('pointerup',up);};
  }, [draw]);
  const nearMe = () => {
    if (!navigator.geolocation) { setNear('Location not available on this device.'); return; }
    setNear('Locating…');
    navigator.geolocation.getCurrentPosition(
      (p) => { setNear('Centred on you · ~ = approx area'); mapRef.current?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 12 }); },
      () => setNear('Location permission denied — map stays where it is.'),
      { timeout: 8000 });
  };

  const toggleSatellite = () => {
    const next = !satellite; setSatellite(next); satelliteRef.current = next;
    const map = mapRef.current as unknown as { setStyle(s: unknown): void; once?(e:string,cb:()=>void):void; on(e:string,cb:()=>void):void } | null;
    if (!map) return;
    loadedRef.current = false;
    map.setStyle(next ? {
      version: 8,
      sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, attribution: 'Esri, Maxar, Earthstar Geographics' } },
      layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    } : 'https://tiles.openfreemap.org/styles/liberty');
    const readd = () => { loadedRef.current = true; const m = mapRef.current; if (!m) return; if (!next) tuneLiberty(m); addPinLayers(m); };
    if (map.once) map.once('style.load', readd); else map.on('style.load', readd);
  };
  const layerGo = (path: string) => {
    // Layer switch keeps city/budget/beds filters; list + map stay in sync.
    const keep = new URLSearchParams();
    const cur = new URLSearchParams(window.location.search);
    for (const k of ['city','q','min','max','beds','baths','type']) { const v = cur.get(k); if (v) keep.set(k, v); }
    keep.set('view', 'map');
    router.push(path === '/directory' || path === '/mls/sold' ? path : `${path}?${keep.toString()}`);
  };

  return <div ref={wrap} className={styles.mapReal} data-map-provider={hasGoogleKey ? 'google' : 'openfreemap'}>
    <div ref={el} className={styles.mapCanvas} aria-label="Map of listings" />
    {rect && <div className={styles.drawRect} style={{left:rect.x,top:rect.y,width:rect.w,height:rect.h}} />}
    <button type="button" className={styles.mapToolsToggle} aria-expanded={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}>{toolsOpen ? '× Close' : '☰ Layers & tools'}</button>
    {toolsOpen && <div className={styles.mapToolsRow}>
      <button type="button" className={styles.nearMe} onClick={nearMe}>◎ Near me</button>
      <button type="button" className={`${styles.nearMe} ${draw?styles.drawOn:''}`} aria-pressed={draw} onClick={()=>{setDraw(!draw);setNear(draw?'':'Draw mode: drag on the map to frame your area.');}}>{draw?'Drawing…':'Draw area'}</button>
      <button type="button" className={styles.nearMe} aria-pressed={satellite} onClick={toggleSatellite}>{satellite?'Street':'Satellite'}</button>
      {(['price','monthly','match'] as const).map((m)=>(<button key={m} type="button" className={`${styles.nearMe} ${pinMode===m?styles.drawOn:''}`} aria-pressed={pinMode===m} onClick={()=>setPinMode(m)}>{m==='price'?'Price pins':m==='monthly'?'Monthly pins':'Match pins'}</button>))}
    </div>}
    {toolsOpen && <div className={styles.mapLayers} role="tablist" aria-label="Map layers">
      {([['sale','Sale','/mls'],['rental','Lease','/rentals'],['sold','Sold','/mls/sold'],['precon','Pre-con','/directory']] as const).map(([k,label,path])=>(
        <button key={k} type="button" role="tab" aria-selected={kind===k} className={kind===k?styles.layerOn:''} onClick={()=>layerGo(path)}>{label}</button>))}
    </div>}
    {sel && <div className={styles.mapInfo} role="dialog" aria-label="Selected home">
      <button type="button" className={styles.mapInfoClose} aria-label="Close" onClick={()=>{setSel(null);selectedRef.current=null;setSelectedKey(null);pushPins();}}>×</button>
      {sel.photo
        ? <img decoding="async" className={styles.mapInfoPhoto} src={sel.photo} alt={sel.address ?? sel.title} loading="lazy" />
        : <div className={styles.mapInfoPhoto} aria-hidden="true"><span>{kind==='sold'?'SOLD':kind==='rental'?'FOR LEASE':'FOR SALE'}</span></div>}
      <div className={styles.mapInfoBody}>
        <strong>{sel.price ? `$${sel.price.toLocaleString('en-CA')}${kind==='rental'?'/mo':''}` : sel.label.replace(/^~/,'')}</strong>
        <span className={styles.mapInfoType}>{[sel.type, kind==='sold'?'Sold':kind==='rental'?'For lease':'For sale'].filter(Boolean).join(' · ')}</span>
        <span className={styles.mapInfoAddr}>{[sel.address ?? sel.title, sel.city].filter(Boolean).join(', ')}</span>
        <span className={styles.mapInfoMeta}>{[
          sel.beds ? `${sel.beds} bed` : null,
          sel.baths ? `${sel.baths} bath` : null,
          sel.sqft ? `${sel.sqft.toLocaleString('en-CA')} sq ft` : null,
          sel.days != null ? `${sel.days} day${sel.days===1?'':'s'} on market` : null,
        ].filter(Boolean).join(' · ')}</span>
        <span>{pinTier(sel)==='exact'?'Exact address pin.':pinTier(sel)==='postal'?'Postal-area pin (~) — near the home, exact location pending.':'City-area pin (~) — exact location pending.'}</span>
        {(sel.brokerage || sel.mls) && <span>Listed by {sel.brokerage ?? 'listing brokerage'} · MLS® {sel.mls ?? sel.key}</span>}
        <div className={styles.mapInfoActions}>
          <a href={sel.href}>{kind==='sold'?'Sold homes · sign in':kind==='rental'?'View rental →':'View home →'}</a>
          {kind!=='sold' && <a href={`${sel.href}#showing`}>{kind==='rental'?'Book viewing':'Book showing'}</a>}
          {kind!=='sold' && <span className={styles.mapInfoSave}><SaveHeart id={sel.key}/> Save</span>}
        </div>
      </div>
    </div>}
    <button type="button" className={styles.mapFullscreen} aria-label="Fullscreen map" onClick={() => { const w = wrap.current; if (w) { if (document.fullscreenElement) void document.exitFullscreen(); else void w.requestFullscreen?.(); } }}>⛶</button>
    {searchArea && showSearchArea && !sel && <button type="button" className={styles.searchArea} onClick={searchThisArea}>Search this area</button>}
    {pins.length === 0 && <div className={styles.mapEmpty}>No mapped pins for these results — the list still works.</div>}
    {(err || near) && <div className={styles.mapNote}>{err || near}{err && <button type="button" onClick={() => { setErr(''); setSatellite(false); satelliteRef.current = false; mapRef.current?.remove(); mapRef.current = null; loadedRef.current = false; fittedRef.current = false; if (el.current) el.current.innerHTML=''; setMapAttempt((a)=>a+1); }}>Retry map (free map)</button>}</div>}
    {!sel && <MapLegend kind={kind} exact={pins.filter(p=>pinTier(p)==='exact').length} postal={pins.filter(p=>pinTier(p)==='postal').length} city={pins.filter(p=>pinTier(p)==='city').length} total={pins.length} />}
  </div>;
}
