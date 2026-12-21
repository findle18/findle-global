"use client";

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { EXPLORE_FEATURES, EXPLORE_FEATURE_NOTES, EXPLORE_CONFIG_SOURCE } from '../../../lib/explore-config';
import { VERIFIED_PLANNED_DEVELOPMENTS } from '../../../lib/places';

/**
 * /admin/explore — Findle Explore geo admin dashboard.
 * Same auth gate as /admin/add-listing: Supabase session + app_metadata.role === 'admin'
 * (P0-1; user_metadata is user-editable and must never be used for authorization),
 * otherwise redirect to /admin/login. All reads/writes go through /api/admin/geo
 * with the session Bearer token; nothing here deletes or merges listings.
 *
 * Failed/unverified review data below is transcribed from
 * /tmp/findle_geo_inventory.json (geo agent, 2026-11-05): 2 failed, 26
 * unverified at that time (19 likely geocodable next batch, 7 ambiguous —
 * only the 7 ambiguous are named in the inventory; the 19 are not
 * individually listed). Live counts now come from /api/admin/geo (Phase D
 * §16: byBucket / addressOnly / noAddress / topMissingCities); the Nov 5
 * figures in this file's comments are history, not live state.
 */

interface GeoRow {
  id: string;
  title: string;
  city: string | null;
  selling_status: string | null;
  latitude: number | null;
  longitude: number | null;
  address_text: string | null;
  geocode_source: string | null;
  geocode_verified_at: string | null;
  geo_status: string | null;
}

const FAILED_GEOCODE = [
  {
    title: 'Townhomes of Little Rouge',
    address: '14 Thomas Wakeling Way, Markham, Ontario, Canada',
    reason: 'OSM knows the street only as type=construction with no house numbers mapped; street-centre fallback rejected per rules.',
  },
  {
    title: 'Merrydale Residences',
    address: '9810 Bathurst St, Vaughan, Ontario, Canada',
    reason: 'Nominatim returns only the Bathurst Street road geometry (no house number 9810); street-level fallback rejected per rules.',
  },
];

const AMBIGUOUS_UNVERIFIED = [
  '1989 Condos (number is a year, not an address)',
  '5 Peaks / 360 Condos (number only, no street)',
  '16 Mile Creek Homes (creek name, not an address)',
  '181 East Condos (suffix unclear: Eastern Ave?)',
  '1515 PARKWAY (likely Pickering Parkway, suffix not on file)',
  '95 Corporate Centre (business-park name, not a street address)',
];

const STATUS_OPTIONS = ['verified', 'missing', 'failed', 'unverified'] as const;

export default function AdminExplorePage() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [rows, setRows] = useState<GeoRow[]>([]);
  const [byStatus, setByStatus] = useState<Record<string, number>>({});
  const [addressOnly, setAddressOnly] = useState<number | null>(null);
  const [noAddress, setNoAddress] = useState<number | null>(null);
  const [topMissingCities, setTopMissingCities] = useState<{ city: string; count: number }[]>([]);
  const [total, setTotal] = useState(0);
  const [geoCacheRows, setGeoCacheRows] = useState<number | null>(null);
  const [savedPlacesRows, setSavedPlacesRows] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) { router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
      const params = new URLSearchParams();
      // 'address-only' is a queue bucket, not a geo_status value — the API
      // filters it from the fetched rows (Phase D §16).
      if (statusFilter === 'address-only') params.set('bucket', 'address-only');
      else if (statusFilter !== 'all') params.set('status', statusFilter);
      if (cityFilter !== 'all') params.set('city', cityFilter);
      const res = await fetch(`/api/admin/geo?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Geo admin load failed (${res.status})`);
      setRows(body.rows ?? []);
      setByStatus(body.byStatus ?? {});
      setAddressOnly(body.addressOnly ?? null);
      setNoAddress(body.noAddress ?? null);
      setTopMissingCities(body.topMissingCities ?? []);
      setTotal(body.total ?? 0);
      setGeoCacheRows(body.geoCacheRows ?? null);
      setSavedPlacesRows(body.savedPlacesRows ?? null);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Load failed.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, cityFilter, router]);

  useEffect(() => {
    async function checkAdminAuth() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !isAdmin(user)) {
        router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
        return;
      }
      setAuthed(true);
    }
    checkAdminAuth();
  }, [router]);

  useEffect(() => {
    if (authed) load();
  }, [authed, load]);

  const cities = [...new Set(rows.map((r) => r.city).filter(Boolean) as string[])].sort();
  const visible = rows.filter((r) =>
    search.trim() === '' || r.title.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const startEdit = (row: GeoRow) => {
    setEditingId(row.id);
    setEditLat(row.latitude != null ? String(row.latitude) : '');
    setEditLng(row.longitude != null ? String(row.longitude) : '');
    setEditAddress(row.address_text ?? '');
    setSuccessMsg(null);
    setErrorMsg(null);
  };

  const saveEdit = async (row: GeoRow) => {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/admin/geo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'correct-coords',
          id: row.id,
          latitude: Number(editLat),
          longitude: Number(editLng),
          address_text: editAddress,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Save failed (${res.status})`);
      setSuccessMsg(`✓ ${row.title} — coordinates verified (manual-admin).`);
      setEditingId(null);
      load();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#030305] text-slate-100 font-mono flex items-center justify-center">
        <p className="text-xs tracking-widest text-slate-500">CHECKING ADMIN CLEARANCE…</p>
      </div>
    );
  }

  const stat = (label: string, value: number | string, tone: string) => (
    <div className="bg-slate-950 border border-slate-900 rounded-2xl px-5 py-4">
      <div className="text-[10px] tracking-widest text-slate-500 uppercase">{label}</div>
      <div className={`text-2xl font-black mt-1 ${tone}`}>{value}</div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#030305] text-slate-100 font-mono selection:bg-purple-600">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <header className="mb-8 border-b border-slate-800/60 pb-6 flex items-center justify-between">
          <div>
            <span className="text-[10px] tracking-widest text-purple-400 font-bold uppercase">// ADMIN_PANEL</span>
            <h1 className="text-2xl font-black text-white uppercase mt-1 tracking-wider">Explore — Geo Admin</h1>
            <p className="text-[11px] text-slate-500 mt-2">MAP PINS · GEOCODING · FEATURE FLAGS — c21_portal_listings (no deletes/merges here)</p>
          </div>
          <div className="flex items-center gap-4">
            <a href="/admin/add-listing" className="text-[10px] tracking-widest uppercase text-emerald-400 hover:text-emerald-300">Add Listing →</a>
            <button type="button" onClick={() => router.push('/portal')} className="text-[10px] tracking-widest uppercase text-slate-500 hover:text-white">← Back to Portal</button>
          </div>
        </header>

        {errorMsg && (
          <div className="mb-6 p-3 bg-red-950/30 border border-red-500/30 rounded-xl text-[11px] text-red-400 text-center tracking-wide uppercase">{errorMsg}</div>
        )}
        {successMsg && (
          <div className="mb-6 p-3 bg-emerald-950/30 border border-emerald-500/30 rounded-xl text-[11px] text-emerald-400 text-center tracking-wide uppercase">{successMsg}</div>
        )}

        {/* Counts — all live from /api/admin/geo (Phase D §16). */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
          {stat('Total projects', total, 'text-white')}
          {stat('Verified pins', byStatus.verified ?? 0, 'text-emerald-400')}
          {stat('Missing geo', byStatus.missing ?? 0, 'text-amber-400')}
          {stat('Failed', byStatus.failed ?? 0, 'text-red-400')}
          {stat('Unverified', byStatus.unverified ?? 0, 'text-slate-300')}
          {stat('Address only', addressOnly ?? '—', 'text-sky-400')}
        </div>
        <p className="text-[11px] text-slate-500 mb-8 -mt-4">
          {noAddress !== null && total > 0
            ? `${noAddress} of ${total} rows (${Math.round((noAddress / total) * 100)}%) have no street address on file at all — they can never get a project pin without builder/portal address research. `
            : 'No-address count loading… '}
          “Address only” = street address on file but no coordinates and no failed attempt — the geocode-candidate queue. Intersections must NOT be geocoded as pins. (Live counts, {new Date().toLocaleDateString('en-CA')} load.)
        </p>

        {/* Filters + table */}
        <section className="mb-10">
          <h2 className="text-sm font-black uppercase tracking-widest text-white mb-4">// Projects by geo status</h2>
          <div className="flex flex-wrap gap-3 mb-4">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-slate-900/40 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white">
              <option value="all">All statuses</option>
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s} ({byStatus[s] ?? 0})</option>)}
              <option value="address-only">address-only — geocode candidates ({addressOnly ?? 0})</option>
            </select>
            <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="bg-slate-900/40 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white">
              <option value="all">All cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title…" className="bg-slate-900/40 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 flex-1 min-w-[180px]" />
            <button type="button" onClick={load} className="px-4 py-2 rounded-xl border border-slate-800 text-[11px] tracking-widest uppercase text-slate-300 hover:text-white">Refresh ↻</button>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500 py-8 text-center">LOADING…</p>
          ) : visible.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">NO PROJECTS MATCH THESE FILTERS</p>
          ) : (
            <div className="space-y-3">
              <p className="text-[10px] tracking-widest text-slate-500 uppercase">// {visible.length} ROWS SHOWN (max 1000 per load)</p>
              {visible.map((row) => (
                <div key={row.id} className="bg-slate-950 border border-slate-800 rounded-xl px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white uppercase tracking-wide truncate">{row.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5 uppercase">
                        {row.city ?? '—'} · {row.selling_status ?? '—'} · {row.geo_status ?? 'unverified'}
                        {row.latitude != null && row.longitude != null ? ` · ${row.latitude}, ${row.longitude}` : ' · no coords'}
                      </div>
                      {row.address_text && <div className="text-[11px] text-slate-400 mt-1">{row.address_text}{row.geocode_source ? ` — ${row.geocode_source}` : ''}{row.geocode_verified_at ? ` · ${new Date(row.geocode_verified_at).toLocaleDateString('en-CA')}` : ''}</div>}
                    </div>
                    {editingId !== row.id && (
                      <button type="button" onClick={() => startEdit(row)} className="shrink-0 px-3 py-2 rounded-lg border border-purple-500/40 bg-purple-950/20 text-purple-300 hover:bg-purple-600 hover:text-white text-[10px] tracking-widest uppercase">Correct coords →</button>
                    )}
                  </div>
                  {editingId === row.id && (
                    <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                          <span className="block text-[10px] uppercase tracking-widest text-slate-400 mb-1">Latitude (-90..90, Ontario 41.6..56.9)</span>
                          <input value={editLat} onChange={(e) => setEditLat(e.target.value)} inputMode="decimal" className="w-full bg-slate-900/40 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white" />
                        </label>
                        <label className="block">
                          <span className="block text-[10px] uppercase tracking-widest text-slate-400 mb-1">Longitude (-180..180, Ontario -95.2..-74.3)</span>
                          <input value={editLng} onChange={(e) => setEditLng(e.target.value)} inputMode="decimal" className="w-full bg-slate-900/40 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white" />
                        </label>
                      </div>
                      <label className="block">
                        <span className="block text-[10px] uppercase tracking-widest text-slate-400 mb-1">Verified street address * (house number + street + city — city-centre guesses rejected)</span>
                        <input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} placeholder="e.g. 101 Spadina Ave, Toronto, Ontario, Canada" className="w-full bg-slate-900/40 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600" />
                      </label>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => saveEdit(row)} disabled={saving} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold tracking-widest uppercase disabled:opacity-50">
                          {saving ? 'SAVING…' : 'Save as verified (manual-admin)'}
                        </button>
                        <button type="button" onClick={() => setEditingId(null)} className="px-4 py-2 rounded-lg border border-slate-800 text-[11px] tracking-widest uppercase text-slate-400 hover:text-white">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Failed geocoding review ({byStatus.failed ?? 0} live) */}
        <section className="mb-10">
          <h2 className="text-sm font-black uppercase tracking-widest text-white mb-4">// Failed geocoding — review (2)</h2>
          {FAILED_GEOCODE.map((f) => (
            <div key={f.title} className="bg-red-950/20 border border-red-500/30 rounded-xl px-5 py-4 mb-3">
              <div className="text-sm font-bold text-red-300">{f.title}</div>
              <div className="text-[11px] text-slate-400 mt-1">{f.address}</div>
              <div className="text-[11px] text-slate-300 mt-2">{f.reason}</div>
              <div className="text-[11px] text-slate-500 mt-2">Next step: confirm the real street address with the builder/portal, then correct coords above. Do not fall back to a street- or city-centre pin.</div>
            </div>
          ))}
          <h3 className="text-xs font-black uppercase tracking-widest text-slate-300 mt-6 mb-3">Unverified — needs human check ({byStatus.unverified ?? 0} live)</h3>
          <p className="text-[11px] text-slate-400 leading-relaxed mb-3">
            The Nov 5, 2026 inventory counted 26 unverified, 19 of them likely geocodable in the next batch (not individually named); 7 are ambiguous and need a human check:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-[11px] text-slate-300">
            {AMBIGUOUS_UNVERIFIED.map((a) => <li key={a}>{a}</li>)}
          </ul>
          <p className="text-[11px] text-slate-500 mt-3">Live unverified rows are in the table above — filter by status “unverified”.</p>
        </section>

        {/* Missing geo */}
        <section className="mb-10">
          <h2 className="text-sm font-black uppercase tracking-widest text-white mb-4">// Missing geo info ({byStatus.missing ?? 0} + {byStatus.unverified ?? 0} unverified)</h2>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            “Missing” = no street address on file, so no pin is possible. Largest missing counts by city (live): {topMissingCities.length > 0 ? topMissingCities.map((c) => `${c.city} (${c.count})`).join(', ') : 'loading…'}. Brampton and Oakville still have zero verified street addresses — only intersections (e.g. “Mississauga Rd &amp; Steeles Ave W”) or project names. Filter the table by status “missing” to work through them; each needs a builder/portal address before it can be verified.
          </p>
          <p className="text-[11px] text-slate-500 mt-2">Saved places (user pins): {savedPlacesRows ?? '—'} rows in findle_saved_places.</p>
        </section>

        {/* Feature flags */}
        <section className="mb-10">
          <h2 className="text-sm font-black uppercase tracking-widest text-white mb-4">// Feature availability</h2>
          <p className="text-[11px] text-slate-400 leading-relaxed mb-3">
            Flags live in <span className="text-slate-200">{EXPLORE_CONFIG_SOURCE}</span> — a server-side constant, not a database table (no explore-config table exists). To change a flag, edit that file and redeploy. The values below are read-only here by design.
          </p>
          <div className="space-y-2">
            {(Object.keys(EXPLORE_FEATURES) as (keyof typeof EXPLORE_FEATURES)[]).map((flag) => (
              <div key={flag} className="flex items-start justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl px-5 py-3">
                <div>
                  <div className="text-xs font-bold text-white">{flag}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{EXPLORE_FEATURE_NOTES[flag]}</div>
                </div>
                <span className={`shrink-0 text-[10px] font-bold tracking-widest px-3 py-1.5 rounded-full ${EXPLORE_FEATURES[flag] ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-500/40' : 'bg-slate-900 text-slate-400 border border-slate-700'}`}>
                  {EXPLORE_FEATURES[flag] ? 'ON' : 'OFF'}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Planned developments */}
        <section className="mb-10">
          <h2 className="text-sm font-black uppercase tracking-widest text-white mb-4">// Verify proposed developments ({VERIFIED_PLANNED_DEVELOPMENTS.length})</h2>
          {VERIFIED_PLANNED_DEVELOPMENTS.length === 0 ? (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              No verified planned developments listed — the list in lib/places.ts (VERIFIED_PLANNED_DEVELOPMENTS) is empty by design. Nothing may be shown without a real source + date. When a verified item is added to that list, its approve/reject decision is recorded in /tmp/findle_explore_decisions.log via POST /api/admin/geo (action: planned-decision).
            </p>
          ) : (
            <p className="text-[11px] text-slate-400">Approve/reject controls render here when verified items exist.</p>
          )}
        </section>

        {/* Mapping API usage */}
        <section className="mb-4">
          <h2 className="text-sm font-black uppercase tracking-widest text-white mb-4">// Mapping API usage / errors</h2>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Geo cache rows (findle_geo_cache): {geoCacheRows ?? '—'} · Saved places: {savedPlacesRows ?? '—'} · Verified pins served by /api/geo: {byStatus.verified ?? 0}.
          </p>
          <p className="text-[11px] text-amber-400/90 leading-relaxed mt-2">
            Usage logging not yet wired — see server logs. Per-call Overpass/OSRM counts, error rates and latency are not recorded anywhere yet; /api/places only keeps a 10-minute in-memory cache (not exposed).
          </p>
        </section>
      </div>
    </div>
  );
}
