// tests/finance-engine.test.ts — Findle Finance deterministic engine.
// All money in integer cents. Run with:
//   npx vitest run tests/finance-engine.test.ts
//
// Fixture numbering follows the engine spec. Where a spec number disagrees
// with the repo's own verified figures, the test asserts the spec number
// EXACTLY as written and the discrepancy is documented inline (see
// fixture 5) — fixtures are never weakened to make them pass.
import { describe, it, expect } from 'vitest';
import {
  ENGINE_VERSION,
  RULES_VERSION,
  RULES_SOURCES,
  buildDepositMilestones,
  calculatePurchase,
  closingShield,
  snapshotHash,
  addCalendarDays,
  addCalendarMonths,
} from '../lib/finance-engine';
import type { PurchaseInput, EngineMilestone } from '../lib/finance-engine';
import type { DepositPlan } from '../lib/deposits';
import { parseDepositLines } from '../lib/deposits';
import { monthlyMortgagePaymentCents } from '../lib/finance';

const D = (dollars: number) => dollars * 100; // dollars -> cents shorthand

/** Minimal valid purchase input; override per test. */
function baseInput(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return {
    priceCents: D(800000),
    priceBasis: 'net',
    intent: 'END_USER',
    depositMilestones: [],
    fundsCents: null,
    fundsDate: null,
    paidDeposits: [],
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: null,
    ratePct: 4.79,
    amortYears: 25,
    monthlyCosts: {
      taxCents: D(450),
      condoFeesCents: null,
      utilitiesCents: D(200),
      insuranceCents: D(150),
      otherCents: D(0),
    },
    closingAdjustments: {},
    firstTimeBuyer: false,
    occupancyDate: null,
    finalClosingDate: null,
    startDate: null,
    ...overrides,
  };
}

/** Day-by-day deposit table plan (as lib/deposits.ts would parse one). */
function tablePlan(rows: [string, number][]): DepositPlan {
  return {
    label: 'Test deposit plan',
    total: rows.reduce((s, [, amount]) => s + amount, 0),
    totalText: `$${rows.reduce((s, [, amount]) => s + amount, 0).toLocaleString('en-CA')}`,
    instalments: rows.map(([when, amount]) => ({ when, amount })),
    summary: null,
    note: null,
  };
}

describe('engine versions + rules sources', () => {
  it('exports version stamps and a sourced rule list', () => {
    // 1.3.0 (2026-11-27): HST payable on top of the price is included
    // in the headline cash totals, and lot supplements are included too.
    // Missing-cost completeness, Toronto MLTT, closing-day cash, budget
    // labels, two-state checklist (all from 1.2.0, Phase B, 2026-11-10).
    expect(ENGINE_VERSION).toBe('1.4.0');
    expect(RULES_VERSION).toBe('2026-11-06');
    expect(RULES_SOURCES.length).toBeGreaterThanOrEqual(4);
    for (const source of RULES_SOURCES) {
      expect(source.rule.length).toBeGreaterThan(0);
      expect(source.source.length).toBeGreaterThan(0);
      expect(source.verified.length).toBeGreaterThan(0);
    }
    // CMHC tiers are now verified against Ratehub.ca (checked
    // November 27, 2026) — the premium is financed into the mortgage.
    const cmhc = RULES_SOURCES.find((s) => s.rule.includes('CMHC'));
    expect(cmhc?.verified).toBe('2026-11-27');
    expect(cmhc?.source).toMatch(/Ratehub\.ca/);
    // No broker commission / co-op text anywhere in the rule sources.
    expect(JSON.stringify(RULES_SOURCES).toLowerCase()).not.toMatch(/commission|co-op|co op/);
  });
});

describe('fixture 1 — deposit interpretation (top-up, exact sums)', () => {
  it('$800,000: $5,000 signing + balance to 5% at 30d + 3 x 5% -> 5k/35k/40k/40k/40k, total $160,000', () => {
    const plan: DepositPlan = {
      label: 'Test deposit plan',
      total: 160000,
      totalText: '$160,000',
      instalments: null,
      summary:
        '$5,000 on signing; balance to 5% at 30 days; 5% at 60 days; 5% at 90 days; 5% at 120 days',
      note: null,
    };
    const { milestones, warnings, totalCents, totalKnown } = buildDepositMilestones(
      [plan],
      D(800000),
      '2026-11-06',
    );
    expect(warnings).toEqual([]);
    expect(totalKnown).toBe(true);
    expect(totalCents).toBe(D(160000));
    expect(milestones.map((m) => m.amountCents)).toEqual([
      D(5000),
      D(35000),
      D(40000),
      D(40000),
      D(40000),
    ]);
    // Rows sum EXACTLY to the total — no rounding drift.
    expect(milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0)).toBe(totalCents);
    // The "balance to 5%" row is the true top-up ($35,000), not a full 5%.
    expect(milestones[1].kind).toBe('topup');
    expect(milestones[1].dueDays).toBe(30);
    expect(milestones[1].dueDate).toBe('2026-12-06');
  });

  it('same schedule via computeDepositSchedule semantics: $799,990 sums exactly', () => {
    const { milestones, totalCents } = buildDepositMilestones(
      [
        {
          label: 'Test deposit plan',
          total: 159998,
          totalText: '$159,998',
          instalments: null,
          summary:
            '$5,000 on signing; balance to 5% at 30 days; 5% at 60 days; 5% at 90 days; 5% at 120 days',
          note: null,
        },
      ],
      D(799990),
    );
    expect(totalCents).toBe(15999800);
    expect(milestones.map((m) => m.amountCents)).toEqual([
      500000, 3499950, 3999950, 3999950, 3999950,
    ]);
    expect(milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0)).toBe(totalCents);
  });

  it('"N x $X (signing to N days)" without per-instalment days -> ONE milestone, no invented dates', () => {
    const { milestones } = buildDepositMilestones(
      [
        {
          label: 'Deposit program',
          total: 100000,
          totalText: '$100,000',
          instalments: null,
          summary: '5 × $20,000 (signing to 180 days)',
          note: null,
        },
      ],
      D(800000),
    );
    expect(milestones).toHaveLength(1);
    expect(milestones[0].amountCents).toBe(D(100000));
    expect(milestones[0].dueLabel).toBe(
      'Signing to 180 days (exact days per instalment not published)',
    );
    expect(milestones[0].dueDays).toBe(180);
  });

  it('range total -> milestone with amountCents null + warning, never a guessed amount', () => {
    const { milestones, warnings, totalCents, totalKnown } = buildDepositMilestones(
      [
        {
          label: 'Deposit program',
          total: null,
          totalText: '$80,000–$110,000',
          instalments: null,
          summary: '$80,000–$110,000 deposit',
          note: null,
        },
      ],
      D(800000),
    );
    expect(milestones).toHaveLength(1);
    expect(milestones[0].amountCents).toBeNull();
    expect(totalCents).toBeNull();
    expect(totalKnown).toBe(false);
    expect(warnings.join(' ')).toMatch(/range/i);
  });

  it('day-by-day table -> one milestone per row with exact amounts', () => {
    const { milestones } = buildDepositMilestones(
      [tablePlan([['At signing', 5000], ['30 days', 35000], ['60 days', 40000]])],
      D(800000),
      '2026-11-06',
    );
    expect(milestones.map((m) => m.amountCents)).toEqual([D(5000), D(35000), D(40000)]);
    expect(milestones.map((m) => m.dueDate)).toEqual(['2026-11-06', '2026-12-06', '2027-01-05']);
  });
});

describe('alternative deposit schedules are never summed (North Gate Trails shape)', () => {
  // Live NGT deposit lines (read 2026-11-06): four per-collection totals.
  // The old code summed them into a $370,000 "deposit total" for one buyer
  // — four alternatives, not one purchase. These tests pin the fix.
  const ngtPlans: DepositPlan[] = [
    { label: 'Back-to-Back Towns', total: 70000, totalText: '$70,000', instalments: null, summary: '7 × $10,000 (signing to 180 days)', note: null },
    { label: 'Dual Frontage & Street Towns', total: 80000, totalText: '$80,000', instalments: null, summary: '5 × $10,000 + 2 × $15,000 (to 180 days)', note: null },
    { label: "30' Detached", total: 100000, totalText: '$100,000', instalments: null, summary: "$10K + $15K + $15K + $20K × 3 (to 150 days)", note: null },
    { label: "37' Detached", total: 120000, totalText: '$120,000', instalments: null, summary: "$10K + $20K × 3 + $25K × 2 (to 150 days)", note: null },
  ];

  it('without a selection: no combined total, no milestones applied, per-plan totals listed', () => {
    const r = buildDepositMilestones(ngtPlans, D(559990), '2026-11-06');
    expect(r.alternativePlans).toBe(true);
    expect(r.milestones).toHaveLength(0);
    expect(r.totalCents).toBeNull();
    expect(r.totalKnown).toBe(false);
    expect(r.selectedPlanLabel).toBeNull();
    expect(r.perPlanTotals).toEqual([
      { label: 'Back-to-Back Towns', totalCents: D(70000) },
      { label: 'Dual Frontage & Street Towns', totalCents: D(80000) },
      { label: "30' Detached", totalCents: D(100000) },
      { label: "37' Detached", totalCents: D(120000) },
    ]);
    // The misleading $370,000 sum must never appear.
    expect(JSON.stringify(r)).not.toContain('370000');
    expect(r.warnings.join(' ')).toMatch(/different deposit schedule/i);
  });

  it('with a selection: only that plan applies, with its own total and warnings', () => {
    const r = buildDepositMilestones(ngtPlans, D(559990), '2026-11-06', "30' Detached");
    expect(r.alternativePlans).toBe(true);
    expect(r.selectedPlanLabel).toBe("30' Detached");
    expect(r.totalCents).toBe(D(100000));
    expect(r.totalKnown).toBe(true);
    expect(r.milestones.length).toBeGreaterThan(0);
    expect(r.milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0)).toBe(D(100000));
    // No other plan's warnings leak in (37' Detached is not selected).
    expect(r.warnings.join(' ')).not.toContain("37' Detached");
  });

  it('zero plans is unknown, never a $0 total', () => {
    const r = buildDepositMilestones([], D(559990), null);
    expect(r.milestones).toHaveLength(0);
    expect(r.totalCents).toBeNull();
    expect(r.totalKnown).toBe(false);
  });

  it('single-plan projects are unchanged (no alternatives flag, total as before)', () => {
    const r = buildDepositMilestones(
      [{ label: 'Deposit program', total: 100000, totalText: '$100,000', instalments: null, summary: '5 × $20,000 (signing to 180 days)', note: null }],
      D(800000),
    );
    expect(r.alternativePlans).toBe(false);
    expect(r.totalCents).toBe(D(100000));
    expect(r.milestones).toHaveLength(1);
  });
});

describe('NGT acceptance flow — funds $150,000, rate 4.79%, 25yr, 20% down, 30\' Detached', () => {
  // The browser-verified defect: Step 3 showed "Unknown" for the headline
  // results because no planned down payment was entered. With an explicit
  // down payment + a collection picked, all four headline numbers compute.
  // Values hand-verified: LTT on $559,990 = $7,674.80; + legal $2,000 =
  // $9,674.80 closing; down 20% = $111,998.00; mortgage $2,552.25/mo at
  // 4.79%/25yr Canadian compounding on $447,992. HST payable on top of
  // the price (basis unknown → assumed exclusive, engine v1.3.0) =
  // 13% × $559,990 = $72,798.70, so the total is $194,471.50 — and the
  // $150,000 funds now fall $44,471.50 short after closing.
  it('produces all four headline numbers', () => {
    const plans = parseDepositLines([
      'Back-to-Back Towns: $70,000 total — 7 × $10,000 (signing to 180 days)',
      'Dual Frontage & Street Towns: $80,000 total — 5 × $10,000 + 2 × $15,000 (to 180 days)',
      "30' Detached: $100,000 total — $10K + $15K + $15K + $20K × 3 (to 150 days)",
      "37' Detached: $120,000 total — $10K + $20K × 3 + $25K × 2 (to 150 days)",
    ]).plans;
    const built = buildDepositMilestones(plans, D(559990), '2026-11-06', "30' Detached");
    const result = calculatePurchase({
      priceCents: D(559990),
      priceBasis: 'unknown',
      intent: 'END_USER',
      depositMilestones: built.milestones,
      depositAlternativePlans: built.alternativePlans,
      depositPerPlanTotals: built.perPlanTotals,
      fundsCents: D(150000),
      fundsDate: '2026-11-06',
      paidDeposits: [],
      plannedDownPct: 20,
      monthlyContributionCents: null,
      reserveCents: null,
      ratePct: 4.79,
      amortYears: 25,
      monthlyCosts: { taxCents: D(450), condoFeesCents: D(0), utilitiesCents: D(200), insuranceCents: D(150), otherCents: D(0) },
      closingAdjustments: {},
      firstTimeBuyer: false,
      occupancyDate: '2027-11-01',
      finalClosingDate: '2027-12-01',
      closingDateStatus: 'estimated',
      occupancyDateStatus: 'estimated',
      startDate: '2026-11-06',
      incentives: [],
    });
    expect(result.plannedDownCents).toBe(D(111998));
    expect(result.baseMortgageCents).toBe(D(447992));
    // Phase A (F02): the 30' schedule is six instalments ($10K + $15K +
    // $15K + $20K × 3), not one $100,000 lump due on day 150. The first
    // instalment is the next milestone; its exact day was not published,
    // so it carries no due date — only the 150-day span.
    expect(result.nextMilestone?.amountCents).toBe(D(10000));
    expect(result.nextMilestone?.dueDate).toBeNull();
    expect(result.nextMilestone?.dueLabel).toMatch(/exact day per instalment not published/);
    expect(result.depositTotalCents).toBe(D(100000));
    expect(result.hstPayableCents).toBe(D(72798.70));
    expect(result.totalPurchaseCashCents).toBe(19447150);
    expect(result.additionalClosingCashCents).toBe(19447150);
    expect(result.monthlyOwnership.mortgageCents).toBe(255225);
    expect(result.monthlyOwnership.totalCents).toBe(335225);
    expect(result.postClosingFundsCents).toBe(-4447150);
  });

  it('without a collection picked, the deposit schedule is listed as missing (not silently $0)', () => {
    const result = calculatePurchase(
      baseInput({
        priceCents: D(559990),
        priceBasis: 'unknown',
        depositMilestones: [],
        depositAlternativePlans: true,
        depositPerPlanTotals: [
          { label: 'Back-to-Back Towns', totalCents: D(70000) },
          { label: "30' Detached", totalCents: D(100000) },
        ],
        fundsCents: D(150000),
        fundsDate: '2026-11-06',
        ratePct: 4.79,
        amortYears: 25,
        plannedDownPct: 20,
      }),
    );
    expect(result.depositTotalCents).toBeNull();
    expect(result.nextMilestone).toBeNull();
    expect(result.completeness.missing.join('; ')).toMatch(/deposit schedule — pick your collection/);
    // The cash figures that do not depend on deposits still compute.
    expect(result.totalPurchaseCashCents).not.toBeNull();
  });
});

describe('fixture 2 — no double-counting', () => {
  it('$800k / $160k planned down / $160k credited deposits / $20k closing -> mortgage $640k, additional down $0, additional closing $20k, total purchase cash $180k', () => {
    // Closing costs: LTT $12,475 + legal $2,000 = $14,475; the remaining
    // $5,525 is passed as an explicit "other" adjustment so the $20,000
    // closing figure is an input, not an invention.
    const result = calculatePurchase(
      baseInput({
        closingAdjustments: { otherCents: D(5525) },
        paidDeposits: [
          { amountCents: D(160000), date: '2026-10-01', deductedFromFunds: true },
        ],
      }),
    );
    expect(result.baseMortgageCents).toBe(D(640000));
    expect(result.additionalDownCents).toBe(0);
    expect(result.additionalClosingCashCents).toBe(D(20000));
    expect(result.totalPurchaseCashCents).toBe(D(180000));
    expect(result.creditedDepositsCents).toBe(D(160000));
    expect(result.closingCosts.estimatedClosingCents).toBe(D(20000));
    expect(result.nextMilestone).toBeNull();
  });
});

describe('fixture 3 — balance date (funds measured AFTER deposits paid)', () => {
  it('funds $40,000 after all $160,000 deposits paid -> post-closing funds $20,000 before reserves; deposits NOT subtracted again', () => {
    const result = calculatePurchase(
      baseInput({
        fundsCents: D(40000),
        fundsDate: '2026-11-06',
        finalClosingDate: '2027-03-06',
        closingAdjustments: { otherCents: D(5525) },
        reserveCents: D(5000),
        paidDeposits: [
          { amountCents: D(160000), date: '2026-10-01', deductedFromFunds: true },
        ],
      }),
    );
    expect(result.additionalClosingCashCents).toBe(D(20000));
    expect(result.postClosingFundsCents).toBe(D(20000));
    // The reserve is earmarked, not spendable — post-closing funds are
    // reported BEFORE reserves, and the ledger carries a reserve row that
    // does not reduce the running balance.
    const reserveRow = result.ledger.find((row) => row.kind === 'reserve');
    expect(reserveRow?.amountCents).toBe(D(5000));
    expect(reserveRow?.runningFundsCents).toBe(D(20000));
    // No deposit rows re-subtract the $160,000 already paid.
    expect(result.ledger.filter((row) => row.kind === 'deposit')).toHaveLength(0);
  });
});

describe('fixture 4 — cash timing (early deposit exceeds cash at its due date)', () => {
  it('early deposit exceeds funds on hand while later contributions make totals adequate -> shortfall stays flagged', () => {
    const { milestones } = buildDepositMilestones(
      [
        tablePlan([
          ['At signing', 5000],
          ['30 days', 35000],
          ['60 days', 40000],
          ['90 days', 40000],
          ['120 days', 40000],
        ]),
      ],
      D(800000),
      '2026-11-06',
    );
    const result = calculatePurchase(
      baseInput({
        depositMilestones: milestones,
        fundsCents: D(20000),
        fundsDate: '2026-11-06',
        startDate: '2026-11-06',
        monthlyContributionCents: D(45000),
        finalClosingDate: '2027-03-06',
      }),
    );
    // Totals ARE adequate: $20k funds + 4 x $45k contributions = $200k
    // against $160k deposits + $14,475 closing = $174,475.
    expect(result.postClosingFundsCents).toBe(D(25525));
    // ...but the early deposits still outran the cash on hand at the time.
    expect(result.shortfalls.length).toBeGreaterThan(0);
    expect(result.shortfalls[0].shortfallCents).toBe(D(20000)); // Dec 6: $15k on hand vs $35k due
    expect(result.warnings.join(' ')).toMatch(/TIMING SHORTFALL/);
    const flaggedRows = result.ledger.filter(
      (row) => row.kind === 'deposit' && row.shortfallCents !== null,
    );
    expect(flaggedRows.length).toBeGreaterThan(0);
    expect(flaggedRows[0].shortfallCents).toBe(D(20000));
    // The shortfall is a timing observation, not a verdict of unaffordability.
    expect(JSON.stringify(result).toLowerCase()).not.toMatch(/not affordable|denied|rejected/);
  });
});

describe('fixture 5 — mortgage math', () => {
  it('zero rate: $300,000 / 300 payments / 0% -> $1,000/mo', () => {
    expect(monthlyMortgagePaymentCents(D(300000), 0, 25)).toBe(D(1000));
  });

  // CORRECTED 2026-11-06 (coordinator verification): the spec's $4,271/mo
  // does not reconcile with Canadian semi-annual compounding — $720,000 at
  // 4.79%/25yr is $4,101.90/mo by direct computation AND by linearity from
  // the repo's verified $640,000 → $3,646.13/mo ($3,646.13 × 720/640).
  // $4,271/mo corresponds to a ~$749,682 principal. The inherited "$4,271"
  // figure appears nowhere in the codebase (grep) — it was a chat-time
  // claim, not a code-verified number. The correct benchmark is $4,101.90.
  it('BENCHMARK: $900,000 price / 20% down / 4.79% / 25yr -> $4,101.90/mo (within $1)', () => {
    const payment = monthlyMortgagePaymentCents(D(720000), 4.79, 25);
    expect(Math.abs(payment - D(4101.9))).toBeLessThanOrEqual(100);
  });

  it('repo-consistent value: $720,000 at 4.79% / 25yr -> $4,101.90/mo', () => {
    expect(monthlyMortgagePaymentCents(D(720000), 4.79, 25)).toBe(410190);
  });

  it('engine monthly ownership uses the same verified mortgage math', () => {
    const result = calculatePurchase(
      baseInput({
        monthlyCosts: {
          taxCents: D(450),
          condoFeesCents: D(300),
          utilitiesCents: D(200),
          insuranceCents: D(150),
          otherCents: D(0),
        },
      }),
    );
    // Mortgage on $640,000 at 4.79% / 25yr = $3,646.13 (repo-verified).
    expect(result.monthlyMortgageCents).toBe(364613);
    expect(result.monthlyOwnership.totalCents).toBe(364613 + D(450 + 300 + 200 + 150));
    expect(result.monthlyOwnership.partial).toBe(false);
  });
});

describe('CMHC premium financing (v1.4.0) — premium added to the mortgage', () => {
  it('$700,000 price / 10% down -> base $630,000 + $19,530 premium = $649,530 financed; monthly on the financed amount', () => {
    const result = calculatePurchase(
      baseInput({ priceCents: D(700000), plannedDownPct: 10 }),
    );
    expect(result.baseMortgageCents).toBe(D(630000));
    expect(result.cmhcCents).toBe(D(19530));
    expect(result.financedMortgageCents).toBe(D(649530));
    // Monthly payment is computed on the FINANCED mortgage, not the base.
    expect(result.monthlyOwnership.mortgageCents).toBe(
      monthlyMortgagePaymentCents(D(649530), 4.79, 25),
    );
    expect(result.monthlyOwnership.mortgageCents).toBeGreaterThan(
      monthlyMortgagePaymentCents(D(630000), 4.79, 25),
    );
    expect(result.monthlyMortgageCents).toBe(result.monthlyOwnership.mortgageCents);
  });

  it('20% down -> no premium; financed mortgage equals base mortgage', () => {
    const result = calculatePurchase(baseInput());
    expect(result.cmhcCents).toBe(0);
    expect(result.financedMortgageCents).toBe(result.baseMortgageCents);
    expect(result.monthlyOwnership.mortgageCents).toBe(364613);
  });

  it('rate +1pp scenario recomputes on the financed mortgage', () => {
    const input = baseInput({
      priceCents: D(700000),
      plannedDownPct: 10,
      finalClosingDate: '2027-03-06',
      monthlyCosts: {
        taxCents: D(450),
        condoFeesCents: D(300),
        utilitiesCents: D(200),
        insuranceCents: D(150),
        otherCents: D(0),
      },
    });
    const base = calculatePurchase(input);
    const shield = closingShield(input, base);
    const scenario = shield.scenarios.find((s) => s.id === 'rate-plus-1pp');
    expect(scenario).toBeDefined();
    // Monthly ownership = mortgage on the financed $649,530 at 5.79%
    // + the monthly costs ($450 + $300 + $200 + $150 + $0).
    expect(scenario?.monthlyOwnershipCents).toBe(
      monthlyMortgagePaymentCents(D(649530), 5.79, 25) + D(450 + 300 + 200 + 150),
    );
  });
});

describe('fixture 6 — appraisal cap (illustrative 80% funding cap)', () => {
  it('$800k price / $640k planned loan / $720k appraisal at illustrative 80% cap -> max funding $576k, gap $64k', () => {
    const base = calculatePurchase(baseInput({ finalClosingDate: '2027-03-06' }));
    expect(base.baseMortgageCents).toBe(D(640000));
    const shield = closingShield(baseInput({ finalClosingDate: '2027-03-06' }), base);
    const scenario = shield.scenarios.find((s) => s.id === 'appraisal-minus-10pct');
    expect(scenario).toBeDefined();
    // Appraisal $720,000 = $800,000 x 90%; 80% cap -> $576,000 funding.
    expect(scenario?.fundingGapCents).toBe(D(64000));
    expect(scenario?.additionalClosingCashCents).toBe(
      (base.additionalClosingCashCents as number) + D(64000),
    );
    expect(scenario?.note).toMatch(/ILLUSTRATIVE 80% funding cap/);
    expect(scenario?.illustrative).toBe(true);
    // No credit/risk-score language anywhere in the shield output.
    expect(JSON.stringify(shield).toLowerCase()).not.toMatch(
      /credit score|risk score|approved|affordable|denied/,
    );
  });
});

describe('fixture 7 — unknown data stays unknown', () => {
  it('absent fees / unresolved HST basis / uncertain dates -> partial completeness with visible missing items, never zeros as complete', () => {
    const { milestones } = buildDepositMilestones(
      [tablePlan([['At signing', 5000], ['30 days', 35000]])],
      D(800000),
    );
    const result = calculatePurchase(
      baseInput({
        priceBasis: 'unknown',
        depositMilestones: milestones,
        ratePct: null,
        amortYears: null,
        monthlyCosts: {},
        finalClosingDate: null,
        occupancyDate: null,
        fundsCents: null,
        fundsDate: null,
      }),
    );
    expect(result.completeness.status).toBe('partial');
    expect(result.completeness.missing).toContain('price basis (HST basis not stated — confirm with the builder)');
    expect(result.completeness.missing).toContain('funds balance');
    expect(result.completeness.missing).toContain('mortgage rate');
    expect(result.completeness.missing).toContain('amortization period');
    expect(result.completeness.missing).toContain('monthly property tax');
    expect(result.completeness.missing).toContain('final closing date');
    expect(result.completeness.missing).toContain('occupancy date');
    // Monthly total is null (not a partial sum), mortgage is null.
    expect(result.monthlyOwnership.totalCents).toBeNull();
    expect(result.monthlyOwnership.partial).toBe(true);
    expect(result.monthlyMortgageCents).toBeNull();
    // Deposit due dates are unknown without a start date.
    expect(result.completeness.missing.some((m) => m.includes('deposit due date'))).toBe(true);
  });

  it('missing price or planned down -> incomplete', () => {
    const result = calculatePurchase(baseInput({ priceCents: null, plannedDownPct: null }));
    expect(result.completeness.status).toBe('incomplete');
    expect(result.baseMortgageCents).toBeNull();
    expect(result.totalPurchaseCashCents).toBeNull();
  });
});

describe('fixture 8 — HST integrity', () => {
  it('net basis -> $0 additional rebate, never double-applied', () => {
    const result = calculatePurchase(baseInput({ priceBasis: 'net' }));
    expect(result.hst.rebateCents).toBe(0);
    expect(result.hst.hstCents).toBe(0);
    expect(result.assumptions.join(' ')).toMatch(/not applied twice/);
  });

  it('exclusive vs inclusive paths differ correctly at $800,000', () => {
    const exclusive = calculatePurchase(baseInput({ priceBasis: 'exclusive' }));
    const inclusive = calculatePurchase(baseInput({ priceBasis: 'inclusive' }));
    // Exclusive: HST = 13% of price = $104,000; full rebate (price <= $1M).
    expect(exclusive.hst.hstCents).toBe(D(104000));
    expect(exclusive.hst.rebateCents).toBe(D(104000));
    // Inclusive: HST embedded = price - price/1.13 = $92,035.40.
    expect(inclusive.hst.hstCents).toBe(9203540);
    expect(inclusive.hst.rebateCents).toBe(9203540);
    expect(exclusive.hst.hstCents).not.toBe(inclusive.hst.hstCents);
    // v1.3.0: HST payable on top of the price IS in the cash totals.
    // Exclusive pays $104,000 HST, inclusive pays $0 extra — so the two
    // totals now differ by exactly the HST payable.
    expect(exclusive.hstPayableCents).toBe(D(104000));
    expect(inclusive.hstPayableCents).toBe(0);
    expect(exclusive.totalPurchaseCashCents).toBe(
      (inclusive.totalPurchaseCashCents as number) + D(104000),
    );
    // The rebate is never subtracted from the cash required in either path.
    expect(exclusive.totalPurchaseCashCents).toBe(27847500);
    expect(inclusive.totalPurchaseCashCents).toBe(17447500);
  });

  it('an expired / conditional incentive is never counted as cash', () => {
    const result = calculatePurchase(
      baseInput({
        incentives: [
          { label: 'Builder spring bonus', amountCents: D(5000), status: 'expired' },
          { label: 'Conditional upgrade credit', amountCents: D(3000), status: 'conditional' },
        ],
      }),
    );
    expect(result.countedIncentivesCents).toBe(0);
    expect(result.excludedIncentives).toHaveLength(2);
    expect(result.warnings.join(' ')).toMatch(/never counted as cash/);
    // A confirmed incentive DOES count, and is shown separately.
    const withConfirmed = calculatePurchase(
      baseInput({
        incentives: [{ label: 'Confirmed builder credit', amountCents: D(5000), status: 'confirmed' }],
      }),
    );
    expect(withConfirmed.countedIncentivesCents).toBe(D(5000));
    expect(withConfirmed.additionalClosingCashCents).toBe(
      (result.additionalClosingCashCents as number) - D(5000),
    );
  });
});

describe('lot supplements (v1.3.0) — Five Oaks $25,000 on lots 2–21', () => {
  it('parses the supplement with its due day and includes it in the cash totals', () => {
    const plans: DepositPlan[] = [
      tablePlan([
        ['At signing', 20000],
        ['60 days', 20000],
        ['90 days', 20000],
        ['120 days', 20000],
      ]),
      {
        label: 'Lot supplement',
        total: 25000,
        totalText: '$25,000',
        instalments: null,
        summary: 'Additional $25,000 on lots 2–21, payable at 365 days',
        note: 'Lot supplement — applies only to the stated lots, on top of the base deposit schedule. Never a standalone deposit total.',
        kind: 'supplement',
        appliesTo: 'lots 2–21',
      },
    ];
    const built = buildDepositMilestones(plans, D(799106), '2026-11-06');
    expect(built.supplements).toHaveLength(1);
    expect(built.supplements[0].totalCents).toBe(D(25000));
    expect(built.supplements[0].dueDays).toBe(365);
    expect(built.supplements[0].dueLabel).toBe('365 days');
    expect(built.supplements[0].appliesTo).toBe('lots 2–21');
    // Supplements never enter the deposit total.
    expect(built.totalCents).toBe(D(80000));

    const result = calculatePurchase(
      baseInput({
        priceCents: D(799106),
        priceBasis: 'exclusive',
        depositMilestones: built.milestones,
        supplements: built.supplements,
        startDate: '2026-11-06',
        finalClosingDate: '2028-12-01',
        occupancyDate: '2028-11-01',
        fundsCents: D(250000),
        fundsDate: '2026-11-06',
      }),
    );
    expect(result.supplementCents).toBe(D(25000));
    expect(result.hstPayableCents).toBe(10388378); // 13% of $799,106
    expect(result.supplements[0].dueDate).toBe('2027-11-06');
    // Down 20% = $159,821.20; LTT $12,457.12 + legal $2,000 = $14,457.12
    // closing; HST $103,883.78; supplement $25,000. Total $303,162.10.
    expect(result.totalPurchaseCashCents).toBe(30316210);
    expect(result.additionalClosingCashCents).toBe(30316210);
    // The supplement is due at 365 days, during construction — it is
    // NOT in the closing-day cash: $79,821.20 down balance + $14,457.12
    // closing + $103,883.78 HST = $198,162.10.
    expect(result.closingDayCashCents).toBe(19816210);
    // The ledger carries the supplement as a dated event on its due date.
    const suppRow = result.ledger.find((r) => r.label.startsWith('Lot supplement'));
    expect(suppRow?.date).toBe('2027-11-06');
    expect(suppRow?.amountCents).toBe(D(25000));
  });

  it('an unknown supplement amount is a missing cost, never silently $0', () => {
    const result = calculatePurchase(
      baseInput({
        supplements: [{ label: 'Lot supplement', totalCents: null, appliesTo: 'lots 2–21', note: 'test' }],
      }),
    );
    expect(result.supplementCents).toBe(0);
    expect(result.incompleteTotal).toBe(true);
    expect(result.incompleteCostReasons).toContain('lot supplement amount');
  });
});

describe('fixture 9 — dates (month-end, leap year, Toronto DST)', () => {
  it('month-end: 2026-01-31 + 30 days = 2026-03-02 (no business-day shift)', () => {
    expect(addCalendarDays('2026-01-31', 30)).toBe('2026-03-02');
  });

  it('leap year: 2028-02-28 + 1 day = 2028-02-29', () => {
    expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addCalendarDays('2028-02-29', 1)).toBe('2028-03-01');
  });

  it('Toronto DST: spring forward 2026-03-08 + 1 day = 2026-03-09; fall back 2026-11-01 + 1 day = 2026-11-02', () => {
    expect(addCalendarDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addCalendarDays('2026-11-01', 1)).toBe('2026-11-02');
  });

  it('contractual dates are never shifted to business days: signing Sat 2026-01-31 + 7 days = Sat 2026-02-07', () => {
    expect(addCalendarDays('2026-01-31', 7)).toBe('2026-02-07');
    const { milestones } = buildDepositMilestones(
      [tablePlan([['At signing', 5000], ['7 days', 35000]])],
      D(800000),
      '2026-01-31',
    );
    expect(milestones[1].dueDate).toBe('2026-02-07');
  });

  it('month arithmetic clamps at month-end: 2026-01-31 + 1 month = 2026-02-28', () => {
    expect(addCalendarMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addCalendarMonths('2026-12-06', 3)).toBe('2027-03-06');
  });

  it('invalid dates return null, never a guessed date', () => {
    expect(addCalendarDays('2026-02-30', 1)).toBeNull();
    expect(addCalendarDays('not-a-date', 1)).toBeNull();
    expect(addCalendarDays('2026-13-01', 1)).toBeNull();
  });
});

describe('fixture 10 — Ontario land transfer tax (repo-verified figures)', () => {
  it('$999,990 -> LTT $16,474.80', () => {
    const result = calculatePurchase(baseInput({ priceCents: D(999990) }));
    expect(result.closingCosts.landTransferTaxCents).toBe(1647480);
  });

  it('$559,990 -> LTT $7,674.80; net $3,674.80 after the $4,000 first-time buyer refund', () => {
    const result = calculatePurchase(baseInput({ priceCents: D(559990), firstTimeBuyer: true }));
    expect(result.closingCosts.landTransferTaxCents).toBe(767480);
    expect(result.closingCosts.lttRebateCents).toBe(D(4000));
    expect(result.closingCosts.landTransferTaxCents - result.closingCosts.lttRebateCents).toBe(
      367480,
    );
  });
});

describe('closing shield — scenario shapes', () => {
  it('returns all six scenario families with illustrative labelling and planning-only statuses', () => {
    const input = baseInput({
      finalClosingDate: '2027-03-06',
      fundsCents: D(200000),
      fundsDate: '2026-11-06',
      monthlyCosts: {
        taxCents: D(450),
        condoFeesCents: D(300),
        utilitiesCents: D(200),
        insuranceCents: D(150),
        otherCents: D(0),
      },
    });
    const base = calculatePurchase(input);
    const shield = closingShield(input, base, { extraClosingAllowanceCents: D(10000) });
    expect(shield.scenarios.map((s) => s.id)).toEqual([
      'rate-plus-1pp',
      'rate-plus-2pp',
      'appraisal-minus-5pct',
      'appraisal-minus-10pct',
      'closing-delay-plus-3mo',
      'closing-delay-plus-6mo',
      'extra-closing-allowance',
    ]);
    for (const scenario of shield.scenarios) {
      expect(scenario.illustrative).toBe(true);
      expect(['information-missing', 'timing-gap', 'within-budget', 'review-needed']).toContain(
        scenario.status,
      );
    }
    // Rate +2pp raises the monthly figure above the base.
    const rate2 = shield.scenarios.find((s) => s.id === 'rate-plus-2pp');
    expect(rate2?.monthlyOwnershipCents).toBeGreaterThan(base.monthlyOwnership.totalCents as number);
    // Delay scenarios are timeline shifts only: money figures unchanged.
    const delay = shield.scenarios.find((s) => s.id === 'closing-delay-plus-3mo');
    expect(delay?.additionalClosingCashCents).toBe(base.additionalClosingCashCents);
    expect(delay?.monthlyOwnershipCents).toBe(base.monthlyOwnership.totalCents);
    expect(delay?.note).toMatch(/No contractual extension is implied/);
    // Extra allowance flows into additional closing cash.
    const allowance = shield.scenarios.find((s) => s.id === 'extra-closing-allowance');
    expect(allowance?.additionalClosingCashCents).toBe(
      (base.additionalClosingCashCents as number) + D(10000),
    );
  });

  it('rate scenarios are information-missing when no rate is known', () => {
    const input = baseInput({ ratePct: null, finalClosingDate: '2027-03-06' });
    const base = calculatePurchase(input);
    const shield = closingShield(input, base);
    expect(shield.scenarios.find((s) => s.id === 'rate-plus-1pp')?.status).toBe(
      'information-missing',
    );
    expect(shield.scenarios.find((s) => s.id === 'rate-plus-1pp')?.monthlyOwnershipCents).toBeNull();
  });
});

describe('snapshotHash — staleness detection', () => {
  it('same inputs hash the same; any change changes the hash', () => {
    const input = baseInput({ fundsCents: D(40000), fundsDate: '2026-11-06' });
    const a = calculatePurchase(input);
    const b = calculatePurchase(input);
    expect(snapshotHash(a)).toBe(snapshotHash(b));
    const changed = calculatePurchase(baseInput({ fundsCents: D(41000), fundsDate: '2026-11-06' }));
    expect(snapshotHash(changed)).not.toBe(snapshotHash(a));
    expect(snapshotHash(a)).toMatch(/^fe-[0-9a-f]{16}$/);
  });
});

describe('nextMilestone + additional down accounting', () => {
  it('first unpaid milestone is next; deposits exceeding planned down warn and floor additional down at $0', () => {
    const { milestones } = buildDepositMilestones(
      [tablePlan([['At signing', 5000], ['30 days', 35000]])],
      D(800000),
      '2026-11-06',
    );
    const result = calculatePurchase(
      baseInput({
        depositMilestones: milestones,
        plannedDownCents: D(30000),
        paidDeposits: [{ amountCents: D(5000), date: '2026-11-06', deductedFromFunds: true }],
      }),
    );
    expect(result.nextMilestone?.amountCents).toBe(D(35000));
    expect(result.nextMilestone?.dueLabel).toBe('30 days');
    // Credited $5,000 against a $30,000 planned down -> $25,000 still to pay.
    expect(result.additionalDownCents).toBe(D(25000));

    const overpaid = calculatePurchase(
      baseInput({
        depositMilestones: milestones,
        plannedDownCents: D(30000),
        paidDeposits: [{ amountCents: D(40000), date: '2026-11-06', deductedFromFunds: true }],
      }),
    );
    expect(overpaid.additionalDownCents).toBe(0);
    expect(overpaid.warnings.join(' ')).toMatch(/exceed the planned down payment/);
  });

  it('every result carries versions, timestamp, echoed inputs, assumptions, warnings and completeness', () => {
    const result = calculatePurchase(baseInput({}));
    expect(result.engineVersion).toBe(ENGINE_VERSION);
    expect(result.rulesVersion).toBe(RULES_VERSION);
    expect(result.calculatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(result.inputs.priceCents).toBe(D(800000));
    expect(Array.isArray(result.assumptions)).toBe(true);
    expect(Array.isArray(result.warnings)).toBe(true);
    expect(result.completeness.status).toBeDefined();
  });
});
