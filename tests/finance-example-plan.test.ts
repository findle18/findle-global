// Regression test — the dashboard "See the example plan" action runs
// these inputs through the engine, so the example figures it shows
// must come out of calculateDraft, never hardcoded.
import { describe, it, expect } from 'vitest';
import { emptyDraft, calculateDraft } from '../app/components/finance/finance-ui';

describe('dashboard example plan', () => {
  it('computes the verified example through the engine', () => {
    const draft = emptyDraft();
    draft.priceCents = 90_000_000; // $900,000
    draft.plannedDownCents = 18_000_000; // $180,000 (20%)
    draft.ratePct = 4.79;
    draft.amortYears = 25;
    draft.priceBasis = 'unknown';
    const { result } = calculateDraft(draft);
    // The hero's headline figure must hold through the dashboard path too.
    expect(result.monthlyOwnership.mortgageCents).toBe(410190); // $4,101.90
    // Monthly total is null without monthly costs — the dashboard shows
    // the mortgage figure, labelled mortgage-only.
    expect(result.monthlyOwnership.totalCents).toBeNull();
    // Cash to close: $180,000 down balance + $117,000 HST (assumed on
    // top, basis unknown) + $14,475 LTT + $2,000 legal = $313,475.
    expect(result.additionalClosingCashCents).toBe(31_347_500);
    expect(result.totalPurchaseCashCents).toBe(31_347_500);
    // No deposit schedule in the example.
    expect(result.nextMilestone).toBeNull();
    // Incomplete: HST basis not stated is named, never hidden.
    expect(result.incompleteTotal).toBe(true);
    expect(result.incompleteCostReasons.join(' ')).toContain('HST basis not stated');
    expect(result.hst.hstCents).toBe(11_700_000); // $117,000
  });
});
