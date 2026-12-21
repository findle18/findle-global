import { test, expect } from '@playwright/test';

/**
 * Journey D — Saved homes: guest save → reload → sign-in merge.
 *
 * SAFETY: no synthetic Supabase Auth account is provisioned in this run.
 * Creating one through the UI sign-up would create a real row in live
 * Supabase Auth, and the Admin API route needs SUPABASE_SERVICE_ROLE_KEY,
 * which is not present in .env.local or Vercel env (verified 2026-11-05).
 * So the signed-in merge step is SKIPPED; what runs is:
 *   1. guest save persists across reload (localStorage) and appears in My Move
 *   2. sign-in rejects invalid synthetic credentials without creating a session
 */
test.describe('Journey D — saved homes', () => {
  test('guest save persists after reload and appears in My Move', async ({ page }) => {
    await page.goto('/directory?city=BRAMPTON');
    const cardLinks = page.locator('a[aria-label^="View "]');
    await expect(cardLinks.first()).toBeVisible();

    await page.getByLabel('Save to favorites').first().click();
    await expect(page.getByLabel('Remove from favorites').first()).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Remove from favorites').first()).toBeVisible();
    const stored: string[] = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('findle_favorites') || '[]'),
    );
    expect(stored.length).toBeGreaterThanOrEqual(1);
    const savedId = stored[0];

    await page.goto('/my-move');
    await expect(page.getByText(/Saved homes \(\d+\)/)).toBeVisible();
    // Persistence proven: the saved entry is listed (by its stored id).
    await expect(page.locator('main').getByText(savedId, { exact: false }).first()).toBeVisible();
  });

  test('guest-saved home shows its project title in My Move (DEFECT: shows raw id)', async ({
    page,
  }) => {
    // KNOWN DEFECT (recorded, not a test bug): My Move builds guest saves
    // from `findle_favorites` ids with listing_title: null
    // (app/my-move/page.tsx readLocalFavourites) and never resolves the
    // title from the DB, so the row renders the raw `c21-<uuid>` id instead
    // of the project name. This test asserts the correct behaviour and
    // FAILS until title resolution is added — do not weaken it.
    await page.goto('/directory?city=BRAMPTON');
    const cardLinks = page.locator('a[aria-label^="View "]');
    await expect(cardLinks.first()).toBeVisible();
    const title = (await cardLinks.first().getAttribute('aria-label'))!.replace(/^View /, '');
    await page.getByLabel('Save to favorites').first().click();
    await expect(page.getByLabel('Remove from favorites').first()).toBeVisible();

    await page.goto('/my-move');
    await expect(page.getByText(/Saved homes \(\d+\)/)).toBeVisible();
    // Scope to the Saved homes section only: the Comparisons section below
    // contains the phrase "saved homes" in its helper text, so a loose
    // hasText('Saved homes') filter matches two sections (strict-mode).
    const section = page
      .locator('section')
      .filter({ has: page.getByText(/Saved homes \(\d+\)/) })
      .first();
    await expect(section).toContainText(title);
  });

  test('sign-in rejects invalid synthetic credentials (no session created)', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await page.getByLabel('Email').fill('test+qa@example.com');
    await page.getByLabel('Password').fill('WrongPass123!');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    // Supabase rejects unknown/wrong credentials; the page must surface an
    // error and must NOT show the signed-in state.
    await expect(page.locator('p[role="alert"]')).toBeVisible();
    await expect(page.getByText('You’re signed in')).toBeHidden();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test.skip('signed-in save → reload → merge into account — SKIPPED: needs a synthetic account', async () => {
    // Requires a provisioned synthetic Supabase Auth account (Admin API with
    // a service-role key, or a staging Auth project). Until then, the merge
    // path (My Move guest-save → account sync, app/my-move/page.tsx) is
    // unverified by E2E. Guest-only persistence is covered by the test above.
  });
});
