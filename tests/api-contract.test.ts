import { describe, it, expect, beforeAll } from 'vitest';

/**
 * API contract tests — QA Stage 3.
 * Hit the LOCAL server only (default http://localhost:3100, override with
 * TEST_BASE_URL). Never the live site.
 *
 * Safety: only endpoints/paths that cannot write a live lead are exercised.
 * - /api/service-request: missing-consent and missing-field cases return 400
 *   BEFORE any DB write, so they are safe. The 24h-duplicate 409 path is
 *   SKIPPED: a read-only probe (2026-11-05) found no recent `talk_to_sam`
 *   lead to duplicate against, and creating one would insert a live lead
 *   row in the production Supabase `leads` table. A valid POST is likewise
 *   NOT tested here for the same reason.
 * - /api/places: validation paths only, plus ONE live Overpass lookup which
 *   is tolerated as 200 (places) or 502 (Overpass busy) — both are "not a
 *   crash". /api/geo POST with a valid street address makes ONE Nominatim
 *   lookup, tolerated as 200 or 404.
 *
 * If the local server is not running, every test in this file skips with a
 * note instead of failing (start it with `npm run build && npm run start`
 * on port 3100, or let Playwright's webServer start it).
 */
const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';

let serverUp = false;

beforeAll(async () => {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`${BASE}/`, { signal: ctrl.signal });
    clearTimeout(t);
    serverUp = res.ok;
  } catch {
    serverUp = false;
  }
  if (!serverUp) console.log(`[api-contract] local server not reachable at ${BASE} — tests will skip`);
});

const needServer = (ctx: { skip: () => never }) => {
  if (!serverUp) ctx.skip();
};

async function post(path: string, body: unknown) {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('/api/cost-estimate', () => {
  it('valid input returns deterministic monthly + upfront math', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/cost-estimate', {
      price: 799990,
      downPaymentPct: 20,
      rate: 4.79,
      amortYears: 25,
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.monthly.mortgage).toBeGreaterThan(0);
    // No monthly components were provided, so the partial total equals
    // the mortgage alone and the missing components are named (route
    // remediation 2026-11-13: unknowns are excluded, never $0-filled).
    expect(data.monthly.total).toBe(data.monthly.mortgage);
    expect(data.monthly.complete).toBe(false);
    expect(data.monthly.excludes).toEqual(['property tax', 'condo fees', 'heat / utilities']);
    expect(data.upfront.downPayment).toBe(159998); // 20% of 799,990
    expect(data.upfront.landTransferTax).toBeGreaterThan(0);
    expect(data.upfront.cashRequired).toBe(
      data.upfront.downPayment + data.upfront.estimatedClosing,
    );
  });

  it('first-time buyer gets an LTT rebate capped at $4,000', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/cost-estimate', {
      price: 500000,
      downPaymentPct: 20,
      rate: 4.79,
      amortYears: 25,
      firstTimeBuyer: true,
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.upfront.lttRebate).toBeGreaterThan(0);
    expect(data.upfront.lttRebate).toBeLessThanOrEqual(4000);
  });

  it('price 0 → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/cost-estimate', { price: 0 });
    expect(res.status).toBe(400);
  });

  it('negative price → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/cost-estimate', { price: -5000 });
    expect(res.status).toBe(400);
  });

  it('missing price → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/cost-estimate', { downPaymentPct: 20 });
    expect(res.status).toBe(400);
  });

  it('non-numeric price "abc" → 400 (P3-15: unvalidated numerics)', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/cost-estimate', { price: 'abc' });
    // KNOWN DEFECT (Stage 1 P3-15): the route only checks `!price || price <= 0`,
    // so "abc" passes validation and returns 200 with null (NaN) figures.
    // This test asserts the correct contract and FAILS until fixed — do not
    // weaken it to accept the 200.
    expect(res.status).toBe(400);
  });
});

describe('/api/service-request', () => {
  const validBase = {
    name: 'QA Test',
    email: 'qa-contract@findle.global',
    requestType: 'consultation',
    details: { budget: 'up to $900K', timeline: 'within 3 months' },
  };

  it('missing consent → 400, no lead written', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/service-request', {
      ...validBase,
      contactConsent: false,
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(String(data.error)).toMatch(/permission/i);
  });

  it('missing name/email → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/service-request', {
      requestType: 'consultation',
      contactConsent: true,
    });
    expect(res.status).toBe(400);
  });

  it('unknown request type → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/service-request', {
      ...validBase,
      requestType: 'not-a-type',
      contactConsent: true,
    });
    expect(res.status).toBe(400);
  });

  it('GET without auth → 401', async (ctx) => {
    needServer(ctx);
    const res = await fetch(`${BASE}/api/service-request`);
    expect(res.status).toBe(401);
  });

  it.skip('duplicate email+type within 24h → 409', async () => {
    // SKIPPED: no recent `talk_to_sam` lead exists to duplicate against
    // (read-only probe 2026-11-05 returned 0 rows), and the first POST that
    // would arm the guard inserts a LIVE lead row. Re-enable only against
    // an isolated staging DB, or after a synthetic lead is seeded there.
  });
});

describe('/api/vip-lead', () => {
  // QA Stage 4 follow-up: VIP modal consent gap (P1). The modal used to
  // insert directly into `leads` with no consent step; it now POSTs here
  // and this route is the server-side gate. The 400 paths below write
  // nothing, so they are safe against the live DB. A valid POST is NOT
  // tested here — it would insert a live lead row. Positive-path
  // verification (service-consent-only → marketing=no; both → marketing=
  // yes) was done once manually with synthetic data and the rows deleted
  // immediately after; see the audit report Stage 3+4 section.
  const validBase = {
    name: 'QA Test',
    email: 'qa-contract@findle.global',
    projectTitle: 'QA Test Project',
    buyerType: 'BUYER',
  };

  it('missing service consent → 400, no lead written', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/vip-lead', {
      ...validBase,
      contactConsent: false,
      marketingConsent: true,
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(String(data.error)).toMatch(/permission/i);
  });

  it('consent fields omitted → 400, no lead written', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/vip-lead', validBase);
    expect(res.status).toBe(400);
  });

  it('missing name/email/project → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/vip-lead', {
      projectTitle: 'QA Test Project',
      contactConsent: true,
    });
    expect(res.status).toBe(400);
  });

  it('invalid email → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/vip-lead', {
      ...validBase,
      email: 'not-an-email',
      contactConsent: true,
    });
    expect(res.status).toBe(400);
  });

  it('invalid phone → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/vip-lead', {
      ...validBase,
      phone: '123',
      contactConsent: true,
    });
    expect(res.status).toBe(400);
  });
});

describe('/api/places', () => {
  it('missing coordinates → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/places', { categories: ['schools'] });
    expect(res.status).toBe(400);
  });

  it('out-of-range coordinates → 400, not a crash', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/places', {
      latitude: 200,
      longitude: -79.76,
      categories: ['schools'],
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(String(data.error)).toMatch(/range/i);
  });

  it('no categories → 200 with empty places (no Overpass call)', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/places', {
      latitude: 43.7315,
      longitude: -79.7624,
      radiusKm: 5,
      categories: [],
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.places).toEqual([]);
  });

  it(
    'valid lookup returns places or a 502 (Overpass busy) — never a crash',
    async (ctx) => {
      needServer(ctx);
      const res = await post('/api/places', {
        latitude: 43.7315,
        longitude: -79.7624,
        radiusKm: 3,
        categories: ['schools'],
      });
      expect([200, 502]).toContain(res.status);
      const data = await res.json();
      if (res.status === 200) {
        expect(Array.isArray(data.places)).toBe(true);
        expect(data.source).toBe('OpenStreetMap/Overpass');
      } else {
        expect(typeof data.error).toBe('string');
      }
    },
    90_000,
  );
});

describe('/api/geo', () => {
  it('GET returns inventory counts + verified pins', { timeout: 60_000 }, async (ctx) => {
    needServer(ctx);
    // Inventory reads live Supabase; CI has no Supabase secrets yet
    // (workflow comment: DB tests skip until configured), and the
    // placeholder client 500s. Skip loudly in that case only.
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      console.log('[api-contract] /api/geo GET skipped: Supabase env not configured');
      ctx.skip();
    }
    const res = await fetch(`${BASE}/api/geo`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.total).toBeGreaterThan(0);
    expect(typeof data.byStatus).toBe('object');
    expect(Array.isArray(data.pins)).toBe(true);
    expect(data.verifiedPins).toBe(data.pins.length);
  });

  it('POST city-only address → 400, not a crash', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/geo', { address: 'Brampton' });
    expect(res.status).toBe(400);
  });

  it('POST empty address → 400', async (ctx) => {
    needServer(ctx);
    const res = await post('/api/geo', { address: '' });
    expect(res.status).toBe(400);
  });

  it(
    'POST valid street address → 200 with coords, or 404 (no trustworthy match)',
    async (ctx) => {
      needServer(ctx);
      const res = await post('/api/geo', { address: '1 Main St S, Brampton, ON' });
      expect([200, 404]).toContain(res.status);
      if (res.status === 200) {
        const data = await res.json();
        // Success shape is { lat, lng, addressText, displayName, placeId,
        // source, verifiedAt } (lib/geo.ts geocodeAddress) — NOT
        // latitude/longitude.
        expect(typeof data.lat).toBe('number');
        expect(typeof data.lng).toBe('number');
      }
    },
    60_000,
  );
});
