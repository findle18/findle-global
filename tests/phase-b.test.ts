// tests/phase-b.test.ts — Findle rectification Phase B (decision-critical defects).
//
// Covers the task's acceptance tests:
//   T05  guest draft $799,990 + net basis survives reopening (incl. My Move path)
//   T06  late fetch / listing-price update offer (never silent)
//   T07  migration/conflict — checklist demotion, guest draft untouched
//   T08  fixtures A+B via the cash-needed tool calculation
//   T09  reserve included/excluded (ledger + report)
//   T10  unknown levy/basis/collection -> "Incomplete estimate"
//   T11  fixed/percentage/top-up deposits + date-only ICS export
//   T12  collection range + lot supplement
//   T13  no signing date / event-only occupancy
//   T14  mortgage + rate-rise fixture + appraisal gaps
//   T15  no budget -> no "Within budget"
//   T16  checklist cannot create professional confirmation
//
// Baseline: the 7 known failures (6 db-integrity + 1 stale finance
// assertion) are untouched by this file. Engine version is 1.4.0 (CMHC
// premium financed into the monthly payment, 2026-11-27; Phase B
// engine changes: missing-cost completeness, Toronto MLTT, closing-day
// cash, budget labels, two-state checklist).

import { describe, it, expect, beforeAll } from 'vitest';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

// finance-ui.ts creates Supabase clients at import time, so it is loaded
// dynamically AFTER dotenv has run — same pattern as phase-a.test.ts.
const financeUi = await import('../app/components/finance/finance-ui');
const {
  emptyDraft,
  writeDraft,
  readDraft,
  parseDraft,
  applyPrefillToDraft,
  draftFromApiPlan,
  buildPlanSnapshot,
  buildPlanReport,
  calculateDraft,
  listingPriceUpdateOffer,
  applyListingPriceUpdate,
  cycleChecklistState,
  normalizeChecklistState,
  DRAFT_VERSION,
  PLAN_SCHEMA_VERSION,
} = financeUi;
type ProjectPrefill = import('../app/components/finance/finance-ui').ProjectPrefill;
type ApiPlan = import('../app/components/finance/finance-ui').ApiPlan;

import { parseDepositLines, buildDepositCalendarIcs, type DepositPlan } from '../lib/deposits';
import {
  buildDepositMilestones,
  calculatePurchase,
  closingShield,
  addCalendarDays,
  ENGINE_VERSION,
  type PurchaseInput,
} from '../lib/finance-engine';
import { calculateCashNeeded, RESERVE_DEFINITION } from '../lib/cash-needed';
import {
  monthlyMortgagePaymentCents,
  torontoLandTransferTaxCents,
  computeDepositSchedule,
} from '../lib/finance';

const D = (dollars: number) => dollars * 100; // dollars -> cents

const UUID_A = '13e7a826-deb5-4886-aa8f-1291f6367b89'; // North Gate Trails (live id)
const UUID_B = 'cb979544-f156-4be2-ab72-07b14750ae4e'; // Five Oaks (live id)

const NGT_DEPOSIT_LINES = [
  'Back-to-Back Towns: $70,000 total — 7 × $10,000 (signing to 180 days)',
  'Dual Frontage & Street Towns: $80,000 total — 5 × $10,000 + 2 × $15,000 (to 180 days)',
  "30' Detached: $100,000 total — $10K + $15K + $15K + $20K × 3 (to 150 days)",
  "37' Detached: $120,000 total — $10K + $20K × 3 + $25K × 2 (to 150 days)",
  'Cheques payable to: ESTATES OF NORTHGATE INC.',
];

const FIVE_OAKS_DEPOSIT_LINES = [
  'Payable to: Caivan (Lions Valley) Inc. (confirm business name before issuing cheques)',
  'Towns: $80,000–$110,000 total, staged signing to 330 days (Oct 2026 price list)',
  'Singles: $145,000–$170,000 total, staged signing to 330 days (Oct 2026 price list)',
  'Additional $25,000 on lots 2–21, payable at 365 days',
];

function ngtPrefill(): ProjectPrefill {
  return {
    id: UUID_A,
    slug: 'north-gate-trails-ajax',
    title: 'North Gate Trails',
    city: 'Ajax',
    developer: 'Lakeview Homes',
    priceText: 'From $559,990',
    priceCents: D(559990),
    priceBasis: 'unknown',
    priceVerified: true, // Phase 3: exact published price ("From $559,990")
    depositPlans: parseDepositLines(NGT_DEPOSIT_LINES).plans,
    depositPayee: 'ESTATES OF NORTHGATE INC.',
    incentives: [],
    occupancyLines: [],
    closingLines: [],
    isPilot: false,
    noCondoFees: false,
    pilotNote: '',
  };
}

/** Minimal valid purchase input; override per test. */
function baseInput(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return {
    priceCents: D(799990),
    priceBasis: 'net',
    intent: 'END_USER',
    depositMilestones: [],
    fundsCents: D(200000),
    fundsDate: '2026-11-06',
    paidDeposits: [],
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: null,
    ratePct: 4.79,
    amortYears: 25,
    monthlyCosts: {
      taxCents: D(500),
      condoFeesCents: D(0),
      utilitiesCents: D(250),
      insuranceCents: D(100),
      otherCents: D(0),
    },
    closingAdjustments: {},
    firstTimeBuyer: true,
    occupancyDate: '2027-11-01',
    finalClosingDate: '2027-12-01',
    startDate: '2026-11-06',
    ...overrides,
  };
}

/** Fixture A (audit §08): $799,990 net · 20% down · $100,000 deposit ·
 *  first-time buyer · $2,000 legal · $9,605 dev charges · $5,000 reserve. */
function fixtureAInput(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return baseInput({
    plannedDownPct: 20,
    paidDeposits: [{ amountCents: D(100000), date: '2026-11-01', deductedFromFunds: true, label: 'Deposit paid' }],
    reserveCents: D(5000),
    closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605) },
    ...overrides,
  });
}

function fixtureACashNeeded(overrides: Partial<Parameters<typeof calculateCashNeeded>[0]> = {}) {
  return {
    priceCents: D(799990),
    priceBasis: 'net' as const,
    plannedDownCents: D(159998),
    paidDepositsCents: D(100000),
    futureDepositsCents: 0,
    firstTimeBuyer: true,
    legalCents: D(2000),
    devChargesCents: D(9605),
    occupancyCents: 0,
    occupancyApplicable: false,
    reserveCents: D(5000),
    toronto: false,
    ...overrides,
  };
}

describe('engine version', () => {
  it('is 1.4.0 (CMHC premium financed into the monthly payment, 2026-11-27)', () => {
    expect(ENGINE_VERSION).toBe('1.4.0');
  });
});

// ---------------------------------------------------------------------------
// T05 — guest draft survives reopening, including the My Move path
// ---------------------------------------------------------------------------

describe('T05 — guest draft survives reopening (F05 + My Move path)', () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
  });

  function buyerDraft() {
    const draft = emptyDraft();
    draft.projectId = UUID_A;
    draft.projectTitle = 'North Gate Trails';
    draft.city = 'Ajax';
    draft.priceCents = D(799990);
    draft.priceBasis = 'net';
    draft.priceSource = 'buyer-estimate';
    draft.priceText = 'From $559,990';
    draft.unitLabel = "30' Detached";
    draft.selectedDepositPlan = "30' Detached";
    draft.depositPlans = parseDepositLines(NGT_DEPOSIT_LINES).plans;
    draft.fundsCents = D(200000);
    draft.fundsDate = '2026-11-06';
    draft.plannedDownPct = 20;
    draft.ratePct = 4.79;
    draft.amortYears = 25;
    draft.finalClosingDate = '2027-12-01';
    draft.occupancyDate = '2027-11-01';
    draft.startDate = '2026-11-06';
    return draft;
  }

  it('$799,990 + net basis + collection survives a refresh round-trip', () => {
    const draft = buyerDraft();
    const before = calculateDraft(draft);
    writeDraft(draft);
    const reopened = readDraft();
    expect(reopened).not.toBeNull();
    expect(reopened?.priceCents).toBe(D(799990));
    expect(reopened?.priceBasis).toBe('net');
    expect(reopened?.selectedDepositPlan).toBe("30' Detached");
    expect(reopened?.unitLabel).toBe("30' Detached");
    // Same engine + same inputs = same result.
    expect(calculateDraft(reopened as ReturnType<typeof emptyDraft>).hash).toBe(before.hash);
  });

  it('opening the same plan from My Move restores ITS values, then re-prefill keeps them', () => {
    const guest = buyerDraft();
    const { result, hash } = calculateDraft(guest);
    const apiPlan: ApiPlan = {
      id: '22222222-3333-4444-5555-666666666666',
      name: 'NGT guest plan',
      project_id: UUID_A,
      inputs: { ...guest },
      snapshot: buildPlanSnapshot(guest, result, hash),
      checklist: [],
      created_at: '2026-11-10T00:00:00Z',
      updated_at: '2026-11-10T00:00:00Z',
    };
    // My Move open: restore the account plan, then the buyer keeps working.
    const restored = draftFromApiPlan(apiPlan);
    expect(restored.priceCents).toBe(D(799990));
    expect(restored.priceBasis).toBe('net');
    expect(restored.selectedDepositPlan).toBe("30' Detached");
    expect(restored.savedPlanId).toBe(apiPlan.id);
    writeDraft(restored);
    // Reopen after the My Move round-trip, then apply the SAME project's
    // current prefill: the buyer's values must survive, hash identical.
    const reopened = readDraft();
    expect(reopened).not.toBeNull();
    const afterPrefill = applyPrefillToDraft(
      reopened as ReturnType<typeof emptyDraft>,
      ngtPrefill(),
    );
    expect(afterPrefill.priceCents).toBe(D(799990));
    expect(afterPrefill.priceBasis).toBe('net');
    expect(afterPrefill.selectedDepositPlan).toBe("30' Detached");
    expect(calculateDraft(afterPrefill).hash).toBe(hash);
  });
});

// ---------------------------------------------------------------------------
// T06 — late fetch / listing-price update offer (never silent)
// ---------------------------------------------------------------------------

describe('T06 — late fetch and the listing-price update offer', () => {
  function buyerDraft() {
    const draft = emptyDraft();
    draft.projectId = UUID_A;
    draft.projectTitle = 'North Gate Trails';
    draft.city = 'Ajax';
    draft.priceCents = D(799990);
    draft.priceBasis = 'net';
    draft.priceSource = 'buyer-estimate';
    draft.unitLabel = "30' Detached";
    draft.selectedDepositPlan = "30' Detached";
    draft.depositPlans = parseDepositLines(NGT_DEPOSIT_LINES).plans;
    draft.plannedDownPct = 20;
    draft.ratePct = 4.79;
    draft.amortYears = 25;
    return draft;
  }

  it('a late fetch with a changed listing price does NOT change the buyer price; the snapshot is preserved', () => {
    // Save-time prefill: listing price $559,990 (snapshot records it).
    const saved = applyPrefillToDraft(buyerDraft(), ngtPrefill());
    expect(saved.priceCents).toBe(D(799990)); // buyer's own price kept
    expect(saved.sourceSnapshot?.priceCents).toBe(D(559990));

    // Late fetch: the listing moved to $579,990.
    const moved = ngtPrefill();
    moved.priceCents = D(579990);
    moved.priceText = 'From $579,990';
    const afterLateFetch = applyPrefillToDraft(saved, moved);
    expect(afterLateFetch.priceCents).toBe(D(799990));
    expect(afterLateFetch.priceBasis).toBe('net');
    expect(afterLateFetch.selectedDepositPlan).toBe("30' Detached");
    // The snapshot still records the save-time listing price — this is
    // what makes the change detectable instead of silently absorbed.
    expect(afterLateFetch.sourceSnapshot?.priceCents).toBe(D(559990));

    // The offer names the change explicitly.
    const offer = listingPriceUpdateOffer(afterLateFetch, moved);
    expect(offer).toEqual({ fromCents: D(559990), toCents: D(579990) });
  });

  it('accepting the update changes the price ONLY; everything else is preserved', () => {
    const saved = applyPrefillToDraft(buyerDraft(), ngtPrefill());
    const moved = ngtPrefill();
    moved.priceCents = D(579990);
    moved.priceText = 'From $579,990';
    const updated = applyListingPriceUpdate(saved, moved);
    expect(updated.priceCents).toBe(D(579990));
    expect(updated.priceSource).toBe('starting-price');
    expect(updated.priceText).toBe('From $579,990');
    expect(updated.priceBasis).toBe('net');
    expect(updated.selectedDepositPlan).toBe("30' Detached");
    expect(updated.unitLabel).toBe("30' Detached");
    expect(updated.ratePct).toBe(4.79);
    expect(updated.plannedDownPct).toBe(20);
    // Snapshot refreshed, so the offer does not reappear.
    expect(updated.sourceSnapshot?.priceCents).toBe(D(579990));
    expect(listingPriceUpdateOffer(updated, moved)).toBeNull();
  });

  it('no offer when the listing price has not changed', () => {
    const saved = applyPrefillToDraft(buyerDraft(), ngtPrefill());
    expect(listingPriceUpdateOffer(saved, ngtPrefill())).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// T07 — migration/conflict (checklist demotion, guest draft untouched)
// ---------------------------------------------------------------------------

describe('T07 — migration and guest/account conflict', () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
  });

  it('a v1 draft with a stored "confirmed" checklist item migrates it to self-reported', () => {
    const draft = emptyDraft();
    draft.projectId = UUID_A;
    draft.priceCents = D(799990);
    draft.checklist = [
      { key: 'deposit-confirmation', state: 'confirmed' as never },
      { key: 'agreement-lawyer-review', state: 'self' },
      { key: 'financing-review', state: 'todo' },
    ];
    const v1 = { ...draft, version: 1, snapshotVersion: undefined, sourceSnapshot: undefined, planUpdatedAt: undefined };
    delete (v1 as Record<string, unknown>).snapshotVersion;
    delete (v1 as Record<string, unknown>).sourceSnapshot;
    delete (v1 as Record<string, unknown>).planUpdatedAt;
    const parsed = parseDraft(JSON.stringify(v1));
    expect(parsed.draft).not.toBeNull();
    expect(parsed.migratedFrom).toBe(1);
    expect(parsed.draft?.priceCents).toBe(D(799990));
    // No stored status is promoted: 'confirmed' (a buyer tap in the old
    // three-state cycle) is demoted to self-reported, never kept.
    expect(parsed.draft?.checklist.find((c) => c.key === 'deposit-confirmation')?.state).toBe('self');
    expect(parsed.draft?.checklist.find((c) => c.key === 'agreement-lawyer-review')?.state).toBe('self');
    expect(parsed.draft?.checklist.find((c) => c.key === 'financing-review')?.state).toBe('todo');
    expect(parsed.draft?.checklist.some((c) => (c.state as string) === 'confirmed')).toBe(false);
  });

  it('draftFromApiPlan normalizes a stored "confirmed" checklist item and does not touch the guest draft', () => {
    const guest = emptyDraft();
    guest.projectId = UUID_A;
    guest.priceCents = D(799990);
    guest.priceBasis = 'net';
    writeDraft(guest);

    const apiPlan: ApiPlan = {
      id: '33333333-4444-5555-6666-777777777777',
      name: 'Old plan with confirmed item',
      project_id: UUID_A,
      inputs: { ...emptyDraft(), version: 2, projectId: UUID_A, priceCents: D(559990), priceBasis: 'unknown' },
      snapshot: null,
      checklist: [
        { key: 'deposit-confirmation', state: 'confirmed' },
        { key: 'closing-funds', state: 'todo' },
      ],
      created_at: '2026-11-10T00:00:00Z',
      updated_at: '2026-11-10T00:00:00Z',
    };
    const restored = draftFromApiPlan(apiPlan);
    expect(restored.checklist.find((c) => c.key === 'deposit-confirmation')?.state).toBe('self');
    expect(restored.checklist.some((c) => (c.state as string) === 'confirmed')).toBe(false);
    // The guest draft on the device is untouched until the user explicitly
    // opens the account plan (an explicit write).
    expect(readDraft()?.priceCents).toBe(D(799990));
    writeDraft(restored);
    expect(readDraft()?.priceCents).toBe(D(559990));
  });
});

// ---------------------------------------------------------------------------
// T08 — fixtures A+B via the cash-needed tool calculation
// ---------------------------------------------------------------------------

describe('T08 — cash-needed tool: fixtures A and B', () => {
  it('fixture A: all ten outputs, deposit counted once', () => {
    const r = calculateCashNeeded(fixtureACashNeeded());
    expect(r.plannedDownCents).toBe(D(159998));
    expect(r.paidDepositsCents).toBe(D(100000));
    expect(r.futureDepositsCents).toBe(0);
    expect(r.totalDepositsCents).toBe(D(100000));
    expect(r.remainingDownAtClosingCents).toBe(D(59998));
    // LTT $12,474.80 − FTB $4,000 = $8,474.80; + legal $2,000 + dev $9,605.
    expect(r.closingCostsCents).toBe(D(20079.8));
    expect(r.totalPurchaseCashCents).toBe(D(180077.8));
    expect(r.remainingPurchaseCashCents).toBe(D(80077.8));
    expect(r.closingDayCashCents).toBe(D(80077.8));
    expect(r.reserveCents).toBe(D(5000));
    expect(r.cashToPlanForCents).toBe(D(185077.8));
    expect(r.depositConflict).toBe(false);
    expect(r.incompleteTotal).toBe(false);
    // Deposit inside the down payment, never added on top of it.
    expect(r.totalPurchaseCashCents).toBe(
      (r.plannedDownCents as number) + r.closingCostsCents,
    );
  });

  it('fixture B: remaining cash $80,077.80 with the deposit counted ONCE', () => {
    const r = calculateCashNeeded(fixtureACashNeeded());
    expect(r.remainingPurchaseCashCents).toBe(D(80077.8));
    expect(r.totalPurchaseCashCents).not.toBe(
      (r.plannedDownCents as number) + D(100000) + r.closingCostsCents,
    );
  });

  it('contradictory inputs (deposits > planned down) show the conflict explicitly — never negative cash or an implied refund', () => {
    const r = calculateCashNeeded(
      fixtureACashNeeded({
        plannedDownCents: D(80000),
        paidDepositsCents: D(100000),
        futureDepositsCents: D(10000),
      }),
    );
    expect(r.depositConflict).toBe(true);
    expect(r.depositExcessCents).toBe(D(30000));
    expect(r.remainingDownAtClosingCents).toBe(0);
    // Closing-day cash is floored at the closing costs — never negative,
    // and the $30,000 excess is never presented as a refund.
    expect(r.closingDayCashCents).not.toBeNull();
    expect(r.closingDayCashCents as number).toBeGreaterThanOrEqual(0);
    expect(r.closingDayCashCents).toBe(D(20079.8));
    expect(r.totalPurchaseCashCents).toBe(D(100079.8));
    for (const v of [
      r.plannedDownCents,
      r.paidDepositsCents,
      r.futureDepositsCents,
      r.totalDepositsCents,
      r.remainingDownAtClosingCents,
      r.closingCostsCents,
      r.totalPurchaseCashCents,
      r.remainingPurchaseCashCents,
      r.closingDayCashCents,
      r.reserveCents,
      r.cashToPlanForCents,
    ]) {
      expect(v === null || (Number.isFinite(v) && (v as number) >= 0)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// T09 — reserve included/excluded
// ---------------------------------------------------------------------------

describe('T09 — reserve: included in cash-to-plan-for, excluded from the purchase total', () => {
  it('total excludes the reserve; cash to plan for includes it', () => {
    const withReserve = calculateCashNeeded(fixtureACashNeeded());
    expect(withReserve.totalPurchaseCashCents).toBe(D(180077.8));
    expect(withReserve.cashToPlanForCents).toBe(D(185077.8));
    const noReserve = calculateCashNeeded(fixtureACashNeeded({ reserveCents: 0 }));
    expect(noReserve.totalPurchaseCashCents).toBe(D(180077.8));
    expect(noReserve.cashToPlanForCents).toBe(D(180077.8));
  });

  it('the ledger reserve row does not reduce running funds', () => {
    const r = calculatePurchase(fixtureAInput());
    const idx = r.ledger.findIndex((row) => row.kind === 'reserve');
    expect(idx).toBeGreaterThan(0);
    const reserveRow = r.ledger[idx];
    expect(reserveRow.amountCents).toBe(D(5000));
    // Running funds are identical before and after the reserve row.
    expect(reserveRow.runningFundsCents).toBe(r.ledger[idx - 1].runningFundsCents);
    expect(reserveRow.note).toMatch(/does not reduce spendable funds/);
  });

  it('the plan report carries the reserve lines and the single reserve definition', () => {
    const draft = emptyDraft();
    draft.projectId = UUID_A;
    draft.projectTitle = 'North Gate Trails';
    draft.priceCents = D(799990);
    draft.priceBasis = 'net';
    draft.plannedDownPct = 20;
    draft.ratePct = 4.79;
    draft.amortYears = 25;
    draft.reserveCents = D(5000);
    draft.fundsCents = D(200000);
    draft.fundsDate = '2026-11-06';
    draft.paidDeposits = [{ amountCents: D(100000), date: '2026-11-01', deductedFromFunds: true, label: 'Deposit paid' }];
    const { result, shield } = calculateDraft(draft);
    const report = buildPlanReport(draft, result, shield);
    expect(report).toContain('Reserve (earmarked — not spendable, not a cost)');
    expect(report).toContain('Cash to plan for, reserve included');
    expect(report).toContain(RESERVE_DEFINITION);
    expect(report).toContain('Total planned purchase cash');
  });
});

// ---------------------------------------------------------------------------
// T10 — unknown levy / basis / collection -> "Incomplete estimate"
// ---------------------------------------------------------------------------

describe('T10 — unknown values mark the total an incomplete estimate', () => {
  it('unknown development charges -> incomplete, naming the levy', () => {
    const r = calculatePurchase(baseInput());
    expect(r.incompleteTotal).toBe(true);
    expect(r.incompleteCostReasons).toContain('development charges');
    expect(r.warnings.some((w) => w.startsWith('Incomplete estimate'))).toBe(true);
  });

  it('known $0 development charges are NOT an unknown — no incomplete flag for the levy', () => {
    const r = calculatePurchase(
      fixtureAInput({ closingAdjustments: { legalCents: D(2000), devChargesCents: 0, otherCents: 0 } }),
    );
    expect(r.incompleteCostReasons).not.toContain('development charges');
    expect(r.incompleteCostReasons).not.toContain('other closing adjustments');
    expect(r.incompleteTotal).toBe(false);
  });

  it('uncapped development charges are named as uncapped, never $0', () => {
    const r = calculatePurchase(
      baseInput({
        closingAdjustments: { legalCents: D(2000), devChargesCents: null, devChargesUncapped: true, otherCents: 0 },
      }),
    );
    expect(r.incompleteTotal).toBe(true);
    expect(r.incompleteCostReasons).toContain('development charges (uncapped — amount not published)');
    expect(r.closingCosts.estimatedClosingCents).not.toBeNaN();
  });

  it('unknown price basis -> incomplete', () => {
    const r = calculatePurchase(baseInput({ priceBasis: 'unknown' }));
    expect(r.incompleteTotal).toBe(true);
    expect(r.incompleteCostReasons.some((m) => m.startsWith('price basis'))).toBe(true);
  });

  it('no collection picked on a multi-collection project -> incomplete', () => {
    const r = calculatePurchase(
      baseInput({
        depositAlternativePlans: true,
        depositMilestones: [],
        depositPerPlanTotals: [
          { label: "30' Detached", totalCents: D(100000) },
          { label: "37' Detached", totalCents: D(120000) },
        ],
      }),
    );
    expect(r.incompleteTotal).toBe(true);
    expect(r.incompleteCostReasons).toContain('deposit schedule — pick your collection to apply one');
  });

  it('Toronto without municipal LTT -> incomplete naming the tax; supplied -> included in closing costs', () => {
    const missing = calculatePurchase(
      fixtureAInput({
        municipality: 'Toronto',
        closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605), otherCents: 0 },
      }),
    );
    expect(missing.incompleteTotal).toBe(true);
    expect(missing.incompleteCostReasons).toContain('Toronto municipal land transfer tax');
    expect(missing.municipalLttCents).toBeNull();

    const mltt = torontoLandTransferTaxCents(D(799990));
    expect(mltt).toBe(1247480); // same marginal brackets as provincial LTT
    const supplied = calculatePurchase(
      fixtureAInput({
        municipality: 'Toronto',
        closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605), otherCents: 0, municipalLttCents: mltt },
      }),
    );
    expect(supplied.incompleteCostReasons).not.toContain('Toronto municipal land transfer tax');
    expect(supplied.municipalLttCents).toBe(1247480);
    expect(supplied.closingCosts.estimatedClosingCents).toBe(D(20079.8) + 1247480);
  });
});

// ---------------------------------------------------------------------------
// T11 — fixed / percentage / top-up deposits + the §8 calendar fixture
// ---------------------------------------------------------------------------

describe('T11 — fixed, percentage and top-up deposits; the §8 calendar fixture', () => {
  // §8 fixture as one published schedule: $1,000,000 signed Nov 10, 2026.
  const FIXTURE_PLAN: DepositPlan = {
    label: 'Deposit schedule',
    total: 200000,
    totalText: '$200,000',
    instalments: null,
    summary: '$5,000 at signing; balance to 5% at 30 days; 5% at 120 days; 5% at 240 days; 5% on occupancy',
    note: null,
  };

  it('fixed + top-up + percentage milestones reproduce the fixture exactly', () => {
    const built = buildDepositMilestones([FIXTURE_PLAN], D(1000000), '2026-11-10');
    expect(built.totalCents).toBe(D(200000));
    expect(built.milestones.map((m) => m.amountCents)).toEqual([
      D(5000),
      D(45000),
      D(50000),
      D(50000),
      D(50000),
    ]);
    expect(built.milestones.map((m) => m.dueDate)).toEqual([
      '2026-11-10',
      '2026-12-10',
      '2027-03-10',
      '2027-07-08',
      null, // 5% on occupancy — an event, undated
    ]);
  });

  it('the same fixture via the shared deposit schedule math (no double counting)', () => {
    const s = computeDepositSchedule(D(1000000), [
      { kind: 'dollars', value: 5000 },
      { kind: 'topup', value: 5 },
      { kind: 'percent', value: 5 },
      { kind: 'percent', value: 5 },
      { kind: 'percent', value: 5 },
    ]);
    expect(s.rows.map((r) => r.amountCents)).toEqual([D(5000), D(45000), D(50000), D(50000), D(50000)]);
    expect(s.totalCents).toBe(D(200000));
    expect(s.totalPct).toBe(20);
  });

  it('calendar-day offsets resolve with the shared engine (DST cannot shift them)', () => {
    expect(addCalendarDays('2026-11-10', 30)).toBe('2026-12-10');
    expect(addCalendarDays('2026-11-10', 120)).toBe('2027-03-10');
    expect(addCalendarDays('2026-11-10', 240)).toBe('2027-07-08');
  });

  it('ICS export carries date-only events, the payee as published, and no occupancy event', () => {
    const built = buildDepositMilestones([FIXTURE_PLAN], D(1000000), '2026-11-10');
    const events = built.milestones
      .filter((m) => m.dueDate !== null && m.amountCents !== null)
      .map((m) => ({ date: m.dueDate as string, label: `${m.label} — ${m.dueLabel}`, amountCents: m.amountCents as number }));
    expect(events).toHaveLength(4); // occupancy excluded — undated, never invented
    const ics = buildDepositCalendarIcs(events, 'Deposit schedule', 'ESTATES OF NORTHGATE INC.');
    expect(ics).not.toBeNull();
    expect(ics as string).toContain('DTSTART;VALUE=DATE:20261110');
    expect(ics as string).toContain('DTSTART;VALUE=DATE:20261210');
    expect(ics as string).toContain('DTSTART;VALUE=DATE:20270310');
    expect(ics as string).toContain('DTSTART;VALUE=DATE:20270708');
    expect(ics as string).not.toContain('TZID');
    expect(ics as string).toContain('Cheques payable to: ESTATES OF NORTHGATE INC.');
    // No timezone-shifted form anywhere: no time-of-day on a start date.
    expect(ics as string).not.toMatch(/DTSTART[^:]*:202\d{6}T/);
  });

  it('ICS export with no dated events returns null; a missing payee stays missing', () => {
    expect(buildDepositCalendarIcs([], 'Deposit schedule', null)).toBeNull();
    const ics = buildDepositCalendarIcs(
      [{ date: '2026-12-10', label: 'Top-up to 5%', amountCents: D(45000) }],
      'Deposit schedule',
      null,
    );
    expect(ics).not.toBeNull();
    expect(ics as string).not.toContain('Cheques payable to');
  });
});

// ---------------------------------------------------------------------------
// T12 — collection range + lot supplement
// ---------------------------------------------------------------------------

describe('T12 — collection ranges and the Five Oaks lot supplement', () => {
  it('ranges never become scalar totals; the $25K lot charge is a supplement, never a peer plan', () => {
    const parsed = parseDepositLines(FIVE_OAKS_DEPOSIT_LINES);
    expect(parsed.payee).toMatch(/Caivan/);
    const schedules = parsed.plans.filter((p) => p.kind !== 'supplement');
    const supplements = parsed.plans.filter((p) => p.kind === 'supplement');
    expect(schedules).toHaveLength(2);
    expect(schedules.every((p) => p.total === null)).toBe(true);
    expect(schedules.map((p) => p.totalText)).toEqual(['$80,000–$110,000', '$145,000–$170,000']);
    expect(supplements).toHaveLength(1);
    expect(supplements[0].total).toBe(25000);
    expect(supplements[0].appliesTo).toBe('lots 2–21');

    const built = buildDepositMilestones(parsed.plans, D(1000000), null);
    expect(built.alternativePlans).toBe(true);
    // No collection picked: no milestones, no summed total.
    expect(built.milestones).toHaveLength(0);
    expect(built.totalCents).toBeNull();
    expect(built.perPlanTotals).toEqual([
      { label: 'Towns', totalCents: null },
      { label: 'Singles', totalCents: null },
    ]);
    // The supplement is reported separately and never enters the totals.
    expect(built.supplements).toHaveLength(1);
    expect(built.supplements[0].totalCents).toBe(D(25000));
    expect(built.supplements[0].appliesTo).toBe('lots 2–21');
  });

  it('selecting the supplement label yields no plan — it is not a schedule', () => {
    const parsed = parseDepositLines(FIVE_OAKS_DEPOSIT_LINES);
    const built = buildDepositMilestones(parsed.plans, D(1000000), null, 'Lot supplement');
    expect(built.milestones).toHaveLength(0);
    expect(built.totalCents).toBeNull();
  });

  it('selecting one collection applies only that schedule', () => {
    const parsed = parseDepositLines(FIVE_OAKS_DEPOSIT_LINES);
    const built = buildDepositMilestones(parsed.plans, D(1000000), null, 'Towns');
    expect(built.selectedPlanLabel).toBe('Towns');
    expect(built.milestones).toHaveLength(1);
    expect(built.milestones[0].amountCents).toBeNull(); // range — amount unknown
    expect(built.totalCents).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// T13 — no signing date / event-only occupancy
// ---------------------------------------------------------------------------

describe('T13 — no signing date, event-only occupancy: no invented dates', () => {
  const FIXTURE_PLAN: DepositPlan = {
    label: 'Deposit schedule',
    total: 200000,
    totalText: '$200,000',
    instalments: null,
    summary: '$5,000 at signing; balance to 5% at 30 days; 5% at 120 days; 5% at 240 days; 5% on occupancy',
    note: null,
  };

  it('without a signing date every day-offset milestone stays undated (amounts still known)', () => {
    const built = buildDepositMilestones([FIXTURE_PLAN], D(1000000), null);
    expect(built.milestones.map((m) => m.amountCents)).toEqual([
      D(5000),
      D(45000),
      D(50000),
      D(50000),
      D(50000),
    ]);
    expect(built.milestones.every((m) => m.dueDate === null)).toBe(true);
    expect(built.totalCents).toBe(D(200000));
  });

  it('no dated milestones -> no ICS export at all', () => {
    const built = buildDepositMilestones([FIXTURE_PLAN], D(1000000), null);
    const dated = built.milestones.filter((m) => m.dueDate !== null);
    expect(dated).toHaveLength(0);
    expect(buildDepositCalendarIcs([], 'Deposit schedule', null)).toBeNull();
  });

  it('an unknown occupancy date is missing, never invented', () => {
    const r = calculatePurchase(baseInput({ occupancyDate: null }));
    expect(r.completeness.missing).toContain('occupancy date');
  });
});

// ---------------------------------------------------------------------------
// T14 — mortgage + rate-rise fixture + appraisal gaps
// ---------------------------------------------------------------------------

describe('T14 — mortgage fixture, rate-rise scenarios, appraisal gaps', () => {
  it('$639,992 @ 5%/6%/7%, 25yr + $850 assumed costs', () => {
    expect(monthlyMortgagePaymentCents(D(639992), 5, 25)).toBe(372223);
    expect(monthlyMortgagePaymentCents(D(639992), 6, 25)).toBe(409471);
    expect(monthlyMortgagePaymentCents(D(639992), 7, 25)).toBe(448260);
    expect(372223 + D(850)).toBe(457223);
    expect(409471 + D(850)).toBe(494471);
    expect(448260 + D(850)).toBe(533260);
  });

  it('rate +1pp scenario reuses the same assumptions (same mortgage, same $850 costs)', () => {
    const input = fixtureAInput({ ratePct: 5, closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605), otherCents: 0 } });
    const base = calculatePurchase(input);
    expect(base.monthlyOwnership.totalCents).toBe(457223);
    const shield = closingShield(input, base);
    const plus1 = shield.scenarios.find((s) => s.id === 'rate-plus-1pp');
    expect(plus1).toBeDefined();
    expect(plus1?.monthlyOwnershipCents).toBe(494471);
    expect(plus1?.additionalClosingCashCents).toBe(base.additionalClosingCashCents);
    const plus2 = shield.scenarios.find((s) => s.id === 'rate-plus-2pp');
    expect(plus2?.monthlyOwnershipCents).toBe(533260);
  });

  it('lower-appraisal scenarios state the illustrative 80% funding cap as a gap, never a lender offer', () => {
    const input = fixtureAInput({ ratePct: 5, closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605), otherCents: 0 } });
    const base = calculatePurchase(input);
    const shield = closingShield(input, base);
    const minus5 = shield.scenarios.find((s) => s.id === 'appraisal-minus-5pct');
    const minus10 = shield.scenarios.find((s) => s.id === 'appraisal-minus-10pct');
    expect(minus5?.fundingGapCents).toBe(3199960); // −$31,999.60
    expect(minus10?.fundingGapCents).toBe(6399920); // −$63,999.20
    for (const s of [minus5, minus10]) {
      expect(s?.note).toMatch(/ILLUSTRATIVE 80% funding cap/);
      expect(s?.note).toMatch(/not a lender commitment/);
      expect(s?.illustrative).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// T15 — no budget -> no "Within budget"
// ---------------------------------------------------------------------------

describe('T15 — no comfortable monthly budget means no "Within budget"', () => {
  function shieldFor(budgetCents: number | null) {
    const input = fixtureAInput({
      ratePct: 5,
      comfortableMonthlyCents: budgetCents,
      closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605), otherCents: 0 },
    });
    const base = calculatePurchase(input);
    return closingShield(input, base);
  }

  it('with no budget entered, every scenario says so and none is "within-budget"', () => {
    const shield = shieldFor(null);
    const labelled = shield.scenarios.filter((s) => s.budgetLabel !== null);
    expect(labelled.length).toBeGreaterThan(0);
    expect(labelled.every((s) => s.budgetLabel === 'Monthly budget not entered')).toBe(true);
    expect(shield.scenarios.some((s) => s.status === 'within-budget')).toBe(false);
  });

  it('with a $5,000 budget against a $4,572.23 monthly figure -> within budget', () => {
    const shield = shieldFor(D(5000));
    const plus1 = shield.scenarios.find((s) => s.id === 'rate-plus-1pp');
    expect(plus1?.monthlyOwnershipCents).toBe(494471);
    expect(plus1?.budgetLabel).toBe('Within your monthly budget');
    expect(plus1?.status).toBe('within-budget');
  });

  it('with a $4,000 budget against a $4,944.71 rate-rise monthly figure -> above budget', () => {
    const shield = shieldFor(D(4000));
    const plus1 = shield.scenarios.find((s) => s.id === 'rate-plus-1pp');
    expect(plus1?.budgetLabel).toBe('Above your monthly budget');
    expect(plus1?.status).toBe('review-needed');
  });
});

// ---------------------------------------------------------------------------
// T16 — checklist cannot create professional confirmation
// ---------------------------------------------------------------------------

describe('T16 — the checklist cannot create a professional confirmation', () => {
  it('the tap cycle never yields "confirmed"', () => {
    let state = 'todo' as ReturnType<typeof cycleChecklistState>;
    for (let i = 0; i < 6; i++) {
      state = cycleChecklistState(state);
      expect(state === 'todo' || state === 'self').toBe(true);
      expect(state as string).not.toBe('confirmed');
    }
    expect(cycleChecklistState('todo')).toBe('self');
    expect(cycleChecklistState('self')).toBe('todo');
  });

  it('normalizeChecklistState demotes stored "confirmed" to self-reported', () => {
    expect(normalizeChecklistState('confirmed')).toBe('self');
    expect(normalizeChecklistState('self')).toBe('self');
    expect(normalizeChecklistState('todo')).toBe('todo');
    expect(normalizeChecklistState('anything-else')).toBe('self');
    expect(normalizeChecklistState(undefined)).toBe('self');
  });

  it('a fresh draft checklist has no confirmation metadata and no "confirmed" state', () => {
    const draft = emptyDraft();
    expect(draft.checklist.length).toBeGreaterThan(0);
    expect(draft.checklist.every((c) => c.state === 'todo')).toBe(true);
    expect(draft.checklist.every((c) => c.confirmation === undefined)).toBe(true);
  });

  it('reopening a plan cannot promote checklist state (parse + restore both demote)', () => {
    const draft = emptyDraft();
    draft.checklist = [
      { key: 'deposit-confirmation', state: 'confirmed' as never },
      { key: 'closing-funds', state: 'self' },
    ];
    const parsed = parseDraft(JSON.stringify({ ...draft, version: 2, snapshotVersion: PLAN_SCHEMA_VERSION }));
    expect(parsed.draft?.checklist.some((c) => (c.state as string) === 'confirmed')).toBe(false);
    expect(parsed.draft?.checklist.find((c) => c.key === 'deposit-confirmation')?.state).toBe('self');

    const apiPlan: ApiPlan = {
      id: '44444444-5555-6666-7777-888888888888',
      name: 'Plan',
      project_id: UUID_A,
      inputs: { ...emptyDraft(), version: 2, projectId: UUID_A },
      snapshot: null,
      checklist: [{ key: 'deposit-confirmation', state: 'confirmed' }],
      created_at: '2026-11-10T00:00:00Z',
      updated_at: '2026-11-10T00:00:00Z',
    };
    const restored = draftFromApiPlan(apiPlan);
    expect(restored.checklist.find((c) => c.key === 'deposit-confirmation')?.state).toBe('self');
  });
});
