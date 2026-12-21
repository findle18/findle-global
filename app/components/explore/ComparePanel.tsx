'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { formatDistance } from '../../../lib/places';
import { parseLeadingPrice } from '../../../lib/explore-ai';
import { compareUrl } from '../../../lib/project-resolver';

export interface CompareProject {
  id: string;
  title: string;
  city?: string | null;
  neighborhood?: string | null;
  price_text?: string | null;
  latitude: number;
  longitude: number;
  address_text?: string | null;
  geocode_verified_at?: string | null;
  selling_status?: string | null;
}

type AmenityKey = 'schools' | 'grocery' | 'go-rail';

const AMENITY_LABELS: Record<AmenityKey, string> = {
  schools: 'Nearest school',
  grocery: 'Nearest grocery',
  'go-rail': 'Nearest GO / rail',
};

const AMENITY_CATS: Record<AmenityKey, string[]> = {
  schools: ['schools'],
  grocery: ['grocery'],
  'go-rail': ['go-rail'],
};

interface NearestMap {
  [projectId: string]: Partial<Record<AmenityKey, { name: string; distanceM: number } | null>>;
}

/**
 * ComparePanel — compare 2–4 geocoded Findle projects side by side.
 * Project list comes from /api/geo (verified pins only). Distances come
 * from live /api/places lookups (OpenStreetMap) — straight-line, labelled
 * as such; prices come from the Findle record (leading $ number parsed
 * only for sorting; the displayed price_text is verbatim). Nothing is
 * invented: a project with no place found in a category shows "—".
 */
export default function ComparePanel({
  currentProject,
}: {
  /** The project this explorer is open on — pre-selected when geocoded. */
  currentProject?: { id: string; title: string; latitude: number | null; longitude: number | null };
}) {
  const [projects, setProjects] = useState<CompareProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (currentProject && currentProject.latitude != null && currentProject.longitude != null) {
      return [currentProject.id.replace(/^c21-/, '')];
    }
    return [];
  });
  const [nearest, setNearest] = useState<NearestMap>({});
  const [amenityLoading, setAmenityLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/geo');
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not load projects.');
        const pins = (data.pins ?? []) as Array<{
          id: string; title: string; city?: string | null;
          latitude: number; longitude: number;
          address_text?: string | null; geocode_verified_at?: string | null;
        }>;
        if (cancelled) return;
        // /api/geo returns no price/status — enrich from the public
        // compare page's own source is out of scope here; price is shown
        // from the pin when present, otherwise "—". Fetch price_text +
        // selling_status via the explore-ai project lookup is not
        // available, so enrich cheaply from Supabase client read.
        const { supabase } = await import('../../../lib/supabase');
        const { data: rows } = await supabase
          .from('c21_portal_listings')
          .select('id,price_text,selling_status,neighborhood')
          .in('id', pins.map((p) => String(p.id)))
          .limit(1000);
        const extra = new Map<string, { price_text?: string | null; selling_status?: string | null; neighborhood?: string | null }>();
        for (const r of (rows ?? []) as Array<{ id: string; price_text?: string | null; selling_status?: string | null; neighborhood?: string | null }>) {
          extra.set(String(r.id), r);
        }
        if (cancelled) return;
        setProjects(
          pins.map((p) => ({
            ...p,
            price_text: extra.get(String(p.id))?.price_text ?? null,
            selling_status: extra.get(String(p.id))?.selling_status ?? null,
            neighborhood: extra.get(String(p.id))?.neighborhood ?? null,
          })),
        );
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Could not load projects.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(
    () => projects.filter((p) => selectedIds.includes(String(p.id))),
    [projects, selectedIds],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects.slice(0, 60);
    return projects
      .filter((p) => `${p.title} ${p.city ?? ''}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [projects, query]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev; // max 4
      return [...prev, id];
    });
  };

  // Nearest amenity per selected project (one /api/places call each).
  useEffect(() => {
    if (selected.length === 0) return;
    let cancelled = false;
    setAmenityLoading(true);
    (async () => {
      const next: NearestMap = {};
      for (const p of selected) {
        next[String(p.id)] = {};
        try {
          const res = await fetch('/api/places', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              latitude: p.latitude,
              longitude: p.longitude,
              radiusKm: 5,
              categories: ['schools', 'grocery', 'go-rail'],
            }),
          });
          const data = await res.json();
          const places = (data.places ?? []) as Array<{ name: string; category: string; distanceM: number }>;
          for (const key of Object.keys(AMENITY_CATS) as AmenityKey[]) {
            const hit = places
              .filter((pl) => pl.category === key)
              .sort((a, b) => a.distanceM - b.distanceM)[0];
            next[String(p.id)][key] = hit ? { name: hit.name, distanceM: hit.distanceM } : null;
          }
        } catch {
          for (const key of Object.keys(AMENITY_CATS) as AmenityKey[]) {
            next[String(p.id)][key] = null;
          }
        }
      }
      if (!cancelled) {
        setNearest(next);
        setAmenityLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedIds.join(','), selected.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const sortedByPrice = useMemo(
    () =>
      [...selected].sort(
        (a, b) => (parseLeadingPrice(a.price_text) ?? Infinity) - (parseLeadingPrice(b.price_text) ?? Infinity),
      ),
    [selected],
  );
  const cheapestId = sortedByPrice.length > 1 && parseLeadingPrice(sortedByPrice[0].price_text) !== null
    ? String(sortedByPrice[0].id)
    : null;

  return (
    <div className="border-t border-[#263C6D] px-5 sm:px-7 py-5">
      <h4 className="type-h3 text-[16px] text-[#FFFFFF] mb-1">Compare projects (2–4)</h4>
      <p className="type-spec text-[12px] text-[#9A9CA8] mb-3">
        Pick geocoded Findle projects. Distances are straight-line from OpenStreetMap;
        prices are the builder-published price text from Findle records.
      </p>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search projects by name or city…"
        aria-label="Search projects to compare"
        className="w-full rounded-full border border-[#263C6D] bg-[#0E144E] px-4 py-2.5 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7] focus:ring-2 focus:ring-[#42E5F7]/40 placeholder:text-[#9A9CA8] mb-3"
      />

      {loading && <p className="type-spec text-[13px] text-[#9A9CA8]">Loading geocoded projects…</p>}
      {loadError && <p className="type-spec text-[13px] text-[#9A9CA8]">{loadError}</p>}
      {!loading && !loadError && (
        <>
          <p className="type-spec text-[12px] text-[#9A9CA8] mb-2">
            {projects.length} geocoded projects · {selected.length}/4 selected
            {selected.length >= 4 ? ' (maximum reached)' : ''}
          </p>
          <div className="flex flex-wrap gap-2 max-h-[132px] overflow-y-auto pr-1">
            {filtered.map((p) => {
              const active = selectedIds.includes(String(p.id));
              const disabled = !active && selectedIds.length >= 4;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(String(p.id))}
                  disabled={disabled}
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1.5 text-[12px] font-bold transition-colors disabled:opacity-40 ${
                    active
                      ? 'bg-[#151C67] text-white border-[#466BA4]'
                      : 'bg-[#0E144E] text-[#D9D9D9] border-[#263C6D] hover:border-[#42E5F7]'
                  }`}
                >
                  {active ? '✓ ' : ''}{p.title}
                  <span className={active ? 'text-[#42E5F7]' : 'text-[#9A9CA8]'}> · {p.city ?? ''}</span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="type-spec text-[13px] text-[#9A9CA8]">No projects match that search.</p>
            )}
          </div>
        </>
      )}

      {selected.length >= 2 && (
        <div className="overflow-x-auto mt-4 [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch] [overscroll-behavior-x:contain] select-none">
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="type-spec text-[12px] text-[#9A9CA8] border-b border-[#263C6D]">
                <th className="py-2 pr-3 font-bold" />
                {selected.map((p) => (
                  <th key={p.id} className="py-2 px-3 font-bold text-[#FFFFFF] align-top min-w-[160px]">
                    {p.title}
                    <span className="block text-[11px] font-normal text-[#9A9CA8]">{p.city ?? 'Ontario'}{p.neighborhood ? ` · ${p.neighborhood}` : ''}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="type-spec text-[13px] text-[#FFFFFF] border-b border-[#0E144E]">
                <td className="py-2.5 pr-3 font-bold text-[#9A9CA8]">Starting price</td>
                {selected.map((p) => (
                  <td key={p.id} className="py-2.5 px-3">
                    {p.price_text ?? '—'}
                    {String(p.id) === cheapestId && (
                      <span className="ml-2 rounded-full bg-[#12385D] text-[#FFFFFF] px-2 py-0.5 text-[11px] font-bold">Lowest</span>
                    )}
                  </td>
                ))}
              </tr>
              <tr className="type-spec text-[13px] text-[#FFFFFF] border-b border-[#0E144E]">
                <td className="py-2.5 pr-3 font-bold text-[#9A9CA8]">Status</td>
                {selected.map((p) => (
                  <td key={p.id} className="py-2.5 px-3">{p.selling_status ?? '—'}</td>
                ))}
              </tr>
              {(Object.keys(AMENITY_LABELS) as AmenityKey[]).map((key) => (
                <tr key={key} className="type-spec text-[13px] text-[#FFFFFF] border-b border-[#0E144E]">
                  <td className="py-2.5 pr-3 font-bold text-[#9A9CA8]">{AMENITY_LABELS[key]}</td>
                  {selected.map((p) => {
                    const hit = nearest[String(p.id)]?.[key];
                    return (
                      <td key={p.id} className="py-2.5 px-3">
                        {amenityLoading && hit === undefined
                          ? '…'
                          : hit
                            ? `${hit.name} · ${formatDistance(hit.distanceM)}`
                            : '— none within 5 km'}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="type-spec text-[13px] text-[#FFFFFF]">
                <td className="py-2.5 pr-3 font-bold text-[#9A9CA8]">Location verified</td>
                {selected.map((p) => (
                  <td key={p.id} className="py-2.5 px-3">
                    {p.geocode_verified_at
                      ? new Date(p.geocode_verified_at).toLocaleDateString('en-CA')
                      : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <Link
              href={compareUrl(selected.map((p) => `c21-${p.id}`))}
              className="rounded-full bg-[#151C67] px-4 py-2 text-[12px] font-bold text-white hover:bg-[#151C67]"
            >
              Open full compare →
            </Link>
            <span className="type-spec text-[11px] text-[#9A9CA8]">
              Distances: straight-line, OpenStreetMap/Overpass. Prices: builder-published, subject to change.
            </span>
          </div>
        </div>
      )}
      {selected.length === 1 && (
        <p className="type-spec text-[13px] text-[#9A9CA8] mt-3">Select at least one more project to compare.</p>
      )}
    </div>
  );
}
