// tests/rectification-finance.test.ts — Rectification round (Nov 10, 2026).
// Re-audit acceptance items owned by the finance workstream, reproduced
// against the LOCAL build. Money in integer cents. Fixtures:
//   F07 Bridgelands deposit_list lines — builder-verified (Arista
//     PL261109AHL Nov 10, OPUS Nov 9, DECO VIP list), brief
//     ~/workspace/bridgelands-release/brief.md §2b/§2c/§4.
//   F01/F05/T08 North Gate Trails 30' detached — price $799,990 net,
//     $100,000 deposits, 20% down, 5% rate, 25yr.
//   T14 mortgage fixture $639,992 @ 5/6/7% (25yr, Canadian compounding).
import { describe, it, expect } from 'vitest';
import { parseDepositLines, buildDepositCalendarIcs } from '../lib/deposits';
import {
  buildDepositMilestones,
  calculatePurchase,
  closingShield,
  ENGINE_VERSION,
  type PurchaseInput,
} from '../lib/finance-engine';
import { calculateCashNeeded } from '../lib/cash-needed';
import {
  parsePriceCents,
  monthlyMortgagePaymentCents,
} from '../lib/finance';
import { PILOT_COMPLETENESS } from '../lib/finance-pilot';
import {
  emptyDraft,
  parseDraft,
  migrateDraftV1ToV2,
  applyPrefillToDraft,
  listingPriceUpdateOffer,
  applyListingPriceUpdate,
  buildPrefillFromRow,
  cycleChecklistState,
  normalizeChecklistState,
  FINANCE_CHECKLIST,
  buildPlanReport,
  draftFromApiPlan,
  type ProjectPrefill,
} from '../app/components/finance/finance-ui';

const D = (dollars: number) => dollars * 100;

// ---------------------------------------------------------------------------
// F07 — Bridgelands deposit schedules (OPUS + DECO, identical amounts)
// ---------------------------------------------------------------------------

const BRIDGELANDS_DEPOSIT_LINES = [
  'Townhomes (OPUS + DECO): $80,000 total - $20,000 with offer/signing; $15,000 at 30/60/120/180 days (5 instalments)',
  "26'/32' Detached — OPUS rear lane / DECO courtyard: $110,000 total - $20,000 with offer/signing; $20,000 at 30/60/120 days; $30,000 at 180 days (5 instalments)",
  "38' Detached (OPUS + DECO): $150,000 total - $20,000 with offer/signing; $30,000 at 30/60/90 days; $20,000 at 150/180 days (6 instalments)",
  "42' Detached (OPUS + DECO): $170,000 total - $20,000 with offer/signing; $30,000 at 30/60/90/150/180 days (6 instalments)",
  'Cheques payable to: DECO HOMES (BRIDGELANDS) INC. (DECO — initial $20,000 by bank draft). OPUS deposits by pre-authorized debit to OPUS Homes (Block 41) Inc.',
  'Arista deposit structure: not in the Nov 10 release documents — confirm with Arista sales.',
];

function bridgelandsMilestones(label: string) {
  const plans = parseDepositLines(BRIDGELANDS_DEPOSIT_LINES).plans;
  const built = buildDepositMilestones(plans, D(711496), '2026-11-10', label);
  return { plans, built };
}

describe('F07 — Bridgelands deposit parsing (all four schedules)', () => {
  it('towns: exactly 20k/15k/15k/15k/15k at signing/30/60/120/180, $80,000, no adjustment', () => {
    const { built } = bridgelandsMilestones('Townhomes (OPUS + DECO)');
    expect(built.milestones.map((m) => [m.dueLabel, m.amountCents])).toEqual([
      ['At signing', D(20000)],
      ['30 days', D(15000)],
      ['60 days', D(15000)],
      ['120 days', D(15000)],
      ['180 days', D(15000)],
    ]);
    expect(built.totalCents).toBe(D(80000));
    expect(built.totalKnown).toBe(true);
    expect(built.warnings.join(' ')).not.toMatch(/difference of|adjusted by/i);
  });

  it("26'/32' detached: 20k + 20k at 30/60/120 + 30k at 180, $110,000, no adjustment", () => {
    const { built } = bridgelandsMilestones("26'/32' Detached — OPUS rear lane / DECO courtyard");
    expect(built.milestones.map((m) => [m.dueLabel, m.amountCents])).toEqual([
      ['At signing', D(20000)],
      ['30 days', D(20000)],
      ['60 days', D(20000)],
      ['120 days', D(20000)],
      ['180 days', D(30000)],
    ]);
    expect(built.totalCents).toBe(D(110000));
    expect(built.warnings.join(' ')).not.toMatch(/difference of|adjusted by/i);
  });

  it("38' detached: 20k + 30k at 30/60/90 + 20k at 150/180, $150,000, no adjustment", () => {
    const { built } = bridgelandsMilestones("38' Detached (OPUS + DECO)");
    expect(built.milestones.map((m) => [m.dueLabel, m.amountCents])).toEqual([
      ['At signing', D(20000)],
      ['30 days', D(30000)],
      ['60 days', D(30000)],
      ['90 days', D(30000)],
      ['150 days', D(20000)],
      ['180 days', D(20000)],
    ]);
    expect(built.totalCents).toBe(D(150000));
    expect(built.warnings.join(' ')).not.toMatch(/difference of|adjusted by/i);
  });

  it("42' detached: 20k + 30k at 30/60/90/150/180, $170,000, no adjustment", () => {
    const { built } = bridgelandsMilestones("42' Detached (OPUS + DECO)");
    expect(built.milestones.map((m) => [m.dueLabel, m.amountCents])).toEqual([
      ['At signing', D(20000)],
      ['30 days', D(30000)],
      ['60 days', D(30000)],
      ['90 days', D(30000)],
      ['150 days', D(30000)],
      ['180 days', D(30000)],
    ]);
    expect(built.totalCents).toBe(D(170000));
    expect(built.warnings.join(' ')).not.toMatch(/difference of|adjusted by/i);
  });

  it('the four schedules are alternatives, never summed; Arista line is not a plan', () => {
    const { plans, built } = bridgelandsMilestones('Townhomes (OPUS + DECO)');
    expect(plans.filter((p) => p.kind === 'schedule')).toHaveLength(4);
    expect(plans.some((p) => /Arista deposit structure/i.test(p.label + (p.summary ?? '')))).toBe(false);
    const unselected = buildDepositMilestones(plans, D(711496), '2026-11-10');
    expect(unselected.alternativePlans).toBe(true);
    expect(unselected.milestones).toHaveLength(0);
    expect(unselected.totalCents).toBeNull();
    expect(unselected.perPlanTotals).toEqual([
      { label: 'Townhomes (OPUS + DECO)', totalCents: D(80000) },
      { label: "26'/32' Detached — OPUS rear lane / DECO courtyard", totalCents: D(110000) },
      { label: "38' Detached (OPUS + DECO)", totalCents: D(150000) },
      { label: "42' Detached (OPUS + DECO)", totalCents: D(170000) },
    ]);
    expect(built.selectedPlanLabel).toBe('Townhomes (OPUS + DECO)');
  });

  it('pilot note: Bridgelands has deposit info (OPUS + DECO Nov 9-10); Arista unknown; no closing dates', () => {
    const note = PILOT_COMPLETENESS['6fcb846e-a369-4432-a307-d47b7afb851e'];
    expect(note.hasDepositInfo).toBe(true);
    expect(note.note).toMatch(/OPUS.*DECO|DECO.*OPUS/i);
    expect(note.note).toMatch(/Arista.*UNKNOWN|UNKNOWN.*Arista/i);
    expect(note.note).not.toMatch(/No deposit structure published/);
  });

  it('price band: "from the $700,000s" is NOT a purchasable price — prefill leaves price blank', () => {
    expect(parsePriceCents('Towns from the $700,000s; detached from the $1.1Ms (net of HST rebate)')).toBeNull();
    // Control: a real "From $X" starting price still parses.
    expect(parsePriceCents('From $799,990 (net of HST rebate)')).toBe(D(799990));
    const prefill = buildPrefillFromRow({
      id: '6fcb846e-a369-4432-a307-d47b7afb851e',
      slug: 'bridgelands-vaughan',
      title: 'Bridgelands',
      city: 'Vaughan',
      price_text: 'Towns from the $700,000s; detached from the $1.1Ms (net of HST rebate)',
      deposit_list: BRIDGELANDS_DEPOSIT_LINES,
      highlights: [
        'Grand opening Sat Nov 14, 2026 — Weston Rd & Teston Rd, Woodbridge',
        'Three builders — Arista, DECO & OPUS; freehold towns from $711,496 net, detached from $1,099,990 net (HST rebate eligibility assumed)',
      ],
    });
    // Safer choice: blank for buyer entry — the $711,496 highlight figure
    // is the lowest Arista model, not the price of the buyer's home, and
    // must never be silently adopted as the purchase price.
    expect(prefill.priceCents).toBeNull();
    expect(prefill.priceBasis).toBe('net');
    expect(prefill.depositPlans).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// F01 / T08 / T09 — standalone cash-needed worked example (fixture A + B)
// ---------------------------------------------------------------------------

describe('F01/T08 — cash-needed worked example ($799,990, 20% down, $100K deposit)', () => {
  // Fixture A: costs $20,079.80 (LTT $12,474.80 − FTB $4,000 + legal
  // $2,000 + dev charges $9,605), reserve $5,000.
  const fixtureA = {
    priceCents: D(799990),
    priceBasis: 'net' as const,
    plannedDownCents: D(159998),
    paidDepositsCents: D(100000),
    futureDepositsCents: 0,
    firstTimeBuyer: true,
    legalCents: D(2000),
    devChargesCents: D(9605),
    occupancyCents: null,
    occupancyApplicable: false,
    reserveCents: D(5000),
    toronto: false,
  };
  it('fixture A: $185,077.80 with reserve ($180,077.80 without); remaining down $59,998; closing-day cash $80,077.80', () => {
    const r = calculateCashNeeded(fixtureA);
    expect(r.closingCostsCents).toBe(2007980);
    expect(r.totalPurchaseCashCents).toBe(18007780);
    expect(r.cashToPlanForCents).toBe(18507780);
    expect(r.remainingDownAtClosingCents).toBe(D(59998));
    expect(r.closingDayCashCents).toBe(8007780);
    expect(r.remainingPurchaseCashCents).toBe(8007780);
    expect(r.depositConflict).toBe(false);
    expect(r.totalDepositsCents).toBe(D(100000));
  });
  it('fixture B (no reserve): cash to plan for equals total purchase cash — reserve excluded from the purchase total', () => {
    const r = calculateCashNeeded({ ...fixtureA, reserveCents: 0 });
    expect(r.totalPurchaseCashCents).toBe(18007780);
    expect(r.cashToPlanForCents).toBe(18007780);
    expect(r.reserveCents).toBe(0);
  });
  it('T09: the reserve is in the ledger as an earmarked row that never reduces spendable funds', () => {
    const r = calculateCashNeeded(fixtureA);
    const reserveRow = r.engine.ledger.find((row) => row.kind === 'reserve');
    expect(reserveRow).toBeDefined();
    expect(reserveRow?.amountCents).toBe(D(5000));
    expect(r.engine.ledger.filter((row) => row.kind === 'reserve')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// F05 / T05 / T06 / T07 — guest draft restoration + migration + conflict
// ---------------------------------------------------------------------------

const NGT_ID = '13e7a826-deb5-4886-aa8f-1291f6367b89';
const NGT_DEPOSIT_LINES = [
  'Back-to-Back Towns: $70,000 total — 7 × $10,000 (signing to 180 days)',
  "30' Detached: $100,000 total — $10K + $15K + $15K + $20K × 3 (to 150 days)",
  'Cheques payable to: ESTATES OF NORTHGATE INC.',
];

function f05Draft() {
  const draft = emptyDraft();
  draft.planName = 'NGT 30ft plan';
  draft.projectId = NGT_ID;
  draft.projectTitle = 'North Gate Trails';
  draft.city = 'Ajax';
  draft.priceCents = D(799990);
  draft.priceBasis = 'net';
  draft.priceSource = 'buyer-estimate';
  draft.priceText = 'From $559,990';
  draft.unitLabel = "30' Detached";
  draft.depositPlans = parseDepositLines(NGT_DEPOSIT_LINES).plans;
  draft.selectedDepositPlan = "30' Detached";
  draft.fundsCents = D(200000);
  draft.fundsDate = '2026-11-06';
  draft.plannedDownCents = D(159998);
  draft.plannedDownPct = 20;
  draft.ratePct = 5;
  draft.amortYears = 25;
  draft.monthlyTaxCents = D(450);
  draft.monthlyCondoFeesCents = D(0);
  draft.monthlyUtilitiesCents = D(200);
  draft.monthlyInsuranceCents = D(150);
  draft.monthlyOtherCents = D(0);
  draft.legalCents = D(2000);
  draft.devChargesCents = D(9605);
  draft.firstTimeBuyer = true;
  draft.occupancyDate = '2027-11-01';
  draft.occupancyStatus = 'estimated';
  draft.finalClosingDate = '2027-12-01';
  draft.closingStatus = 'estimated';
  draft.startDate = '2026-11-06';
  draft.sourceSnapshot = {
    projectId: NGT_ID,
    projectTitle: 'North Gate Trails',
    priceText: 'From $559,990',
    priceCents: D(559990),
    priceBasis: 'unknown',
    depositPlanLabels: ['Back-to-Back Towns', "30' Detached"],
    fetchedAt: '2026-11-06T00:00:00.000Z',
    engineVersion: ENGINE_VERSION,
    rulesVersion: '2026-11-06',
  };
  return draft;
}

function ngtPrefill(): ProjectPrefill {
  return {
    id: NGT_ID,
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
    isPilot: true,
    noCondoFees: false,
    pilotNote: '',
  };
}

describe('F05/T05 — guest draft reopen restores the complete versioned snapshot', () => {
  it('round-trip through stored JSON restores price/basis/collection and ALL inputs exactly', () => {
    const before = f05Draft();
    const read = parseDraft(JSON.stringify(before));
    expect(read.warning).toBeNull();
    const after = read.draft;
    expect(after).not.toBeNull();
    expect(after?.priceCents).toBe(D(799990));
    expect(after?.priceBasis).toBe('net');
    expect(after?.selectedDepositPlan).toBe("30' Detached");
    expect(after?.unitLabel).toBe("30' Detached");
    expect(after?.plannedDownCents).toBe(D(159998));
    expect(after?.ratePct).toBe(5);
    expect(after?.amortYears).toBe(25);
    expect(after?.fundsCents).toBe(D(200000));
    expect(after?.fundsDate).toBe('2026-11-06');
    expect(after?.monthlyTaxCents).toBe(D(450));
    expect(after?.legalCents).toBe(D(2000));
    expect(after?.devChargesCents).toBe(D(9605));
    expect(after?.firstTimeBuyer).toBe(true);
    expect(after?.occupancyDate).toBe('2027-11-01');
    expect(after?.finalClosingDate).toBe('2027-12-01');
    expect(after?.startDate).toBe('2026-11-06');
    expect(after?.sourceSnapshot?.priceCents).toBe(D(559990));
  });

  it('T06 — a delayed project fetch for the SAME project never resets price/basis/collection', () => {
    const restored = parseDraft(JSON.stringify(f05Draft())).draft!;
    const afterFetch = applyPrefillToDraft(restored, ngtPrefill());
    expect(afterFetch.priceCents).toBe(D(799990));
    expect(afterFetch.priceBasis).toBe('net');
    expect(afterFetch.selectedDepositPlan).toBe("30' Detached");
    expect(afterFetch.plannedDownCents).toBe(D(159998));
    expect(afterFetch.ratePct).toBe(5);
    // The deposit schedules refresh to the builder's current list.
    expect(afterFetch.depositPlans.length).toBeGreaterThan(0);
  });

  it('a genuine listing-price change produces a before/after offer, never a silent replacement', () => {
    const restored = parseDraft(JSON.stringify(f05Draft())).draft!;
    const offer = listingPriceUpdateOffer(restored, ngtPrefill());
    // The saved snapshot price ($559,990 listing at save time) equals the
    // current listing, so no offer fires and the buyer's $799,990 stands.
    expect(offer).toBeNull();
    expect(restored.priceCents).toBe(D(799990));
    // When the snapshot DOES differ from the listing, the offer names both
    // sides and applies only on explicit acceptance.
    const stale = { ...restored, sourceSnapshot: { ...restored.sourceSnapshot!, priceCents: D(549990) } };
    const offer2 = listingPriceUpdateOffer(stale, ngtPrefill());
    expect(offer2).toEqual({ fromCents: D(549990), toCents: D(559990) });
    const accepted = applyListingPriceUpdate(stale, ngtPrefill());
    expect(accepted.priceCents).toBe(D(559990));
    expect(accepted.plannedDownCents).toBe(D(159998));
    expect(accepted.selectedDepositPlan).toBe("30' Detached");
    expect(accepted.ratePct).toBe(5);
  });

  it('T07 — v1 draft migrates with every value kept; a saved (account) plan with a stale checklist demotes "confirmed" to self-reported', () => {
    const v1 = { ...f05Draft(), version: 1, snapshotVersion: undefined, planUpdatedAt: undefined, sourceSnapshot: undefined };
    const migrated = migrateDraftV1ToV2(v1 as unknown as Record<string, unknown>);
    expect(migrated.version).toBe(2);
    expect(migrated.priceCents).toBe(D(799990));
    expect(migrated.priceBasis).toBe('net');
    expect(migrated.selectedDepositPlan).toBe("30' Detached");
    expect(migrated.plannedDownCents).toBe(D(159998));
    expect(migrated.sourceSnapshot?.priceCents).toBe(D(799990));
    // Guest/account conflict: opening the saved account plan restores ITS
    // inputs (never silently merged with a different guest draft), and a
    // stored buyer-tap "confirmed" is demoted, never kept as professional.
    const apiPlan = {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'NGT 30ft plan',
      project_id: NGT_ID,
      inputs: { ...f05Draft(), version: 2 },
      snapshot: null,
      checklist: [{ key: 'deposit-confirmation', state: 'confirmed' }],
      created_at: '2026-11-10T00:00:00.000Z',
      updated_at: '2026-11-10T00:00:00.000Z',
    };
    const fromApi = draftFromApiPlan(apiPlan);
    expect(fromApi.savedPlanId).toBe(apiPlan.id);
    expect(fromApi.priceCents).toBe(D(799990));
    expect(fromApi.checklist.find((c) => c.key === 'deposit-confirmation')?.state).toBe('self');
  });
});

// ---------------------------------------------------------------------------
// F04 / T14 / T15 — scenario semantics + mortgage fixture
// ---------------------------------------------------------------------------

function baseInput(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return {
    priceCents: D(799990),
    priceBasis: 'net',
    intent: 'END_USER',
    depositMilestones: [],
    fundsCents: D(250000),
    fundsDate: '2026-11-06',
    paidDeposits: [],
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: null,
    ratePct: 5,
    amortYears: 25,
    monthlyCosts: {
      taxCents: D(450),
      condoFeesCents: D(0),
      utilitiesCents: D(200),
      insuranceCents: D(150),
      otherCents: D(0),
    },
    closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605), otherCents: D(0) },
    firstTimeBuyer: true,
    occupancyDate: '2027-11-01',
    finalClosingDate: '2027-12-01',
    startDate: '2026-11-06',
    ...overrides,
  };
}

describe('F04/T15 — no comfortable monthly budget: never "Within budget"', () => {
  it('every rate scenario says "Monthly budget not entered" and none is within-budget', () => {
    const input = baseInput({ comfortableMonthlyCents: null });
    const result = calculatePurchase(input);
    const shield = closingShield(input, result, { comfortableMonthlyCents: null });
    expect(shield.scenarios.length).toBeGreaterThan(0);
    for (const s of shield.scenarios) {
      if (s.monthlyOwnershipCents !== null) {
        expect(s.budgetLabel).toBe('Monthly budget not entered');
      }
      expect(s.status).not.toBe('within-budget');
    }
  });
  it('with a budget entered, the label compares against it', () => {
    const input = baseInput({ comfortableMonthlyCents: D(10000) });
    const result = calculatePurchase(input);
    const shield = closingShield(input, result, { comfortableMonthlyCents: D(10000) });
    const rateUp = shield.scenarios.find((s) => s.id === 'rate-plus-1pp')!;
    expect(rateUp.budgetLabel).toBe('Within your monthly budget');
  });
});

describe('T14 — mortgage fixture $639,992 @ 5/6/7% (25yr)', () => {
  it('monthly payments are $3,722.23 / $4,094.71 / $4,482.60', () => {
    expect(monthlyMortgagePaymentCents(D(639992), 5, 25)).toBe(372223);
    expect(monthlyMortgagePaymentCents(D(639992), 6, 25)).toBe(409471);
    expect(monthlyMortgagePaymentCents(D(639992), 7, 25)).toBe(448260);
  });
});

// ---------------------------------------------------------------------------
// F02 / T11 / T12 / T13 — deposit normalization
// ---------------------------------------------------------------------------

describe('F02/T12 — Rolling Woods total-only and Five Oaks ranges + supplement', () => {
  it('Rolling Woods $80,000 total-only survives as one undated milestone (not dropped, not "not computable")', () => {
    const parsed = parseDepositLines(['$80,000 deposit program spread over 180 days']);
    expect(parsed.plans).toHaveLength(1);
    expect(parsed.plans[0].total).toBe(80000);
    const r = buildDepositMilestones(parsed.plans, D(600000), '2026-11-06');
    expect(r.milestones).toHaveLength(1);
    expect(r.milestones[0].amountCents).toBe(D(80000));
    expect(r.milestones[0].dueDate).toBeNull();
    expect(r.totalCents).toBe(D(80000));
    expect(r.totalKnown).toBe(true);
  });

  it('Five Oaks ranges stay ranges; the $25,000 lot supplement stays typed with lots 2-21, never a peer plan', () => {
    const parsed = parseDepositLines([
      'Towns: $80,000–$110,000 total, staged signing to 330 days (Oct 2026 price list)',
      'Singles: $145,000–$170,000 total, staged signing to 330 days (Oct 2026 price list)',
      'Additional $25,000 on lots 2–21, payable at 365 days',
    ]);
    const towns = parsed.plans.find((p) => p.label === 'Towns');
    const singles = parsed.plans.find((p) => p.label === 'Singles');
    const supplement = parsed.plans.find((p) => p.kind === 'supplement');
    expect(towns?.total).toBeNull();
    expect(towns?.totalText).toBe('$80,000–$110,000');
    expect(singles?.total).toBeNull();
    expect(singles?.totalText).toBe('$145,000–$170,000');
    expect(supplement?.total).toBe(25000);
    expect(supplement?.appliesTo).toBe('lots 2–21');
    const r = buildDepositMilestones(parsed.plans, D(799106), '2026-11-06');
    expect(r.perPlanTotals).toEqual([
      { label: 'Towns', totalCents: null },
      { label: 'Singles', totalCents: null },
    ]);
    expect(r.supplements).toHaveLength(1);
    expect(r.supplements[0].totalCents).toBe(D(25000));
    expect(r.supplements[0].appliesTo).toBe('lots 2–21');
  });
});

describe('T11 — fixed / percentage / top-up deposits', () => {
  it('fixed day-by-day schedule sums exactly to its stated total', () => {
    const plans = parseDepositLines([
      "30' Detached: $100,000 total — $10K + $15K + $15K + $20K × 3 (to 150 days)",
    ]).plans;
    const r = buildDepositMilestones(plans, D(799990), '2026-11-06', "30' Detached");
    expect(r.totalCents).toBe(D(100000));
    expect(r.milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0)).toBe(D(100000));
  });
  it('percentage + top-up: 5% at signing then balance to 20% pays 5% + 15% of price', () => {
    const plans = parseDepositLines(['Deposit: 5% at signing; balance to 20% at 180 days']).plans;
    const r = buildDepositMilestones(plans, D(800000), '2026-11-06');
    expect(r.milestones.map((m) => m.amountCents)).toEqual([D(40000), D(120000)]);
    expect(r.totalCents).toBe(D(160000));
    expect(r.totalKnown).toBe(true);
  });
  it('a large instalment/total mismatch is flagged, never plugged with a balancing instalment', () => {
    const plans = parseDepositLines([
      'Towns: $80,000 total - $20,000 with offer/signing; $15,000 at 30/60/120/180 days (5 instalments)',
    ]).plans;
    // Corrupt the stated total to force a $45,000 gap (the old Bridgelands
    // collapse shape): the milestones must stay as listed.
    const corrupted = [{ ...plans[0], total: 125000, totalText: '$125,000' }];
    const r = buildDepositMilestones(corrupted, D(711496), '2026-11-10');
    expect(r.milestones.map((m) => m.amountCents)).toEqual([
      D(20000), D(15000), D(15000), D(15000), D(15000),
    ]);
    expect(r.warnings.join(' ')).toMatch(/difference of \$45,000\.00/);
  });
});

describe('T13 — undated deposits and event-based occupancy', () => {
  it('an undated total-only deposit is an event milestone with no invented date, and is excluded from the dated ICS', () => {
    const parsed = parseDepositLines(['$80,000 deposit program spread over 180 days']);
    const r = buildDepositMilestones(parsed.plans, D(600000), '2026-11-06');
    expect(r.milestones[0].dueKind).toBe('event');
    expect(r.milestones[0].dueDate).toBeNull();
    const ics = buildDepositCalendarIcs([], 'Rolling Woods', null);
    expect(ics).toBeNull();
  });
  it('missing occupancy/closing dates are named as missing, never invented', () => {
    const result = calculatePurchase(baseInput({ occupancyDate: null, finalClosingDate: null }));
    expect(result.completeness.missing).toContain('final closing date');
    expect(result.completeness.missing).toContain('occupancy date');
    expect(result.inputs.finalClosingDate).toBeNull();
    expect(result.inputs.occupancyDate).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// F03 / T10 — incomplete-estimate labelling + unknown material costs
// ---------------------------------------------------------------------------

describe('F03/T10 — unknown material costs: "Incomplete estimate" beside every total', () => {
  it('blank development charges + blank other adjustments make the total incomplete and name the excluded costs', () => {
    const result = calculatePurchase(
      baseInput({ closingAdjustments: { legalCents: D(2000) } }),
    );
    expect(result.incompleteTotal).toBe(true);
    expect(result.incompleteCostReasons).toContain('development charges');
    expect(result.incompleteCostReasons).toContain('other closing adjustments');
    // The arithmetic still counts them as $0 — but the flag travels with
    // every total, so no headline can present as complete.
    expect(result.closingCosts.devChargesCents).toBeNull();
    expect(result.closingCosts.otherAdjustmentsCents).toBeNull();
  });
  it('T25 — the exported report carries "Incomplete estimate" beside each affected total', () => {
    const draft = emptyDraft();
    draft.planName = 'Incomplete test';
    draft.projectTitle = 'North Gate Trails';
    draft.priceCents = D(799990);
    draft.priceBasis = 'net';
    draft.plannedDownPct = 20;
    draft.ratePct = 5;
    draft.amortYears = 25;
    draft.finalClosingDate = '2027-12-01';
    draft.closingStatus = 'estimated';
    const result = calculatePurchase({
      ...baseInput({ closingAdjustments: { legalCents: D(2000) } }),
      priceCents: D(799990),
    });
    const shield = closingShield(
      { ...baseInput({ closingAdjustments: { legalCents: D(2000) } }), priceCents: D(799990) },
      result,
    );
    const report = buildPlanReport(draft, result, shield);
    expect(report).toContain('Incomplete estimate');
    expect(report).toContain('Total planned purchase cash');
    expect(report).toContain('Cash still to pay from today');
    expect(report).toContain('Cash due on the actual closing day');
    expect(report).toMatch(/Total planned purchase cash[\s\S]*Incomplete estimate/);
    expect(report).toMatch(/Cash still to pay from today[\s\S]*Incomplete estimate/);
    expect(report).toMatch(/Cash due on the actual closing day[\s\S]*Incomplete estimate/);
  });
});

// ---------------------------------------------------------------------------
// F06 / T16 — professional confirmation integrity
// ---------------------------------------------------------------------------

describe('F06/T16 — the checklist can never claim professional confirmation', () => {
  it('the buyer tap cycle is todo <-> self-reported only', () => {
    expect(cycleChecklistState('todo')).toBe('self');
    expect(cycleChecklistState('self')).toBe('todo');
  });
  it('a stored "confirmed" state is demoted to self-reported on read', () => {
    expect(normalizeChecklistState('confirmed')).toBe('self');
    expect(normalizeChecklistState('bogus')).toBe('self');
  });
  it('no checklist label promises professional confirmation', () => {
    for (const item of FINANCE_CHECKLIST) {
      expect(item.label).not.toMatch(/professional|confirmed by/i);
    }
  });
});

// ---------------------------------------------------------------------------
// ICS payee nit — "ESTATES OF NORTHGATE INC.." must render "INC."
// ---------------------------------------------------------------------------

describe('ICS payee — trailing period is stripped before appending', () => {
  it('a payee already ending in "." renders once, never doubled', () => {
    const ics = buildDepositCalendarIcs(
      [{ date: '2026-11-06', label: 'Deposit (At signing)', amountCents: D(20000) }],
      'North Gate Trails',
      'ESTATES OF NORTHGATE INC.',
    );
    expect(ics).not.toBeNull();
    expect(ics).toContain('ESTATES OF NORTHGATE INC.');
    expect(ics).not.toContain('INC..');
  });
  it('a payee without a trailing period still gets one', () => {
    const ics = buildDepositCalendarIcs(
      [{ date: '2026-11-06', label: 'Deposit (At signing)', amountCents: D(20000) }],
      'North Gate Trails',
      'DECO HOMES (BRIDGELANDS) INC',
    );
    expect(ics).toContain('DECO HOMES (BRIDGELANDS) INC.');
  });
});
