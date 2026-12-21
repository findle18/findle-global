#!/usr/bin/env node
// Map health check — Dec 16, 2026 blank-map incident.
// Verifies every link in the chain that can blank a Findle map:
// worker file, tile styles (all fallbacks), a real tile, pins API.
// Exit 1 + "MAP_ALERT" line on any failure so cron/alerts can fire.
// Usage: node scripts/map-health-check.mjs [baseUrl]
const base = (process.argv[2] || 'https://www.findle.global').replace(/\/$/, '');
const checks = [
  ['worker', `${base}/maplibre-gl-worker.mjs`],
  ['style-positron', 'https://tiles.openfreemap.org/styles/positron'],
  ['style-bright', 'https://tiles.openfreemap.org/styles/bright'],
  ['style-liberty', 'https://tiles.openfreemap.org/styles/liberty'],
  ['osm-tile', 'https://tile.openstreetmap.org/9/142/186.png'],
];
let failed = 0;
for (const [name, url] of checks) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'FindleMapHealth/1.0' } });
    const ok = r.ok && (await r.arrayBuffer()).byteLength > 100;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${r.status}`);
    if (!ok) failed++;
  } catch (e) { console.log(`FAIL ${name} ${e.message}`); failed++; }
}
try {
  const d = await (await fetch(`${base}/api/mls/map?kind=sale`)).json();
  const n = d.features?.length ?? 0;
  console.log(`${n > 0 ? 'OK  ' : 'FAIL'} pins-api features=${n}`);
  if (!n) failed++;
} catch (e) { console.log(`FAIL pins-api ${e.message}`); failed++; }
if (failed) { console.log(`MAP_ALERT ${failed} map health check(s) failed for ${base}`); process.exit(1); }
console.log('MAP_HEALTH_OK');
