// e2e/rect-finance.spec.ts — Rectification round (Nov 10, 2026), LOCAL BUILD only.
// Browser-visible finance behaviours, labelled with exact URL + "local build"
// on every check. Guest-only: drafts live in the test browser's localStorage;
// no auth, no writes to any live table, no mortgage-introduction submission.
//
// Run against the local production build (port 3100 by default, or
// E2E_BASE_URL):  npm run build && npx next start -p 3101 &
//   E2E_BASE_URL=http://localhost:3101 npx playwright test e2e/rect-finance.spec.ts
// Chromium on this VM reaches localhost only — these are local-build renders,
// never live verification.
import { test, expect } from '@playwright/test';

const NGT_ID = '13e7a826-deb5-4886-aa8f-1291f6367b89';
const BRIDGELANDS_ID = '6fcb846e-a369-4432-a307-d47b7afb851e';

type Draft = Record<string, unknown>;

function baseDraft(overrides: Draft = {}): Draft {
  return {
    version: 2,
    planName: 'Rectification fixture plan',
    savedPlanId: null,
    projectId: NGT_ID,
    projectTitle: 'North Gate Trails',
    city: 'Ajax',
    priceCents: 79999000,
    priceBasis: 'net',
    priceSource: 'buyer-estimate',
    priceText: 'From $559,990',
    unitLabel: "30' Detached",
    municipality: 'Ontario',
    propertyType: '',
    intent: 'END_USER',
    occupancyDate: '2027-11-01',
    occupancyStatus: 'estimated',
    occupancySource: '',
    finalClosingDate: '2027-12-01',
    closingStatus: 'estimated',
    closingSource: '',
    startDate: '2026-11-06',
    depositPlans: [
      {
        label: 'Back-to-Back Towns',
        total: 70000,
        totalText: '$70,000',
        instalments: [
          { when: 'At signing', amount: 10000 },
          { when: '30 days', amount: 10000 },
          { when: '60 days', amount: 10000 },
          { when: '90 days', amount: 10000 },
          { when: '120 days', amount: 10000 },
          { when: '150 days', amount: 10000 },
          { when: '180 days', amount: 10000 },
        ],
        summary: null,
        note: null,
        kind: 'schedule',
      },
      {
        label: "30' Detached",
        total: 100000,
        totalText: '$100,000',
        instalments: [
          { when: 'At signing', amount: 10000 },
          { when: '30 days', amount: 15000 },
          { when: '60 days', amount: 15000 },
          { when: '90 days', amount: 20000 },
          { when: '120 days', amount: 20000 },
          { when: '150 days', amount: 20000 },
        ],
        summary: null,
        note: null,
        kind: 'schedule',
      },
    ],
    selectedDepositPlan: "30' Detached",
    fundsCents: 20000000,
    fundsDate: '2026-11-06',
    paidDeposits: [],
    plannedDownCents: 15999800,
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: null,
    comfortableMonthlyCents: null,
    ratePct: 5,
    amortYears: 25,
    paymentFrequency: 'monthly',
    monthlyTaxCents: 45000,
    monthlyCondoFeesCents: 0,
    monthlyUtilitiesCents: 20000,
    monthlyInsuranceCents: 15000,
    monthlyOtherCents: 0,
    legalCents: 200000,
    devChargesCents: 960500,
    municipalLttCents: null,
    otherClosingCents: 0,
    closingCreditsCents: null,
    firstTimeBuyer: true,
    incentives: [],
    extraClosingAllowanceCents: null,
    checklist: [
      { key: 'deposit-confirmation', state: 'todo' },
      { key: 'agreement-lawyer-review', state: 'todo' },
      { key: 'financing-review', state: 'todo' },
      { key: 'appraisal-review', state: 'todo' },
      { key: 'closing-funds', state: 'todo' },
      { key: 'insurance', state: 'todo' },
    ],
    snapshotHash: null,
    calculatedAt: null,
    snapshotVersion: 2,
    planUpdatedAt: null,
    sourceSnapshot: {
      projectId: NGT_ID,
      projectTitle: 'North Gate Trails',
      priceText: 'From $559,990',
      priceCents: 55999000,
      priceBasis: 'unknown',
      depositPlanLabels: ["30' Detached"],
      fetchedAt: '2026-11-06T00:00:00.000Z',
      engineVersion: '1.2.0',
      rulesVersion: '2026-11-06',
    },
    ...overrides,
  };
}

function bridgelandsDraft(): Draft {
  const plan = (label: string, total: number, rows: [string, number][]) => ({
    label,
    total,
    totalText: `$${total.toLocaleString('en-CA')}`,
    instalments: rows.map(([when, amount]) => ({ when, amount })),
    summary: null,
    note: null,
    kind: 'schedule',
  });
  return baseDraft({
    planName: 'Bridgelands towns plan',
    projectId: BRIDGELANDS_ID,
    projectTitle: 'Bridgelands',
    city: 'Vaughan',
    // F07(e): the price is deliberately BLANK — "from the $700,000s" is a
    // band, not a purchasable price. The buyer enters a real price below.
    priceCents: null,
    priceBasis: 'net',
    priceSource: 'starting-price',
    priceText: 'Towns from the $700,000s; detached from the $1.1Ms (net of HST rebate)',
    unitLabel: '',
    depositPlans: [
      plan('Townhomes (OPUS + DECO)', 80000, [
        ['At signing', 20000],
        ['30 days', 15000],
        ['60 days', 15000],
        ['120 days', 15000],
        ['180 days', 15000],
      ]),
      plan("26'/32' Detached — OPUS rear lane / DECO courtyard", 110000, [
        ['At signing', 20000],
        ['30 days', 20000],
        ['60 days', 20000],
        ['120 days', 20000],
        ['180 days', 30000],
      ]),
      plan("38' Detached (OPUS + DECO)", 150000, [
        ['At signing', 20000],
        ['30 days', 30000],
        ['60 days', 30000],
        ['90 days', 30000],
        ['150 days', 20000],
        ['180 days', 20000],
      ]),
      plan("42' Detached (OPUS + DECO)", 170000, [
        ['At signing', 20000],
        ['30 days', 30000],
        ['60 days', 30000],
        ['90 days', 30000],
        ['150 days', 30000],
        ['180 days', 30000],
      ]),
    ],
    selectedDepositPlan: null,
    plannedDownCents: null,
    plannedDownPct: null,
    startDate: '2026-11-10',
    sourceSnapshot: null,
  });
}

async function seedDraft(page: import('@playwright/test').Page, draft: Draft) {
  await page.addInitScript((d) => {
    window.localStorage.setItem('findle_finance_draft', JSON.stringify(d));
  }, draft);
}

test.describe('Rectification — finance, local build', () => {
  test('F05 reopen fixture (local build /finance/test-my-purchase): saved $799,990 / net / 30ft restores through reopen + refresh', async ({
    page,
  }) => {
    await seedDraft(page, baseDraft());
    await page.goto('/finance/test-my-purchase');
    await expect(page.locator('#fin-price')).toHaveValue('799990');
    await expect(page.locator('#fin-price-basis')).toHaveValue('net');
    await expect(page.getByRole('radio', { name: /30' Detached/ })).toBeChecked();
    // Refresh: the same snapshot must come back, never the $559,990 listing price.
    await page.reload();
    await expect(page.locator('#fin-price')).toHaveValue('799990');
    await expect(page.locator('#fin-price-basis')).toHaveValue('net');
    await expect(page.getByRole('radio', { name: /30' Detached/ })).toBeChecked();
  });

  test('F01 worked example (local build /tools/pre-construction-cash-needed): $185,077.80 with reserve', async ({
    page,
  }) => {
    await page.goto('/tools/pre-construction-cash-needed');
    await page.getByRole('button', { name: 'Load the worked example' }).click();
    await expect(page.getByText('$180,077.80').first()).toBeVisible();
    await expect(page.getByText('$185,077.80').first()).toBeVisible();
    await expect(page.getByText('$59,998.00').first()).toBeVisible();
    await expect(page.getByText('$80,077.80').first()).toBeVisible();
    await expect(page.getByText('Cash to plan for, reserve included').first()).toBeVisible();
  });

  test('F07 Bridgelands towns (local build /finance/test-my-purchase): price blank until buyer enters it; schedule parses 20k + 4×15k, no $45,000 adjustment', async ({
    page,
  }) => {
    await seedDraft(page, bridgelandsDraft());
    await page.goto('/finance/test-my-purchase');
    // The band floor must NOT initialise the price: the field is blank.
    await expect(page.locator('#fin-price')).toHaveValue('');
    await expect(page.getByText('Towns from the $700,000s').first()).toBeVisible();
    // Buyer enters the exact verified model price themselves.
    await page.locator('#fin-price').fill('711496');
    await page.getByRole('radio', { name: /Townhomes \(OPUS \+ DECO\)/ }).click();
    await expect(page.getByText('Deposit total for Townhomes (OPUS + DECO):').first()).toBeVisible();
    await expect(page.getByText('$80,000.00').first()).toBeVisible();
    await expect(page.getByText('Townhomes (OPUS + DECO) — At signing').first()).toBeVisible();
    await expect(page.getByText('$20,000.00').first()).toBeVisible();
    await expect(page.getByText('Townhomes (OPUS + DECO) — 30 days').first()).toBeVisible();
    await expect(page.getByText('Townhomes (OPUS + DECO) — 180 days').first()).toBeVisible();
    // No balancing-instalment adjustment may appear anywhere on the page.
    await expect(page.getByText('$45,000.00')).toHaveCount(0);
    await expect(page.getByText(/difference of/i)).toHaveCount(0);
    await expect(page.getByText('$60,000.00')).toHaveCount(0);
  });

  test('F04 blank monthly budget (local build /finance/test-my-purchase): scenarios say "Monthly budget not entered", never "Within budget"', async ({
    page,
  }) => {
    await seedDraft(page, baseDraft({ comfortableMonthlyCents: null }));
    await page.goto('/finance/test-my-purchase');
    await page.getByRole('button', { name: 'Continue to your plan →' }).click();
    await page.getByRole('button', { name: 'See my numbers →' }).click();
    await expect(page.getByTestId('verdict')).toBeVisible();
    await page.getByRole('button', { name: 'Review closing readiness →' }).click();
    await expect(page.getByText('Monthly budget not entered.').first()).toBeVisible();
    // Every scenario's budget verdict reads "Monthly budget not entered".
    await expect(page.getByText('Monthly budget not entered', { exact: true })).toHaveCount(7);
    // No scenario may be labelled within-budget — as a status badge or a
    // budget verdict. (The shield's own explainer note legitimately
    // contains the words "within budget" to say no scenario is called that.)
    await expect(page.getByText('Within your monthly budget', { exact: true })).toHaveCount(0);
    await expect(page.getByText('● Within budget', { exact: true })).toHaveCount(0);
  });

  test('F03 wizard verdict (local build /finance/test-my-purchase): incomplete estimate is labelled beside the headline cash figure', async ({
    page,
  }) => {
    // Blank dev charges + blank other adjustments = incomplete estimate.
    await seedDraft(
      page,
      baseDraft({ devChargesCents: null, otherClosingCents: null }),
    );
    await page.goto('/finance/test-my-purchase');
    await page.getByRole('button', { name: 'Continue to your plan →' }).click();
    await page.getByRole('button', { name: 'See my numbers →' }).click();
    const verdict = page.getByTestId('verdict');
    await expect(verdict).toBeVisible();
    await expect(verdict.getByText(/Incomplete estimate — excludes: development charges/)).toBeVisible();
  });
});
