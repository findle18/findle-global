// tests/stage1-fixtures.test.ts — Stage 1 evidence pack (Sam's Nov 11,
// 2026 directive): fixture regression for the corrected figures, the
// T14 ownership totals, and the Caledon Club / Crown of Caledon deposit
// schedules, using the LIVE deposit_list wording pulled from
// public.c21_portal_listings on 2026-11-12 (read-only).
//
// Crown of Caledon block: the four collection assertions encode the
// fixture contract (each collection's built milestones sum to its
// builder-stated total). They FAIL against the current engine — the
// live wording says "$20,000 with offer" and parseDaySchedule's signing
// regex requires "with offer/signing", so the day-by-day parse fails
// its sum check, falls to the segment path, and grouped days collapse
// to their last day (the F07 failure class). The failures ARE the
// defect evidence (Stage 1 finding P1-NEW-1); do not weaken them —
// fix the parser or the wording, then re-run.
import { describe, it, expect } from 'vitest';
import { parseDepositLines } from '../lib/deposits';
import {
  buildDepositMilestones,
  calculatePurchase,
  type PurchaseInput,
} from '../lib/finance-engine';
import {
  ontarioLandTransferTaxCents,
  firstTimeBuyerRebateCents,
  monthlyMortgagePaymentCents,
} from '../lib/finance';

const D = (dollars: number) => dollars * 100;

function baseInput(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return {
    priceCents: D(799990),
    priceBasis: 'net',
    intent: 'END_USER',
    depositMilestones: [],
    fundsCents: D(400000),
    fundsDate: '2026-11-06',
    paidDeposits: [],
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: null,
    ratePct: 5,
    amortYears: 25,
    monthlyCosts: {
      taxCents: D(500),
      condoFeesCents: D(0),
      utilitiesCents: D(250),
      insuranceCents: D(100),
      otherCents: D(0),
    },
    closingAdjustments: {},
    firstTimeBuyer: false,
    occupancyDate: '2027-11-01',
    finalClosingDate: '2027-12-01',
    closingDateStatus: 'estimated',
    occupancyDateStatus: 'estimated',
    startDate: '2026-11-06',
    incentives: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Fixture (c) — T14 ownership totals: $639,992 mortgage + $850/mo costs
// (audit §08: tax $500 + utilities $250 + insurance $100)
// ---------------------------------------------------------------------------

describe('Stage 1 fixture (c) — T14 ownership totals ($639,992 + $850/mo costs)', () => {
  it.each([
    [5, 372223, 457223],
    [6, 409471, 494471],
    [7, 448260, 533260],
  ])('rate %s%%: mortgage %s cents, ownership total %s cents', (rate, mortgage, total) => {
    const r = calculatePurchase(baseInput({ ratePct: rate }));
    expect(r.baseMortgageCents).toBe(D(639992));
    expect(r.monthlyOwnership.mortgageCents).toBe(mortgage);
    expect(r.monthlyOwnership.totalCents).toBe(total);
  });
});

// ---------------------------------------------------------------------------
// Fixture (f) — corrected figures (Nov 6, 2026 corrections):
// Ontario LTT on $900,000 = $14,475; cash = 20% down + LTT = $194,475
// gross, $190,475 net of the $4,000 first-time-buyer rebate.
// ---------------------------------------------------------------------------

describe('Stage 1 fixture (f) — corrected $900K figures', () => {
  it('Ontario LTT on $900,000 is $14,475', () => {
    expect(ontarioLandTransferTaxCents(D(900000))).toBe(D(14475));
  });

  it('first-time-buyer rebate on that LTT caps at $4,000', () => {
    expect(firstTimeBuyerRebateCents(ontarioLandTransferTaxCents(D(900000)))).toBe(D(4000));
  });

  it('cash composition: 20% down + LTT = $194,475 gross; $190,475 net of the rebate', () => {
    const down = D(180000); // 20% of $900,000
    const ltt = ontarioLandTransferTaxCents(D(900000));
    expect(down + ltt).toBe(D(194475));
    expect(down + ltt - firstTimeBuyerRebateCents(ltt)).toBe(D(190475));
  });

  it('engine end-to-end with legal explicitly $0 reproduces $194,475 / $190,475', () => {
    const gross = calculatePurchase(
      baseInput({
        priceCents: D(900000),
        closingAdjustments: { legalCents: 0 },
        firstTimeBuyer: false,
      }),
    );
    expect(gross.totalPurchaseCashCents).toBe(D(194475));
    const net = calculatePurchase(
      baseInput({
        priceCents: D(900000),
        closingAdjustments: { legalCents: 0 },
        firstTimeBuyer: true,
      }),
    );
    expect(net.totalPurchaseCashCents).toBe(D(190475));
  });

  it('benchmark mortgage: $720,000 at 4.79%/25yr = $4,101.90/mo (restated here for the fixture record)', () => {
    expect(monthlyMortgagePaymentCents(D(720000), 4.79, 25)).toBe(410190);
  });
});

// ---------------------------------------------------------------------------
// Fixture (e) — Caledon Club deposit schedules (live wording, 2026-11-12)
// ---------------------------------------------------------------------------

const CALEDON_CLUB_LINES = [
  "30' Singles: $90,000 total - $20,000 with offer/signing; $10,000 at 30/60/90/120/180/210/270 days (8 instalments)",
  "38' Singles: $130,000 total - $20,000 with offer/signing; $15,000 at 210 days; $15,000 at 270 days; $80,000 balance across 60, 90, 120 and 180 days (middle per-instalment amounts not printed on the builder sheet — $80,000 is the remainder of the stated $130,000 total)",
  "45' Singles: $175,000 total - $25,000 with offer/signing; $150,000 balance across 60, 90, 120, 180, 210 and 270 days (middle per-instalment amounts not printed on the builder sheet — $150,000 is the remainder of the stated $175,000 total)",
];

describe('Stage 1 fixture (e) — Caledon Club deposits', () => {
  it("30' Singles: full table — 8 instalments sum exactly to the stated $90,000", () => {
    const plans = parseDepositLines(CALEDON_CLUB_LINES).plans;
    const built = buildDepositMilestones(plans, D(1000000), '2026-11-10', "30' Singles");
    expect(built.milestones.map((m) => [m.dueLabel, m.amountCents])).toEqual([
      ['At signing', D(20000)],
      ['30 days', D(10000)],
      ['60 days', D(10000)],
      ['90 days', D(10000)],
      ['120 days', D(10000)],
      ['180 days', D(10000)],
      ['210 days', D(10000)],
      ['270 days', D(10000)],
    ]);
    expect(built.totalCents).toBe(D(90000));
    expect(built.warnings.join(' ')).not.toMatch(/difference of|adjusted by/i);
  });

  it("38' Singles: summary form kept — printed instalments + ONE remainder milestone, total exactly $130,000, no fabricated middle instalments", () => {
    const plans = parseDepositLines(CALEDON_CLUB_LINES).plans;
    const plan = plans.find((p) => p.label === "38' Singles")!;
    // The builder sheet does not print the middle instalments, so the
    // plan must stay a summary (never an invented day-by-day table) and
    // must carry the derived-flag wording verbatim.
    expect(plan.instalments).toBeNull();
    expect(plan.total).toBe(130000);
    expect(plan.summary).toMatch(/not printed on the builder sheet/);
    const built = buildDepositMilestones(plans, D(1000000), '2026-11-10', "38' Singles");
    expect(built.totalCents).toBe(D(130000));
    // Exactly one remainder milestone for the $80,000 balance.
    expect(built.milestones.filter((m) => m.amountCents === D(80000))).toHaveLength(1);
    // No fabricated equal instalments at the unprinted middle days.
    for (const day of ['60 days', '90 days', '120 days']) {
      expect(built.milestones.some((m) => m.dueLabel === day)).toBe(false);
    }
    expect(built.warnings.join(' ')).not.toMatch(/difference of|adjusted by/i);
  });

  it("45' Singles: summary form kept — signing + ONE remainder milestone, total exactly $175,000", () => {
    const plans = parseDepositLines(CALEDON_CLUB_LINES).plans;
    const plan = plans.find((p) => p.label === "45' Singles")!;
    expect(plan.instalments).toBeNull();
    expect(plan.total).toBe(175000);
    expect(plan.summary).toMatch(/not printed on the builder sheet/);
    const built = buildDepositMilestones(plans, D(1000000), '2026-11-10', "45' Singles");
    expect(built.totalCents).toBe(D(175000));
    expect(built.milestones.filter((m) => m.amountCents === D(150000))).toHaveLength(1);
    expect(built.milestones.some((m) => m.amountCents === D(25000))).toBe(true);
    expect(built.warnings.join(' ')).not.toMatch(/difference of|adjusted by/i);
  });
});

// ---------------------------------------------------------------------------
// Fixture (e) — Crown of Caledon deposit totals (live wording, 2026-11-12)
// EXPECTED CONTRACT — currently FAILING (Stage 1 finding P1-NEW-1).
// Actual behaviour at time of writing (probe, 2026-11-12): built sums
// are $40,000 / $45,000 / $65,000 / $50,000 against stated totals of
// $65,000 / $80,000 / $90,000 / $120,000, each with a "difference of"
// warning. Root cause: the wording's "$20,000 with offer" (no
// "/signing") is not matched by parseDaySchedule's signing regex, so
// the day-by-day parse fails its sum check and grouped days collapse
// to their last day in the segment path — the F07 failure class.
// ---------------------------------------------------------------------------

const CROWN_OF_CALEDON_LINES = [
  'Back-to-Back Towns: $65,000 total - $20,000 with offer; $15,000 at 30/60 days; $5,000 at 90/120/180 days (6 instalments)',
  'Rear Lane Towns: $80,000 total - $20,000 with offer; $15,000 at 30/60 days; $10,000 at 90/120/180 days (6 instalments)',
  '2-Storey Towns: $90,000 total - $20,000 with offer; $20,000 at 30 days; $15,000 at 60/90 days; $10,000 at 120/180 days (6 instalments)',
  "38' Singles: $120,000 total - $20,000 with offer; $20,000 at 30/60/90/120 days; $10,000 at 180/210 days (7 instalments)",
  'Cheques payable to: Manley Homes Limited (Phase 2)',
];

describe('Stage 1 fixture (e) — Crown of Caledon deposits (4-collection totals)', () => {
  it('parse level: the four stated totals read $65,000 / $80,000 / $90,000 / $120,000', () => {
    const plans = parseDepositLines(CROWN_OF_CALEDON_LINES).plans;
    expect(plans.map((p) => [p.label, p.total])).toEqual([
      ['Back-to-Back Towns', 65000],
      ['Rear Lane Towns', 80000],
      ['2-Storey Towns', 90000],
      ["38' Singles", 120000],
    ]);
  });

  it.each([
    ['Back-to-Back Towns', 65000],
    ['Rear Lane Towns', 80000],
    ['2-Storey Towns', 90000],
    ["38' Singles", 120000],
  ])('%s: built milestones sum to the stated total with no difference warning', (label, total) => {
    const plans = parseDepositLines(CROWN_OF_CALEDON_LINES).plans;
    const built = buildDepositMilestones(plans, D(1000000), '2026-11-10', label as string);
    const sum = built.milestones.reduce((a, m) => a + (m.amountCents ?? 0), 0);
    expect(sum).toBe(D(total as number));
    expect(built.totalCents).toBe(D(total as number));
    expect(built.warnings.join(' ')).not.toMatch(/difference of/i);
  });
});

// ---------------------------------------------------------------------------
// Stage 2 catalogue-scan finding — Queensville (same wording class as
// P1-NEW-1): "$25,000 with offer" signing marker joined to the rest of
// the schedule by " + " instead of ";". Live deposit_list wording,
// pulled read-only 2026-11-12. Before the "+" terminator was added to
// the signing branch, the built sum was $50,000 vs the stated $100,000.
// ---------------------------------------------------------------------------

const QUEENSVILLE_LINES = [
  'Towns: $25,000 with offer + $25,000 at 60/90/120 days ($100,000 total) — third-party listings, earlier phases; new-release terms unconfirmed',
];

describe('Stage 2 catalogue scan — Queensville deposits (same "with offer" class)', () => {
  it('Towns: built milestones sum to the stated $100,000 with no difference warning', () => {
    const plans = parseDepositLines(QUEENSVILLE_LINES).plans;
    const plan = plans.find((p) => p.label === 'Towns')!;
    expect(plan.total).toBe(100000);
    // Dec 3, 2026 audit: the published "with offer" wording is kept
    // verbatim (schedule and finance read the same field).
    expect(plan.instalments).toEqual([
      { when: 'With offer', amount: 25000 },
      { when: '60 days', amount: 25000 },
      { when: '90 days', amount: 25000 },
      { when: '120 days', amount: 25000 },
    ]);
    const built = buildDepositMilestones(plans, D(1000000), '2026-11-12', 'Towns');
    const sum = built.milestones.reduce((a, m) => a + (m.amountCents ?? 0), 0);
    expect(sum).toBe(D(100000));
    expect(built.totalCents).toBe(D(100000));
    expect(built.warnings.join(' ')).not.toMatch(/difference of/i);
  });
});
