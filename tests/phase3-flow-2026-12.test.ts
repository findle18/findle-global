// Phase 3 flow (2026-12): Ask pill below intake, in-compare
// add/replace (max 3, never silent overwrite), project section
// order, finance unit-swap freshness, compare tray on all surfaces,
// cash-table money-timeline order.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';

const { replaceCompareEntry, mergeCompareSelection, COMPARE_MAX } =
  await import('../lib/compare-store');
const { applyPrefillToDraft, applyUnitSwap, emptyDraft, calculateDraft } =
  await import('../app/components/finance/finance-ui');
type ProjectPrefill = Parameters<typeof applyPrefillToDraft>[1];

const read = (p: string) => readFileSync(p, 'utf8');
const entry = (slug: string) => ({ id: slug, title: slug });

describe('in-compare add/replace', () => {
  it('explicit replace swaps only the named home, order preserved, cap held', () => {
    const three = [entry('a-one'), entry('b-two'), entry('c-three')];
    const { entries, replaced } = replaceCompareEntry(three, 'b-two', entry('d-four'));
    expect(replaced).toBe(true);
    expect(entries.map((e) => e.id)).toEqual(['a-one', 'd-four', 'c-three']);
    expect(entries).toHaveLength(COMPARE_MAX);
  });

  it('never silently overwrites: missing outgoing or duplicate incoming is a no-op', () => {
    const three = [entry('a-one'), entry('b-two'), entry('c-three')];
    expect(replaceCompareEntry(three, 'gone', entry('d-four'))).toEqual({
      entries: three,
      replaced: false,
    });
    expect(replaceCompareEntry(three, 'b-two', entry('a-one')).replaced).toBe(false);
    // Adding a 4th without an explicit replace keeps the original three.
    const merged = mergeCompareSelection(three, [entry('d-four')]);
    expect(merged.entries.map((e) => e.id)).toEqual(['a-one', 'b-two', 'c-three']);
    expect(merged.skipped).toHaveLength(1);
  });
});

const prefill = (over: Partial<ProjectPrefill> = {}): ProjectPrefill => ({
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'test-project',
  title: 'Test Project',
  city: 'Brampton',
  developer: 'Builder',
  priceText: 'From $600,000',
  priceCents: 60_000_000,
  priceBasis: 'net',
  depositPlans: [
    {
      label: 'Deposit',
      kind: 'schedule',
      total: 60000,
      totalText: '$60,000',
      summary: null,
      note: null,
      instalments: [{ when: 'On signing', amount: 10000 }],
    } as never,
  ],
  depositPayee: null,
  incentives: [],
  occupancyLines: [],
  closingLines: [],
  noCondoFees: false,
  isPilot: false,
  pilotNote: '',
  priceVerified: false,
  ...over,
});

describe('finance unit-swap freshness', () => {
  it('unit swap updates price/basis/label, down dollars and snapshot together', () => {
    const draft = {
      ...emptyDraft(),
      projectId: prefill().id,
      priceCents: 60_000_000,
      plannedDownPct: 20,
      plannedDownCents: 12_000_000,
      ratePct: 4.79,
      selectedDepositPlan: 'Stale Collection',
    };
    const next = applyUnitSwap(draft, prefill(), {
      id: 'unit-1',
      label: 'Unit 62',
      priceCents: 75_000_000,
      priceBasis: 'inclusive',
    });
    expect(next.priceCents).toBe(75_000_000);
    expect(next.priceBasis).toBe('inclusive');
    expect(next.priceSource).toBe('selected-unit');
    expect(next.unitLabel).toBe('Unit 62');
    expect(next.plannedDownCents).toBe(15_000_000); // 20% of the NEW price
    expect(next.selectedDepositPlan).toBeNull(); // stale collection cleared
    expect(next.sourceSnapshot?.priceCents).toBe(75_000_000);
    expect(next.ratePct).toBe(4.79); // buyer assumption preserved
  });

  it('swap back to starting price and unpriced unit never keep stale figures', () => {
    const draft = {
      ...emptyDraft(),
      projectId: prefill().id,
      priceCents: 75_000_000,
      priceSource: 'selected-unit' as const,
      unitLabel: 'Unit 62',
      plannedDownPct: 20,
      plannedDownCents: 15_000_000,
    };
    const back = applyUnitSwap(draft, prefill(), null);
    expect(back.priceCents).toBe(60_000_000);
    expect(back.unitLabel).toBe('');
    expect(back.plannedDownCents).toBe(12_000_000);

    const unpriced = applyUnitSwap(draft, prefill(), {
      id: 'unit-2',
      label: 'Unit 63',
      priceCents: null,
      priceBasis: 'unknown',
    });
    expect(unpriced.priceCents).toBeNull(); // not the old unit/starting price
    expect(unpriced.plannedDownCents).toBeNull();
  });

  it('?unit= prefill on the same project recomputes down dollars (no stale)', () => {
    const draft = {
      ...emptyDraft(),
      projectId: prefill().id,
      priceCents: 60_000_000,
      plannedDownPct: 20,
      plannedDownCents: 12_000_000,
    };
    const next = applyPrefillToDraft(
      draft,
      prefill({
        unit: { id: 'unit-1', label: 'Unit 62', priceCents: 75_000_000, priceBasis: 'net' },
      }),
    );
    expect(next.priceCents).toBe(75_000_000);
    expect(next.plannedDownCents).toBe(15_000_000);
    expect(next.sourceSnapshot?.priceCents).toBe(75_000_000);
    // Engine sees the new price, not a cached one.
    expect(calculateDraft({ ...next, ratePct: 4.79 }).result.inputs.priceCents).toBe(75_000_000);
  });

  it('project swap replaces price/deposits and clears unit + collection', () => {
    const draft = {
      ...emptyDraft(),
      projectId: 'old-project',
      priceCents: 90_000_000,
      unitLabel: 'Old Unit',
      selectedDepositPlan: 'Old Collection',
      depositPlans: prefill().depositPlans,
    };
    const next = applyPrefillToDraft(draft, prefill());
    expect(next.projectId).toBe(prefill().id);
    expect(next.priceCents).toBe(60_000_000);
    expect(next.unitLabel).toBe('');
    expect(next.selectedDepositPlan).toBeNull();
  });
});

describe('surfaces and order (source contracts)', () => {
  it('Ask pill is inline below the homepage intake and stacks above the tray elsewhere', () => {
    const landing = read('app/cinematic/CinematicLanding.tsx');
    expect(landing.indexOf('<GuidedIntake />')).toBeLessThan(
      landing.indexOf('<FindleGPTWidget placement="inline" />'),
    );
    const widget = read('app/components/FindleGPTWidget.tsx');
    expect(widget).toContain("placement === 'inline'");
    expect(widget).toContain('var(--findle-tray-offset, 0px)');
  });

  it('compare tray mounts on all buyer surfaces, once each', () => {
    for (const f of [
      'app/components/SiteChrome.tsx',
      'app/cinematic/CinematicLanding.tsx',
      'app/directory/layout.tsx',
      'app/projects/layout.tsx',
      'app/blogs/layout.tsx',
      'app/shortlist/layout.tsx',
    ]) {
      expect(read(f), f).toContain('<PersistentCompareTray />');
    }
    // No duplicate local mounts left behind.
    expect(read('app/finance/page.tsx')).not.toContain('PersistentCompareTray');
    expect(read('app/projects/[slug]/DecisionCard.tsx')).not.toContain('PersistentCompareTray');
    const tray = read('app/components/CompareTray.tsx');
    expect(tray).toContain("'/compare'"); // full tray owns /compare
    expect(tray).toContain('replaceCompareEntry');
  });

  it('project sections follow Overview | Floor Plans | Costs | Location | Documents', () => {
    const detail = read('app/futuristic-project-detail/FuturisticProjectDetail.tsx');
    const order = ['id="overview"', 'id="floor-plans"', 'id="costs"', 'id="location"', 'id="documents"']
      .map((s) => detail.indexOf(s));
    expect(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1]))).toBe(true);
    const nav = detail.slice(detail.indexOf('pd-section-nav'), detail.indexOf('</nav>', detail.indexOf('pd-section-nav')));
    expect(nav.indexOf('#overview')).toBeLessThan(nav.indexOf('#floor-plans'));
    expect(nav.indexOf('#floor-plans')).toBeLessThan(nav.indexOf('#costs'));
    expect(nav.indexOf('#costs')).toBeLessThan(nav.indexOf('#location'));
    expect(nav.indexOf('#location')).toBeLessThan(nav.indexOf('#documents'));
    expect(read('app/futuristic-project-detail/futuristic-project-detail.css')).toContain(
      '.pd-section-nav{position:sticky',
    );
  });

  it('why / what-confirm sit above the cash snapshot; cash rows are in timeline order', () => {
    const card = read('app/projects/[slug]/DecisionCard.tsx');
    expect(card.indexOf('Why consider it')).toBeLessThan(card.indexOf('dc-cash-title'));
    expect(card.indexOf('What needs confirmation')).toBeLessThan(card.indexOf('dc-cash-title'));
    const rows = [
      'Deposit credited toward down payment',
      '<dt>Down payment</dt>',
      'Down still due at closing',
      'Mortgage payment (est.)',
    ].map((s) => card.indexOf(s));
    expect(rows.every((v, i) => v >= 0 && (i === 0 || v > rows[i - 1]))).toBe(true);

    const tray = read('app/components/CompareTray.tsx');
    const trayRows = [
      '<dt>Price</dt>',
      'First deposit',
      'Deposit total',
      'Down payment total (est.)',
      'Down still due at closing',
      'Monthly mortgage (est.)',
    ].map((s) => tray.indexOf(s));
    expect(trayRows.every((v, i) => v >= 0 && (i === 0 || v > trayRows[i - 1]))).toBe(true);

    const results = read('app/components/finance/FinanceResults.tsx');
    const primaries = [
      'Next cash milestone',
      'Cash still to pay from today',
      'Cash due on the actual closing day',
      'Total planned purchase cash',
      'Estimated monthly ownership cost',
    ].map((s) => results.indexOf(s));
    expect(primaries.every((v, i) => v >= 0 && (i === 0 || v > primaries[i - 1]))).toBe(true);
    expect(results.indexOf('Deposit total (published schedule)')).toBeLessThan(
      results.indexOf('Down payment still to pay in total'),
    );
  });

  it('finance flow exposes a verified-unit selector wired to applyUnitSwap', () => {
    const flow = read('app/components/finance/TestMyPurchaseFlow.tsx');
    expect(flow).toContain('fin-verified-unit');
    expect(flow).toContain('applyUnitSwap(d, prefill, unit)');
    expect(flow).toContain('fetchProjectUnits(pid)');
  });
});
