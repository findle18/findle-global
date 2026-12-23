// e2e/help-me-choose.spec.ts — "Help me choose" renders (2026-11-26).
//
// Runs against the local production build (E2E_BASE_URL, default
// http://localhost:3100) or a preview URL. Live project ids below are
// real listings (North Gate Trails, Ajax; Five Oaks, Oakville) — the
// assertions are shape-based, never on live prices, so deposit edits do
// not break the spec. The Ask-Sales submit is NOT exercised here (it would
// create a live lead row); it is verified once manually on preview with
// @example.invalid synthetic data and the row deleted in the same run.
//
// PHONE-CLEAN (Sam, Nov 26, 2026): every new Help-me-choose surface is
// verified at 390px AND 430px — no horizontal overflow, no clipped text,
// tap targets >= 44px and not crowded, deposit/payment rows stacked (the
// desktop table is hidden on phones; both answers group under each row),
// no sticky element covering content or CTAs.
// Screenshots land in test-results/screenshots/help-me-choose/
// (repo-relative so CI can run this spec unchanged).
//
// Sandbox note: this VM reaches the internet through an egress proxy
// that requires preemptive Proxy-Authorization on CONNECT, which
// Chromium never sends (it waits for a 407). A test-only local CONNECT
// forwarder on 127.0.0.1:8899 (/tmp/hmc-proxy.mjs, not a deliverable)
// adds the auth header from the env proxy URL. The spec routes the
// browser through it ONLY when HMC_PROXY_SERVER is explicitly set:
// defaulting to the forwarder broke every compare test wherever it was
// not running (CI, and local runs without the forwarder — the page
// rendered the global "This page couldn't load" error).

import { test, expect, type Page } from '@playwright/test';

const PROXY_SERVER = process.env.HMC_PROXY_SERVER;
if (PROXY_SERVER) {
  test.use({
    proxy: { server: PROXY_SERVER, bypass: 'localhost,127.0.0.1' },
  });
}

// The Dec 19 cookie banner is fixed to the bottom of the viewport and
// can cover CTAs on phones. Pre-decline it (zero GA) via its consent
// cookie so no test has to dismiss it mid-flow.
test.beforeEach(async ({ page }) => {
  const host = new URL(process.env.E2E_BASE_URL || 'http://localhost:3100').hostname;
  await page.context().addCookies([
    { name: 'findle-cookie-consent', value: 'declined', domain: host, path: '/' },
  ]);
  // Upload + extraction round-trips exceed the config's 60s timeout.
  test.setTimeout(240_000);
});

const IDS =
  'c21-13e7a826-deb5-4886-aa8f-1291f6367b89,c21-cb979544-f156-4be2-ab72-07b14750ae4e';
// Trio A (pilot data, 03-pilot-data.md): Heritage Heights + Parkside
// Heights + Rolling Woods. Headlines re-verified Dec 21, 2026 against
// the local production build: Heritage "From $619,990" now equals its
// cheapest verified unit (The Archdale), so no headline conflict is
// flagged for Home A; Parkside headline $754,990 still matches no
// verified unit (from $799,990, sheet effective 2026-01-28, stale).
const TRIO_A_IDS =
  'c21-60586363-57f7-4527-87b7-82217f744ea8,c21-2316ed7b-c058-431b-8866-902c5c0c0471,c21-f1157cb0-cdc2-447c-9741-371cf43e5cea';
const TRIO_A_SUMMARY =
  'Home A costs $180,000 less and its first 90 days of deposits leave you $30,000 of your available cash. ' +
  'Home B leaves you $20,000 after those deposits. ' +
  'Its next payment date still needs confirmation.';
const SHOT = 'test-results/screenshots/help-me-choose';

/** Phone-clean assertions: no horizontal overflow; key tap targets >= 44px. */
async function expectPhoneClean(page: Page, targets: string[]) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
  expect(overflow.hOverflow, `horizontal overflow: scrollWidth ${overflow.scrollWidth} > innerWidth ${overflow.innerWidth}`).toBe(false);
  for (const sel of targets) {
    // Poll: on a loaded box the stylesheet can land after first paint,
    // briefly measuring an unstyled ~21px button.
    await expect
      .poll(async () => (await page.locator(sel).first().boundingBox())?.height ?? 0, {
        message: `${sel} tap target height`,
        timeout: 15_000,
      })
      .toBeGreaterThanOrEqual(44);
  }
}

async function answerThreeQuestions(page: Page) {
  await page.locator('#hmc-cash').fill('60000');
  await page.locator('#hmc-movein').selectOption('6-12-months');
  await page.locator('#hmc-musthave').fill('close to my parents in Brampton');
  await expect(page.locator('#hmc-place')).toBeVisible();
  await page.locator('#hmc-place').fill('Main St & Queen St, Brampton');
  await expect(page.getByTestId('hmc-summary')).toBeVisible({ timeout: 15_000 });
}

test.describe('Help me choose', () => {
  test('desktop: compare renders Help me choose + three questions + summary', async ({ page }) => {
    await page.goto(`/compare?ids=${IDS}`);
    await expect(page.getByTestId('help-me-choose')).toBeVisible({ timeout: 90_000 });
    await expect(page.locator('#hmc-cash')).toBeVisible();
    await expect(page.locator('#hmc-movein')).toBeVisible();
    await expect(page.locator('#hmc-musthave')).toBeVisible();
    // Ported rows from the detailed comparison tool. Only priority rows
    // render by default now; the rest sit behind "Expand full details".
    await expect(page.getByText('Estimated occupancy', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Expand full details' }).click();
    await expect(page.getByText('Assignment', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Development charges & closing-cost caps', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Source & last checked', { exact: true }).first()).toBeVisible();
    // Starting price is labelled project-level, never a unit price.
    await expect(page.getByText('Project starting price · Model price needs confirmation').first()).toBeVisible();
    await answerThreeQuestions(page);
    await expect(page.getByText('Check the map / directions →').first()).toBeVisible();
    await page.screenshot({ path: `${SHOT}/preview-compare-desktop.png`, fullPage: true });
  });

  test('mobile 390px: grouped rows, phone-clean, Ask Sales form present', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/compare?ids=${IDS}`);
    await expect(page.getByTestId('compare-mobile')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId('help-me-choose')).toBeVisible();
    await answerThreeQuestions(page);
    await expect(page.locator('#hmc-question')).toBeVisible();
    // Phone-clean: no horizontal overflow; main CTAs >= 44px and uncrowded.
    await expectPhoneClean(page, [
      '[data-testid="help-me-choose"] button[type="submit"]',
      '#hmc-cash',
      '#hmc-movein',
      '#hmc-musthave',
    ]);
    // Deposit rows are stacked (no sideways-scrolling table on phones).
    const tableVisible = await page.locator('table').first().isVisible().catch(() => false);
    expect(tableVisible).toBe(false);
    await page.screenshot({ path: `${SHOT}/preview-compare-mobile-390.png`, fullPage: true });
  });

  test('mobile 430px: grouped rows, phone-clean', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto(`/compare?ids=${IDS}`);
    await expect(page.getByTestId('compare-mobile')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId('help-me-choose')).toBeVisible();
    await answerThreeQuestions(page);
    await expectPhoneClean(page, [
      '[data-testid="help-me-choose"] button[type="submit"]',
      '#hmc-cash',
      '#hmc-movein',
      '#hmc-musthave',
    ]);
    await page.screenshot({ path: `${SHOT}/preview-compare-mobile-430.png`, fullPage: true });
  });

  test('trio A: picked verified units give a real cash answer + conflict/staleness flags', async ({ page }) => {
    // Unit options load from Supabase after first render; wait for the
    // picker itself before selecting by label.
    await page.goto(`/compare?ids=${TRIO_A_IDS}`);
    await expect(page.getByTestId('help-me-choose')).toBeVisible({ timeout: 90_000 });
    // Pick the verified units (prices shown in the picker options).
    await expect(page.getByTestId('hmc-unit-0')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('hmc-unit-0').selectOption({ label: 'The Archdale — 21 ft Urban Town — $619,990 (HST included)' });
    await page.getByTestId('hmc-unit-1').selectOption({ label: 'The Ancona — 20 ft Traditional Town — $799,990 (HST included)' });
    // Home A: headline now equals the cheapest verified unit, so the
    // conflict flag is correctly absent. Home B: headline $754,990
    // matches no verified unit — flagged with both figures.
    await expect(page.getByTestId('hmc-conflict-0')).toHaveCount(0);
    await expect(page.getByTestId('hmc-conflict-1')).toContainText('$754,990');
    await expect(page.getByTestId('hmc-conflict-1')).toContainText('$799,990');
    // Sheet dates carried in: Parkside's 2026-01-28 sheet is flagged stale.
    await expect(page.getByTestId('hmc-sheet-0')).toContainText('2026-10-20');
    await expect(page.getByTestId('hmc-sheet-1')).toContainText('2026-01-28');
    await expect(page.getByTestId('hmc-sheet-1')).toContainText('months old');
    await answerThreeQuestions(page);
    // A real cash answer — not the missing-facts guard.
    await expect(page.getByTestId('hmc-summary')).toHaveText(TRIO_A_SUMMARY);
    await page.screenshot({ path: `${SHOT}/trio-a-fixed-desktop.png`, fullPage: true });
  });

  test('project page: Help me choose button under the enquiry panel', async ({ page }) => {
    await page.goto('/projects/five-oaks-oakville');
    await expect(page.getByTestId('help-me-choose-button')).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `${SHOT}/preview-project-page.png`, fullPage: false });
  });

  test('project page mobile 390px: one main button, no overflow, >= 44px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/projects/five-oaks-oakville');
    // Phase 3 (Sam, Dec 22, 2026): phone gets one main button; the
    // enquiry aside (with Help me choose) is hidden <=980px, compare
    // stays reachable via the Compare tray button.
    await expect(page.getByTestId('help-me-choose-button')).toBeHidden();
    const main = page.locator('.pd-main-btn');
    await expect(main).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /Compare \(\d+ of 3\)/ })).toBeVisible();
    await expectPhoneClean(page, ['.pd-main-btn']);
    await page.screenshot({ path: `${SHOT}/preview-project-page-mobile-390.png`, fullPage: false });
  });

  test('unreadable upload: blank second page is named for retake', async ({ page }) => {
    await page.goto(`/compare?ids=${TRIO_A_IDS}`);
    await expect(page.getByTestId('help-me-choose')).toBeVisible({ timeout: 90_000 });
    // Two-page fixture: page 1 is a readable price list, page 2 is blank
    // (no text layer). The server-side check must name page 2 — never a
    // generic "unreadable" and never a half-parsed sheet shown as fact.
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles('tests/fixtures/hmc-unreadable-2page.pdf');
    const retake = page.getByTestId('hmc-unreadable-0');
    await expect(retake).toBeVisible({ timeout: 60_000 });
    await expect(retake).toContainText('page 2');
    await expect(retake).toContainText('hmc-unreadable-2page.pdf');
    await expect(retake).toContainText('retake');
    await page.screenshot({ path: `${SHOT}/hmc-unreadable-retake.png`, fullPage: false });
  });

  test('conflicting terms: two sheets with different prices/dates are shown side by side', async ({ page }) => {
    await page.goto(`/compare?ids=${TRIO_A_IDS}`);
    await expect(page.getByTestId('help-me-choose')).toBeVisible({ timeout: 90_000 });
    // Two sheets for the SAME home (Home A): the second upload replaces
    // the first, and the two must be compared side by side — never
    // silently swapped. Fixture A states $799,000 (Nov 20, 2026);
    // fixture B states $819,000 (Nov 4, 2026).
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles('tests/fixtures/hmc-conflict-a.pdf');
    await expect(page.getByText('hmc-conflict-a.pdf').first()).toBeVisible({ timeout: 60_000 });
    await input.setInputFiles('tests/fixtures/hmc-conflict-b.pdf');
    const panel = page.getByTestId('hmc-sheet-conflict-0');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel).toContainText('$799,000');
    await expect(panel).toContainText('$819,000');
    await expect(panel).toContainText('2026-11-20');
    await expect(panel).toContainText('2026-11-04');
    await expect(panel).toContainText('Needs confirmation');
    await expect(panel).toContainText('Neither price can be treated as current');
    // The Ask-Sales draft names both prices; entering cash reveals the
    // form with the draft intact (the prefill effect must not overwrite it).
    await panel.getByTestId('hmc-sheet-conflict-ask-0').click();
    await answerThreeQuestions(page);
    await expect(page.locator('#hmc-question')).toHaveValue(/\$799,000/);
    await expect(page.locator('#hmc-question')).toHaveValue(/\$819,000/);
    await page.screenshot({ path: `${SHOT}/hmc-sheet-conflict-desktop.png`, fullPage: false });
    // Mobile: side-by-side becomes stacked, no horizontal overflow.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(panel).toBeVisible();
    await expectPhoneClean(page, ['[data-testid="hmc-sheet-conflict-0"]']);
    await page.screenshot({ path: `${SHOT}/hmc-sheet-conflict-mobile-390.png`, fullPage: false });
  });

  test('conflicting terms: same-price sheets do not flag a conflict', async ({ page }) => {
    await page.goto(`/compare?ids=${TRIO_A_IDS}`);
    await expect(page.getByTestId('help-me-choose')).toBeVisible({ timeout: 90_000 });
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles('tests/fixtures/hmc-conflict-a.pdf');
    await expect(page.getByText('hmc-conflict-a.pdf').first()).toBeVisible({ timeout: 60_000 });
    await input.setInputFiles('tests/fixtures/hmc-conflict-same.pdf');
    await expect(page.getByText('hmc-conflict-same.pdf').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('hmc-sheet-conflict-0')).toHaveCount(0);
  });

  test('conflicting terms: picked unit price row differs between sheets', async ({ page }) => {
    await page.goto(`/compare?ids=${TRIO_A_IDS}`);
    await expect(page.getByTestId('help-me-choose')).toBeVisible({ timeout: 90_000 });
    // Pick the verified Archdale unit, then upload two sheets whose
    // Archdale rows disagree ($619,990 vs $629,990). Neither sheet
    // states a purchase-price line, so only the unit key can fire.
    await expect(page.getByTestId('hmc-unit-0')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('hmc-unit-0').selectOption({ label: 'The Archdale — 21 ft Urban Town — $619,990 (HST included)' });
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles('tests/fixtures/hmc-conflict-a.pdf');
    await expect(page.getByText('hmc-conflict-a.pdf').first()).toBeVisible({ timeout: 60_000 });
    await input.setInputFiles('tests/fixtures/hmc-conflict-unit.pdf');
    const panel = page.getByTestId('hmc-sheet-conflict-0');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel).toContainText('$619,990');
    await expect(panel).toContainText('$629,990');
    await expect(panel).toContainText('The Archdale');
  });

  test('share reopen: answers surface renders (empty state, no answers yet)', async ({ page }) => {
    // Writes a synthetic session row via the service-role route and
    // the answers endpoint needs service-role too: only run where
    // explicitly intended, never in CI against the production
    // database with only NEXT_PUBLIC secrets (Dec 21, 2026).
    test.skip(process.env.E2E_ALLOW_WRITES !== '1', 'write test: set E2E_ALLOW_WRITES=1 with service-role configured');
    // Create the share link through the API (synthetic snapshot, no lead
    // row), then reopen it: the buyer-facing answers surface must render
    // even when no builder has answered yet.
    const res = await page.request.post('/api/help-me-choose/session', {
      data: {
        listingIds: ['60586363-57f7-4527-87b7-82217f744ea8', '2316ed7b-c058-431b-8866-902c5c0c0471'],
        listingTitles: ['Heritage Heights', 'Parkside Heights'],
        snapshot: { summary: 'Shared comparison for the answers-surface check.', homes: [] },
        question: 'When is the next deposit due?',
      },
    });
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    const token = String(body.token || '');
    expect(token.length).toBeGreaterThan(10);
    // The token is printed so the run's cleanup script can delete this
    // synthetic session row afterwards (no live data is left behind).
    console.log(`HMC_TEST_SHARE_TOKEN=${token}`);
    await page.goto(`/compare?share=${token}`);
    await expect(page.getByTestId('share-notice')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId('share-answers')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId('share-answers')).toContainText('No answers yet');
    await page.screenshot({ path: `${SHOT}/hmc-share-answers-empty.png`, fullPage: false });
  });
});
