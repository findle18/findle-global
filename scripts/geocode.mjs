#!/usr/bin/env node
/**
 * scripts/geocode.mjs — batch-geocode Findle projects with verified street
 * addresses via Nominatim (OpenStreetMap), 1 request/second.
 *
 * Canonical geocode logic lives in lib/geo.ts (TypeScript). This script is
 * plain Node so it runs without a TS runtime; the validation rules here
 * mirror lib/geo.ts exactly:
 *   - only addresses with a house number + street name are attempted;
 *   - a hit is accepted only if Nominatim returns the same house number
 *     (addressdetails.house_number or display_name) AND the point lies
 *     inside the Ontario bounding box;
 *   - city-centre / street-level fallbacks are rejected, never stored.
 *
 * Writes (no DB writes from this script — apply the SQL separately):
 *   /tmp/findle_geocode_results.json — per-project results
 *   /tmp/findle_geocode_updates.sql — UPDATE + findle_geo_cache INSERTs
 *     to apply with the Supabase Management API (sb_api.py database/query).
 *
 * Usage: node scripts/geocode.mjs
 * No keys, tokens or credentials are used or written anywhere here.
 */

import { writeFileSync } from 'node:fs';

const USER_AGENT = 'FindleGlobal/1.0 (contact connect@findle.global)';
const MIN_INTERVAL_MS = 1100;
const ONTARIO_BBOX = { minLat: 41.6, maxLat: 56.9, minLng: -95.2, maxLng: -74.3 };

// Verified street addresses only — each was read out of the listing's
// title / neighborhood / highlights in Supabase (c21_portal_listings).
// Brampton and Oakville have NO verified street address on file for any
// listing (only intersections such as "Mississauga Rd & Steeles Ave W"),
// so no project from those cities appears here. That is a data gap, not
// a reason to fall back to a city-centre pin.
const CANDIDATES = [
  { id: '7b5914b1-91d6-44cc-8965-a73291542a8e', title: '101 Spadina', city: 'Toronto', type: 'condo', status: 'Selling Now', address: '101 Spadina Ave, Toronto, Ontario, Canada' },
  { id: '3f4b7c3d-c29f-4290-bbf3-ffd086c1a6fe', title: '10 Prince Arthur Condos', city: 'Toronto', type: 'condo', status: 'Selling Now', address: '10 Prince Arthur Ave, Toronto, Ontario, Canada' },
  { id: '3c0702d7-bb54-46ed-88c6-a8f5b4bc3794', title: '123 Portland Condos', city: 'Toronto', type: 'condo', status: 'Selling Now', address: '123 Portland St, Toronto, Ontario, Canada' },
  { id: '5599682e-41b7-433a-9a2e-ad3a90d7e7d1', title: '134 Parliament', city: 'Toronto', type: 'condo', status: 'Coming soon', address: '134 Parliament St, Toronto, Ontario, Canada' },
  { id: 'd601b978-9787-43e7-9cee-8926eec41079', title: '136 Broadway Avenue Condos', city: 'Toronto', type: 'condo', status: 'Launching Soon', address: '136 Broadway Ave, Toronto, Ontario, Canada' },
  { id: '97c15686-04c6-43a8-9c28-9339872d21b5', title: '1802 Bayview Avenue Condos', city: 'Toronto', type: 'condo', status: 'Launching Soon', address: '1802 Bayview Ave, Toronto, Ontario, Canada' },
  { id: '64be7aec-c0dc-4aad-a09a-1315e6999c6d', title: '321 Davenport Condos', city: 'Toronto', type: 'condo', status: 'Selling Now', address: '321 Davenport Rd, Toronto, Ontario, Canada' },
  { id: '0b1e0587-a6a4-4123-8ae6-050dbc23e8c1', title: '399 Yonge Street', city: 'Toronto', type: 'condo', status: 'Launching Soon', address: '399 Yonge St, Toronto, Ontario, Canada' },
  { id: '280f1478-5537-49d3-aeb3-dad78b476c22', title: '400 King West Condos', city: 'Toronto', type: 'condo', status: 'Selling Now', address: '400 King St W, Toronto, Ontario, Canada' },
  { id: 'b8024065-7294-40d8-9a37-43f01a13cbf1', title: '83 Bloor Street West Condos', city: 'Toronto', type: 'condo', status: 'Launching Soon', address: '83 Bloor St W, Toronto, Ontario, Canada' },
  { id: 'cd3b8886-68c3-40df-913d-c8d090e82904', title: '888 Dupont Street Condos', city: 'Toronto', type: 'condo', status: 'Launching Soon', address: '888 Dupont St, Toronto, Ontario, Canada' },
  { id: '5a6994bf-0a82-4ed0-a643-c4d42a0ff019', title: 'Elektra', city: 'Toronto', type: 'condo', status: 'Coming soon', address: '212 Dundas St E, Toronto, Ontario, Canada' },
  { id: '8956e603-169b-4fbc-9c18-215706b40bd4', title: 'The Riv', city: 'Toronto', type: 'condo', status: 'Coming soon', address: '93 River St, Toronto, Ontario, Canada' },
  { id: 'd1de5e30-8998-4df7-9a7d-fee607e0ebac', title: '8 Temple', city: 'Toronto', type: 'condo', status: 'Selling Now', address: '8 Temple Ave, Toronto, Ontario, Canada' },
  { id: 'c51f9e07-0c0f-4969-b77f-97fd0cc90dcb', title: '28 Eastern Condos', city: 'Toronto', type: 'condo', status: 'Selling Now', address: '28 Eastern Ave, Toronto, Ontario, Canada' },
  { id: 'aef39e54-d0fa-4d17-9c20-91d123a48e55', title: 'Townhomes of Little Rouge', city: 'Markham', type: 'towns', status: 'ACTIVE', address: '14 Thomas Wakeling Way, Markham, Ontario, Canada' },
  { id: 'ae136ad5-161b-42b6-a694-11e43f8bcd3f', title: '46 On Main Condos', city: 'Markham', type: 'condo', status: 'Selling Now', address: '46 Main Street, Markham, Ontario, Canada' },
  { id: 'dfedf3af-a399-4818-877d-51eb7d042204', title: 'Derry Lane', city: 'Mississauga', type: 'towns', status: 'Selling', address: '376 Derry Rd W, Mississauga, Ontario, Canada' },
  { id: 'db9cafb9-5297-4861-8bc3-6aaaba8f69c8', title: 'Meadowvale Brooks', city: 'Mississauga', type: 'towns', status: 'Selling', address: '358 Derry Rd W, Mississauga, Ontario, Canada' },
  { id: '939623b8-8d99-4262-9b40-b6d44eafb456', title: 'Merrydale Residences', city: 'Vaughan', type: 'condo', status: 'Selling', address: '9810 Bathurst St, Vaughan, Ontario, Canada' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/'/g, "''");

async function geocodeOne(address) {
  const houseNumber = address.match(/^\s*(\d{1,5})\b/)?.[1];
  if (!houseNumber) return { ok: false, reason: 'no house number in address' };
  const url =
    'https://nominatim.openstreetmap.org/search?' +
    new URLSearchParams({ q: address, format: 'jsonv2', addressdetails: '1', limit: '3', countrycodes: 'ca' });
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) return { ok: false, reason: `nominatim http ${res.status}` };
  const hits = await res.json();
  for (const hit of hits) {
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < ONTARIO_BBOX.minLat || lat > ONTARIO_BBOX.maxLat || lng < ONTARIO_BBOX.minLng || lng > ONTARIO_BBOX.maxLng) continue;
    const hitHouse = hit.address?.house_number;
    const displayHasNumber = new RegExp(`\\b${houseNumber}\\b`).test(hit.display_name);
    if (hitHouse !== houseNumber && !displayHasNumber) continue;
    return {
      ok: true,
      lat,
      lng,
      displayName: hit.display_name,
      placeId: `${hit.osm_type}:${hit.osm_id}`,
      osmType: hit.osm_type,
      osmId: hit.osm_id,
    };
  }
  return { ok: false, reason: 'no hit with matching house number inside Ontario' };
}

async function main() {
  const results = [];
  let lastCall = 0;
  for (const c of CANDIDATES) {
    const waitMs = Math.max(0, lastCall + MIN_INTERVAL_MS - Date.now());
    if (waitMs > 0) await sleep(waitMs);
    lastCall = Date.now();
    let r;
    try {
      r = await geocodeOne(c.address);
    } catch (e) {
      r = { ok: false, reason: `fetch error: ${e.message}` };
    }
    const entry = { ...c, ...r, verifiedAt: new Date().toISOString(), source: 'nominatim' };
    results.push(entry);
    console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${c.title} (${c.city}) — ${r.ok ? `${r.lat}, ${r.lng} | ${r.displayName}` : r.reason}`);
  }

  const verifiedAt = new Date().toISOString();
  const sql = [];
  for (const r of results) {
    if (r.ok) {
      sql.push(
        `update public.c21_portal_listings set latitude = ${r.lat}, longitude = ${r.lng}, ` +
        `geocode_source = 'nominatim', geocode_verified_at = '${verifiedAt}', ` +
        `address_text = '${esc(r.address)}', geo_status = 'verified' where id = '${r.id}';`,
      );
      sql.push(
        `insert into public.findle_geo_cache (place_id, name, category, lat, lng, address, source) ` +
        `values ('nominatim:${r.osmType}:${r.osmId}', '${esc(r.title)}', 'project', ${r.lat}, ${r.lng}, '${esc(r.displayName)}', 'nominatim') ` +
        `on conflict (place_id) do update set lat = excluded.lat, lng = excluded.lng, address = excluded.address, fetched_at = now();`,
      );
    } else {
      sql.push(
        `update public.c21_portal_listings set geo_status = 'failed', geocode_source = 'nominatim', ` +
        `geocode_verified_at = '${verifiedAt}' where id = '${r.id}';`,
      );
    }
  }
  writeFileSync('/tmp/findle_geocode_results.json', JSON.stringify({ generatedAt: verifiedAt, results }, null, 2));
  writeFileSync('/tmp/findle_geocode_updates.sql', sql.join('\n') + '\n');
  const okCount = results.filter((r) => r.ok).length;
  console.log(`\n${okCount}/${results.length} verified. Results: /tmp/findle_geocode_results.json, SQL: /tmp/findle_geocode_updates.sql`);
}

main();
