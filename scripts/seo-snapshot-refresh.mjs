#!/usr/bin/env node
// scripts/seo-snapshot-refresh.mjs — refresh the last-known-good
// sitemap snapshot + regression baseline from VERIFIED production
// (SEO indexing system, Dec 21, 2026).
//
// Run only after a production deploy has been verified live (counts,
// named projects, sample URLs). It refuses to snapshot a site whose
// counts fail the regression gate against the current baseline, so a
// broken deploy can never become the new "known good".
//
// Usage: node scripts/seo-snapshot-refresh.mjs [--base https://www.findle.global] [--force]
// --force is for documented intentional removals only; record why in
// the commit message.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PARTS = ['projects', 'cities', 'landings', 'developers', 'guides', 'blog', 'tools', 'pages'];
const baseIdx = process.argv.indexOf('--base');
const base = (baseIdx >= 0 ? process.argv[baseIdx + 1] : 'https://www.findle.global').replace(/\/$/, '');
const force = process.argv.includes('--force');
const today = new Date().toISOString().slice(0, 10);

const baseline = JSON.parse(readFileSync(join(root, 'data/seo-baseline.json'), 'utf8'));
const parts = {};
for (const part of PARTS) {
  const res = await fetch(`${base}/sitemap/${part}.xml`, {
    signal: AbortSignal.timeout(30_000),
    headers: { 'user-agent': 'Findle-SEO-Snapshot/1.0' },
  });
  if (res.status !== 200) throw new Error(`${part}: HTTP ${res.status} — refusing to snapshot`);
  const xml = await res.text();
  const entries = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)]
    .map((m) => ({ url: m[1], lastModified: (m[2] || today).slice(0, 10) }))
    .filter((e) => e.url.startsWith('https://www.findle.global') && !e.url.includes('?'));
  if (entries.length === 0) throw new Error(`${part}: empty — refusing to snapshot`);
  const baseCount = baseline.counts[part] ?? 0;
  const declinePct = baseCount > 0 ? ((baseCount - entries.length) / baseCount) * 100 : 0;
  if (declinePct >= 20 && !force) {
    throw new Error(
      `${part}: ${baseCount} -> ${entries.length} (${declinePct.toFixed(1)}% decline) — refusing to make a shrunk sitemap the known-good. Investigate, or document the intentional removal and re-run with --force.`,
    );
  }
  parts[part] = entries;
  console.log(`${part}: ${entries.length}`);
}

writeFileSync(
  join(root, 'data/seo-sitemap-snapshot.json'),
  JSON.stringify({
    generatedAt: today,
    source: `Live production sitemaps captured ${today} from ${base} after verified deploy. Last-known-good fallback only: served when fresh generation fails, is empty, or shrinks >=20% without a documented override. Refresh with scripts/seo-snapshot-refresh.mjs after verified production changes.`,
    parts,
  }),
);
const counts = Object.fromEntries(PARTS.map((p) => [p, parts[p].length]));
writeFileSync(
  join(root, 'data/seo-baseline.json'),
  JSON.stringify({
    capturedAt: today,
    source: `Live production sitemap counts ${today} (verified deploy). Pre-deploy regression baseline: 5% warn / 10% review / 20% block per category. Update only after a verified production deploy, in the same commit that documents why counts moved.`,
    counts,
    total: Object.values(counts).reduce((a, n) => a + n, 0),
  }, null, 2) + '\n',
);
console.log(`Snapshot + baseline refreshed (${today}). Commit both files together.`);
