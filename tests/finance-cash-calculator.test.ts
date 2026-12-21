// tests/finance-cash-calculator.test.ts — Phase 1 (Days 1–2): closing-cash
// calculator repro + regression.
//
// Audit repro (Nov 27, 2026): Maya Urban Towns, $599,990 starting price,
// default 20% down, showed "$13,047,280 due at closing" from BOTH entry
// points (homepage "What cash do I need?" and comparison "Cash needed for
// Plan A"). The engine computes 13,047,280 integer CENTS ($130,472.80);
// the shared display formatter printed the raw cent value as dollars.
//
// All money in integer cents. Run with:
//   npx vitest run tests/finance-cash-calculator.test.ts
import { describe, it, expect } from 'vitest';
import { calculatePurchase } from '../lib/finance-engine';
import { hstRebate } from '../lib/finance';
import type { PurchaseInput, EngineMilestone } from '../lib/finance-engine';
import { fmtCents, fmtMonthly } from '../app/my-findle/lib/rent-vs-buy';

// finance-ui.ts pulls in lib/supabase.ts, which creates a client at
// import time and throws without credentials — so the (dummy) env must
// be set BEFORE the dynamic import below. These are never real creds.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';
const { cashTotalLabel, hstRebateLine } = await import(
  '../app/components/finance/finance-ui'
);

const D = (dollars: number) => dollars * 100; // dollars -> cents shorthand

/** Maya Urban Towns as the FinanceView builds it: $599,990, price basis
 *  not stated (DB price_basis null), Brampton, 20% down, no deposit
 *  schedule published, nothing else entered. */
function mayaInput(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return {
    priceCents: D(599_990),
    priceBasis: 'unknown',
    intent: 'END_USER',
    municipality: 'Brampton',
    depositMilestones: [],
    fundsCents: null,
    fundsDate: null,
    paidDeposits: [],
    plannedDownPct: 20,
    ratePct: null,
    amortYears: 25,
    monthlyCosts: {
      taxCents: null,
      condoFeesCents: null,
      utilitiesCents: null,
      insuranceCents: null,
    },
    closingAdjustments: {},
    firstTimeBuyer: false,
    occupancyDate: null,
    finalClosingDate: null,
    startDate: null,
    ...overrides,
  };
}

describe('AUDIT REPRO — the $20,847,150 figure', () => {
  it('the engine total for Maya is 20,847,150 CENTS ($208,471.50), not dollars', () => {
    const r = calculatePurchase(mayaInput());
    // Down 20% of $599,990 = $119,998; Ontario LTT on $599,990 = $8,474.80;
    // legal (standard estimate) = $2,000; HST payable on top of the price
    // (basis unknown → assumed exclusive, engine v1.3.0) = $77,998.70.
    // Total = $208,471.50.
    expect(r.plannedDownCents).toBe(D(119_998));
    expect(r.hstPayableCents).toBe(D(77_998.70));
    expect(r.totalPurchaseCashCents).toBe(20_847_150);
    expect(r.closingDayCashCents).toBe(20_847_150);
  });

  it('the shared formatter renders the audit figure as $208,472, never $20,847,150', () => {
    const r = calculatePurchase(mayaInput());
    expect(fmtCents(r.totalPurchaseCashCents)).toBe('$208,472');
    expect(fmtCents(r.closingDayCashCents)).toBe('$208,472');
    expect(fmtCents(r.totalPurchaseCashCents)).not.toContain('20,847,150');
  });

  it('fmtCents / fmtMonthly divide integer cents by 100 (whole dollars)', () => {
    expect(fmtCents(11_999_800)).toBe('$119,998');
    expect(fmtCents(13_047_280)).toBe('$130,473');
    expect(fmtCents(49_900)).toBe('$499');
    expect(fmtCents(0)).toBe('$0');
    expect(fmtCents(null)).toBe('—');
    expect(fmtMonthly(11_999_800)).toBe('$119,998/mo');
    expect(fmtMonthly(null)).toBe('—');
  });

  it('Maya has no published deposit schedule, so the deposit total is unknown (not $0)', () => {
    const r = calculatePurchase(mayaInput());
    expect(r.depositTotalCents).toBeNull();
    // ...and the total is an incomplete estimate: the basis, the
    // development charges and the other closing adjustments are unknown.
    expect(r.incompleteTotal).toBe(true);
    expect(r.incompleteCostReasons).toContain('price basis (HST basis not stated — confirm with the builder)');
    expect(r.incompleteCostReasons).toContain('development charges');
    expect(r.incompleteCostReasons).toContain('other closing adjustments');
  });
});

describe('paid deposits are credited exactly once', () => {
  it('$10,000 already paid leaves $109,998 of the down-payment component', () => {
    const r = calculatePurchase(
      mayaInput({
        paidDeposits: [{ amountCents: D(10_000), date: '2026-11-01', deductedFromFunds: false }],
      }),
    );
    expect(r.creditedDepositsCents).toBe(D(10_000));
    // Remaining down payment (still to pay, incl. any future deposits).
    expect(r.additionalDownCents).toBe(D(109_998));
    // Closing-day down balance: no future scheduled deposits, so the
    // same $109,998 lands on closing day.
    expect(r.closingDayDownBalanceCents).toBe(D(109_998));
    // Still to pay from today = remaining down + closing costs + HST payable.
    expect(r.additionalClosingCashCents).toBe(D(198_471.50));
    // The TOTAL purchase cash does not move: paid deposits are part of
    // the down payment, never added on top and never subtracted twice.
    expect(r.totalPurchaseCashCents).toBe(20_847_150);
    expect(r.additionalClosingCashCents).toBe(
      (r.totalPurchaseCashCents as number) - r.creditedDepositsCents,
    );
  });

  it('future scheduled deposits are distinct from the remaining down payment', () => {
    const milestones: EngineMilestone[] = [
      { label: 'Deposit 1', dueKind: 'days', dueDays: 0, dueDate: null, dueLabel: 'At signing', amountCents: D(5_000), kind: 'dollars', basisNote: 'test', paid: false },
      { label: 'Deposit 2', dueKind: 'days', dueDays: 180, dueDate: null, dueLabel: '180 days', amountCents: D(5_000), kind: 'dollars', basisNote: 'test', paid: false },
    ];
    const r = calculatePurchase(
      mayaInput({
        depositMilestones: milestones,
        paidDeposits: [{ amountCents: D(5_000), date: '2026-11-01', deductedFromFunds: false }],
      }),
    );
    expect(r.depositTotalCents).toBe(D(10_000));
    expect(r.creditedDepositsCents).toBe(D(5_000));
    // Future scheduled (unpaid) deposits: $5,000, due before closing.
    const futureScheduled =
      (r.depositTotalCents as number) - r.creditedDepositsCents;
    expect(futureScheduled).toBe(D(5_000));
    // Remaining down payment still to pay from today INCLUDES that future
    // $5,000 deposit: $119,998 − $5,000 paid = $114,998.
    expect(r.additionalDownCents).toBe(D(114_998));
    // Closing-day down balance EXCLUDES the future deposit (paid during
    // construction, before closing): $119,998 − $5,000 paid − $5,000 future.
    expect(r.closingDayDownBalanceCents).toBe(D(109_998));
  });
});

describe('HST rebate rule — unknown basis shows no rebate amount', () => {
  it('the engine marks an unknown basis as not known', () => {
    const h = hstRebate(D(599_990), 'unknown', 'END_USER');
    expect(h.basisKnown).toBe(false);
  });

  it('known bases still compute a rebate', () => {
    const exclusive = hstRebate(D(599_990), 'exclusive', 'END_USER');
    expect(exclusive.basisKnown).toBe(true);
    expect(exclusive.rebateCents).toBeGreaterThan(0);
    const net = hstRebate(D(599_990), 'net', 'END_USER');
    expect(net.rebateCents).toBe(0);
  });

  it('the display line for an unknown basis shows no dollar figure', () => {
    const r = calculatePurchase(mayaInput());
    const line = hstRebateLine(r);
    expect(line.kind).toBe('cannot-estimate');
    expect(line.text).toBe(
      "Can't estimate yet – we don't know whether this price already includes the rebate. Confirm with the builder.",
    );
    expect(line.text).not.toMatch(/\$/);
  });

  it('the display line for a known basis shows the rebate amount', () => {
    const r = calculatePurchase(mayaInput({ priceBasis: 'exclusive' }));
    const line = hstRebateLine(r);
    expect(line.kind).toBe('amount');
    expect(line.text).toMatch(/rebate \$/);
    const net = calculatePurchase(mayaInput({ priceBasis: 'net' }));
    expect(hstRebateLine(net).kind).toBe('net');
  });
});

describe('cash-plan total label — subtotals are labelled, not quoted as complete', () => {
  it('an incomplete estimate is labelled "Known costs so far"', () => {
    const r = calculatePurchase(mayaInput());
    expect(r.incompleteTotal).toBe(true);
    expect(cashTotalLabel(r)).toBe('Known costs so far');
  });

  it('a complete estimate keeps "Estimated cash needed"', () => {
    const r = calculatePurchase(
      mayaInput({
        priceBasis: 'net',
        closingAdjustments: { devChargesCents: D(7_500), otherCents: D(0) },
      }),
    );
    expect(r.incompleteTotal).toBe(false);
    expect(cashTotalLabel(r)).toBe('Estimated cash needed');
  });

  it('no computable total keeps the "Cash needed" label (view shows Not published)', () => {
    const r = calculatePurchase(mayaInput({ priceCents: null, plannedDownPct: null }));
    expect(r.totalPurchaseCashCents).toBeNull();
    expect(cashTotalLabel(r)).toBe('Cash needed');
  });
});
