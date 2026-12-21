'use client';

import { useState } from 'react';
import type { PlaceCategoryId } from '../../../lib/places';
import { CATEGORY_BY_ID, formatDistance } from '../../../lib/places';

export interface ExploreAiProject {
  id: string;
  title: string;
  city?: string | null;
  price_text?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distanceToLandmarkM?: number;
  geocode_verified_at?: string | null;
}

interface ExploreAiPlace {
  id: string;
  name: string;
  category: PlaceCategoryId;
  latitude: number;
  longitude: number;
  distanceM: number;
  address?: string | null;
}

interface ExploreAiResponse {
  answer: string;
  intent?: {
    category?: string | null;
    radiusKm?: number;
    maxPrice?: number | null;
    city?: string | null;
    destination?: string | null;
    propertyType?: string | null;
    driveMinutes?: number | null;
  };
  places?: ExploreAiPlace[];
  projects?: ExploreAiProject[];
  compared?: Array<{
    id: string;
    title: string;
    city?: string | null;
    price_text?: string | null;
    geocode_verified_at?: string | null;
    nearest?: Record<string, { name: string; distanceM: number } | null>;
  }>;
  landmark?: { lat: number; lng: number; displayName: string; label?: string | null };
  sources?: string[];
  fetchedAt?: string;
  error?: string;
}

const SUGGESTIONS = [
  'Closest GO station?',
  'Grocery stores within 5 km?',
  'Condos under $700k',
  'Projects near Square One',
  'Townhomes within 20 min of a GO station',
  'Projects near parks in Oakville',
];

/**
 * AiNeighbourhoodPanel — ask about the neighbourhood in plain language.
 * Answers come only from /api/explore-ai (Overpass + Findle records +
 * OSRM); when data is unavailable the API says so explicitly and this
 * panel shows that verbatim — nothing is invented client-side.
 */
export default function AiNeighbourhoodPanel({
  projectId,
  lat,
  lng,
}: {
  projectId: string;
  lat: number;
  lng: number;
}) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExploreAiResponse | null>(null);

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || loading) return;
    setQuestion(text);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/explore-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, lat, lng, question: text, radiusKm: 5 }),
      });
      const data = (await res.json()) as ExploreAiResponse;
      if (!res.ok) throw new Error(data.error || `Ask failed (${res.status})`);
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not ask Findle. Please try again.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="border-t border-[#263C6D] px-5 sm:px-7 py-5">
      <h4 className="type-h3 text-[16px] text-[#FFFFFF] mb-1">Ask Findle about the neighbourhood </h4>
      <p className="type-spec text-[12px] text-[#9A9CA8] mb-3">
        Plain questions, grounded answers — nearby places from OpenStreetMap, projects from
        Findle records, drive times from OSRM. No invented places or prices.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder='Try “Closest GO station?” or “Condos under $700k”'
          aria-label="Ask about the neighbourhood"
          className="flex-1 rounded-full border border-[#263C6D] bg-[#0E144E] px-4 py-2.5 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7] focus:ring-2 focus:ring-[#42E5F7]/40 placeholder:text-[#9A9CA8]"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="rounded-full bg-[#151C67] hover:bg-[#151C67] disabled:opacity-50 px-5 py-2.5 text-[13px] font-bold text-white"
        >
          {loading ? 'Thinking…' : 'Ask'}
        </button>
      </form>
      <div className="flex flex-wrap gap-2 mt-3">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => ask(s)}
            disabled={loading}
            className="rounded-full border border-[#263C6D] bg-[#060D36] px-3 py-1.5 text-[12px] font-bold text-[#D9D9D9] hover:border-[#42E5F7] disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="type-spec text-[13px] text-[#F19494] bg-[#33121C] border border-[#6E2434] rounded-2xl px-4 py-3 mt-4">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-4 bg-[#141B52] border border-[#466BA4] rounded-2xl px-4 py-4">
          <p className="type-spec text-[14px] text-[#FFFFFF] leading-relaxed whitespace-pre-line">{result.answer}</p>

          {result.places && result.places.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {result.places.map((p) => (
                <li key={p.id} className="type-spec text-[13px] text-[#D9D9D9]">
                  <span className="mr-1.5">{CATEGORY_BY_ID[p.category]?.icon ?? 'Pl'}</span>
                  <strong>{p.name}</strong> · {formatDistance(p.distanceM)}
                  {p.address ? ` · ${p.address}` : ''}
                </li>
              ))}
            </ul>
          )}

          {result.projects && result.projects.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {result.projects.map((p) => (
                <li key={p.id} className="type-spec text-[13px] text-[#D9D9D9]">
                  <strong>{p.title}</strong> · {p.city ?? 'Ontario'}
                  {p.price_text ? ` · ${p.price_text}` : ''}
                  {typeof p.distanceToLandmarkM === 'number'
                    ? ` · ${(p.distanceToLandmarkM / 1000).toFixed(1)} km from ${result.landmark?.label ?? 'landmark'}`
                    : ''}
                </li>
              ))}
            </ul>
          )}

          {result.compared && result.compared.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {result.compared.map((c) => (
                <li key={c.id} className="type-spec text-[13px] text-[#D9D9D9]">
                  <strong>{c.title}</strong> · {c.city ?? 'Ontario'}
                  {c.price_text ? ` · ${c.price_text}` : ''}
                  {c.nearest
                    ? ` — school ${c.nearest.schools ? `${c.nearest.schools.name} (${(c.nearest.schools.distanceM / 1000).toFixed(1)} km)` : 'none ≤5 km'}; grocery ${c.nearest.grocery ? `${c.nearest.grocery.name} (${(c.nearest.grocery.distanceM / 1000).toFixed(1)} km)` : 'none ≤5 km'}; GO/rail ${c.nearest['go-rail'] ? `${c.nearest['go-rail'].name} (${(c.nearest['go-rail'].distanceM / 1000).toFixed(1)} km)` : 'none ≤5 km'}`
                    : ''}
                </li>
              ))}
            </ul>
          )}

          <p className="type-spec text-[11px] text-[#9A9CA8] mt-3">
            Sources: {(result.sources ?? []).join(' · ') || 'Findle records'}
            {result.fetchedAt ? ` · Checked ${new Date(result.fetchedAt).toLocaleString('en-CA')}` : ''}
            {result.projects?.some((p) => p.geocode_verified_at)
              ? ` · Project locations verified ${new Date(
                  result.projects.find((p) => p.geocode_verified_at)?.geocode_verified_at as string,
                ).toLocaleDateString('en-CA')}`
              : ''}
          </p>
        </div>
      )}
    </div>
  );
}
