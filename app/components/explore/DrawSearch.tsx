'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import { pointInCircle, pointInPolygon } from '../../../lib/explore-ai';
import { haversineM } from '../../../lib/places';

export interface DrawProject {
  id: string;
  title: string;
  city?: string | null;
  price_text?: string | null;
  latitude: number;
  longitude: number;
  distanceFromCentreM?: number;
}

interface DrawShape {
  kind: 'circle' | 'polygon';
  centre?: { lat: number; lng: number };
  radiusM?: number;
  points?: Array<{ lat: number; lng: number }>;
}

/**
 * DrawSearch — draw a circle or polygon on the map and list the Findle
 * projects inside it.
 *
 * Wiring: leaflet-draw is installed but its CSS/JS were unimported —
 * this component dynamically imports it (client-only) and attaches a
 * draw control to the map supplied via `getMap`. Project pins come from
 * /api/geo (verified pins only). Inclusion is computed client-side with
 * haversine (circle) / ray-casting point-in-polygon — no invented pins.
 *
 * The draw control is created lazily when the user taps "Draw a circle"
 * or "Draw an area": the map instance only exists after the explorer
 * opens, so creating it on demand avoids racing map initialisation.
 */
export default function DrawSearch({
  getMap,
  onResults,
}: {
  /** Returns the live Leaflet map, or null before it initialises. */
  getMap: () => import('leaflet').Map | null;
  onResults?: (projects: DrawProject[]) => void;
}) {
  const [projects, setProjects] = useState<DrawProject[]>([]);
  const [loadingPins, setLoadingPins] = useState(false);
  const [pinsError, setPinsError] = useState<string | null>(null);
  const [pinsLoaded, setPinsLoaded] = useState(false);
  const [active, setActive] = useState(false);
  const [shape, setShape] = useState<DrawShape | null>(null);
  const [results, setResults] = useState<DrawProject[]>([]);
  const [drawError, setDrawError] = useState<string | null>(null);

  const drawControlRef = useRef<import('leaflet').Control.Draw | null>(null);
  const drawnLayerRef = useRef<import('leaflet').FeatureGroup | null>(null);
  const projectsRef = useRef<DrawProject[]>([]);
  projectsRef.current = projects;

  const loadPins = useCallback(async () => {
    if (pinsLoaded || loadingPins) return;
    setLoadingPins(true);
    setPinsError(null);
    try {
      const res = await fetch('/api/geo');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load project pins.');
      const pins = ((data.pins ?? []) as Array<{
        id: string; title: string; city?: string | null;
        latitude: number; longitude: number;
      }>).filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number');
      setProjects(pins);
      setPinsLoaded(true);
    } catch (e) {
      setPinsError(e instanceof Error ? e.message : 'Could not load project pins.');
    } finally {
      setLoadingPins(false);
    }
  }, [pinsLoaded, loadingPins]);

  const computeResults = useCallback((s: DrawShape) => {
    const inside = projectsRef.current
      .map((p) => {
        if (s.kind === 'circle' && s.centre && s.radiusM) {
          if (!pointInCircle({ lat: p.latitude, lng: p.longitude }, s.centre, s.radiusM)) return null;
          return {
            ...p,
            distanceFromCentreM: Math.round(haversineM(s.centre.lat, s.centre.lng, p.latitude, p.longitude)),
          };
        }
        if (s.kind === 'polygon' && s.points?.length) {
          if (!pointInPolygon({ lat: p.latitude, lng: p.longitude }, s.points)) return null;
          return { ...p };
        }
        return null;
      })
      .filter((p): p is DrawProject => p !== null);
    setResults(inside);
    onResults?.(inside);
  }, [onResults]);

  // Keep results fresh when pins finish loading after a shape exists.
  useEffect(() => {
    if (shape && pinsLoaded) computeResults(shape);
  }, [shape, pinsLoaded, computeResults]);

  const startDraw = useCallback(
    async (kind: 'circle' | 'polygon') => {
      setDrawError(null);
      const map = getMap();
      if (!map) {
        setDrawError('The map is not ready yet — open the map view and try again.');
        return;
      }
      await loadPins();
      try {
        const L = await import('leaflet');
        await import('leaflet-draw');
        // Remove any previous control + drawn shape.
        if (drawControlRef.current) {
          map.removeControl(drawControlRef.current);
          drawControlRef.current = null;
        }
        if (drawnLayerRef.current) {
          map.removeLayer(drawnLayerRef.current);
          drawnLayerRef.current = null;
        }
        const drawn = new L.FeatureGroup();
        drawn.addTo(map);
        drawnLayerRef.current = drawn;

        const control = new L.Control.Draw({
          position: 'topright',
          draw: {
            polygon: kind === 'polygon' ? { allowIntersection: false, showArea: true } : false,
            circle: kind === 'circle' ? {} : false,
            rectangle: false,
            polyline: false,
            marker: false,
            circlemarker: false,
          },
          edit: { featureGroup: drawn, edit: false, remove: true },
        });
        control.addTo(map);
        drawControlRef.current = control;
        setActive(true);

        const onCreated = (e: { layer: import('leaflet').Layer; layerType: string }) => {
          drawn.addLayer(e.layer);
          if (e.layerType === 'circle') {
            const c = e.layer as import('leaflet').Circle;
            const centre = c.getLatLng();
            const s: DrawShape = {
              kind: 'circle',
              centre: { lat: centre.lat, lng: centre.lng },
              radiusM: c.getRadius(),
            };
            setShape(s);
            computeResults(s);
          } else if (e.layerType === 'polygon') {
            const poly = e.layer as import('leaflet').Polygon;
            const rings = poly.getLatLngs();
            const ring = (Array.isArray(rings[0]) ? rings[0] : rings) as Array<{ lat: number; lng: number }>;
            const s: DrawShape = {
              kind: 'polygon',
              points: ring.map((p) => ({ lat: p.lat, lng: p.lng })),
            };
            setShape(s);
            computeResults(s);
          }
          // Leave the toolbar up so the user can redraw; the control
          // stays until "Clear" is pressed.
        };
        const onDeleted = () => {
          setShape(null);
          setResults([]);
          onResults?.([]);
        };
        map.on(L.Draw.Event.CREATED, onCreated as never);
        map.on(L.Draw.Event.DELETED, onDeleted as never);
      } catch (e) {
        setDrawError(e instanceof Error ? e.message : 'Drawing tools could not start.');
      }
    },
    [getMap, loadPins, computeResults, onResults],
  );

  const clear = useCallback(() => {
    const map = getMap();
    if (map && drawControlRef.current) {
      map.removeControl(drawControlRef.current);
      drawControlRef.current = null;
    }
    if (map && drawnLayerRef.current) {
      map.removeLayer(drawnLayerRef.current);
      drawnLayerRef.current = null;
    }
    setActive(false);
    setShape(null);
    setResults([]);
    onResults?.([]);
  }, [getMap, onResults]);

  // Tear down the draw control when this panel unmounts.
  useEffect(
    () => () => {
      try {
        const map = getMap();
        if (map && drawControlRef.current) map.removeControl(drawControlRef.current);
        if (map && drawnLayerRef.current) map.removeLayer(drawnLayerRef.current);
      } catch {
        // Map already torn down — nothing to remove.
      }
    },
    [getMap],
  );

  return (
    <div className="border-t border-[#263C6D] px-5 sm:px-7 py-5">
      <h4 className="type-h3 text-[16px] text-[#FFFFFF] mb-1">Draw to search</h4>
      <p className="type-spec text-[12px] text-[#9A9CA8] mb-3">
        Draw a circle or an area on the map — Findle projects inside it are listed below.
        Only projects with verified coordinates are included.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => startDraw('circle')}
          className="rounded-full border border-[#42E5F7] bg-[#141B52] px-4 py-2 text-[12px] font-bold text-[#FFFFFF] hover:bg-[#141B52]"
        >
          ◯ Draw a circle
        </button>
        <button
          type="button"
          onClick={() => startDraw('polygon')}
          className="rounded-full border border-[#42E5F7] bg-[#141B52] px-4 py-2 text-[12px] font-bold text-[#FFFFFF] hover:bg-[#141B52]"
        >
          ⬠ Draw an area
        </button>
        {(active || shape) && (
          <button
            type="button"
            onClick={clear}
            className="rounded-full border border-[#263C6D] bg-[#0E144E] px-4 py-2 text-[12px] font-bold text-[#D9D9D9] hover:border-[#42E5F7]"
          >
            Clear drawing ✕
          </button>
        )}
      </div>
      {drawError && (
        <p role="alert" className="type-spec text-[13px] text-[#F19494] mt-3">{drawError}</p>
      )}
      {pinsError && (
        <p role="alert" className="type-spec text-[13px] text-[#9A9CA8] mt-3">{pinsError}</p>
      )}
      {loadingPins && <p className="type-spec text-[13px] text-[#9A9CA8] mt-3">Loading project pins…</p>}

      {shape && (
        <div className="mt-4">
          <p className="type-spec text-[13px] font-bold text-[#FFFFFF] mb-2">
            {results.length} project{results.length === 1 ? '' : 's'} inside the{' '}
            {shape.kind === 'circle'
              ? `circle (${shape.radiusM ? `${(shape.radiusM / 1000).toFixed(1)} km radius` : ''})`
              : 'drawn area'}
          </p>
          {results.length === 0 ? (
            <p className="type-spec text-[13px] text-[#9A9CA8]">
              No geocoded Findle projects inside this shape. Try a bigger area.
            </p>
          ) : (
            <ul className="space-y-2">
              {results.map((p) => (
                <li key={p.id} className="flex items-center gap-2 type-spec text-[13px] text-[#D9D9D9]">
                  <span aria-hidden="true">Pr</span>
                  <span className="font-bold truncate">{p.title}</span>
                  <span className="text-[#9A9CA8] shrink-0">
                    {p.city ?? ''}
                    {p.price_text ? ` · ${p.price_text}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="type-spec text-[11px] text-[#9A9CA8] mt-2">
            Source: Findle verified project pins (/api/geo). Inclusion is computed from real coordinates.
          </p>
        </div>
      )}
      {active && !shape && (
        <p className="type-spec text-[13px] text-[#9A9CA8] mt-3">
          Drawing tools are on the map (top right). Draw your shape, then click to finish it.
        </p>
      )}
    </div>
  );
}
