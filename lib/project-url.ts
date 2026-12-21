// Canonical public URL for a project listing.
//
// SEO Phase 1b (2026-11-07): project pages live at /projects/{slug} and
// the old /directory/c21-<uuid> form 301-redirects to them. Every internal
// link to a project must go through projectUrl() so the rendered HTML never
// contains the old form. `id` is the `c21-<uuid>` route id (kept for
// identity: favorites, compare state, VIP unlock keys); `slug` is the DB
// slug column (NOT NULL since the 1b backfill, auto-set by trigger on
// insert). The /directory/<id> fallback only fires for a row that somehow
// has no slug — it 301s to the canonical URL, so it can never 404.
export function projectUrl(p: { slug?: string | null; id: string }): string {
  return p.slug ? `/projects/${p.slug}` : `/directory/${p.id}`;
}

export function projectAbsoluteUrl(p: { slug?: string | null; id: string }): string {
  return `https://www.findle.global${projectUrl(p)}`;
}
