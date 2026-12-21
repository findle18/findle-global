// Repair round 3 QA (Dec 18, 2026) — priorities 4+5+6:
// 4. Stack overflow in bundle 8371 (lib/compare-store): load rewrote
//    the store and dispatched findle:compare-changed; tray listeners
//    answer that event by loading again -> synchronous recursion.
// 5. Hydration: load must be a pure read for an already-canonical
//    selection (no write, no event) so mount/focus sync cannot loop
//    or diverge from the server render.
// 6. Rolling Woods band/TBA price is possible-only (never confirmed,
//    never exact math); Cornerstone typed claims are modelled per
//    home type and only the conflicting type is withheld.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMPARE_CHANGED_EVENT,
  COMPARE_LEGACY_KEY,
  COMPARE_STORE_KEY,
  loadCompareEntries,
  writeCompareEntries,
  type CompareStorage,
} from '../lib/compare-store';
import {
  classifyPriceEvidence,
  parseTypedPriceClaims,
} from '../lib/project-conflicts';
import { evaluateCandidate } from '../lib/project-matching';
import { parsePriceDollars } from '../lib/phase2-bayut';

function fakeStorage(seed: Record<string, string> = {}): CompareStorage & {
  data: Map<string, string>;
  writes: number;
} {
  const data = new Map(Object.entries(seed));
  const store = {
    data,
    writes: 0,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.writes += 1;
      data.set(k, v);
    },
    removeItem: (k: string) => {
      store.writes += 1;
      data.delete(k);
    },
  };
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('compare store: no load/write/dispatch recursion', () => {
  it('tray-style listener (load on compare-changed) terminates', () => {
    const store = fakeStorage({
      [COMPARE_STORE_KEY]: JSON.stringify([
        { id: 'rolling-woods-brampton', title: 'Rolling Woods' },
      ]),
    });
    const bus = new EventTarget();
    vi.stubGlobal('window', bus);
    let syncs = 0;
    // PersistentCompareTray.sync / DecisionCard.sync exactly.
    const sync = () => {
      syncs += 1;
      if (syncs > 50) throw new Error('recursion');
      loadCompareEntries(store);
    };
    bus.addEventListener(COMPARE_CHANGED_EVENT, sync);
    // Mount/focus sync, then an explicit write (add-to-compare).
    expect(loadCompareEntries(store)).toHaveLength(1);
    writeCompareEntries(
      [{ id: 'rolling-woods-brampton', title: 'Rolling Woods' }],
      store,
    );
    expect(syncs).toBe(1); // only the explicit write signals
  });

  it('loading an already-canonical selection is a pure read', () => {
    const store = fakeStorage({
      [COMPARE_STORE_KEY]: JSON.stringify([
        { id: 'rolling-woods-brampton', title: 'Rolling Woods' },
      ]),
    });
    const bus = new EventTarget();
    vi.stubGlobal('window', bus);
    let events = 0;
    bus.addEventListener(COMPARE_CHANGED_EVENT, () => {
      events += 1;
    });
    loadCompareEntries(store);
    loadCompareEntries(store);
    expect(store.writes).toBe(0);
    expect(events).toBe(0);
  });

  it('legacy migration still rewrites silently and removes the legacy key', () => {
    const store = fakeStorage({
      [COMPARE_LEGACY_KEY]: JSON.stringify(['rolling-woods-brampton']),
    });
    const bus = new EventTarget();
    vi.stubGlobal('window', bus);
    let events = 0;
    bus.addEventListener(COMPARE_CHANGED_EVENT, () => {
      events += 1;
    });
    expect(loadCompareEntries(store)).toEqual([
      { id: 'rolling-woods-brampton', title: null },
    ]);
    expect(store.data.has(COMPARE_LEGACY_KEY)).toBe(false);
    expect(JSON.parse(store.data.get(COMPARE_STORE_KEY)!)).toEqual([
      { id: 'rolling-woods-brampton', title: null },
    ]);
    expect(events).toBe(0);
  });
});

const ROLLING = {
  title: 'Rolling Woods',
  city: 'Brampton',
  price_text: 'Townhomes from the $600,000s',
  beds_text: '3 - 5 bedrooms',
  highlights: ['Freehold 3- & 4-storey townhomes at 150 Rollingwood Dr'],
};
const CORNERSTONE = {
  title: 'Cornerstone',
  city: 'Brampton',
  price_text: 'Towns from $629,990; detached from $1,049,990',
  beds_text: '3 Bedroom - 5 Bedroom',
  highlights: [
    "Towns from $629,990; 33' detached from $1,099,990",
    'Heritage Heights area',
    'Price check: Findle towns from $629,990 matches Primont page Nov 27, 2026; audit figure $649,990 not on the current page — needs review',
  ],
};

describe('Rolling Woods: band price is possible-only', () => {
  it('classifies as band, confirm-required, no usable exact figure', () => {
    const c = classifyPriceEvidence(ROLLING.price_text, ROLLING.highlights);
    expect(c.kind).toBe('band');
    expect(c.confirmRequired).toBe(true);
    expect(c.exactDollars).toBeNull();
    expect(c.usableExactDollars).toBeNull();
  });

  it('price-only brief inside the band is possible, never confirmed', () => {
    const ev = evaluateCandidate(ROLLING, {
      city: 'Brampton',
      maxPrice: 900000,
      propertyType: 'town',
    });
    expect(ev.verdict).toBe('possible-match');
    expect(ev.criteria.find((x) => x.key === 'price')?.status).toBe('unknown');
    expect(ev.criteria.find((x) => x.key === 'price')?.detail).toMatch(
      /possible match only/,
    );
  });

  it('TBA shape is possible-only too', () => {
    const ev = evaluateCandidate(
      { ...ROLLING, price_text: 'Pricing TBA' },
      { city: 'Brampton', maxPrice: 900000, propertyType: 'town' },
    );
    expect(ev.verdict).toBe('possible-match');
    expect(ev.criteria.find((x) => x.key === 'price')?.status).toBe('unknown');
  });

  it('band floor never feeds monthly/finance math', () => {
    expect(parsePriceDollars('Townhomes from the $600,000s')).toBeNull();
    expect(parsePriceDollars('From $1.1Ms')).toBeNull();
    expect(parsePriceDollars('Pricing TBA')).toBeNull();
    expect(parsePriceDollars('Towns from $629,990')).toBe(629990);
  });
});

describe('Cornerstone: typed claims, conflicting type withheld', () => {
  it('parses typed claims per home type', () => {
    expect(parseTypedPriceClaims(CORNERSTONE.price_text)).toEqual([
      expect.objectContaining({ type: 'town', dollars: 629990 }),
      expect.objectContaining({ type: 'detached', dollars: 1049990 }),
    ]);
  });

  it('detached conflicts, towns corroborated and usable with its type', () => {
    const c = classifyPriceEvidence(CORNERSTONE.price_text, CORNERSTONE.highlights);
    expect(c.kind).toBe('conflict');
    expect(c.confirmRequired).toBe(true);
    expect(c.exactDollars).toBeNull();
    expect(c.conflictingTypes).toEqual(['detached']);
    expect(c.usableExactDollars).toBe(629990);
    expect(c.usableType).toBe('town');
    expect(c.conflict).toMatchObject({
      headlineDollars: 1049990,
      claimDollars: 1099990,
    });
  });

  it('town brief can confirm on the corroborated towns figure', () => {
    const ev = evaluateCandidate(CORNERSTONE, {
      city: 'Brampton',
      maxPrice: 900000,
      propertyType: 'town',
    });
    expect(ev.criteria.find((x) => x.key === 'price')?.status).toBe('confirmed');
    expect(ev.criteria.find((x) => x.key === 'price')?.detail).toMatch(/withheld/);
  });

  it('detached brief stays possible — disputed figure never confirms', () => {
    const ev = evaluateCandidate(CORNERSTONE, {
      city: 'Brampton',
      maxPrice: 1200000,
      propertyType: 'detached',
    });
    expect(ev.verdict).toBe('possible-match');
    expect(ev.criteria.find((x) => x.key === 'price')?.status).toBe('unknown');
  });

  it('untyped brief stays possible while any type conflicts', () => {
    const ev = evaluateCandidate(CORNERSTONE, {
      city: 'Brampton',
      maxPrice: 900000,
    });
    expect(ev.criteria.find((x) => x.key === 'price')?.status).toBe('unknown');
  });

  it('agreeing multi-type headline is exact at the lowest claim', () => {
    const c = classifyPriceEvidence(CORNERSTONE.price_text, [
      "Towns from $629,990; 33' detached from $1,049,990",
    ]);
    expect(c.kind).toBe('exact');
    expect(c.exactDollars).toBe(629990);
    expect(c.conflictingTypes).toEqual([]);
  });
});
