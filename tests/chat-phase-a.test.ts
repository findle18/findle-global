// Phase A (Nov 12, 2026) — guided chat: filter memory, stage +
// next-action spine, quick-reply chips, and the consent-gated lead
// capture fix.
//
// Safety: the route tests mock groq-sdk and @supabase/supabase-js
// outright — no live provider call, and the leads "insert" lands in an
// in-memory array, NEVER the live leads table (a real row there is
// emailed by the 15-minute lead-notify cron; see the findle release
// checks skill, 2026-11-10 rule). The fixture email is synthetic
// (@example.invalid) as a second line of defence.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const state = vi.hoisted(() => ({
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  groqKinds: [] as string[],
}));

vi.mock('groq-sdk', () => {
  class FakeGroq {
    chat = {
      completions: {
        create: async (args: { messages: { role: string; content: string }[] }) => {
          const system = args.messages[0]?.content || '';
          if (system.includes('Extract property search filters')) {
            state.groqKinds.push('filters');
            // No gap-fills: the deterministic merge carries the test.
            return { choices: [{ message: { content: '{}' } }] };
          }
          if (system.includes('Extract home-buyer lead details')) {
            state.groqKinds.push('extract');
            return {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      name: 'Phase A Test',
                      email: 'phasea.test@example.invalid',
                      phone: null,
                      budget: '$800K',
                      city: 'Brampton',
                      homeType: 'town',
                      notes: 'wants a town in Brampton',
                    }),
                  },
                },
              ],
            };
          }
          state.groqKinds.push('completion');
          return { choices: [{ message: { content: 'Here is what I found for you.' } }] };
        },
      },
    };
  }
  return { default: FakeGroq };
});

vi.mock('@supabase/supabase-js', () => {
  function makeBuilder(table: string) {
    const b: Record<string, unknown> = {
      select: () => b,
      ilike: () => b,
      order: () => b,
      limit: () => b,
      or: () => b,
      in: () => b,
      insert: (row: Record<string, unknown>) => {
        state.inserts.push({ table, row });
        return Promise.resolve({ error: null });
      },
      // Awaited selects resolve to an empty result set.
      then: (resolve: (v: { data: unknown[]; error: null }) => void) =>
        resolve({ data: [], error: null }),
    };
    return b;
  }
  return { createClient: () => ({ from: (t: string) => makeBuilder(t) }) };
});

import { POST } from '../app/api/chat/route';
import { sanitizeFilters } from '../lib/parse-filters';
import { emptySearchFilters } from '../lib/project-matching';
import {
  deriveStage,
  buildNextAction,
  guideChips,
  propertyChips,
  stageProgressText,
} from '../lib/chat-guide';
import { clamp01, levelToRingScale, levelToRingOpacity } from '../lib/globe-level';

let ipCounter = 0;
function postChat(body: unknown) {
  ipCounter += 1;
  const req = new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': `10.9.8.${ipCounter}`,
    },
    body: JSON.stringify(body),
  });
  return POST(req);
}

beforeEach(() => {
  state.inserts.length = 0;
  state.groqKinds.length = 0;
});

// ---------------------------------------------------------------------------
// sanitizeFilters — client-held state is validated before it is trusted
// ---------------------------------------------------------------------------

describe('sanitizeFilters', () => {
  it('returns empty filters for non-objects', () => {
    expect(sanitizeFilters(null)).toEqual(emptySearchFilters());
    expect(sanitizeFilters('Brampton')).toEqual(emptySearchFilters());
    expect(sanitizeFilters(42)).toEqual(emptySearchFilters());
  });

  it('passes valid values through and drops wrong types', () => {
    const f = sanitizeFilters({
      city: ' Brampton ',
      maxPrice: 800000,
      minBeds: 'three', // wrong type — dropped
      propertyType: 'town',
      transit: true,
      accessibility: 'yes', // wrong type — dropped
      mustHaves: ['separate entrance', 7, ''],
      hacker: 'ignored',
    });
    expect(f.city).toBe('Brampton');
    expect(f.maxPrice).toBe(800000);
    expect(f.minBeds).toBeNull();
    expect(f.propertyType).toBe('town');
    expect(f.transit).toBe(true);
    expect(f.accessibility).toBe(false);
    expect(f.mustHaves).toEqual(['separate entrance']);
    expect((f as unknown as Record<string, unknown>).hacker).toBeUndefined();
  });

  it('drops non-positive numbers', () => {
    const f = sanitizeFilters({ maxPrice: -5, minBeds: 0, minBaths: Number.NaN });
    expect(f.maxPrice).toBeNull();
    expect(f.minBeds).toBeNull();
    expect(f.minBaths).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Guided stage + next action
// ---------------------------------------------------------------------------

describe('deriveStage', () => {
  const base = { propertyCount: 0, hasTitleFocus: false, consentRequired: false, leadCaptured: false };
  it('stage 1 while needs are gathered', () => {
    expect(deriveStage(base)).toBe(1);
  });
  it('stage 2 when matches are on screen', () => {
    expect(deriveStage({ ...base, propertyCount: 3 })).toBe(2);
  });
  it('stage 3 when one project is in focus', () => {
    expect(deriveStage({ ...base, propertyCount: 1, hasTitleFocus: true })).toBe(3);
  });
  it('stage 4 when consent is outstanding or a lead is captured', () => {
    expect(deriveStage({ ...base, propertyCount: 3, consentRequired: true })).toBe(4);
    expect(deriveStage({ ...base, leadCaptured: true })).toBe(4);
  });
  it('progress text names the stage', () => {
    expect(stageProgressText(2)).toBe('Step 2 of 4 — Your matches');
  });
});

describe('buildNextAction', () => {
  it('focus project → breakdown deep link', () => {
    const a = buildNextAction({ focus: { id: 'abc', title: 'Navera' }, top: null, leadCaptured: false });
    expect(a.kind).toBe('link');
    expect(a.href).toBe('/finance/test-my-purchase?project=abc');
    expect(a.label).toContain('Navera');
  });
  it('matches only → VIP package on the top match', () => {
    const a = buildNextAction({ focus: null, top: { id: 'x1', title: 'Five Oaks' }, leadCaptured: false });
    expect(a.kind).toBe('vip');
    expect(a.projectTitle).toBe('Five Oaks');
  });
  it('captured lead → human next step', () => {
    const a = buildNextAction({ focus: { id: 'a', title: 'T' }, top: null, leadCaptured: true });
    expect(a.href).toBe('/talk-to-sam');
  });
  it('nothing yet → no action', () => {
    expect(buildNextAction({ focus: null, top: null, leadCaptured: false }).kind).toBe('none');
  });
});

// ---------------------------------------------------------------------------
// Quick-reply chips
// ---------------------------------------------------------------------------

describe('guideChips', () => {
  it('stage 1 asks city, then budget, then type', () => {
    const empty = emptySearchFilters();
    expect(guideChips({ stage: 1, filters: empty, cards: [] }).map((c) => c.label)).toContain('Brampton');
    const withCity = { ...empty, city: 'Brampton' };
    expect(guideChips({ stage: 1, filters: withCity, cards: [] }).map((c) => c.label)).toContain('Under $800K');
    const withBudget = { ...withCity, maxPrice: 800000 };
    expect(guideChips({ stage: 1, filters: withBudget, cards: [] }).map((c) => c.label)).toContain('Townhouse');
  });

  it('stage 2 derives area chips from the returned cards only', () => {
    const chips = guideChips({
      stage: 2,
      filters: { ...emptySearchFilters(), city: 'Vaughan' },
      cards: [{ neighborhood: 'Weston Rd & Teston Rd' }, { neighborhood: 'Kleinburg' }, {}],
    });
    const labels = chips.map((c) => c.label);
    expect(labels).toContain('Weston Rd & Teston Rd');
    expect(labels).toContain('Kleinburg');
    expect(labels).toContain('Cheaper options');
  });

  it('stage 3 leads with the breakdown link', () => {
    const chips = guideChips({
      stage: 3,
      filters: emptySearchFilters(),
      cards: [],
      focusHref: '/finance/test-my-purchase?project=abc',
    });
    expect(chips[0]).toEqual({ label: 'Get the full breakdown', href: '/finance/test-my-purchase?project=abc' });
  });

  it('per-property chips speak in the visitor voice about that project', () => {
    const chips = propertyChips({ title: 'Bridgelands', city: 'Vaughan' });
    expect(chips.map((c) => c.label)).toEqual(['I like this one', 'Not quite right', 'What’s the area like?']);
    expect(chips[0].send).toContain('Bridgelands');
  });
});

// ---------------------------------------------------------------------------
// Globe ring math
// ---------------------------------------------------------------------------

describe('globe level math', () => {
  it('clamps and scales within bounds', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(levelToRingScale(0)).toBe(1);
    expect(levelToRingScale(1)).toBeCloseTo(1.45);
    expect(levelToRingOpacity(0)).toBeCloseTo(0.25);
    expect(levelToRingOpacity(1)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// /api/chat contract — filters echo, additive fields, consent path
// ---------------------------------------------------------------------------

describe('/api/chat Phase A contract', () => {
  const convo = [
    { role: 'user', content: 'I am looking in Brampton' },
    { role: 'assistant', content: 'Great — what is your budget?' },
    { role: 'user', content: 'under $800K, and my email is phasea.test@example.invalid' },
  ];

  it('echoes merged filters: remembered city + new budget (the amnesia fix)', async () => {
    const res = await postChat({
      messages: [
        { role: 'user', content: 'under $800K' },
      ],
      filters: { ...emptySearchFilters(), city: 'Brampton' },
    });
    const data = await res.json();
    expect(data.filters.city).toBe('Brampton');
    expect(data.filters.maxPrice).toBe(800000);
    // Back-compat + additive shape.
    expect(typeof data.reply).toBe('string');
    expect(Array.isArray(data.properties)).toBe(true);
    expect(data.stage).toBeGreaterThanOrEqual(1);
    expect(data.nextAction).toBeDefined();
  });

  it('details shared WITHOUT consent: consentRequired, and NO lead row is written', async () => {
    const res = await postChat({ messages: convo });
    const data = await res.json();
    expect(data.consentRequired).toBe(true);
    expect(data.leadCaptured).toBe(false);
    expect(state.inserts.filter((i) => i.table === 'leads')).toHaveLength(0);
  });

  it('consentOnly + consentGiven: stores the lead WITH the consent columns populated', async () => {
    const res = await postChat({ messages: convo, consentGiven: true, consentOnly: true });
    const data = await res.json();
    expect(data.leadCaptured).toBe(true);
    expect(data.reply).toBeNull();
    const leads = state.inserts.filter((i) => i.table === 'leads');
    expect(leads).toHaveLength(1);
    const row = leads[0].row;
    expect(row.source).toBe('ai_chat');
    expect(row.email).toBe('phasea.test@example.invalid');
    expect(row.contact_consent).toBe(true);
    expect(row.marketing_consent).toBe(false);
    expect(typeof row.consent_at).toBe('string');
    expect(new Date(row.consent_at as string).toString()).not.toBe('Invalid Date');
    // The consent retry must not run a second chat completion.
    expect(state.groqKinds).toContain('extract');
    expect(state.groqKinds).not.toContain('completion');
  });

  it('consentOnly WITHOUT consent stores nothing', async () => {
    const res = await postChat({ messages: convo, consentOnly: true });
    const data = await res.json();
    expect(data.consentRequired).toBe(true);
    expect(state.inserts.filter((i) => i.table === 'leads')).toHaveLength(0);
  });

  it('consent given inline with a normal message also stores with consent columns', async () => {
    const res = await postChat({ messages: convo, consentGiven: true });
    const data = await res.json();
    expect(data.leadCaptured).toBe(true);
    const leads = state.inserts.filter((i) => i.table === 'leads');
    expect(leads).toHaveLength(1);
    expect(leads[0].row.contact_consent).toBe(true);
    expect(leads[0].row.consent_at).toBeTruthy();
  });

  it('rejects an over-long history (existing P2-11 cap intact)', async () => {
    const res = await postChat({
      messages: Array.from({ length: 21 }, () => ({ role: 'user', content: 'hi' })),
    });
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// Source guards — the wiring Sam asked for stays wired
// ---------------------------------------------------------------------------

describe('Phase A source guards', () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('homepage hero leads with the Ask bar + quick actions (greeter removed 2026-11-14)', () => {
    const hero = read('app/redesign-preview/components/Hero.tsx');
    // The Living Earth globe greeter was removed on Sam's instruction —
    // the homepage must not render it or its welcome copy.
    expect(hero).not.toContain('HeroGlobe');
    expect(hero).not.toContain('hero-greeter');
    expect(hero).not.toContain('Welcome to');
    // The Ask hero stays: headline + ask form at the top of the hero.
    expect(hero).toContain('Ask about any');
    expect(hero).toContain('id="ask-q"');
    expect(hero).toContain('Talk to a real person');
    expect(hero).toContain('Test My Purchase');
    expect(hero).toContain('Home valuation — request');
    // Exactly one H1 on the homepage hero.
    expect(hero.match(/<h1/g)).toHaveLength(1);
  });

  it('chat widget runs the consent step and persists the journey', () => {
    const widget = read('app/components/ChatWidget.tsx');
    expect(widget).toContain('consentOnly: true');
    expect(widget).toContain('Yes, save my details');
    expect(widget).toContain('findle_chat_session');
    expect(widget).toContain('stageProgressText');
    expect(widget).toContain('/talk-to-sam');
  });

  it('one shared CTA row serves widget and ask', () => {
    expect(read('app/components/ChatWidget.tsx')).toContain('ProjectCtaRow');
    expect(read('app/ask/page.tsx')).toContain('ProjectCtaRow');
    const row = read('app/components/ProjectCtaRow.tsx');
    expect(row).toContain('Send me the VIP package');
    expect(row).toContain('Get the full breakdown');
    expect(row).toContain('/finance/test-my-purchase?project=');
  });

  it('commission/co-op wording stays out of the new surfaces', () => {
    for (const p of [
      'app/components/ChatWidget.tsx',
      'app/components/ProjectCtaRow.tsx',
      'app/components/FindleGlobe.tsx',
      'app/redesign-preview/components/Hero.tsx',
      'lib/chat-guide.ts',
      'app/api/chat/route.ts',
    ]) {
      const src = read(p).toLowerCase();
      expect(src).not.toMatch(/co-op|cooperation commission|broker commission/);
    }
  });
});
