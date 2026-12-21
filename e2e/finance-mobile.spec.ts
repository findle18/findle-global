// e2e/finance-mobile.spec.ts — Findle Finance at phone widths (320/375/390px).
//
// Layout-only + the decimal-rate regression at mobile widths. Guest-only,
// no auth, no writes. The ?project= prefill is server-side, so these tests
// do not need the test browser to reach Supabase.
//
// Run against a dev server or a preview deploy, e.g.:
//   E2E_BASE_URL=http://localhost:3101 npx playwright test e2e/finance-mobile.spec.ts
//   E2E_BASE_URL=https://<preview>.vercel.app npx playwright test e2e/finance-mobile.spec.ts
import { test, expect, type Page } from '@playwright/test';

const NGT_ID = '13e7a826-deb5-4886-aa8f-1291f6367b89';

// Sandbox-only: the browser reaches Supabase through a local CONNECT
// forward proxy (E2E_PROXY); localhost bypasses it. No-op when unset.
test.use({
  ...(process.env.E2E_PROXY ? { proxy: { server: process.env.E2E_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  ...(process.env.E2E_IGNORE_HTTPS_ERRORS ? { ignoreHTTPSErrors: true } : {}),
});

// KNOWN APP BUG (Dec 21, 2026, not a stale spec): /finance hub
// overflows to 488px at 320/375/390px widths — the Nidhi portrait
// <Image width={480}> in app/finance/page.tsx (#mortgage-help grid)
// forces min-content width. These assertions intentionally still
// fail until the app is fixed; do not relax them to 488.
async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
}

test.describe('Findle Finance — 390px (iPhone 12/13/14 width)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('hub fits without horizontal scroll', async ({ page }) => {
    await page.goto('/finance');
    await expect(page.getByRole('heading', { name: 'Know your numbers before you choose your home.' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Test My Purchase/ }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('Test My Purchase with ?project= fits; collection picker + decimal rate work', async ({ page }) => {
    await page.goto(`/finance/test-my-purchase?project=${NGT_ID}`);
    await expect(page.locator('#fin-price')).toHaveValue('559990');
    await expect(page.getByRole('radio', { name: /Back-to-Back Towns/ }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.getByRole('radio', { name: /Back-to-Back Towns/ }).click();
    await page.getByRole('button', { name: 'Continue to your plan →' }).click();
    // Decimal rate at phone width: 4.79 stays 4.79.
    await page.locator('#fin-rate').fill('');
    await page.locator('#fin-rate').pressSequentially('4.79');
    await expect(page.locator('#fin-rate')).toHaveValue('4.79');
    await expectNoHorizontalOverflow(page);

    // Funds + monthly costs live behind the optional-details toggle.
    await page.getByRole('button', { name: 'Add more detail — optional ↓' }).click();
    await page.locator('#fin-funds').fill('150000');
    await page.locator('#fin-down-pct').fill('20');
    await page.locator('#fin-tax').fill('450');
    await page.locator('#fin-condo').fill('0');
    await page.locator('#fin-util').fill('200');
    await page.locator('#fin-ins').fill('150');
    await page.locator('#fin-other-mo').fill('0');
    await page.getByRole('button', { name: 'See my numbers →' }).click();
    // Verdict headline first, then all four headline numbers at 390px:
    // next milestone $70,000 (Back-to-Back), total purchase cash
    // $121,672.80, monthly total $3,352.25 (mortgage $2,552.25 at
    // 4.79%/25yr + $800/mo costs).
    await expect(page.getByTestId('verdict')).toContainText('You need $121,673 in cash and about $3,352 a month.');
    await expect(page.getByText('$70,000.00').first()).toBeVisible();
    await expect(page.getByText('$121,672.80').first()).toBeVisible();
    await expect(page.getByText('$3,352.25').first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Findle Finance — 375px', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('hub + test flow fit at 375px', async ({ page }) => {
    await page.goto('/finance');
    await expect(page.getByRole('heading', { name: 'Know your numbers before you choose your home.' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.goto(`/finance/test-my-purchase?project=${NGT_ID}`);
    await expect(page.locator('#fin-price')).toHaveValue('559990');
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Findle Finance — 320px', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('hub + test flow fit at 320px', async ({ page }) => {
    await page.goto('/finance');
    await expect(page.getByRole('heading', { name: 'Know your numbers before you choose your home.' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.goto(`/finance/test-my-purchase?project=${NGT_ID}`);
    await expect(page.locator('#fin-price')).toHaveValue('559990');
    await expectNoHorizontalOverflow(page);
  });
});
