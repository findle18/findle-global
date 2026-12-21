// Homepage (/) E2E — guest flows only; no auth, no writes to live tables.
//
// Current homepage (Dec 21, 2026): the Visual Doors hero
// ("Four doors. One home. Findle." — Pre-Con / Resale / Rent / Finance,
// kept separate) over SimpleHome sections. The old My Findle unified
// preview this spec was written for ("What's your next move?", Buy /
// Rent / Finance tabs, in-page deposit schedule + cash plan, SAMPLE
// rentals with viewing slots, rent-vs-buy carry-over) no longer renders
// at / — /my-findle 308-redirects here. The tests below assert the
// current doors/search/routing behaviour instead; the removed in-page
// flows are not re-asserted anywhere (deposit schedules live on project
// pages, rentals on /rentals, finance on /finance).
//
// Proxy: route through the sandbox CONNECT forwarder ONLY when
// HMC_PROXY_SERVER is explicitly set (see let-builders-find-me.spec.ts).
import { test, expect } from '@playwright/test';

if (process.env.HMC_PROXY_SERVER) {
  test.use({
    proxy: { server: process.env.HMC_PROXY_SERVER, bypass: 'localhost,127.0.0.1' },
  });
}

const BASE = process.env.E2E_BASE_URL || 'http://localhost:3100';

test.describe('Homepage (/) — Visual Doors; /my-findle redirects here', () => {
  test('hero: headline, one search bar, four doors on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/my-findle`);
    // /my-findle consolidates to the canonical homepage.
    await expect(page).toHaveURL(`${BASE}/`);
    await expect(
      page.getByRole('heading', { name: /Four doors\. One home\. Findle\./ }),
    ).toBeVisible();
    await expect(page.getByLabel('Search Findle', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Choose your door' })).toBeVisible();
    // Four separate doors, each its own destination.
    await expect(page.locator('a.vd-door[href="/directory"]')).toHaveAttribute('href', '/directory');
    await expect(page.locator('a.vd-door[href="/mls"]')).toHaveAttribute('href', '/mls');
    await expect(page.locator('a.vd-door[href="/rentals"]')).toHaveAttribute('href', '/rentals');
    await expect(page.locator('a.vd-door[href="/finance"]')).toHaveAttribute('href', '/finance');
  });

  test('Buy journey: hero search → directory → project with deposit schedule', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await page.getByLabel('Search Findle', { exact: true }).fill('Brampton');
    await page
      .getByRole('button', { name: 'Search Findle — pre-construction, resale, rent and finance' })
      .click();
    await expect(page).toHaveURL(/\/directory\?q=Brampton/);
    const card = page.locator('article.np-card').first();
    await expect(card).toBeVisible();
    await card.locator('h3 a').first().click();
    await expect(page).toHaveURL(/\/projects\//);
    await expect(page.getByText('Deposit schedule').first()).toBeVisible();
    await expect(page.getByText(/Occupancy/).first()).toBeVisible();
  });

  test('Rent door: rentals are their own search, separate from resale', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await page.locator('a.vd-door[href="/rentals"]').click();
    await expect(page).toHaveURL(/\/rentals/);
    await expect(page.getByRole('heading', { name: 'Rent a home you love.' })).toBeVisible();

    await page.goto(`${BASE}/`);
    await page.locator('a.vd-door[href="/mls"]').click();
    await expect(page).toHaveURL(/\/mls/);
    await expect(
      page.getByRole('heading', { name: 'Resale homes. Real numbers.' }),
    ).toBeVisible();
  });

  test('Finance door: finance hub loads with its own heading', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await page.locator('a.vd-door[href="/finance"]').click();
    await expect(page).toHaveURL(/\/finance/);
    await expect(
      page.getByRole('heading', { name: /Know your numbers before you choose your home/ }),
    ).toBeVisible();
  });

  test('/my-move redirects to /my (canonical My Findle home)', async ({ page }) => {
    await page.goto(`${BASE}/my-move`);
    // /my-move → /my; a signed-out visitor is then sent to
    // /sign-in?next=/my by the /my client. Either landing proves the
    // consolidation (which one wins depends on client timing).
    await expect(page).toHaveURL(/\/my(\?|$)|\/sign-in\?next=(%2F|\/)my/, {
      timeout: 30_000,
    });
  });

  test('existing project links still work from the homepage', async ({ page }) => {
    await page.goto(`${BASE}/`);
    const link = page.locator('a.sh-hot-card[href^="/projects/"]').first();
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/projects\//);
  });
});
