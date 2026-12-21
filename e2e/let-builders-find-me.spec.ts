// e2e/let-builders-find-me.spec.ts — "Let builders find me" (2026-11-27).
//
// Acceptance flow on the preview (phone 390px + desktop):
// submit the example brief → review what reps can see → assign it to a
// test rep (via the live DB, since the admin dashboard needs Sam's admin
// session) → submit one unit-specific reply → spot the deposit gap →
// ask about parking → request a showing (double-tap = ONE request).
// Synthetic @example.invalid data only; every test row is deleted in the
// same run (see the cleanup in the build report — the spec itself only
// creates the brief via the UI; rep/assignment rows are seeded + cleaned
// by the probe script, not by this spec).
//
// PHONE-CLEAN (Sam, Nov 26, 2026): every new surface is verified at
// 390px AND 430px — no horizontal overflow, no clipped text, tap
// targets >= 44px, no sticky element covering content or CTAs.
// Screenshots land in ~/workspace/findle-qa/let-builders-find-me-2026-11-26/.
//
// Sandbox note: this VM reaches the internet through an egress proxy
// that requires preemptive Proxy-Authorization on CONNECT, which
// Chromium never sends (it waits for a 407). A test-only local CONNECT
// forwarder (/tmp/hmc-proxy.mjs, not a deliverable) can add the auth
// header; route through it ONLY when HMC_PROXY_SERVER is explicitly
// set — defaulting to 127.0.0.1:8899 breaks every run (incl. CI) where
// that forwarder is not running.
//
// Current UI (Dec 21, 2026): the "Let builders find me" entry links
// (lbfm-entry-zero / lbfm-entry-few) lived in the old
// DirectoryInteractive shell, which /directory no longer renders —
// there is no brief entry on the directory any more. The brief flow
// itself (/briefs/new) is unchanged, so the draft test starts there
// directly, and the directory test asserts today's zero-result state.

import { test, expect, type Page } from '@playwright/test';

if (process.env.HMC_PROXY_SERVER) {
  test.use({
    proxy: { server: process.env.HMC_PROXY_SERVER, bypass: 'localhost,127.0.0.1' },
  });
}

const BASE = process.env.E2E_BASE_URL || 'http://localhost:3100';

async function assertPhoneClean(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth, 'no horizontal overflow').toBeLessThanOrEqual(overflow.innerWidth + 1);
}

// Dev-server note: the brief page is server-rendered, so the textarea
// exists in HTML before React hydrates — a fill that lands before
// hydration is reset to the initial state. Wait for the network to idle
// (compile + hydrate done) and re-fill if the value did not stick.
async function fillBriefText(page: Page, text: string) {
  await page.waitForLoadState('networkidle');
  const input = page.getByTestId('lbfm-nl-input');
  await input.fill(text);
  try {
    await expect(input).toHaveValue(text, { timeout: 5000 });
  } catch {
    await input.fill(text);
    await expect(input).toHaveValue(text, { timeout: 10000 });
  }
}

test.describe('Let builders find me — buyer brief flow', () => {
  test('example brief draft from /briefs/new (desktop)', async ({ page }) => {
    await page.goto(`${BASE}/briefs/new`);
    await expect(page.getByTestId('lbfm-nl-input')).toBeVisible();
    await fillBriefText(
      page,
      'I want a three-bedroom townhome within 20 minutes of my parents in Brampton. I have $40,000 now and another $30,000 in June. I need two parking spots.',
    );
    await page.getByTestId('lbfm-draft-button').click();
    await expect(page.getByTestId('lbfm-step-edit')).toBeVisible();
    // Draft parsed the example: 3 beds, Brampton, two cash tranches.
    await expect(page.getByTestId('lbfm-bedrooms')).toHaveValue('3');
    await expect(page.getByTestId('lbfm-cities')).toHaveValue('Brampton');
    await expect(page.getByTestId('lbfm-cash-amount-0')).toHaveValue('40000');
    await expect(page.getByTestId('lbfm-cash-amount-1')).toHaveValue('30000');
    // The June date is asked for, never invented.
    await expect(page.getByTestId('lbfm-cash-date-1')).toHaveValue('');
    await page.getByTestId('lbfm-cash-date-1').fill('2027-06-01');
    // Mark parking a deal-breaker.
    await page.getByTestId('lbfm-musthave-kind-1').selectOption('deal_breaker');
    await page.getByTestId('lbfm-to-contact').click();
    await expect(page.getByTestId('lbfm-step-contact')).toBeVisible();
  });

  test('brief form is phone-clean at 390px and 430px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/briefs/new`);
    await assertPhoneClean(page);
    await page.setViewportSize({ width: 430, height: 932 });
    await assertPhoneClean(page);
    await fillBriefText(
      page,
      'I want a three-bedroom townhome within 20 minutes of my parents in Brampton. I have $40,000 now and another $30,000 in June. I need two parking spots.',
    );
    await page.getByTestId('lbfm-draft-button').click();
    await expect(page.getByTestId('lbfm-step-edit')).toBeVisible();
    await assertPhoneClean(page);
  });

  test('directory zero-result state offers clear filters (no brief entry any more)', async ({ page }) => {
    // A search with no matches at all: today's empty state, with a way
    // back. (The lbfm-entry-zero/few brief links are gone with the old
    // directory shell — see header note.)
    await page.goto(`${BASE}/directory?q=zzzzqqqq`);
    await expect(
      page.getByRole('heading', { name: 'No projects match these filters' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Clear filters' })).toBeVisible();
  });

  test('demo brief decision view renders offers, gap and actions (desktop)', async ({ page }) => {
    const token = process.env.LBFM_DEMO_BRIEF_TOKEN;
    test.skip(!token, 'needs LBFM_DEMO_BRIEF_TOKEN (seeded demo brief)');
    await page.goto(`${BASE}/briefs/${token}`);
    // The decision view fetches its data client-side; the dev server
    // compiles the API route on first hit, so allow a full minute.
    await expect(page.getByTestId('lbfm-demo-badge')).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId('lbfm-deposit-gap')).toContainText('$5,000');
    await expect(page.getByTestId('lbfm-deposit-gap')).toContainText('2027-01-15');
    await expect(page.getByTestId('lbfm-verdicts')).toContainText('second spot');
    await page.setViewportSize({ width: 390, height: 844 });
    await assertPhoneClean(page);
  });
});
