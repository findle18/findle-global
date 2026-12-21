// tests/finance-assumptions.test.ts — guided-flow finance continuity:
// shared disclosed assumptions, deposit crediting, unknown-cost honesty.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  EXAMPLE_RATE_PCT,
  EXAMPLE_DOWN_PCT,
  EXAMPLE_AMORT_YEARS,
  GUIDED_JOURNEY_KEY,
  resolveGuidedAssumptions,
  sanitizeGuidedAssumptions,
  parseGuidedJourney,
  writeGuidedAssumptions,
} from '../lib/finance-assumptions';
import { calculateCashNeeded } from '../lib/cash-needed';
import { monthlyMortgagePaymentCents } from '../lib/finance';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';
const { emptyDraft, seedGuidedAssumptions, guidedAssumptionsFromDraft, calculateDraft, cashTotalLabel } =
  await import('../app/components/finance/finance-ui');

const D = (dollars: number) => dollars * 100;

describe('shared example assumptions', () => {
  it('one disclosed example set: 4.79% / 20% / 25 years', () => {
    expect(EXAMPLE_RATE_PCT).toBe(4.79);
    expect(EXAMPLE_DOWN_PCT).toBe(20);
    expect(EXAMPLE_AMORT_YEARS).toBe(25);
    expect(resolveGuidedAssumptions(null)).toEqual({ downPct: 20, ratePct: 4.79, amortYears: 25 });
  });

  it('buyer/stored values win; only missing fields fill from the example', () => {
    expect(resolveGuidedAssumptions({ downPct: 10, ratePct: 5.25, amortYears: null })).toEqual({
      downPct: 10,
      ratePct: 5.25,
      amortYears: 25,
    });
  });

  it('invalid stored values become not-entered, never a guess', () => {
    expect(
      sanitizeGuidedAssumptions({ downPct: 500, ratePct: 'x', amortYears: -3 }),
    ).toEqual({ downPct: null, ratePct: null, amortYears: null });
    expect(parseGuidedJourney('not json')).toEqual({
      assumptions: { downPct: null, ratePct: null, amortYears: null },
      selectedProjectId: null,
    });
  });
});

describe('guided store persistence (findle_guided_journey_v1)', () => {
  it('merge-writes assumptions + selected project without clobbering other journey fields', () => {
    const data = new Map<string, string>([
      [GUIDED_JOURNEY_KEY, JSON.stringify({ version: 1, intent: { city: 'Brampton' }, step: 'compare' })],
    ]);
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    writeGuidedAssumptions(
      { assumptions: { downPct: 15, ratePct: 5.1, amortYears: 25 }, selectedProjectId: 'proj-1' },
      store,
    );
    const saved = JSON.parse(data.get(GUIDED_JOURNEY_KEY) as string);
    expect(saved.intent).toEqual({ city: 'Brampton' });
    expect(saved.step).toBe('compare');
    expect(saved.assumptions).toEqual({ downPct: 15, ratePct: 5.1, amortYears: 25 });
    expect(saved.selectedProjectId).toBe('proj-1');

    // A later null (field cleared mid-edit) never erases stored values.
    writeGuidedAssumptions({ assumptions: { ratePct: null }, selectedProjectId: null }, store);
    const again = JSON.parse(data.get(GUIDED_JOURNEY_KEY) as string);
    expect(again.assumptions.ratePct).toBe(5.1);
    expect(again.selectedProjectId).toBe('proj-1');
  });
});

describe('seeding a preselected project draft', () => {
  it('fills missing assumptions from the example so cash + monthly calculate immediately', () => {
    const draft = { ...emptyDraft(), projectId: 'p1', priceCents: D(800_000), priceBasis: 'net' as const };
    const seeded = seedGuidedAssumptions(draft, null);
    expect(seeded.plannedDownPct).toBe(20);
    expect(seeded.plannedDownCents).toBe(D(160_000));
    expect(seeded.ratePct).toBe(EXAMPLE_RATE_PCT);
    expect(seeded.amortYears).toBe(25);
    const { result } = calculateDraft(seeded);
    expect(result.totalPurchaseCashCents).not.toBeNull();
    // Calculation sync: monthly is the shared engine figure at the same
    // disclosed example rate every other surface uses.
    expect(result.monthlyOwnership.mortgageCents).toBe(
      monthlyMortgagePaymentCents(D(640_000), EXAMPLE_RATE_PCT, EXAMPLE_AMORT_YEARS),
    );
    expect(guidedAssumptionsFromDraft(seeded)).toEqual({ downPct: 20, ratePct: 4.79, amortYears: 25 });
  });

  it('stored guided assumptions carry to the next project; buyer values are never overwritten', () => {
    const draft = { ...emptyDraft(), projectId: 'p2', priceCents: D(500_000), priceBasis: 'net' as const };
    const seeded = seedGuidedAssumptions(draft, { downPct: 10, ratePct: 5.25, amortYears: 30 });
    expect(seeded.plannedDownCents).toBe(D(50_000));
    expect(seeded.ratePct).toBe(5.25);
    expect(seeded.amortYears).toBe(30);

    const buyer = { ...draft, plannedDownPct: 35, plannedDownCents: D(175_000), ratePct: 6, amortYears: 20 };
    const kept = seedGuidedAssumptions(buyer, { downPct: 10, ratePct: 5.25, amortYears: 30 });
    expect(kept.plannedDownPct).toBe(35);
    expect(kept.plannedDownCents).toBe(D(175_000));
    expect(kept.ratePct).toBe(6);
    expect(kept.amortYears).toBe(20);
  });

  it('a blank draft stays unseeded (no rate invented without a project)', () => {
    expect(emptyDraft().ratePct).toBeNull();
    expect(emptyDraft().plannedDownPct).toBeNull();
  });
});

describe('deposit crediting — no double count', () => {
  const base = {
    priceCents: D(800_000),
    priceBasis: 'net' as const,
    plannedDownCents: D(160_000),
    firstTimeBuyer: false,
    legalCents: D(2_000),
    devChargesCents: 0,
    occupancyCents: 0,
    occupancyApplicable: false,
    reserveCents: 0,
    toronto: false,
  };

  it('paid + future deposits are credited inside the down payment exactly once', () => {
    const noDeposits = calculateCashNeeded({ ...base, paidDepositsCents: 0, futureDepositsCents: 0 });
    const withDeposits = calculateCashNeeded({
      ...base,
      paidDepositsCents: D(20_000),
      futureDepositsCents: D(40_000),
    });
    // Total purchase cash does not move when deposits appear.
    expect(withDeposits.totalPurchaseCashCents).toBe(noDeposits.totalPurchaseCashCents);
    // Still to pay from today drops by the amount already paid only.
    expect(withDeposits.remainingPurchaseCashCents).toBe(
      (noDeposits.remainingPurchaseCashCents as number) - D(20_000),
    );
    // Closing-day down balance excludes both paid and future deposits.
    expect(withDeposits.remainingDownAtClosingCents).toBe(D(100_000));
    expect(withDeposits.depositConflict).toBe(false);
  });
});

describe('unknown HST/fees are excluded and named, never $0', () => {
  it('unknown basis + unpublished charges mark the total incomplete', () => {
    const r = calculateCashNeeded({
      priceCents: D(800_000),
      priceBasis: 'unknown',
      plannedDownCents: D(160_000),
      paidDepositsCents: 0,
      futureDepositsCents: 0,
      firstTimeBuyer: false,
      legalCents: D(2_000),
      devChargesCents: null,
      occupancyCents: null,
      occupancyApplicable: true,
      reserveCents: 0,
      toronto: false,
    });
    expect(r.incompleteTotal).toBe(true);
    expect(r.incompleteCostReasons.join(' ')).toMatch(/price basis/);
    expect(r.incompleteCostReasons.join(' ')).toMatch(/development charges/);
    expect(r.incompleteCostReasons.join(' ')).toMatch(/interim occupancy/);
    expect(cashTotalLabel(r.engine)).toBe('Known costs so far');
  });
});

describe('first-screen wiring (source)', () => {
  const flow = readFileSync('app/components/finance/TestMyPurchaseFlow.tsx', 'utf8');

  it('shows journey progress, assumptions banner and cash/deposit/monthly summary', () => {
    expect(flow).toContain("'Shortlist', 'Compare', 'Numbers', 'Next step'");
    expect(flow).toContain('Assumptions used:');
    expect(flow).toContain('example rate (editable — not a live rate or lender quote)');
    expect(flow).toContain('Deposit timeline');
    expect(flow).toContain('Monthly mortgage estimate');
    expect(flow).toContain('unknown costs are excluded, not counted as $0');
    expect(flow).toContain('seedGuidedAssumptions(applyPrefillToDraft(base, initialPrefill)');
    expect(flow).toContain('writeGuidedAssumptions({ assumptions, selectedProjectId: draft.projectId })');
  });

  it('finance-owned defaults read the shared constants', () => {
    expect(readFileSync('app/components/finance/FinanceDashboard.tsx', 'utf8')).toContain(
      'draft.ratePct = EXAMPLE_RATE_PCT',
    );
    expect(readFileSync('app/components/finance/FinancePreview.tsx', 'utf8')).toContain('EXAMPLE_DOWN_PCT');
    expect(readFileSync('app/finance/page.tsx', 'utf8')).toContain(
      'initialRate={String(EXAMPLE_RATE_PCT)}',
    );
  });
});
