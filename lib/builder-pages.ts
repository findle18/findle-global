// lib/builder-pages.ts — programmatic builder pages (Principal SEO
// Batch 2, Dec 21, 2026).
//
// The 22 curated profiles under app/developers/<slug>/ stay hand-built.
// Every OTHER builder identity in the catalogue earns a dynamic profile
// at /developers/[builder] with >= BUILDER_PAGE_MIN_PROJECTS project(s)
// on Findle. Dec 21, 2026 (index-everything): the minimum is 1 — the
// old >=3 thinness gate is removed, so a builder with a single project
// gets an indexable profile, a sitemap entry and a developers-index
// listing. Joint-venture credits ("A, B & C")
// are legitimate multi-builder attribution and never get a single-
// builder page. Identity uses the reviewed alias table only
// (lib/developer-aliases.ts) — no guessed merges.

import { canonicalDeveloperName, developerKey } from './developer-aliases';

export const BUILDER_PAGE_MIN_PROJECTS = 1;

/** Curated static profile slugs — the dynamic route must never shadow
 *  or duplicate these (Next static segments win, this is belt+braces
 *  for sitemap/index generation). */
export const CURATED_BUILDER_SLUGS = new Set([
  'arista-homes', 'bosseini-living', 'branthaven', 'cachet-homes',
  'caivan-communities', 'castleridge-homes', 'countrywide-homes',
  'empire-communities', 'fernbrook-homes', 'fusion-homes', 'great-gulf',
  'hallett-homes', 'losani-homes', 'mattamy-homes', 'minto-homes',
  'primont-homes', 'reids-heritage', 'remington-homes',
  'solmar-development', 'tridel', 'trinity-point', 'yorkwood-homes',
]);

// Curated-profile identities under variant names (e.g. "Branthaven
// Homes" vs the curated /developers/branthaven, "Minto Communities"
// vs /developers/minto-homes) must not spawn a duplicate dynamic
// profile. Matched on the normalized name prefix.
const CURATED_NAME_PREFIXES = [
  'arista', 'bosseini', 'branthaven', 'cachet', 'caivan', 'castleridge',
  'countrywide', 'country wide', 'empire', 'fernbrook', 'fernbook',
  'fusion', 'great gulf', 'hallett', 'losani', 'mattamy', 'minto',
  'primont', 'reid s heritage', 'reids heritage', 'remington', 'solmar',
  'tridel', 'trinity point', 'yorkwood',
];

// Placeholder / non-identity developer strings never get a profile.
const PLACEHOLDER_KEYS = new Set([
  'multiple builders', 'not specified', 'unknown', 'tbd', 'various',
  'various builders', 'builder', 'developer', 'n a', 'na', 'none',
]);

export function builderSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** True for multi-builder credits, which never get a profile page. */
export function isJointVentureCredit(raw: string): boolean {
  return /[,&/+]|\band\b/i.test(raw);
}

export interface BuilderGroup<R> {
  slug: string;
  name: string;
  rows: R[];
}

/**
 * Group catalogue rows by canonical builder identity and keep only the
 * groups that clear the >=1-project existence check, are not curated,
 * and are not joint-venture credits. Slug collisions between two
 * distinct canonical names drop BOTH groups (ambiguous identity is
 * never resolved by guessing).
 */
export function groupBuilders<R extends { developer?: string | null }>(
  rows: R[],
): BuilderGroup<R>[] {
  const byName = new Map<string, R[]>();
  for (const row of rows) {
    const raw = (row.developer ?? '').trim();
    if (!raw || isJointVentureCredit(raw)) continue;
    const name = canonicalDeveloperName(raw);
    if (!name || name.length < 3 || isJointVentureCredit(name)) continue;
    const key = developerKey(name);
    if (PLACEHOLDER_KEYS.has(key)) continue;
    if (CURATED_NAME_PREFIXES.some((pre) => key === pre || key.startsWith(`${pre} `))) continue;
    const list = byName.get(name) ?? [];
    list.push(row);
    byName.set(name, list);
  }
  const slugOwners = new Map<string, string[]>();
  for (const name of byName.keys()) {
    const slug = builderSlug(name);
    slugOwners.set(slug, [...(slugOwners.get(slug) ?? []), name]);
  }
  const groups: BuilderGroup<R>[] = [];
  for (const [name, list] of byName) {
    const slug = builderSlug(name);
    if (!slug || CURATED_BUILDER_SLUGS.has(slug)) continue;
    if ((slugOwners.get(slug) ?? []).length > 1) continue;
    if (list.length < BUILDER_PAGE_MIN_PROJECTS) continue;
    groups.push({ slug, name, rows: list });
  }
  return groups.sort(
    (a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name),
  );
}
