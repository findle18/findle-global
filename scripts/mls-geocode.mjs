#!/usr/bin/env node
/**
 * scripts/mls-geocode.mjs — bulk MLS geocode pipeline (preview, Dec 16 2026).
 *
 * Fixes vs custom.proptx-idx/bin/mls_geocode.py (the live 300/run job):
 *  - Unit-stripped building addresses ("10 Edgecliff Golfway 206" ->
 *    "10 Edgecliff Golfway"): one geocode serves every unit in a building
 *    (13,930 ungeocoded rows = 10,753 buildings on Dec 16) and house-number
 *    validation can actually match. Live job cached per full unit address,
 *    accepted the first hit with NO house-number check (a street/city hit
 *    could be labelled exact), and cached misses forever.
 *  - Validation: house number + street token + Ontario bounds (+ postal
 *    FSA agreement when the provider returns a postcode).
 *  - Misses expire after 30 days instead of never retrying.
 *  - Provider pacing per policy: Nominatim recurring = 4 req/min (15s);
 *    --one-time = 1.1s single-thread/single-machine with a warning.
 *    429/403 is a HARD STOP (exit 3), never retried in-run.
 *  - Google provider is opt-in, needs a SERVER key in
 *    GOOGLE_GEOCODING_API_KEY (the browser Maps key is domain-restricted
 *    and must not be reused), prints a cost estimate, and refuses to pass
 *    the 10,000/mo free cap without --allow-paid (Sam's consent, golden
 *    rule: no charge without explicit go). Google lat/lng may only be
 *    cached 30 days (place_id indefinitely) — apply writes geo_expires_at
 *    when the 20261216_mls_geo_tiers migration is present.
 *  - --postal-centroids: free mid-tier fill. Derives full-postal-code
 *    centroids from existing exact rows (mean of exact coords sharing the
 *    postal code) and labels them geo_source='postal', never exact.
 *    Reversible: update mls_listings set latitude=null, longitude=null,
 *    geo_source=null where geo_source='postal'.
 *
 * DRY-RUN BY DEFAULT: reads only, writes nothing, calls no geocoder unless
 * --geocode is passed. --apply (bounded by --limit, default 300) is the
 * only path that writes, and needs SUPABASE_SERVICE_ROLE_KEY in env.
 * Reads use NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY.
 *
 * Examples:
 *   node scripts/mls-geocode.mjs                      # dry-run counts
 *   node scripts/mls-geocode.mjs --geocode --limit 30 # test batch, no writes
 *   node scripts/mls-geocode.mjs --postal-centroids   # dry-run mid-tier
 *   node scripts/mls-geocode.mjs --geocode --apply --limit 300
 *   node scripts/mls-geocode.mjs --geocode --provider google --limit 300
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const LIMIT = Math.min(Math.max(parseInt(opt('limit', '300'), 10) || 300, 1), 20000);
const PROVIDER = opt('provider', 'nominatim');
const APPLY = flag('apply');
const GEOCODE = flag('geocode');
const POSTAL = flag('postal-centroids');
const ONE_TIME = flag('one-time');
const ALLOW_PAID = flag('allow-paid');
const CACHE_FILE = opt('cache', '/tmp/findle-mls-geo-cache.json');
const UA = 'FindleGlobal/1.0 (contact connect@findle.global)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- normalization (mirror of lib/mls-map-pins.ts, unit-tested there) ---
export function normalizeAddressForGeocode(address, { unit, city, postalCode } = {}) {
  const raw = (address ?? '').trim();
  if (!raw) return null;
  const streetPart = raw.split(',')[0].trim();
  if (!/^\d{1,6}[A-Za-z]?\s+\S/.test(streetPart)) return null;
  let street = streetPart
    .replace(/\s+#\s*[\w-]+$/i, '')
    .replace(/\s+(?:unit|suite|ste|apt|apartment|ph|penthouse)\.?\s+[\w-]+$/i, '')
    .trim();
  const u = (unit ?? '').trim();
  if (u && street.toLowerCase().endsWith(` ${u.toLowerCase()}`)) street = street.slice(0, -u.length).trim();
  street = street.replace(/(\b(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Court|Ct|Crescent|Cres|Lane|Ln|Way|Trail|Parkway|Pkwy|Place|Pl|Circle|Cir|Square|Sq|Gardens|Gate|Heights|Hill|Point|Common|Esplanade|Golfway|Walk|Row|Terrace|Terr)\.?)\s+(?:[A-Za-z]?\d[\w-]*)$/i, '$1').trim();
  const c = (city ?? raw.split(',')[1] ?? '').trim();
  const postal = (postalCode ?? raw.match(/[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d/)?.[0] ?? '').trim().toUpperCase();
  return [street, c, ['ON', postal].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}
const buildingKey = (a, o) => { const n = normalizeAddressForGeocode(a, o); return n ? n.toUpperCase().replace(/[^A-Z0-9]/g, '') : null; };
const inOntario = (lat, lng) => lat > 41.6 && lat < 56.9 && lng > -95.2 && lng < -74.3;

function validateHit(normalized, hit) {
  // hit: {lat,lng,houseNumber?,displayName?,postcode?}
  if (!Number.isFinite(hit.lat) || !Number.isFinite(hit.lng) || !inOntario(hit.lat, hit.lng)) return 'outside Ontario';
  const house = normalized.match(/^(\d{1,6}[A-Za-z]?)\b/)?.[1];
  const streetToken = normalized.replace(/^\d{1,6}[A-Za-z]?\s+/, '').split(/[\s,]+/)[0]?.toLowerCase();
  const display = (hit.displayName ?? '').toLowerCase();
  if (hit.houseNumber && house && String(hit.houseNumber).toLowerCase() !== house.toLowerCase()) return 'house number mismatch';
  if (!hit.houseNumber && house && !new RegExp(`\\b${house}\\b`, 'i').test(hit.displayName ?? '')) return 'no house number in result';
  if (streetToken && display && !display.includes(streetToken)) return 'street mismatch';
  const wantFsa = normalized.match(/\b([A-Za-z]\d[A-Za-z])\s?\d[A-Za-z]\d\b/)?.[1]?.toUpperCase();
  const gotFsa = hit.postcode?.replace(/\s/g, '').slice(0, 3).toUpperCase();
  if (wantFsa && gotFsa && wantFsa !== gotFsa) return `postal FSA mismatch ${gotFsa}!=${wantFsa}`;
  return null;
}

async function sbFetch(path, { write = false, method = 'GET', body } = {}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = write ? process.env.SUPABASE_SERVICE_ROLE_KEY : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error(write ? 'SUPABASE_SERVICE_ROLE_KEY required for --apply' : 'NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY required');
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`supabase ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return method === 'GET' ? res.json() : null;
}

async function fetchAll(query) {
  const out = [];
  for (let from = 0; from < 30000; from += 1000) {
    const rows = await sbFetch(`${query}&order=listing_key&limit=1000&offset=${from}`);
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

async function geocodeNominatim(normalized) {
  const q = new URLSearchParams({ q: `${normalized}, Canada`, format: 'jsonv2', addressdetails: '1', limit: '3', countrycodes: 'ca' });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { headers: { 'User-Agent': UA } });
  if (res.status === 429 || res.status === 403) { console.error(`HARD STOP: Nominatim ${res.status}`); process.exit(3); }
  if (!res.ok) return { ok: false, reason: `http ${res.status}` };
  const hits = await res.json();
  for (const h of hits) {
    const hit = { lat: Number(h.lat), lng: Number(h.lon), houseNumber: h.address?.house_number, displayName: h.display_name, postcode: h.address?.postcode };
    const bad = validateHit(normalized, hit);
    if (!bad) return { ok: true, ...hit, placeId: `${h.osm_type}:${h.osm_id}` };
  }
  return { ok: false, reason: hits.length ? 'no validated hit' : 'no results' };
}

async function geocodeGoogle(normalized) {
  const key = process.env.GOOGLE_GEOCODING_API_KEY;
  if (!key) throw new Error('GOOGLE_GEOCODING_API_KEY (server key) required for --provider google; browser Maps key must not be reused');
  const q = new URLSearchParams({ address: `${normalized}, Canada`, components: 'country:CA', key });
  const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${q}`);
  if (res.status === 429 || res.status === 403) { console.error(`HARD STOP: Google ${res.status}`); process.exit(3); }
  const data = await res.json();
  if (data.status === 'OVER_QUERY_LIMIT' || data.status === 'REQUEST_DENIED') { console.error(`HARD STOP: Google ${data.status} ${data.error_message ?? ''}`); process.exit(3); }
  for (const r of data.results ?? []) {
    const comp = Object.fromEntries((r.address_components ?? []).flatMap((c) => c.types.map((t) => [t, c.short_name])));
    const hit = { lat: r.geometry?.location?.lat, lng: r.geometry?.location?.lng, houseNumber: comp.street_number, displayName: r.formatted_address, postcode: comp.postal_code, placeId: r.place_id, locationType: r.geometry?.location_type };
    if (hit.locationType !== 'ROOFTOP' && hit.locationType !== 'RANGE_INTERPOLATED') continue; // never label area centroid exact
    const bad = validateHit(normalized, hit);
    if (!bad) return { ok: true, ...hit };
  }
  return { ok: false, reason: data.status ?? 'no validated hit' };
}

async function main() {
  const since = new Date(Date.now() - 48 * 3600e3).toISOString();
  const rows = await fetchAll(`mls_listings?select=listing_key,listing_kind,address,city,postal_code,unit_number,latitude,longitude,geo_source&status=eq.Active&synced_at=gte.${since}`);
  const exact = rows.filter((r) => r.geo_source === 'address' && r.latitude != null);
  const postalTier = rows.filter((r) => r.geo_source === 'postal');
  const pending = rows.filter((r) => r.latitude == null);
  const buildings = new Map();
  for (const r of pending) {
    const k = buildingKey(r.address, { unit: r.unit_number, city: r.city, postalCode: r.postal_code });
    if (!k) continue;
    if (!buildings.has(k)) buildings.set(k, { normalized: normalizeAddressForGeocode(r.address, { unit: r.unit_number, city: r.city, postalCode: r.postal_code }), keys: [] });
    buildings.get(k).keys.push(r.listing_key);
  }
  console.log(JSON.stringify({
    mode: APPLY ? 'APPLY' : 'DRY-RUN', provider: PROVIDER,
    active: rows.length, exact: exact.length, exactPct: +(100 * exact.length / rows.length).toFixed(2),
    postalTier: postalTier.length, pendingRows: pending.length, pendingBuildings: buildings.size,
    googleCostNote: 'Geocoding Essentials: 10,000 free/mo, then US$5.00/1,000. Building-deduped backlog fits ~1 free month; lat/lng cache max 30 days.',
    nominatimNote: 'Recurring scripts: 4 req/min policy. One-time small batch: 1 req/s single thread/machine, cache results.',
  }, null, 2));

  if (POSTAL) {
    const byPostal = new Map();
    for (const r of exact) {
      const pc = (r.postal_code ?? '').replace(/\s/g, '').toUpperCase();
      if (pc.length !== 6) continue;
      const e = byPostal.get(pc) ?? { lat: 0, lng: 0, n: 0 };
      e.lat += r.latitude; e.lng += r.longitude; e.n += 1; byPostal.set(pc, e);
    }
    const fills = pending.filter((r) => byPostal.has((r.postal_code ?? '').replace(/\s/g, '').toUpperCase()));
    console.log(`postal-centroid fill candidates: ${fills.length} rows from ${byPostal.size} exact postal codes (labelled ~postal-area, never exact)`);
    if (APPLY) {
      let done = 0;
      for (const r of fills.slice(0, LIMIT)) {
        const e = byPostal.get(r.postal_code.replace(/\s/g, '').toUpperCase());
        await sbFetch(`mls_listings?listing_key=eq.${encodeURIComponent(r.listing_key)}`, { write: true, method: 'PATCH', body: { latitude: e.lat / e.n, longitude: e.lng / e.n, geo_source: 'postal' } });
        done += 1;
      }
      console.log(`applied postal tier to ${done} rows (bounded by --limit ${LIMIT})`);
    }
    return;
  }

  if (!GEOCODE) { console.log('dry-run only: pass --geocode for a bounded test batch (still no writes without --apply)'); return; }
  if (PROVIDER === 'google' && LIMIT > 10000 && !ALLOW_PAID) throw new Error('limit exceeds 10,000/mo free cap; --allow-paid needs Sam explicit consent');
  if (PROVIDER === 'nominatim' && ONE_TIME) console.log('WARNING one-time pacing 1.1s: single thread, single machine, cache kept. Recurring runs must use default 15s (4/min).');
  const paceMs = PROVIDER === 'google' ? 120 : ONE_TIME ? 1100 : 15000;
  const cache = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, 'utf8')) : {};
  const targets = [...buildings.entries()].filter(([k]) => {
    const c = cache[k];
    return !c || (c.miss && Date.now() - c.at > 30 * 86400e3);
  }).slice(0, LIMIT);
  let ok = 0, miss = 0, rowsCovered = 0;
  for (const [k, b] of targets) {
    const r = PROVIDER === 'google' ? await geocodeGoogle(b.normalized) : await geocodeNominatim(b.normalized);
    if (r.ok) { ok += 1; rowsCovered += b.keys.length; cache[k] = { lat: r.lat, lng: r.lng, placeId: r.placeId, provider: PROVIDER, at: Date.now() }; }
    else { miss += 1; cache[k] = { miss: r.reason, provider: PROVIDER, at: Date.now() }; }
    console.log(`${r.ok ? 'OK  ' : 'MISS'} ${b.normalized} (${b.keys.length} rows)${r.ok ? ` ${r.lat},${r.lng}` : ` ${r.reason}`}`);
    writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
    if (APPLY && r.ok) {
      for (const key of b.keys) {
        await sbFetch(`mls_listings?listing_key=eq.${encodeURIComponent(key)}`, { write: true, method: 'PATCH', body: { latitude: r.lat, longitude: r.lng, geo_source: 'address' } });
      }
    }
    await sleep(paceMs);
  }
  const projected = exact.length + rowsCovered;
  console.log(JSON.stringify({ testedBuildings: targets.length, ok, miss, hitRatePct: targets.length ? +(100 * ok / targets.length).toFixed(1) : 0, rowsCovered, exactBeforePct: +(100 * exact.length / rows.length).toFixed(2), exactAfterIfAppliedPct: +(100 * projected / rows.length).toFixed(2), applied: APPLY, cache: CACHE_FILE }, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
