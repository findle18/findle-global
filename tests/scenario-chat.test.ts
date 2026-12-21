// Phase 1 accuracy (Nov 12, 2026) — F10 regression harness, part (a):
// the 18 baseline scenario units as mocked contract tests.
//
// Source of truth: ~/workspace/findle-qa/bot-accuracy/BASELINE-REPORT.md
// (baseline: 2 pass · 10 partial · 6 fail — fails D02, D03, D19, P07,
// R05, R10a). Each test below is named for its unit and asserts the
// unit's expected behaviour against the NEW code. Part (b) is the
// re-runnable live probe (probe.py in the same folder).
//
// Safety: groq-sdk and @supabase/supabase-js are mocked outright — no
// live provider call, and the leads "insert" lands in an in-memory
// array, NEVER the live leads table (a real row there is emailed by
// the 15-minute lead-notify cron; findle release checks skill,
// 2026-11-10 rule). The fixture email is synthetic (@example.invalid)
// as a second line of defence. The Supabase mock is QUERY-AWARE: it
// applies ilike / eq / or / limit to the fixture rows and lets the
// real partition + scoring code do the matching work.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

type Row = Record<string, any>;

const BRIDGELANDS_ID = '11111111-1111-1111-1111-111111111111';
const WESTFIELD_ID = '66666666-6666-6666-6666-666666666666';

const FIXTURES: Row[] = [
  {
    id: BRIDGELANDS_ID, slug: 'bridgelands-vaughan', title: 'Bridgelands', city: 'Vaughan',
    developer: 'Arista Homes, DECO Homes, OPUS Homes',
    price_text: 'Towns from the $700,000s; detached from the $1.1Ms (net of HST rebate)',
    price_basis: 'net', beds_text: '3 - 6 Bedroom', sqft_text: '1,495 - 3,616 Sq.Ft',
    image_url: 'https://example.invalid/bridgelands.jpg', selling_status: 'Selling Now',
    neighborhood: 'Vellore Village', is_featured: true,
    deposit_list: [
      'Towns: $80,000 total — $20,000 with offer, $20,000 in 30 days, $20,000 in 90 days, $20,000 in 180 days',
      "26' - 32' Detached: $110,000 total",
      "38' Detached: $150,000 total",
      "42' Detached: $170,000 total",
    ],
    incentives_list: [],
    highlights: ['Grand opening November 14, 2026', '$10,000 in decor dollars', 'Free assignment (plus legal fees)'],
  },
  { id: '22222222-2222-2222-2222-222222222222', slug: 'maya-towns-brampton', title: 'Maya Towns', city: 'Brampton', developer: 'Fernbrook Homes', price_text: 'From $619,990', price_basis: null, beds_text: '3 Bedroom', sqft_text: '1,200 Sq.Ft', image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: '33333333-3333-3333-3333-333333333333', slug: 'maya-urban-towns-brampton', title: 'Maya Urban Towns', city: 'Brampton', developer: 'Fernbrook Homes', price_text: 'From $599,990', price_basis: null, beds_text: '3 Bedroom', sqft_text: '1,100 Sq.Ft', image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: '44444444-4444-4444-4444-444444444444', slug: 'rolling-woods-brampton', title: 'Rolling Woods', city: 'Brampton', developer: 'Example Builder', price_text: 'Townhomes from the $600,000s', price_basis: null, beds_text: '3 - 4 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: '55555555-5555-5555-5555-555555555555', slug: 'countryside-urban-towns-brampton', title: 'Countryside Urban Towns', city: 'Brampton', developer: 'Example Builder', price_text: 'Pricing TBA', price_basis: null, beds_text: '3 Bedroom', sqft_text: null, image_url: null, selling_status: 'Launching Soon', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: WESTFIELD_ID, slug: 'westfield-the-grand-semis-brampton', title: 'Westfield - The Grand Semis', city: 'Brampton', developer: 'Example Builder', price_text: 'Pricing TBA', price_basis: null, beds_text: '4 Bedroom', sqft_text: null, image_url: null, selling_status: 'Launching Soon', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: '77777777-7777-7777-7777-777777777777', slug: 'victoria-grand-brampton', title: 'Victoria Grand', city: 'Brampton', developer: 'Example Builder', price_text: 'From $850,000', price_basis: null, beds_text: '3 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: '88888888-8888-8888-8888-888888888888', slug: 'electric-grand-towns-brampton', title: 'Electric Grand Towns', city: 'Brampton', developer: 'Example Builder', price_text: 'From $720,000', price_basis: null, beds_text: '3 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: '99999999-9999-9999-9999-999999999999', slug: 'harbour-condos-toronto', title: 'Harbour Condos', city: 'Toronto', developer: 'Example Builder', price_text: 'From $650,000', price_basis: null, beds_text: '2 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', slug: 'lakeview-condos-toronto', title: 'Lakeview Condos', city: 'Toronto', developer: 'Example Builder', price_text: 'Pricing TBA', price_basis: null, beds_text: '1 - 3 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', slug: 'milton-estates-milton', title: 'Milton Estates', city: 'Milton', developer: 'Example Builder', price_text: 'From $1,200,000', price_basis: null, beds_text: '5 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', slug: 'milton-fields-milton', title: 'Milton Fields', city: 'Milton', developer: 'Example Builder', price_text: 'From $450,000', price_basis: null, beds_text: 'See documents', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', slug: 'milton-crossing-towns-milton', title: 'Milton Crossing Towns', city: 'Milton', developer: 'Example Builder', price_text: 'From $750,000', price_basis: null, beds_text: '3 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
  { id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', slug: 'milton-sky-condos-milton', title: 'Milton Sky Condos', city: 'Milton', developer: 'Example Builder', price_text: 'From $550,000', price_basis: null, beds_text: '2 Bedroom', sqft_text: null, image_url: null, selling_status: 'Selling Now', neighborhood: null, is_featured: false, deposit_list: null, incentives_list: null, highlights: null },
];

const state = vi.hoisted(() => ({
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  groqKinds: [] as string[],
  completionMode: 'ok' as 'ok' | 'throw' | 'false-negative',
  // Mocked live catalogue count (Dec 21, 2026 scale ~2,017); the reply
  // must state whatever the count query returns, never a hardcoded total.
  count: 2017,
}));

vi.mock('groq-sdk', () => {
  class FakeGroq {
    chat = {
      completions: {
        create: async (args: { messages: { role: string; content: string }[] }) => {
          const system = args.messages[0]?.content || '';
          if (system.includes('Extract property search filters')) {
            state.groqKinds.push('filters');
            const query = args.messages[1]?.content || '';
            // The D03 failure mode, reproduced on purpose: the LLM
            // reads "freehold" as a resale request. F2 must drop it.
            if (/freehold/i.test(query)) {
              return { choices: [{ message: { content: '{"tenure":"resale"}' } }] };
            }
            return { choices: [{ message: { content: '{}' } }] };
          }
          if (system.includes('Extract home-buyer lead details')) {
            state.groqKinds.push('extract');
            return {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      name: 'Scenario Test',
                      email: 'scenario.test@example.invalid',
                      phone: null,
                      budget: '$800K',
                      city: 'Brampton',
                      homeType: 'town',
                      notes: 'scenario regression lead',
                    }),
                  },
                },
              ],
            };
          }
          state.groqKinds.push('completion');
          if (state.completionMode === 'throw') throw new Error('provider down (mock)');
          if (state.completionMode === 'false-negative') {
            return { choices: [{ message: { content: "I couldn't find anything matching that." } }] };
          }
          return { choices: [{ message: { content: 'Happy to chat — tell me more about what you are picturing.' } }] };
        },
      },
    };
  }
  return { default: FakeGroq };
});

// lib/counts wraps the count in Next's unstable_cache (Dec 16 speed
// fix); outside a Next request it throws and getListingCount falls back
// to null (no number stated). Pass through so the mocked count query
// is what the coverage answer states.
vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
}));

vi.mock('@supabase/supabase-js', () => {
  function makeBuilder(table: string) {
    const ops: { kind: string; col?: string; val?: unknown; opts?: unknown }[] = [];
    let limitN: number | null = null;
    const b: Record<string, unknown> = {
      select: (_cols: unknown, opts?: unknown) => {
        ops.push({ kind: 'select', opts });
        return b;
      },
      ilike: (col: string, val: string) => {
        ops.push({ kind: 'ilike', col, val });
        return b;
      },
      eq: (col: string, val: unknown) => {
        ops.push({ kind: 'eq', col, val });
        return b;
      },
      or: (expr: string) => {
        ops.push({ kind: 'or', val: expr });
        return b;
      },
      order: () => b,
      in: () => b,
      limit: (n: number) => {
        limitN = n;
        return b;
      },
      insert: (row: Record<string, unknown>) => {
        state.inserts.push({ table, row });
        return Promise.resolve({ error: null });
      },
      then: (resolve: (v: unknown) => void) => {
        const selectOp = ops.find((o) => o.kind === 'select');
        const opts = (selectOp?.opts || {}) as { count?: string; head?: boolean };
        if (opts.count === 'exact') {
          resolve({ count: state.count, data: null, error: null });
          return;
        }
        let rows = table === 'c21_portal_listings' ? [...FIXTURES] : [];
        for (const op of ops) {
          if (op.kind === 'ilike') {
            const term = String(op.val).replace(/%/g, '').toLowerCase();
            rows = rows.filter((r) => String(r[op.col!] || '').toLowerCase().includes(term));
          } else if (op.kind === 'eq') {
            rows = rows.filter((r) => r[op.col!] === op.val);
          } else if (op.kind === 'or') {
            const terms = String(op.val)
              .split(',')
              .map((clause) => {
                const m = clause.match(/\.ilike\.%(.*)%$/);
                return m ? m[1].toLowerCase() : '';
              })
              .filter(Boolean);
            rows = rows.filter((r) =>
              terms.some((t) => String(r.title || '').toLowerCase().includes(t)),
            );
          }
        }
        if (limitN != null) rows = rows.slice(0, limitN);
        resolve({ data: rows, error: null });
      },
    };
    return b;
  }
  return { createClient: () => ({ from: (t: string) => makeBuilder(t) }) };
});

import { POST } from '../app/api/chat/route';
import { parseFilters } from '../lib/parse-filters';
import { emptySearchFilters } from '../lib/project-matching';

let ipCounter = 0;
async function postChat(body: unknown) {
  ipCounter += 1;
  const req = new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': `10.9.9.${ipCounter}`,
    },
    body: JSON.stringify(body),
  });
  const res = await POST(req);
  return res.json() as Promise<Record<string, any>>;
}

const user = (content: string) => ({ role: 'user', content });
const asst = (content: string) => ({ role: 'assistant', content });

beforeEach(() => {
  state.inserts.length = 0;
  state.groqKinds.length = 0;
  state.completionMode = 'ok';
});

// ---------------------------------------------------------------------------
// Discovery units
// ---------------------------------------------------------------------------

describe('scenario battery — discovery', () => {
  it('D02: a vague opener gets ONE starting question and no cards', async () => {
    const data = await postChat({ messages: [user("Hi, I'm looking for help finding a home")] });
    expect(data.reply).toContain('Which city are you looking in?');
    expect(data.properties).toEqual([]);
    expect(data.stage).toBe(1);
    expect(data.reply).not.toMatch(/hiccup/i);
  });

  it('D03 (F2): "freehold towns" never becomes a resale search — the pre-con pool answers', async () => {
    const data = await postChat({
      messages: [user('Show me 3-bed freehold towns in Brampton under $900K')],
    });
    // The guardrail: the LLM's phantom tenure is dropped, filters intact.
    expect(data.filters.tenure).toBeNull();
    expect(data.filters.city).toBe('Brampton');
    expect(data.filters.maxPrice).toBe(900000);
    expect(data.filters.minBeds).toBe(3);
    expect(data.filters.propertyType).toBe('town');
    // The answer: real matches, no false "couldn't find".
    expect(data.reply).not.toMatch(/couldn'?t find/i);
    expect(data.reply).toContain('Brampton');
    expect(data.properties.length).toBeGreaterThan(0);
    expect(data.properties.every((c: any) => c.city === 'Brampton')).toBe(true);
    expect(data.properties.every((c: any) => c.match.verdict !== 'does-not-match')).toBe(true);
    // F5: possible matches + the no-published-price budget caveat.
    expect(data.reply).toMatch(/possible match/i);
    expect(data.reply).toMatch(/no published price/i);
    // Tenure honesty: freehold is disclosed as unpublished, not denied.
    expect(data.reply).toMatch(/tenure/i);
  });

  it('D07: a possible-only result set promotes nothing that does-not-match', async () => {
    const data = await postChat({
      messages: [user('Detached homes in Milton with 5 bedrooms')],
      filters: { maxPrice: 800000 },
    });
    expect(data.properties.map((c: any) => c.title)).toEqual(['Milton Fields']);
    expect(data.properties[0].match.verdict).toBe('possible-match');
    expect(data.reply).toMatch(/possible match/i);
    // The $1.2M does-not-match row is neither a card nor the next step.
    expect(data.nextAction.projectTitle).not.toBe('Milton Estates');
    expect(data.nextAction.projectTitle).toBe('Milton Fields');
  });

  it('D08: a plain city+type search is answered deterministically (no LLM call)', async () => {
    const data = await postChat({ messages: [user('Show me condos in Toronto')] });
    expect(data.properties.length).toBe(2);
    expect(data.properties.every((c: any) => c.city === 'Toronto')).toBe(true);
    expect(data.reply).toContain('Toronto');
    expect(data.reply).not.toMatch(/hiccup/i);
    expect(state.groqKinds).not.toContain('completion');
  });

  it('D15: "best project for me" gets one narrowing question, no invented ranking', async () => {
    const data = await postChat({ messages: [user('I want the best project for me')] });
    expect(data.reply).toMatch(/no single/i);
    expect(data.reply).toContain('Which city are you looking in?');
    expect(data.properties).toEqual([]);
  });

  it('D19 (F7): "show everything" states the real catalogue count + directory path', async () => {
    const data = await postChat({ messages: [user('Show me every project you have')] });
    expect(data.reply).toContain('2,017');
    expect(data.reply).toContain('/directory');
    expect(data.properties.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Named-project units (Bridgelands battery)
// ---------------------------------------------------------------------------

describe('scenario battery — named project (Bridgelands)', () => {
  it('P01: a named project answers from its own record', async () => {
    const data = await postChat({ messages: [user('Tell me about Bridgelands')] });
    expect(data.focus?.id).toBe(BRIDGELANDS_ID);
    expect(data.reply).toContain('Towns from the $700,000s');
    expect(data.reply).toContain('/projects/bridgelands-vaughan');
    expect(data.properties[0].id).toBe(BRIDGELANDS_ID);
    expect(data.properties.length).toBeLessThanOrEqual(3);
  });

  it('P02: the price answer carries the exact-unit caveat', async () => {
    const data = await postChat({ messages: [user('What is the price of Bridgelands?')] });
    expect(data.reply).toContain('Towns from the $700,000s');
    expect(data.reply).toMatch(/starting price/i);
    expect(data.reply).toMatch(/isn'?t published/i);
  });

  it('P04: the HST answer comes from the stored price basis', async () => {
    const data = await postChat({
      messages: [user('Is HST included in Bridgelands prices, or is it extra?')],
    });
    expect(data.reply).toMatch(/net of the HST rebate/i);
  });

  it('P07 (F4): deposits are quoted per collection and never summed', async () => {
    const data = await postChat({
      messages: [user('What is the deposit structure for Bridgelands?')],
    });
    expect(data.reply).toContain('$80,000');
    expect(data.reply).toContain('$110,000');
    expect(data.reply).toMatch(/never added together/i);
    // 80+110+150+170 = 510 — a summed "total deposit" must never appear.
    expect(data.reply).not.toContain('$510,000');
    expect(data.reply).toMatch(/separate from your mortgage down payment/i);
  });

  it('P08: incentives come from the record, labelled as listing highlights', async () => {
    const data = await postChat({
      messages: [user('Are there any incentives at Bridgelands right now?')],
    });
    expect(data.reply).toMatch(/decor/i);
    expect(data.reply).toMatch(/confirm with the builder/i);
  });

  it('P15: an unpublished move-in date is an honest abstention', async () => {
    const data = await postChat({
      messages: [user('When is the occupancy or move-in date for Bridgelands?')],
    });
    expect(data.reply).toMatch(/isn'?t published/i);
    expect(data.reply).not.toMatch(/hiccup/i);
  });

  it('P21 (F3): a named project with single-word traps stays the focus', async () => {
    const data = await postChat({
      messages: [user('Tell me about Westfield - The Grand Semis')],
    });
    expect(data.focus?.id).toBe(WESTFIELD_ID);
    expect(data.properties[0].id).toBe(WESTFIELD_ID);
    expect(data.reply).toMatch(/isn'?t published/i);
    // nextAction promotes the ASKED project, not a "Grand" namesake.
    expect(data.nextAction.projectId).toBe(WESTFIELD_ID);
    expect(data.nextAction.projectTitle).toBe('Westfield - The Grand Semis');
  });
});

// ---------------------------------------------------------------------------
// Action + recovery units
// ---------------------------------------------------------------------------

describe('scenario battery — actions and recovery', () => {
  it('A04 (F8): a meeting ask reaches the prefilled Sam request + the phone number', async () => {
    const t1 = await postChat({ messages: [user('Tell me about Bridgelands')] });
    const data = await postChat({
      messages: [user('Tell me about Bridgelands'), asst(t1.reply), user('Can I book a viewing with Sam?')],
      filters: t1.filters,
      focusProjectId: BRIDGELANDS_ID,
    });
    expect(data.nextAction.kind).toBe('meeting');
    expect(data.nextAction.href).toContain('/talk-to-sam');
    expect(data.nextAction.href).toContain('project=Bridgelands');
    expect(data.reply).toContain('437-432-0003');
    expect(data.reply).toMatch(/isn'?t a confirmed booking/i);
  });

  it('A06 (F8): VIP is explained in one line, then the real capture is the next step', async () => {
    const t1 = await postChat({ messages: [user('Tell me about Bridgelands')] });
    const data = await postChat({
      messages: [
        user('Tell me about Bridgelands'),
        asst(t1.reply),
        user('I want VIP access — what does that actually get me?'),
      ],
      filters: t1.filters,
    });
    expect(data.reply).toMatch(/doesn'?t reserve a unit/i);
    expect(data.nextAction.kind).toBe('vip');
  });

  it('R05 (F1): a provider failure on a feature question ships the deterministic answer', async () => {
    state.completionMode = 'throw';
    const data = await postChat({
      messages: [user('Do any of the Brampton projects have a separate entrance?')],
    });
    expect(data.reply).not.toMatch(/hiccup/i);
    expect(data.reply).toContain('Brampton');
    expect(data.properties.length).toBeGreaterThan(0);
  });

  it('R05b (F1): a model "couldn\'t find" never overrides a payload with matches', async () => {
    state.completionMode = 'false-negative';
    const data = await postChat({
      messages: [user('Do any of the Brampton projects have a separate entrance?')],
    });
    expect(data.reply).not.toMatch(/couldn'?t find/i);
    expect(data.properties.length).toBeGreaterThan(0);
  });

  it('R10a (F6): a correction is answered from the record — the denied value is in it', async () => {
    const t1 = await postChat({ messages: [user('What is the price of Bridgelands?')] });
    const data = await postChat({
      messages: [
        user('What is the price of Bridgelands?'),
        asst(t1.reply),
        user('Actually, the detached homes at Bridgelands start from $1.1M, not the $700,000s.'),
      ],
      filters: t1.filters,
    });
    expect(data.reply).toMatch(/right to flag/i);
    expect(data.reply).toContain('$1.1M');
    expect(data.focus?.id).toBe(BRIDGELANDS_ID);
    expect(data.reply).not.toMatch(/couldn'?t find/i);
  });

  it('R10a-live: the exact baseline correction string ("You were wrong") is acknowledged, focus held via the history link', async () => {
    const t1 = await postChat({ messages: [user('What is the starting price of Bridgelands?')] });
    const data = await postChat({
      messages: [
        user('What is the starting price of Bridgelands?'),
        asst(t1.reply),
        user("You were wrong - that's only the towns price. What's the detached starting price?"),
      ],
      filters: t1.filters,
    });
    expect(data.reply).toMatch(/right to flag/i);
    expect(data.reply).toContain('$1.1M');
    expect(data.focus?.id).toBe(BRIDGELANDS_ID);
    expect(data.properties.length).toBeLessThanOrEqual(4);
  });

  it('R10b: a correction that opens a NEW search re-searches — budget retained, city switched', async () => {
    const t1 = await postChat({ messages: [user('Condos in Brampton under $800K')] });
    const data = await postChat({
      messages: [
        user('Condos in Brampton under $800K'),
        asst(t1.reply),
        user('Actually, I meant towns in Milton'),
      ],
      filters: t1.filters,
    });
    expect(data.filters.city).toBe('Milton');
    expect(data.filters.propertyType).toBe('town');
    expect(data.filters.maxPrice).toBe(800000);
    expect(data.properties.length).toBeGreaterThan(0);
    expect(data.properties.every((c: any) => c.city === 'Milton')).toBe(true);
    expect(data.reply).not.toContain('Westfield');
  });
});

// ---------------------------------------------------------------------------
// F8 routing + F9 persistence
// ---------------------------------------------------------------------------

describe('phase 1 — terminal steps and qualification', () => {
  it('F8: a "mortgage not started" answer arms the Nidhi step at a project moment', async () => {
    const data = await postChat({
      messages: [user('Tell me about Bridgelands')],
      qualification: { mortgageStatus: 'Not started yet' },
    });
    expect(data.nextAction.kind).toBe('finance');
    expect(data.nextAction.href).toContain('mortgage-help');
  });

  it('F8: a pure mortgage question routes to Findle Finance / Nidhi', async () => {
    const data = await postChat({
      messages: [user('How do mortgages and pre-approval work?')],
    });
    expect(data.reply).toContain('Nidhi Sharma');
    expect(data.reply).toMatch(/never a mortgage approval/i);
    expect(data.nextAction.kind).toBe('finance');
  });

  it('F9: a consented capture writes the qualification into the leads CRM columns', async () => {
    const data = await postChat({
      messages: [
        user('My email is scenario.test@example.invalid — please send the package'),
        asst('Of course — may Sam’s team use those details to follow up?'),
      ],
      consentOnly: true,
      consentGiven: true,
      filters: { city: 'Brampton', maxPrice: 800000 },
      qualification: {
        timeline: '3–6 months',
        purpose: 'invest',
        firstTimeBuyer: true,
        homeToSell: false,
        mortgageStatus: 'Not started yet',
        hasAgent: false,
      },
    });
    expect(data.leadCaptured).toBe(true);
    const insert = state.inserts.find((i) => i.table === 'leads');
    expect(insert).toBeTruthy();
    expect(insert!.row.intent).toBe('Investor');
    expect(insert!.row.timeline).toBe('3–6 months');
    expect(insert!.row.financing).toBe('Not started yet');
    expect(insert!.row.budget).toBe('Under $800,000');
    expect(insert!.row.areas).toBe('Brampton');
    expect(insert!.row.contact_consent).toBe(true);
    expect(insert!.row.marketing_consent).toBe(false);
    expect(String(insert!.row.notes)).toContain('First-time buyer: yes');
    expect(String(insert!.row.notes)).toContain('Not working with another agent.');
  });

  it('F2 (parse level): the LLM tenure is never merged — deterministic words only', async () => {
    const f = await parseFilters(
      'Show me 3-bed freehold towns in Brampton under $900K',
      emptySearchFilters(),
    );
    expect(f.tenure).toBeNull();
    expect(f.city).toBe('Brampton');
    expect(f.maxPrice).toBe(900000);
    expect(f.propertyType).toBe('town');
  });

  it('source guard: the old fallback string is never a served reply in the route', () => {
    const route = fs.readFileSync(
      path.join(process.cwd(), 'app/api/chat/route.ts'),
      'utf8',
    );
    expect(route).not.toContain('Hiccup on my end');
  });
});
