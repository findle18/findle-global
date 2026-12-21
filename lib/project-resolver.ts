// lib/project-resolver.ts — canonical project identity (Phase A, §4).
//
// One shared resolver for every surface that carries a project identity:
// directory, project detail, /compare, the detailed comparison tool,
// favourites / saved homes, My Move, finance (?project=), and the AI
// routes (/api/ask, /api/chat).
//
// The authoritative record is `c21_portal_listings.id` (a UUID). The same
// project reaches the code in four forms, and they must all resolve to
// the same record:
//   - `c21-<uuid>`  — the route id (directory, compare tray, VIP unlock
//     keys `findle_unlocked_<id>`). Case is preserved: UUIDs are
//     lower-cased for lookup, the route id keeps the stored form.
//   - `<uuid>`      — the bare UUID (finance ?project=, saved homes,
//     comparisons, AI cards).
//   - `<slug>`      — the public URL slug (/projects/{slug}); resolved
//     against `c21_portal_listings.slug`, never guessed from a title.
//   - `demo-<n>`    — a labelled demo resale sample (lib/demo-listings);
//     namespaced explicitly, never mixed into live inventory.
// The legacy `projects` table has 0 rows live: it is NEVER a read target
// any more. A bare id that matches nothing there is "unknown", not a
// reason to query an empty table.
//
// Rules enforced here, in one place:
//   - Resolve at the boundary; pass the same normalized record onward.
//   - Comparison selection order is preserved, deduped by canonical
//     identity, max 3 — enforced identically in the UI and here.
//   - An invalid id produces a useful explanation and never drops the
//     other valid selections.
//   - One selected project is a valid starting state.
//   - No placeholder strings (e.g. a literal `compare`) are ever emitted
//     into a URL: compareUrl() only emits resolved canonical route ids.

import { DEMO_RESALE, type DemoListing } from './demo-listings';
import { FINDLEGPT_DEMO_RESALE_ENABLED } from './flags';

export const COMPARE_MAX = 3;

/** The `c21_portal_listings` table — the only live project table. */
export const CANONICAL_PROJECT_TABLE = 'c21_portal_listings';
/** Legacy table: 0 rows live. Kept as a named constant so any future
 *  reference to it is a deliberate, greppable decision — never a
 *  silent fallback. */
export const LEGACY_PROJECT_TABLE = 'projects';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEMO_RE = /^demo-\d+$/i;
/** Slugs are lowercase URL segments: letters, digits, hyphens. */
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type ProjectIdKind = 'c21' | 'bare-uuid' | 'slug' | 'demo' | 'unknown';

export interface ParsedProjectId {
  /** The input, exactly as received (trimmed). */
  raw: string;
  kind: ProjectIdKind;
  /** Bare UUID when the input carries one, lower-cased for lookup. */
  bareUuid: string | null;
  /** Slug when the input is a slug. */
  slug: string | null;
  /** `c21-<uuid>` when a UUID is known — the canonical route id. */
  canonicalRouteId: string | null;
  /** Why this id cannot resolve (kind 'unknown' only). */
  reason: string | null;
}

/**
 * Classify one raw id string. Pure — no database access. A slug still
 * needs a lookup (see resolveProjectRow) to become a record; a UUID
 * form is already canonical.
 */
export function parseProjectId(input: string | null | undefined): ParsedProjectId {
  const raw = String(input ?? '').trim();
  if (!raw) {
    return { raw, kind: 'unknown', bareUuid: null, slug: null, canonicalRouteId: null, reason: 'No project id was provided.' };
  }
  if (DEMO_RE.test(raw)) {
    return { raw, kind: 'demo', bareUuid: null, slug: null, canonicalRouteId: null, reason: null };
  }
  const c21 = raw.match(/^c21-(.+)$/i);
  if (c21) {
    const uuid = c21[1].trim();
    if (UUID_RE.test(uuid)) {
      const bare = uuid.toLowerCase();
      return { raw, kind: 'c21', bareUuid: bare, slug: null, canonicalRouteId: `c21-${bare}`, reason: null };
    }
    return {
      raw, kind: 'unknown', bareUuid: null, slug: null, canonicalRouteId: null,
      reason: `"${raw}" looks like a project id but the part after "c21-" is not a valid project id.`,
    };
  }
  if (UUID_RE.test(raw)) {
    const bare = raw.toLowerCase();
    return { raw, kind: 'bare-uuid', bareUuid: bare, slug: null, canonicalRouteId: `c21-${bare}`, reason: null };
  }
  if (SLUG_RE.test(raw)) {
    return { raw, kind: 'slug', bareUuid: null, slug: raw.toLowerCase(), canonicalRouteId: null, reason: null };
  }
  return {
    raw, kind: 'unknown', bareUuid: null, slug: null, canonicalRouteId: null,
    reason: `"${raw}" is not a recognised project id (expected a project link, a c21- id, or a project id).`,
  };
}

/** Canonical route id for a bare UUID (`c21-<uuid>`), or null. */
export function routeIdForUuid(bareUuid: string | null | undefined): string | null {
  const bare = String(bareUuid ?? '').trim().toLowerCase();
  return UUID_RE.test(bare) ? `c21-${bare}` : null;
}

/** Bare UUID for a route id / bare uuid / null-safe, or null. */
export function bareUuidFor(input: string | null | undefined): string | null {
  const parsed = parseProjectId(input);
  return parsed.bareUuid;
}

export interface CompareProblem {
  raw: string;
  reason: string;
}

export interface CompareNormalization {
  /** Canonical `c21-<uuid>` ids, in first-seen order, deduped, max 3. */
  ids: string[];
  /** Inputs that were recognised but dropped (duplicate / over the max). */
  dropped: CompareProblem[];
  /** Inputs that are not valid project ids at all. */
  invalid: CompareProblem[];
  /** True when more than 3 valid ids were given and the rest were cut. */
  truncated: boolean;
}

/**
 * Normalize a raw compare selection: keep order, dedupe by canonical
 * identity (a bare UUID and its `c21-` form are the SAME project),
 * cap at 3. Slugs cannot dedupe without a lookup, so a slug is kept
 * as-is for the caller to resolve — it still counts toward the cap.
 * Invalid entries are reported, never silently swallowed, and never
 * drop the valid ones.
 */
export function normalizeCompareIds(rawIds: (string | null | undefined)[]): CompareNormalization {
  const ids: string[] = [];
  const seen = new Set<string>();
  const dropped: CompareProblem[] = [];
  const invalid: CompareProblem[] = [];
  let truncated = false;
  for (const input of rawIds) {
    const parsed = parseProjectId(input);
    if (parsed.kind === 'unknown') {
      if (parsed.raw) invalid.push({ raw: parsed.raw, reason: parsed.reason ?? 'Unknown project id.' });
      continue;
    }
    if (parsed.kind === 'demo') {
      dropped.push({ raw: parsed.raw, reason: 'Demo sample listings cannot be compared with live projects.' });
      continue;
    }
    const key = parsed.canonicalRouteId ?? `slug:${parsed.slug}`;
    if (seen.has(key)) {
      dropped.push({ raw: parsed.raw, reason: 'This project is already in the comparison.' });
      continue;
    }
    if (ids.length >= COMPARE_MAX) {
      truncated = true;
      dropped.push({ raw: parsed.raw, reason: `Only ${COMPARE_MAX} projects can be compared at once.` });
      continue;
    }
    seen.add(key);
    ids.push(parsed.canonicalRouteId ?? parsed.slug ?? parsed.raw);
  }
  return { ids, dropped, invalid, truncated };
}

/** Finance assumptions a linking surface can hand to /compare
 * (remediation 2026-11-13, F1). The detailed comparison tool works at
 * the user's chosen rate/down-payment; the /compare page used to drop
 * them and silently recalculate at 4.79% / 20% / 25 years. Callers
 * that HAVE assumptions must pass them; /compare echoes whatever it
 * actually used beside the results. */
export interface CompareAssumptions {
  rate?: number | null;
  downPct?: number | null;
  amortYears?: number | null;
  ftb?: boolean | null;
}

/**
 * Build a /compare URL from raw ids. Only normalized canonical ids are
 * emitted — a literal placeholder such as `compare` can never appear
 * here. Returns '/compare' (no query) when nothing valid remains.
 */
export function compareUrl(rawIds: (string | null | undefined)[], assumptions?: CompareAssumptions): string {
  const { ids } = normalizeCompareIds(rawIds);
  if (ids.length === 0) return '/compare';
  const params = new URLSearchParams();
  params.set('ids', ids.join(','));
  if (assumptions) {
    if (assumptions.rate != null && Number.isFinite(assumptions.rate)) params.set('rate', String(assumptions.rate));
    if (assumptions.downPct != null && Number.isFinite(assumptions.downPct)) params.set('down', String(assumptions.downPct));
    if (assumptions.amortYears != null && Number.isFinite(assumptions.amortYears)) params.set('amort', String(assumptions.amortYears));
    if (assumptions.ftb) params.set('ftb', '1');
  }
  return `/compare?${params.toString()}`;
}

/** A demo listing, by its `demo-<n>` id, or null. Demo ids are an
 *  explicit namespace — never a live project. */
export function findDemoListing(raw: string | null | undefined): DemoListing | null {
  const parsed = parseProjectId(raw);
  if (parsed.kind !== 'demo') return null;
  if (!FINDLEGPT_DEMO_RESALE_ENABLED) return null; // PR1: demo hidden
  return DEMO_RESALE.find((d) => d.id.toLowerCase() === parsed.raw.toLowerCase()) ?? null;
}

// ---------------------------------------------------------------------------
// Record resolution (needs a database lookup for slugs)
// ---------------------------------------------------------------------------

export type ProjectRow = Record<string, unknown> & { id: string; slug?: string | null };

/** Minimal structural type for a Supabase-style query client. Only the
 *  two calls the resolver makes are required, so tests can pass a stub
 *  and callers can pass the real client. `maybeSingle()` returns a
 *  PostgrestBuilder (a thenable, not a Promise) on the real client, so
 *  the result is typed as PromiseLike. */
export interface ProjectLookupClient {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, value: string) => {
        maybeSingle: () => PromiseLike<{ data: unknown | null; error: unknown | null }>;
      };
    };
  };
}

/**
 * Adapt a Supabase client to the resolver's lookup interface. The
 * adapter normalizes the PostgrestBuilder result to a plain promise so
 * callers never fight the client's generic overloads (and so the
 * resolver stays testable with a stub). The `any` on the parameter is
 * deliberate: the Supabase client's generic table overloads otherwise
 * make this check infinitely deep.
 */
export function asLookupClient(client: { from: (table: string) => any }): ProjectLookupClient {
  return {
    from: (table: string) => ({
      select: (cols: string) => ({
        eq: (col: string, value: string) => ({
          maybeSingle: async () => {
            const { data, error } = await client
              .from(table)
              .select(cols)
              .eq(col, value)
              .maybeSingle();
            return { data: data as unknown | null, error: error as unknown | null };
          },
        }),
      }),
    }),
  };
}

export type ResolveResult =
  | { ok: true; row: ProjectRow; parsed: ParsedProjectId }
  // A failed QUERY (network error, RLS/permission error, Supabase
  // outage) is not a missing row: `loadFailed` tells the caller to
  // show a load-error state, never "No project was found … It may
  // have been removed" for a project that exists. Conflating the two
  // produced exactly the re-audit symptom — a valid id rendering an
  // empty view with a wrong removal note whenever the fetch failed.
  | { ok: false; parsed: ParsedProjectId; reason: string; loadFailed?: boolean };

/**
 * Resolve one raw id to its authoritative `c21_portal_listings` row.
 * UUID forms look up by `id`; slugs look up by `slug`. The legacy
 * `projects` table is never consulted. A demo id resolves to its
 * labelled demo record (returned as a row-shaped object with
 * `is_demo: true`) so callers can render it with its demo notice.
 */
export async function resolveProjectRow(
  input: string | null | undefined,
  db: ProjectLookupClient,
): Promise<ResolveResult> {
  const parsed = parseProjectId(input);
  if (parsed.kind === 'unknown') {
    return { ok: false, parsed, reason: parsed.reason ?? 'Unknown project id.' };
  }
  if (parsed.kind === 'demo') {
    const demo = findDemoListing(parsed.raw);
    if (!demo) return { ok: false, parsed, reason: `"${parsed.raw}" is not a known demo listing.` };
    return {
      ok: true,
      parsed,
      row: {
        id: demo.id,
        slug: null,
        title: demo.address,
        city: demo.city,
        price_text: `$${demo.price.toLocaleString('en-CA')}`,
        beds_text: `${demo.beds} Bedroom`,
        sqft_text: demo.sqft,
        is_demo: true,
      },
    };
  }
  if (parsed.kind === 'slug' && parsed.slug) {
    const { data, error } = await db
      .from(CANONICAL_PROJECT_TABLE)
      .select('*')
      .eq('slug', parsed.slug)
      .maybeSingle();
    if (error) {
      return { ok: false, parsed, loadFailed: true, reason: 'The project data could not be loaded — check your connection and try again.' };
    }
    if (!data) {
      return { ok: false, parsed, reason: `No project was found for the link "${parsed.raw}". It may have been removed or renamed.` };
    }
    return { ok: true, parsed, row: data as ProjectRow };
  }
  const bare = parsed.bareUuid as string;
  const { data, error } = await db
    .from(CANONICAL_PROJECT_TABLE)
    .select('*')
    .eq('id', bare)
    .maybeSingle();
  if (error) {
    return { ok: false, parsed, loadFailed: true, reason: 'The project data could not be loaded — check your connection and try again.' };
  }
  if (!data) {
    return { ok: false, parsed, reason: `No project was found for id "${parsed.raw}". It may have been removed.` };
  }
  return { ok: true, parsed, row: data as ProjectRow };
}

/**
 * Resolve a whole compare selection, preserving the caller's order.
 * Returns the resolved rows in selection order plus one explanation
 * per id that could not be resolved — the valid selections are never
 * dropped because one entry is bad.
 */
export async function resolveCompareSelection(
  rawIds: (string | null | undefined)[],
  db: ProjectLookupClient,
): Promise<{ rows: ProjectRow[]; problems: CompareProblem[]; truncated: boolean; loadFailed: boolean }> {
  const normalized = normalizeCompareIds(rawIds);
  const rows: ProjectRow[] = [];
  const problems: CompareProblem[] = [
    ...normalized.invalid,
    ...normalized.dropped.filter((d) => !d.reason.startsWith('This project is already')),
  ];
  let loadFailed = false;
  for (const id of normalized.ids) {
    const result = await resolveProjectRow(id, db);
    if (result.ok) rows.push({ ...result.row, _routeId: result.parsed.canonicalRouteId ?? result.parsed.slug ?? id });
    else if (result.loadFailed) {
      // The fetch itself failed: explain the load, never claim the
      // project was removed. The caller shows its load-error state.
      loadFailed = true;
      problems.push({ raw: id, reason: result.reason });
    } else problems.push({ raw: id, reason: result.reason });
  }
  return { rows, problems, truncated: normalized.truncated, loadFailed };
}
