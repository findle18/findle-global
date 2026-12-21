// tests/finance-compare-project-task-c.test.ts — Task C regressions:
// one shared assumption source (4.79% example rate retained exactly),
// Arbor Grove down-payment math, compare adds that never overwrite,
// persistent tray copy/state, and the project-page section/CTA shell.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  EXAMPLE_RATE_PCT,
  downPaymentDollars,
  formatRatePct,
  rateAssumptionLabel,
  readGuidedJourney,
  resolveGuidedAssumptionsWithSource,
  writeGuidedAssumptions,
} from '../lib/finance-assumptions';
import {
  COMPARE_MAX,
  addCompareEntryFront,
  compareTrayLabel,
  loadCompareEntries,
  mergeCompareSelection,
  parseCompareEntries,
  writeCompareEntries,
  type CompareEntry,
} from '../lib/compare-store';
import { addSavedAcrossStores, canonicalSavedKey, readSavedIds } from '../lib/saved-homes';
import { POST as costEstimate } from '../app/api/cost-estimate/route';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';
const { downPaymentCentsFromPct, emptyDraft, seedGuidedAssumptions } =
  await import('../app/components/finance/finance-ui');

const entry = (id: string): CompareEntry => ({ id, title: id });

function memoryStore() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('Arbor Grove $711,000 down-payment regression', () => {
  it('20% = $142,200, 15% = $106,650, back to 20% = $142,200', () => {
    expect(downPaymentDollars(711_000, 20)).toBe(142_200);
    expect(downPaymentDollars(711_000, 15)).toBe(106_650);
    expect(downPaymentDollars(711_000, 20)).toBe(142_200);
    // Same figures through the finance draft cents helper.
    expect(downPaymentCentsFromPct(71_100_000, 20)).toBe(14_220_000);
    expect(downPaymentCentsFromPct(71_100_000, 15)).toBe(10_665_000);
    expect(downPaymentCentsFromPct(71_100_000, 20)).toBe(14_220_000);
  });

  it('a preselected Arbor draft seeds 20% / $142,200 at the example rate', () => {
    const draft = {
      ...emptyDraft(),
      projectId: 'arbor',
      priceCents: 71_100_000,
      priceBasis: 'net' as const,
    };
    const seeded = seedGuidedAssumptions(draft, null);
    expect(seeded.plannedDownPct).toBe(20);
    expect(seeded.plannedDownCents).toBe(14_220_000);
    expect(seeded.ratePct).toBe(4.79);
  });

  it('cost-estimate API defaults to the shared example, exact dollars', async () => {
    const res = await costEstimate(
      new Request('http://test/api/cost-estimate', {
        method: 'POST',
        body: JSON.stringify({ price: 711_000 }),
      }),
    );
    const body = await res.json();
    expect(body.inputs).toMatchObject({ downPaymentPct: 20, rate: 4.79, amortYears: 25 });
    expect(body.upfront.downPayment).toBe(142_200);
    expect(body.assumptions.join(' ')).toContain('4.79% example rate');

    const res15 = await costEstimate(
      new Request('http://test/api/cost-estimate', {
        method: 'POST',
        body: JSON.stringify({ price: 711_000, downPaymentPct: 15, rate: 4.79 }),
      }),
    );
    expect((await res15.json()).upfront.downPayment).toBe(106_650);
  });
});

describe('4.79% example rate is retained exactly, never rounded to 5%', () => {
  it('resolve + format + label keep 4.79 and say "example rate"', () => {
    const resolved = resolveGuidedAssumptionsWithSource(null);
    expect(resolved.ratePct).toBe(EXAMPLE_RATE_PCT);
    expect(resolved.ratePct).toBe(4.79);
    expect(resolved.rateIsExample).toBe(true);
    expect(formatRatePct(resolved.ratePct)).toBe('4.79');
    expect(formatRatePct(resolved.ratePct)).not.toBe('5');
    expect(rateAssumptionLabel(resolved.ratePct, true)).toContain('4.79% example rate');
    expect(rateAssumptionLabel(5.1, false)).toContain('5.1% rate (your assumption');
  });

  it('guided-store round-trip preserves 4.79 (refresh-safe)', () => {
    const store = memoryStore();
    writeGuidedAssumptions(
      { assumptions: { downPct: 20, ratePct: 4.79, amortYears: 25 } },
      store,
    );
    expect(readGuidedJourney(store).assumptions.ratePct).toBe(4.79);
    expect(resolveGuidedAssumptionsWithSource(readGuidedJourney(store).assumptions)).toMatchObject({
      ratePct: 4.79,
      rateIsExample: false, // stored by the journey — provenance, not value
    });
  });

  it('project/compare/finance surfaces read the shared source, no local 4.79 defaults', () => {
    const surfaces = [
      'app/projects/[slug]/DecisionCard.tsx',
      'app/projects/[slug]/DetailClient.tsx',
      'app/components/CompareTray.tsx',
      'app/components/CostCalculator.tsx',
      'app/futuristic-compare/FuturisticCompare.tsx',
      'app/api/cost-estimate/route.ts',
      'app/tools/pre-construction-comparison/ComparisonTool.tsx',
    ];
    for (const file of surfaces) {
      const src = readFileSync(file, 'utf8');
      expect(src, file).toContain('lib/finance-assumptions');
      expect(src, file).not.toMatch(/ratePct:\s*4\.79|rate\s*=\s*4\.79|useState\('4\.79'\)/);
      expect(src, file).not.toMatch(/Math\.round\([^)]*rate/i);
    }
    // The project rate slider must be able to hold 4.79 (step 0.05 snapped to 4.80).
    expect(readFileSync('app/projects/[slug]/DetailClient.tsx', 'utf8')).toContain('step={0.01}');
  });
});

describe('compare adds never overwrite (max 3, persistent)', () => {
  it('a FindleGPT single-id link merges into the existing selection', () => {
    const existing = [entry('arbor-grove'), entry('rolling-woods')];
    const merged = mergeCompareSelection(existing, [entry('maya-towns')]);
    expect(merged.entries.map((e) => e.id)).toEqual([
      'arbor-grove',
      'rolling-woods',
      'maya-towns',
    ]);
    expect(merged.added.map((e) => e.id)).toEqual(['maya-towns']);
    expect(merged.skipped).toEqual([]);
  });

  it('a full tray keeps its three homes; the new home is skipped, not swapped in', () => {
    const existing = [entry('a-home'), entry('b-home'), entry('c-home')];
    const merged = mergeCompareSelection(existing, [entry('d-home')]);
    expect(merged.entries).toEqual(existing);
    expect(merged.skipped.map((e) => e.id)).toEqual(['d-home']);

    const front = addCompareEntryFront(existing, { id: 'd-home', title: 'D' });
    expect(front.full).toBe(true);
    expect(front.entries).toEqual(existing);
  });

  it('cap is 3 and duplicates collapse', () => {
    expect(COMPARE_MAX).toBe(3);
    expect(
      parseCompareEntries(['a-home', 'b-home', 'c-home', 'd-home', 'a-home']),
    ).toHaveLength(3);
    const dup = addCompareEntryFront([entry('a-home'), entry('b-home')], { id: 'b-home' });
    expect(dup.duplicate).toBe(true);
    expect(dup.entries.map((e) => e.id)).toEqual(['b-home', 'a-home']);
  });

  it('selection survives a refresh (same store, fresh load) with tray copy', () => {
    const store = memoryStore();
    writeCompareEntries([entry('arbor-grove'), entry('maya-towns')], store);
    // "Refresh": nothing in memory, load straight from storage again.
    expect(loadCompareEntries(store).map((e) => e.id)).toEqual(['arbor-grove', 'maya-towns']);
    expect(compareTrayLabel(2)).toBe('2 homes selected');
    expect(compareTrayLabel(1)).toBe('1 home selected');
    const tray = readFileSync('app/components/CompareTray.tsx', 'utf8');
    expect(tray).toContain('compareTrayLabel(entries.length)');
    expect(tray).toContain('Compare now');
    expect(tray).toContain('PersistentCompareTray');
  });

  it('compare page merges ?ids= instead of writing only the URL ids', () => {
    const src = readFileSync('app/futuristic-compare/FuturisticCompare.tsx', 'utf8');
    expect(src).toContain('mergeCompareSelection(');
    expect(src).toContain('loadCompareEntries()');
  });
});

describe('saved state is shared across stores', () => {
  it('a save is visible via readSavedIds under its canonical key', () => {
    const store = memoryStore();
    addSavedAcrossStores(store, {
      id: 'local-arbor-grove',
      listing_id: 'arbor-grove',
      listing_title: 'Arbor Grove',
      source: 'test',
      created_at: '2026-12-09T00:00:00.000Z',
    });
    expect(readSavedIds(store).has(canonicalSavedKey('arbor-grove'))).toBe(true);
  });
});

describe('project page shell', () => {
  it('sticky section nav anchors exist for every label', () => {
    const src = readFileSync('app/futuristic-project-detail/FuturisticProjectDetail.tsx', 'utf8');
    for (const [label, id] of [
      ['Overview', 'overview'],
      ['Floor Plans', 'floor-plans'],
      ['Costs', 'costs'],
      ['Location', 'location'],
      ['Documents', 'documents'],
    ] as const) {
      expect(src).toContain(`href="#${id}">${label}</a>`);
      expect(src).toContain(`id="${id}"`);
    }
    expect(readFileSync('app/futuristic-project-detail/futuristic-project-detail.css', 'utf8')).toContain(
      '.pd-section-nav{position:sticky',
    );
  });

  it('primary CTA + Save/Compare/Run my numbers + why/confirmation', () => {
    const card = readFileSync('app/projects/[slug]/DecisionCard.tsx', 'utf8');
    expect(card).toContain('Get current pricing &amp; availability');
    expect(card).toContain("'Save'");
    expect(card).toContain('Compare (${compareEntries.length}');
    expect(card).toContain('Run my numbers');
    expect(card).toContain('Why consider it');
    expect(card).toContain('What needs confirmation');
    expect(readFileSync('app/projects/[slug]/DetailClient.tsx', 'utf8')).toContain(
      'Get current pricing &amp; availability',
    );
  });
});
