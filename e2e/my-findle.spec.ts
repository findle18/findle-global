// My Findle unified preview — E2E (guest flows only; no auth, no writes
// to live tables). Run against the preview deployment:
//   E2E_BASE_URL=<preview-url> npx playwright test e2e/my-findle.spec.ts
// Requires the CONNECT forwarder /tmp/hmc-proxy.mjs (HMC_PROXY_SERVER).
import { test, expect } from '@playwright/test';

// Sandbox note (same as e2e/help-me-choose.spec.ts): this VM reaches the
// internet through an egress proxy that requires preemptive
// Proxy-Authorization on CONNECT, which Chromium never sends. A test-only
// local CONNECT forwarder on 127.0.0.1:8899 (/tmp/hmc-proxy.mjs, not a
// deliverable) adds the auth header; the spec routes the browser through
// it when HMC_PROXY_SERVER is set (default on).
const PROXY_SERVER = process.env.HMC_PROXY_SERVER || 'http://127.0.0.1:8899';
test.use({
  proxy: { server: PROXY_SERVER, bypass: 'localhost,127.0.0.1' },
});

const BASE = process.env.E2E_BASE_URL || 'http://localhost:3100';

test.describe('My Findle homepage (/) — /my-findle redirects here', () => {
  test('hero: one search bar, three tabs, first-screen on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/`);
    await expect(page.getByRole('heading', { name: 'What’s your next move?' })).toBeVisible();
    await expect(page.getByPlaceholder('Townhomes in Brampton with a 2028 occupancy.')).toBeVisible();
    for (const tab of ['Buy', 'Rent', 'Finance']) {
      await expect(page.getByRole('tab', { name: tab })).toBeVisible();
    }
    // Switching tabs changes the prompt.
    await page.getByRole('tab', { name: 'Rent' }).click();
    await expect(page.getByPlaceholder('Two-bedroom rentals in Mississauga under $2,600.')).toBeVisible();
    await page.getByRole('tab', { name: 'Finance' }).click();
    await expect(page.getByPlaceholder('How much cash will I need before closing?')).toBeVisible();
    await expect(page.getByRole('button', { name: 'List a rental' })).toBeVisible();
  });

  test('Buy journey: search → project → deposit schedule → finance cash plan', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await page.getByPlaceholder('Townhomes in Brampton with a 2028 occupancy.').fill('Brampton');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Buy — pre-construction' })).toBeVisible();
    await expect(page.getByRole('button', { name: /View & compare plans/ }).first()).toBeVisible();
    await page.getByRole('button', { name: /View & compare plans/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Deposit schedule' })).toBeVisible();
    // Occupancy is published text, never a faked date.
    await expect(page.getByText(/Occupancy:/).first()).toBeVisible();
    await page.getByRole('button', { name: /What cash do I need?/ }).click();
    await expect(page.getByRole('heading', { name: 'What cash do I need?' })).toBeVisible();
    await expect(page.getByText('Your cash plan')).toBeVisible();
    await expect(page.getByText('Cash due by date')).toBeVisible();
  });

  test('Rent journey: SAMPLE rentals → viewing slots → guest is sent to sign-in with the action saved', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await page.getByRole('tab', { name: 'Rent' }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Rent — fixed-rent homes' })).toBeVisible();
    await expect(page.getByText('SAMPLE', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: /View & book a viewing/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Book a viewing' })).toBeVisible();
    // Pick the first slot, request as guest → pending action → /sign-in?next=/?resume=…
    await page.locator('section', { has: page.getByRole('heading', { name: 'Book a viewing' }) }).locator('button').first().click();
    await page.getByRole('button', { name: 'Request this viewing' }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2F%3Fresume%3D/);
  });

  test('Rent → Finance: rent is carried over into the comparison', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await page.getByRole('tab', { name: 'Rent' }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('button', { name: /View & book a viewing/ }).first().click();
    await page.getByRole('button', { name: /Compare renting vs buying/ }).click();
    await expect(page.getByRole('heading', { name: 'Renting vs buying' })).toBeVisible();
    await expect(page.getByText('Monthly cost of renting')).toBeVisible();
    // Pick a purchase project and see the side-by-side (rent-while-waiting
    // only renders once a purchase is picked).
    await page.getByPlaceholder('Search live projects — e.g. Brampton townhome').fill('Heritage');
    await page.locator('button', { hasText: 'Heritage' }).first().click();
    await expect(page.getByText(/Rent paid while waiting/)).toBeVisible();
    await expect(page.getByText('Side by side')).toBeVisible();
    await expect(page.getByText('Monthly cost — owning')).toBeVisible();
  });

  test('/my-move redirects to /my (canonical My Findle home)', async ({ page }) => {
    await page.goto(`${BASE}/my-move`);
    await expect(page).toHaveURL(/\/my(\?|$)/);
  });

  test('existing project links still work from the preview', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await page.getByPlaceholder('Townhomes in Brampton with a 2028 occupancy.').fill('Brampton');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const link = page.locator('a', { hasText: 'Live project page' }).first();
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/projects\//);
  });
});
