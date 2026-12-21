#!/usr/bin/env node
// scripts/seo-regression-check.mjs — pre-deploy indexing regression gate
// (SEO indexing system, Dec 21, 2026).
//
// Compares sitemap counts from a proposed deployment (preview URL or
// local server) against the last verified production baseline
// (data/seo-baseline.json), per category:
//   >=5% unexpected decline  -> WARN   (exit 0, printed loudly)
//   >=10% unexpected decline -> REVIEW (exit 1)
//   >=20% unexpected decline -> BLOCK  (exit 2 — do not deploy)
//
// Usage:
//   node scripts/seo-regression-check.mjs --base https://<preview-url>
//   node scripts/seo-regression-check.mjs --counts-file proposed.json
//   node scripts/seo-regression-check.mjs --base <url> --removals removals.json
//
// removals.json: documented intentional removals, e.g.
//   [{"category":"projects","count":30,"reason":"privacy exclusion",
//     "approvedBy":"Sam","date":"2026-12-21"}]
// Undocumented removals (missing reason/approver/date) never count.
// A part that fails to fetch is a BLOCK, never treated as zero/deleted.
// Mirrors lib/seo-regression.ts (keep thresholds in sync: 5/10/20).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PARTS = ['projects', 'cities', 'landings', 'developers', 'guides', 'blog', 'tools', 'pages'];
const THRESHOLDS = { warn: 5, review: 10, block: 20 };

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

async function fetchCounts(base) {
  const counts = {};
  for (const part of PARTS) {
    try {
      const res = await fetch(`${base.replace(/\/$/, '')}/sitemap/${part}.xml`, {
        signal: AbortSignal.timeout(30_000),
        headers: { 'user-agent': 'Findle-SEO-Regression/1.0' },
      });
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      counts[part] = (xml.match(/<url>/g) || []).length;
    } catch (e) {
      counts[part] = null;
      console.error(`fetch failed for ${part}: ${e.message}`);
    }
  }
  return counts;
}

const baseline = JSON.parse(readFileSync(join(root, 'data/seo-baseline.json'), 'utf8'));
const removalsFile = arg('--removals');
const removals = removalsFile ? JSON.parse(readFileSync(removalsFile, 'utf8')) : [];
const credited = {};
for (const r of removals) {
  if (!r.reason?.trim() || !r.approvedBy?.trim() || !r.date?.trim()) {
    console.error(`ignoring undocumented removal for ${r.category} (needs reason, approvedBy, date)`);
    continue;
  }
  credited[r.category] = (credited[r.category] || 0) + r.count;
}

let proposed;
if (arg('--counts-file')) {
  proposed = JSON.parse(readFileSync(arg('--counts-file'), 'utf8'));
} else {
  proposed = await fetchCounts(arg('--base') || 'https://www.findle.global');
}

let worst = 'ok';
const rank = { ok: 0, warn: 1, review: 2, block: 3 };
console.log(`SEO regression check vs baseline captured ${baseline.capturedAt} (5% warn / 10% review / 20% block)`);
for (const part of PARTS) {
  const base = baseline.counts[part] ?? 0;
  const prop = proposed[part];
  if (prop == null) {
    console.log(`BLOCK  ${part}: proposed count unavailable (baseline ${base}) — failure, not deletion`);
    worst = 'block';
    continue;
  }
  const unexpected = Math.max(0, base - prop - (credited[part] || 0));
  const pct = base > 0 ? (unexpected / base) * 100 : 0;
  const level = pct >= THRESHOLDS.block ? 'block' : pct >= THRESHOLDS.review ? 'review' : pct >= THRESHOLDS.warn ? 'warn' : 'ok';
  if (rank[level] > rank[worst]) worst = level;
  console.log(
    `${level.toUpperCase().padEnd(6)} ${part}: ${base} -> ${prop}` +
      (credited[part] ? ` (${credited[part]} documented removals)` : '') +
      (unexpected ? ` unexpected decline ${unexpected} (${pct.toFixed(1)}%)` : ''),
  );
}
console.log(`Result: ${worst.toUpperCase()}`);
process.exit(worst === 'block' ? 2 : worst === 'review' ? 1 : 0);
