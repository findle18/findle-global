// e2e/finance-journeys.spec.ts — Findle Finance guest journeys (Playwright).
//
// Guest-only: no auth, no sign-in, no writes to the live DB. The flow
// keeps its draft in localStorage on the test browser only.
//
// Fixture: North Gate Trails (Ajax) — REAL live row, read 2026-11-06:
//   id 13e7a826-deb5-4886-aa8f-1291f6367b89
//   price_text "From $559,990" (no HST wording → basis 'unknown')
//   deposit_list: Back-to-Back Towns $70,000 total (7 × $10,000,
//   signing to 180 days); Dual Frontage & Street Towns $80,000;
//   30' Detached $100,000 total; 37' Detached $120,000.
// NOTE: an earlier brief quoted "$799,990 net" for this project — that
// does NOT match the live row and is NOT used here.
//
// Run against a dev server (the checked-in production build predates the
// /finance routes — see playwright.config.ts): e.g.
//   (PORT=3101 npx next dev -p 3101 > /tmp/findle-dev3101.log 2>&1 &)
//   E2E_BASE_URL=http://localhost:3101 npx playwright test e2e/finance-journeys.spec.ts
// Results from a dev server are provisional until re-run against a
// production build.
//
// /ask note: /ask carries a GENERIC AI-accuracy note ("FindleGPT uses AI
// and may be inaccurate…"), not a finance-specific disclaimer — the spec
// below asserts the note that actually exists; a finance disclaimer on
// /ask is still an open gap (AI finance answers are a later workstream).
import { test, expect } from '@playwright/test';

const NGT_ID = '13e7a826-deb5-4886-aa8f-1291f6367b89';

// Sandbox-only: the browser reaches Supabase through a local CONNECT
// forward proxy (E2E_PROXY); localhost bypasses it. No-op when unset.
test.use({
  ...(process.env.E2E_PROXY ? { proxy: { server: process.env.E2E_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  ...(process.env.E2E_IGNORE_HTTPS_ERRORS ? { ignoreHTTPSErrors: true } : {}),
});
const NGT_TITLE = 'North Gate Trails';

test.describe('Findle Finance — guest journeys', () => {
  test('homepage → /finance hub loads with hero + CTAs', async ({ page }) => {
    await page.goto('/finance');
    await expect(page.getByRole('heading', { name: 'Know your numbers before you choose your home.' })).toBeVisible();
    await expect(page.getByText('Planning estimates from your own assumptions — never an offer, approval or promise.')).toBeVisible();
    await expect(page.getByRole('link', { name: /Test My Purchase/ }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Test My Purchase' })).toBeVisible();
    await expect(page.getByText('Findle Finance planning tools are educational, not financial, tax or legal advice.')).toBeVisible();
  });

  test('hub → Test My Purchase → basic estimate with the North Gate Trails pilot fixture', async ({ page }) => {
    await page.goto('/finance/test-my-purchase');
    await expect(page.getByRole('heading', { name: 'Test My Purchase' })).toBeVisible();

    // Step 1 — pick the pilot project; prefill comes from the live row.
    await page.getByRole('button', { name: 'North Gate Trails · Ajax' }).click();
    await expect(page.locator('#fin-price')).toHaveValue('559990');
    await expect(page.getByText('From $559,990').first()).toBeVisible();
    // The listed price is a "From" starting price — the flow says so, never
    // silently defaults to the range minimum.
    await expect(page.getByText(/lowest starting price across collections/).first()).toBeVisible();
    // NGT publishes one deposit schedule per collection: pick one (the
    // totals are alternatives, never summed — no $370,000 anywhere).
    await expect(page.getByText('$370,000.00')).toHaveCount(0);
    await page.getByRole('radio', { name: /Back-to-Back Towns/ }).click();
    await expect(page.getByText('Deposit total for Back-to-Back Towns:').first()).toBeVisible();
    // Dates live in Step 1 (price/dates section, shown once a project is picked).
    await page.locator('#fin-occ-date').fill('2027-11-01');
    await page.locator('#fin-close-date').fill('2027-12-01');
    await page.locator('#fin-start-date').fill('2026-11-06');
    await page.getByRole('button', { name: 'Continue to your plan →' }).click();

    // Step 2 — buyer assumptions (all guest-entered; nothing invented).
    // Funds + monthly costs live behind the optional-details toggle.
    await page.getByRole('button', { name: 'Add more detail — optional ↓' }).click();
    await page.locator('#fin-funds').fill('200000');
    await page.locator('#fin-funds-date').fill('2026-11-06');
    await page.locator('#fin-down-pct').fill('20');
    // Decimal-rate regression: typing 4.79 must stay 4.79, never become 479.
    await page.locator('#fin-rate').fill('');
    await page.locator('#fin-rate').pressSequentially('4.79');
    await expect(page.locator('#fin-rate')).toHaveValue('4.79');
    await page.locator('#fin-tax').fill('450');
    await page.locator('#fin-condo').fill('0');
    await page.locator('#fin-util').fill('200');
    await page.locator('#fin-ins').fill('150');
    await page.locator('#fin-other-mo').fill('0');
    await page.getByRole('button', { name: 'See my numbers →' }).click();

    // Step 3 — the verdict headline first (plain words, engine figures),
    // then the five primary results with dollar values.
    await expect(page.getByTestId('verdict')).toContainText('You need $121,673 in cash and about $3,352 a month.');
    // Five primary cards (Phase B split the old "additional cash at
    // closing" into cash-still-to-pay vs cash-due-on-closing-day).
    for (const label of [
      'Next cash milestone',
      'Cash still to pay from today',
      'Cash due on the actual closing day',
      'Total planned purchase cash',
      'Estimated monthly ownership cost',
    ]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    // Next milestone is the first published deposit: Back-to-Back Towns $70,000.
    await expect(page.getByText('$70,000.00').first()).toBeVisible();
    // Monthly total: mortgage on $447,992 at 4.79%/25yr ($2,552.25) + $800/mo costs.
    // .first(): the label also appears in the monthly-split chart copy.
    const monthly = page.getByText('Estimated monthly ownership cost', { exact: true }).first().locator('..');
    await expect(monthly).toContainText('$3,352.25');
    // Deposit milestones section shows the published schedule, dated from signing.
    await expect(page.getByText('Back-to-Back Towns').first()).toBeVisible();
    await expect(page.getByText('2027-05-05').first()).toBeVisible(); // signing 2026-11-06 + 180 days
  });

  test('Step 3 without entering a down payment uses the disclosed example defaults', async ({ page }) => {
    await page.goto('/finance/test-my-purchase');
    await page.getByRole('button', { name: 'North Gate Trails · Ajax' }).click();
    await page.getByRole('radio', { name: /Back-to-Back Towns/ }).click();
    await page.getByRole('button', { name: 'Continue to your plan →' }).click();
    // Current behaviour (guided-journey example assumptions): picking a
    // project seeds 20% down + the 4.79% example rate, both editable and
    // labelled as examples — Step 2 no longer blocks on a missing down
    // payment, and Step 3 must disclose the seeded assumptions.
    await expect(page.locator('#fin-down-pct')).toHaveValue('20');
    await expect(page.locator('#fin-rate')).toHaveValue('4.79');
    await page.getByRole('button', { name: 'See my numbers →' }).click();
    await expect(page.getByText('Step 3 of 3 — Your estimate')).toBeVisible();
    await expect(
      page.getByText(/20% down · 4\.79% example rate \(editable — not a live rate or lender quote\)/).first(),
    ).toBeVisible();
    await expect(page.getByText('Total planned purchase cash', { exact: true }).first()).toBeVisible();
    // Monthly costs were never entered, so the monthly total stays
    // Unknown with its explanation — never silently $0.
    await expect(page.getByText(/full monthly figure is unknown — not \$0/)).toBeVisible();
  });

  test('project page → Test My Purchase prefill carries the project', async ({ page }) => {
    await page.goto(`/finance/test-my-purchase?project=${NGT_ID}`);
    await expect(page.locator('#fin-price')).toHaveValue('559990');
    await expect(page.getByText(NGT_TITLE).first()).toBeVisible();
    // The old "Pilot project." tag is gone; the prefill now labels the
    // listed price basis instead.
    await expect(page.getByText('Starting price as listed').first()).toBeVisible();
  });

  test('project directory page shows the finance preview with a Test My Purchase entry point', async ({ page }) => {
    await page.goto(`/directory/c21-${NGT_ID}`);
    // Phase 3 (Dec 22, 2026): finance preview section renders only with
    // an exact price; North Gate's price is not exact-classified, so the
    // hero afford entry + planning-estimates disclaimer is the surface.
    await expect(page.getByRole('heading', { name: 'Can I afford this?' })).toBeVisible();
    await expect(page.getByText(/Planning estimates only/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Test My Purchase/ }).first()).toBeVisible();
  });

  test('comparison finance rows render for a starter pair', async ({ page }) => {
    await page.goto('/tools/pre-construction-comparison');
    await page.getByRole('button', { name: /Load this pair/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Finance rows — shared buyer assumptions' })).toBeVisible();
    for (const row of [
      'Price basis',
      'Upcoming deposit',
      'Cumulative deposits',
      'Cash still to pay from today',
      'Cash due on closing day',
      'Monthly ownership (shared assumptions)',
    ]) {
      await expect(page.getByText(row, { exact: true }).first()).toBeVisible();
    }
  });

  test('/ask shows its AI-accuracy note (generic — no finance-specific disclaimer yet)', async ({ page }) => {
    await page.goto('/ask');
    await expect(page.getByText('FindleGPT uses AI and may be inaccurate.')).toBeVisible();
    await expect(page.getByText('Don’t enter sensitive personal or financial information.')).toBeVisible();
  });
});
