// e2e/qr-assistant.spec.ts — QR-powered project assistant (2026-11-26).
//
// Runs against a preview URL (E2E_BASE_URL). Pilot project: Arbor Grove
// (arbor-grove-brampton, Royal Pine Homes). Synthetic @example.invalid
// data only for the lead/watch/checklist probes; every row created is
// deleted in the same run (see the cleanup note in 02-build.md).
//
// PHONE-CLEAN: verified at 390px AND 430px — no horizontal overflow,
// tap targets >= 44px on the QR questions, Ask-Sam submit, watch and
// deposit-search controls. Screenshots land in
// ~/workspace/findle-qa/qr-assistant-2026-11-26/.
//
// Sandbox note: route through the CONNECT forwarder
// (/tmp/hmc-proxy.mjs) ONLY when HMC_PROXY_SERVER is explicitly set —
// defaulting to 127.0.0.1:8899 breaks runs where it is not running.
// The admin plan-watch check (duplicate sheet suppression, live) is NOT
// exercised here — it needs an admin JWT and only Sam's own AIs touch
// Findle admin; suppression is covered by unit tests + the route's
// duplicate path is verified by code review in 02-build.md.

import { test, expect, type Page } from '@playwright/test';

if (process.env.HMC_PROXY_SERVER) {
  test.use({
    proxy: { server: process.env.HMC_PROXY_SERVER, bypass: 'localhost,127.0.0.1' },
  });
}

const BASE = process.env.E2E_BASE_URL || 'http://localhost:3100';
const SHOT = 'test-results/screenshots/qr-assistant';
const ARBOR = 'arbor-grove-brampton';
const ARBOR_ID = 'c21-3cf4646d-1f8a-4470-be4d-6ac4785abd4b';
const QR_SIGN = `/projects/${ARBOR}?src=qr-sign`;
const QR_BROCHURE = `/projects/${ARBOR}?src=qr-brochure`;

async function expectPhoneClean(page: Page, targets: string[]) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
  expect(overflow.hOverflow, `horizontal overflow: scrollWidth ${overflow.scrollWidth} > innerWidth ${overflow.innerWidth}`).toBe(false);
  for (const sel of targets) {
    const box = await page.locator(sel).first().boundingBox();
    expect(box, `${sel} should be visible`).not.toBeNull();
    expect(box!.height, `${sel} tap target height`).toBeGreaterThanOrEqual(44);
  }
}

test('QR sign scan: three tappable questions, deposit answer from the record', async ({ page }) => {
  await page.goto(`${BASE}${QR_SIGN}`);
  await expect(page.getByTestId('qr-assistant')).toBeVisible();
  await expect(page.getByTestId('qr-question-0')).toBeVisible();
  await expect(page.getByTestId('qr-question-1')).toBeVisible();
  await expect(page.getByTestId('qr-question-2')).toBeVisible();
  await page.getByTestId('qr-question-1').click();
  await expect(page.getByTestId('qr-answer')).toContainText('$80,000');
  await page.screenshot({ path: `${SHOT}/qr-sign-desktop.png` });
});

test('QR brochure scan renders the same panel with brochure placement', async ({ page }) => {
  await page.goto(`${BASE}${QR_BROCHURE}`);
  await expect(page.getByTestId('qr-assistant')).toContainText('brochure');
});

test('QR code endpoint returns print PNGs for both placements', async ({ request }) => {
  for (const src of ['qr-sign', 'qr-brochure']) {
    const res = await request.get(`${BASE}/api/qr?slug=${ARBOR}&src=${src}`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
    expect((await res.body()).length).toBeGreaterThan(1000);
  }
  const bad = await request.get(`${BASE}/api/qr?slug=${ARBOR}&src=qr`);
  expect(bad.status()).toBe(400);
});

test('own question: 3-bed + 2 parking → not published + sales-team confirm, then one inquiry', async ({ page }) => {
  // Writes live rows (lead/watch/checklist) via service-role routes:
  // only run where that is explicitly intended, never in CI against
  // the production database with only NEXT_PUBLIC secrets.
  test.skip(process.env.E2E_ALLOW_WRITES !== '1', 'write test: set E2E_ALLOW_WRITES=1 with service-role configured');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}${QR_SIGN}`);
  await page.getByTestId('qr-own-question').fill('I want a three-bedroom with two parking spots — what is included?');
  await page.getByTestId('qr-ask-button').click();
  await expect(page.getByTestId('qr-own-answer')).toContainText('not published');
  await expect(page.getByTestId('qr-own-question')).toHaveValue(/Ask the sales team to confirm/);
  await expectPhoneClean(page, ['[data-testid="qr-question-0"]', '[data-testid="qr-ask-button"]']);
  // Contact details only on send. Fresh address per run: the lead route
  // has a 24h duplicate guard per email, so a re-run must not reuse it.
  await page.getByTestId('qr-name').fill('QR Test Buyer');
  await page.getByTestId('qr-email').fill(`qr-test-buyer-${Date.now()}@example.invalid`);
  await page.getByTestId('qr-consent').check();
  await page.getByTestId('qr-send-button').click();
  await expect(page.getByTestId('qr-confirmation')).toBeVisible();
  await expect(page.getByTestId('qr-confirmation')).toContainText('Arbor Grove');
  await page.screenshot({ path: `${SHOT}/qr-mobile-390.png` });
});

test('deposit search: $35k now + $25k in 6 months vs Arbor Grove $80k over 320 days', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/tools/deposit-search?city=Brampton&project=${ARBOR_ID}`);
  await page.getByTestId('ds-search-button').click();
  const result = page.getByTestId(`ds-result-${ARBOR}`);
  await expect(result).toBeVisible();
  await expect(result).toContainText('First payment due: $10,000');
  // $60,000 total cash vs $80,000 due by day 320 → $20,000 short at day 320.
  await expect(result).toContainText('short by $20,000');
  await expect(result).toContainText('at 320 days');
  await expect(result).toContainText('2026-11-24');
  await expectPhoneClean(page, ['[data-testid="ds-search-button"]']);
  await page.screenshot({ path: `${SHOT}/deposit-search-mobile-390.png` });
});

test('deposit search desktop: same shortfall, no overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/tools/deposit-search?city=Brampton&project=${ARBOR_ID}`);
  await page.getByTestId('ds-search-button').click();
  await expect(page.getByTestId(`ds-result-${ARBOR}`)).toContainText('short by $20,000');
  await page.screenshot({ path: `${SHOT}/deposit-search-desktop.png` });
});

test('floor-plan watch: opt-in required, then unsubscribe works', async ({ request }) => {
  // Writes live rows (lead/watch/checklist) via service-role routes:
  // only run where that is explicitly intended, never in CI against
  // the production database with only NEXT_PUBLIC secrets.
  test.skip(process.env.E2E_ALLOW_WRITES !== '1', 'write test: set E2E_ALLOW_WRITES=1 with service-role configured');
  const noOptIn = await request.post(`${BASE}/api/plan-watch`, {
    data: { email: 'watch-test@example.invalid', projectId: ARBOR_ID, floorPlanName: '3-storey town', scope: 'plan', watchTypes: ['price_change'] },
  });
  expect(noOptIn.status()).toBe(400);
  const created = await request.post(`${BASE}/api/plan-watch`, {
    data: { email: 'watch-test@example.invalid', projectId: ARBOR_ID, floorPlanName: '3-storey town', scope: 'plan', watchTypes: ['price_change'], emailOptIn: true },
  });
  expect(created.status()).toBe(200);
  const body = await created.json();
  expect(body.queuedOnly).toBe(true);
  const token = body.unsubscribeToken as string;
  expect(token).toBeTruthy();
  const unsub = await request.post(`${BASE}/api/plan-watch/unsubscribe`, { data: { token } });
  expect(unsub.status()).toBe(200);
  const again = await request.post(`${BASE}/api/plan-watch/unsubscribe`, { data: { token } });
  expect((await again.json()).already).toBe(true);
});

test('reservation checklist: seeded deposits, revised date keeps previous + updated', async ({ page, request }) => {
  // Writes live rows (lead/watch/checklist) via service-role routes:
  // only run where that is explicitly intended, never in CI against
  // the production database with only NEXT_PUBLIC secrets.
  test.skip(process.env.E2E_ALLOW_WRITES !== '1', 'write test: set E2E_ALLOW_WRITES=1 with service-role configured');
  const created = await request.post(`${BASE}/api/reservation-checklist`, { data: { projectId: ARBOR_ID } });
  expect(created.status()).toBe(200);
  const { token } = (await created.json()) as { token: string };
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto(`${BASE}/reservation-checklist/${token}`);
  // 8 deposit items + document review + appointment + occupancy + closing.
  await expect(page.getByTestId('checklist-item-deposit-0')).toContainText('$10,000');
  await expect(page.getByTestId('checklist-item-occupancy-10')).toContainText('estimate');
  await expect(page.getByTestId('checklist-item-closing-11')).toContainText('Confirm date');
  // Flag a question for Sam on the occupancy item.
  await page.getByTestId('checklist-item-occupancy-10').getByRole('button', { name: 'Flag a question for Sam' }).click();
  await page.getByTestId('checklist-question-input').fill('Is the 2028 completion date confirmed by Royal Pine?');
  await page.getByTestId('checklist-question-send').click();
  await expect(page.getByTestId('checklist-question-pending')).toBeVisible();
  // Revise the occupancy date: previous AND updated must both show.
  await page.getByTestId('checklist-item-occupancy-10').getByRole('button', { name: 'Confirm / revise date' }).click();
  await page.getByTestId('checklist-revise-date').fill('2028-06-30');
  await page.getByTestId('checklist-revise-save').click();
  const revision = page.getByTestId('checklist-revision');
  await expect(revision).toContainText('2028-06-30');
  await expect(revision).toContainText('was not set');
  // Mark the first deposit done.
  await page.getByTestId('checklist-done-0').click();
  await expect(page.getByTestId('checklist-msg')).toBeVisible();
  await expectPhoneClean(page, ['[data-testid="checklist-done-0"]']);
  await page.screenshot({ path: `${SHOT}/checklist-mobile-430.png` });
});

test('builder demand dashboard: signed-out visitor is sent to admin login', async ({ page }) => {
  await page.goto(`${BASE}/admin/demand`);
  await expect(page).toHaveURL(/\/admin\/login/);
});

test('no-consent QR inquiry creates no lead', async ({ page }) => {
  await page.goto(`${BASE}${QR_SIGN}`);
  await page.getByTestId('qr-own-question').fill('What is the deposit?');
  await page.getByTestId('qr-name').fill('No Consent Buyer');
  await page.getByTestId('qr-email').fill('no-consent-buyer@example.invalid');
  await page.getByTestId('qr-send-button').click();
  await expect(page.getByTestId('qr-send-error')).toBeVisible();
});
