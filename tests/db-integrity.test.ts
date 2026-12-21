import { describe, it, expect, beforeAll } from 'vitest';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { displayStatus, type DisplayStatus } from '../lib/status';
import { parsePriceCents, priceTextKind } from '../lib/finance';

/**
 * DB integrity tests — QA Stage 3. READ-ONLY (SELECT only, anon key).
 * Keys are loaded from .env.local and never printed.
 *
 * These tests assert the CURRENT state of `c21_portal_listings` and WILL
 * FAIL on the known Stage 2 defects (DUP-001, FND-005a/b/c). That
 * is expected and intentional: the failing assertions ARE the defect
 * evidence. Do not weaken them to pass — fix the data, then re-run.
 *
 * FND-002 is the exception to that framing (Sam Sharma, 2026-11-13):
 * Sam chose Option B for selling_status — keep the free text in the DB;
 * the buyer-facing RENDERED status produced by `displayStatus()`
 * (lib/status.ts) is the contract. The FND-002 test below therefore
 * asserts the rendered contract, not the raw DB codes, and no longer
 * "fails until statuses are normalised". See the FND-002 test itself.
 * The price-sanity test was likewise redesigned on 2026-11-13 around
 * the three-state `priceTextKind` classifier — see that test.
 *
 * If NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are absent
 * (e.g. CI without secrets configured), the suite skips with a note instead
 * of failing. CI setup must add these two values as secrets to enable it.
 */
dotenv.config({ path: '.env.local' });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const hasEnv = Boolean(url && anonKey);

type Row = {
  id: string;
  title: string | null;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  selling_status: string | null;
  image_url: string | null;
  latitude: number | null;
  longitude: number | null;
  document_links: unknown;
};

let sb: SupabaseClient;
let rows: Row[] = [];

beforeAll(async () => {
  if (!hasEnv) return;
  sb = createClient(url, anonKey);
  const { data, error } = await sb
    .from('c21_portal_listings')
    .select('id,title,city,developer,price_text,selling_status,image_url,latitude,longitude,document_links')
    .limit(2000);
  if (error) throw new Error(`DB read failed: ${error.message}`);
  rows = (data ?? []) as Row[];
  console.log(`[db-integrity] read ${rows.length} rows from c21_portal_listings`);
});

const norm = (v: string | null | undefined) =>
  String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Price-sanity predicate (approved three-state redesign, 2026-11-13).
 * Returns a failure reason, or null when the price text is acceptable.
 *
 * Built on the site's own classifier, `priceTextKind` (lib/finance.ts):
 *  - 'band'        -> PASS. A published decade band ("From the high
 *                     $700s") is a legitimate published price state —
 *                     never fabricate an exact price for it.
 *  - 'exact'       -> PASS only when the parsed value is positive.
 *  - 'unpublished' -> PASS only when the text is a recognized
 *                     unpublished wording; anything else FAILS loudly.
 *
 * Recognized unpublished wording: the pre-redesign exemption set
 * (tba | coming soon | contact | request), extended per the price-sanity
 * classification (2026-11-13) with `pending`, plus the wordings
 * lib/finance.ts itself treats as unpublished in `priceTextKind`
 * ("contact for pricing", "pricing tba", "price tba", bare "tba" —
 * all already covered by the tba/contact alternatives below).
 */
const RECOGNIZED_UNPUBLISHED =
  /tba|pricing\s*tba|price\s*tba|contact for pricing|coming soon|contact|request|pending/i;

const priceSanityFailure = (t: string | null | undefined): string | null => {
  const text = (t || '').trim();
  const kind = priceTextKind(text);
  if (kind === 'band') return null;
  if (kind === 'exact') {
    const cents = parsePriceCents(text);
    return cents !== null && cents > 0 ? null : 'exact price is not positive';
  }
  // kind === 'unpublished'
  if (!text) return 'unpublished: empty price_text';
  return RECOGNIZED_UNPUBLISHED.test(text)
    ? null
    : 'unpublished: unrecognized wording';
};

describe.skipIf(!hasEnv)('c21_portal_listings integrity (read-only)', () => {
  it('sanity: table is readable and every row has id + title', () => {
    expect(rows.length).toBeGreaterThan(700);
    const bad = rows.filter((r) => !r.id || !r.title?.trim());
    expect(bad).toEqual([]);
  });

  it('DUP-001: no duplicate normalized title+city+developer groups', () => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      const k = `${norm(r.title)}|${norm(r.city)}|${norm(r.developer)}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    const dupes = [...groups.entries()].filter(([, g]) => g.length > 1);
    // Stage 2 found 6 clear duplicate pairs (same title+city+developer).
    expect(
      dupes,
      dupes.length
        ? `duplicate groups:\n${dupes
            .map(([k, g]) => `  ${k} → ${g.map((x) => `${x.id} (${x.price_text})`).join(', ')}`)
            .join('\n')}`
        : undefined,
    ).toEqual([]);
  });

  it('DUP-001b: no title+city groups with conflicting prices', () => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      groups.set(`${norm(r.title)}|${norm(r.city)}`, [...(groups.get(`${norm(r.title)}|${norm(r.city)}`) ?? []), r]);
    }
    const conflicts = [...groups.entries()].filter(([, g]) => {
      const prices = new Set(g.map((x) => (x.price_text || '').trim()));
      return g.length > 1 && prices.size > 1;
    });
    expect(
      conflicts,
      conflicts.length
        ? `conflicting-price groups:\n${conflicts
            .map(([k, g]) => `  ${k} → ${g.map((x) => `${x.price_text}`).join(' vs ')}`)
            .join('\n')}`
        : undefined,
    ).toEqual([]);
  });

  it('FND-005b: no $0 prices', () => {
    const zero = rows.filter((r) => /^\$0(\.00)?\b/.test((r.price_text || '').trim()));
    expect(
      zero.map((r) => `${r.id} "${r.title}" (${r.city})`),
      'rows priced $0',
    ).toEqual([]);
  });

  it('FND-002: every selling_status renders to its expected canonical display status (Option B)', () => {
    // Option B — approved by Sam Sharma on 2026-11-13: keep the free
    // text in the DB; the buyer-facing RENDERED status is the contract.
    // This test therefore asserts what `displayStatus()` (lib/status.ts)
    // renders for every live row, NOT that the raw column holds codes.
    // Do NOT "fix" this by normalising DB values or changing
    // lib/status.ts behaviour — a new raw value must be added to the
    // EXPECTED table below (with its expected code) to pass.
    //
    // EXPECTED: every distinct live raw value (pulled fresh from the DB
    // on 2026-11-13 — 28 values / 757 rows; snapshot saved as
    // tests-distinct-statuses.json in the approved-batch work folder)
    // mapped by applying lib/status.ts's documented rules (status
    // migration assessment §2), in live-count order.
    const EXPECTED_STATUS: Record<string, DisplayStatus> = {
      'Selling Now': 'SELLING', // 493
      ACTIVE: 'SELLING', // 89 — normalizer: lower === 'active' -> SELLING
      'Launching Soon': 'COMING_SOON', // 62
      Selling: 'SELLING', // 43
      'Coming soon': 'COMING_SOON', // 18
      'Sold Out': 'SOLD_OUT', // 17
      'Coming soon - registration open': 'COMING_SOON', // 6 — coming-soon wins over registration (precedence)
      'On Hold': 'ON_HOLD', // 4
      Resale: 'RESALE', // 3
      Cancelled: 'CANCELLED', // 2
      'Registration Phase': 'REGISTRATION', // 2
      'Selling - Phase 2': 'SELLING', // 2
      // 1 — empty -> SELLING per the current normalizer. Known gap:
      // this is METRO PARK, which still needs a real status from
      // Sam/the builder; the default is recorded here, not endorsed.
      '': 'SELLING',
      'Coming soon - launch timing not yet confirmed': 'COMING_SOON', // 1
      'Coming soon - November 2026': 'COMING_SOON', // 1
      'Coming soon - pre-launch, not public yet': 'COMING_SOON', // 1
      'Coming soon - sales event Nov 14, 2026': 'COMING_SOON', // 1
      'Coming soon - sales expected early 2027': 'COMING_SOON', // 1
      'Coming soon - this fall': 'COMING_SOON', // 1
      'Coming soon - VIP mid-Nov 2026': 'COMING_SOON', // 1
      'Coming soon - VIP registration open': 'COMING_SOON', // 1
      'Now Selling': 'SELLING', // 1
      'Now Selling - Phase 1': 'SELLING', // 1
      'Planning Phase': 'COMING_SOON', // 1 — normalizer: 'planning phase' -> COMING_SOON
      'Selling - early access': 'SELLING', // 1
      'Selling - platinum': 'SELLING', // 1
      'Selling - VIP grand opening Nov 7, 2026': 'SELLING', // 1
      // 1 — quirk, recorded deliberately: the normalizer checks
      // 'coming soon' BEFORE 'selling', so this dual-phase value
      // renders COMING_SOON (with note "Selling").
      'Selling / coming soon': 'COMING_SOON',
    };
    const CANONICAL_CODES = new Set<DisplayStatus>([
      'COMING_SOON',
      'REGISTRATION',
      'SELLING',
      'SOLD_OUT',
      'ON_HOLD',
      'CANCELLED',
      'RESALE',
    ]);
    // The 7 canonical badge labels from lib/status.ts.
    const CANONICAL_LABELS = new Set([
      'Coming soon',
      'Registration',
      'Selling',
      'Sold out',
      'On hold',
      'Cancelled',
      'Resale',
    ]);

    const problems: string[] = [];
    for (const r of rows) {
      const raw = r.selling_status ?? '';
      const rendered = displayStatus(r.selling_status);
      const where = `"${r.title}" (${r.city}) [${r.id}] raw=${JSON.stringify(raw)}`;
      // (3) The raw value must EXIST in the table — a new unmapped
      // value fails loudly instead of silently defaulting.
      if (!Object.prototype.hasOwnProperty.call(EXPECTED_STATUS, raw)) {
        problems.push(`UNMAPPED ${where} -> rendered ${rendered.status}`);
        continue;
      }
      // (3) …and must render to exactly the table entry.
      if (rendered.status !== EXPECTED_STATUS[raw]) {
        problems.push(
          `MISMATCH ${where} -> rendered ${rendered.status}, expected ${EXPECTED_STATUS[raw]}`,
        );
      }
      // (5) displayStatus must return a valid DisplayStatus.
      if (!CANONICAL_CODES.has(rendered.status)) {
        problems.push(`INVALID-CODE ${where} -> rendered ${rendered.status}`);
      }
      // (4) The rendered label must be one of the 7 canonical labels,
      // and must never leak a raw free-text string (e.g. 'ACTIVE')
      // through as the label. (A canonical label coincidentally
      // equalling its raw value — Resale, Cancelled — is not a leak.)
      if (!CANONICAL_LABELS.has(rendered.label)) {
        problems.push(`BAD-LABEL ${where} -> label ${JSON.stringify(rendered.label)}`);
      }
      if (
        rendered.label === 'ACTIVE' ||
        (rendered.label === raw && !CANONICAL_LABELS.has(raw))
      ) {
        problems.push(`RAW-LEAK ${where} -> label ${JSON.stringify(rendered.label)}`);
      }
    }
    expect(
      problems,
      problems.length
        ? `FND-002 rendered-status failures (${problems.length}):\n${problems
            .slice(0, 20)
            .join('\n')}`
        : undefined,
    ).toEqual([]);
  });

  it('FND-005a: no raw unformatted $500000-style prices', () => {
    const raw = rows.filter((r) => /\$\d{4,}/.test(r.price_text || ''));
    expect(
      raw.length,
      `${raw.length} raw prices, e.g. ${raw
        .slice(0, 5)
        .map((r) => `"${r.title}": ${r.price_text}`)
        .join('; ')}`,
    ).toBe(0);
  });

  it('FND-005c: no exploded document_links (single-character entries)', () => {
    const bad = rows.filter(
      (r) =>
        Array.isArray(r.document_links) &&
        r.document_links.length > 0 &&
        r.document_links.every((x) => typeof x === 'string' && x.length === 1),
    );
    expect(
      bad.map((r) => `${r.id} "${r.title}" (${(r.document_links as string[]).length} single-char entries)`),
      'rows with exploded document_links',
    ).toEqual([]);
  });

  it('FND-005f: no missing images', () => {
    const missing = rows.filter((r) => !(r.image_url || '').trim());
    expect(
      missing.length,
      `${missing.length} rows without image_url, e.g. ${missing
        .slice(0, 5)
        .map((r) => `"${r.title}"`)
        .join('; ')}`,
    ).toBe(0);
  });

  it('FND-005f: no missing coordinates', () => {
    const missing = rows.filter((r) => r.latitude == null || r.longitude == null);
    expect(
      missing.length,
      `${missing.length} of ${rows.length} rows without coordinates`,
    ).toBe(0);
  });

  it('price sanity: every row has an exact positive price, a published band, or a recognized unpublished wording', () => {
    // Approved three-state redesign — Sam Sharma, 2026-11-13.
    // The old premise (every row must yield an exact number or say
    // TBA) conflicted with the approved catalogue design: a published
    // decade band is a legitimate price state, distinct from exact
    // and from unpublished. This test now uses the site's own
    // three-state classifier, `priceTextKind` (lib/finance.ts), via
    // the `priceSanityFailure` helper above:
    //   FAIL only when (kind === 'unpublished' AND the text is NOT a
    //   recognized unpublished wording) OR (kind === 'exact' AND the
    //   parsed value <= 0). Band rows PASS as band.
    //
    // Synthetic classifier checks (no DB writes, no DB reads): these
    // prove the predicate stays logically correct for hypothetical
    // strings — recognized unpublished wordings pass, bands pass,
    // exact positives pass, and an unrecognized unpublished string
    // (or an empty / $0 text) still fails loudly.
    expect(priceTextKind('Pricing TBA')).toBe('unpublished');
    expect(priceSanityFailure('Pricing TBA')).toBeNull();
    expect(priceTextKind('Contact for pricing')).toBe('unpublished');
    expect(priceSanityFailure('Contact for pricing')).toBeNull();
    expect(priceTextKind('Pending')).toBe('unpublished');
    expect(priceSanityFailure('Pending')).toBeNull(); // recognized pending-class wording
    expect(priceTextKind('From the high $700s')).toBe('band');
    expect(priceSanityFailure('From the high $700s')).toBeNull();
    expect(priceTextKind('From $711,496')).toBe('exact');
    expect(priceSanityFailure('From $711,496')).toBeNull();
    expect(priceTextKind('call for price!!')).toBe('unpublished');
    expect(priceSanityFailure('call for price!!')).not.toBeNull();
    expect(priceSanityFailure('')).not.toBeNull();
    expect(priceSanityFailure('$0')).not.toBeNull();

    const bad = rows
      .map((r) => ({ r, reason: priceSanityFailure(r.price_text) }))
      .filter((x) => x.reason !== null);
    expect(
      bad.map(
        (x) => `${x.r.id} "${x.r.title}" (${x.r.city}): ${JSON.stringify(x.r.price_text)} — ${x.reason}`,
      ),
      `${bad.length} rows failing price sanity`,
    ).toEqual([]);
  });
});

if (!hasEnv) {
  console.log(
    '[db-integrity] SKIPPED: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not set — add them as CI secrets to enable.',
  );
}
