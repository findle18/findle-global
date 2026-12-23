import { test, expect, type Page } from '@playwright/test';

/**
 * Journey D — Saved homes: guest save → reload → sign-in merge.
 *
 * SAFETY: no synthetic Supabase Auth account is provisioned in this run.
 * Creating one through the UI sign-up would create a real row in live
 * Supabase Auth, so the signed-in merge step is SKIPPED; what runs is:
 *   1. guest save persists across reload (localStorage, both stores)
 *   2. the stored guest save carries its project title, never a raw id
 *   3. sign-in rejects invalid synthetic credentials without a session
 *
 * Current UI (Dec 21, 2026): directory cards are `article.np-card` with
 * `Save <title>` / `Remove <title> from saved` buttons; a guest save is
 * written across both local stores (`findle_favorites` ids +
 * `mymove_saved` records with listing_title — lib/saved-homes.ts).
 * /my-move 308-redirects to /my, and /my sends signed-out visitors to
 * /sign-in?next=/my — there is no guest "My Move" list any more, so
 * guest persistence is asserted on the directory + local stores, and
 * the /my-move → /my → sign-in chain is asserted as-is.
 */

/** Save the first directory card as a guest; returns its title. */
async function saveFirstCard(page: Page): Promise<string> {
  // city alone 301-redirects to the /cities/brampton landing page;
  // a second filter keeps the directory grid.
  await page.goto('/directory?city=brampton&beds=3');
  const card = page.locator('article.np-card').first();
  await expect(card).toBeVisible();
  const title = (await card.locator('h3 a').first().innerText()).trim();
  await card.getByRole('button', { name: `Save ${title}` }).click();
  await expect(
    card.getByRole('button', { name: `Remove ${title} from saved` }),
  ).toBeVisible();
  return title;
}

test.describe('Journey D — saved homes', () => {
  test('guest save persists after reload; /my-move sends guests to sign-in via /my', async ({ page }) => {
    const title = await saveFirstCard(page);

    await page.reload();
    const card = page.locator('article.np-card').first();
    await expect(
      card.getByRole('button', { name: `Remove ${title} from saved` }),
    ).toBeVisible();
    const stored: string[] = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('findle_favorites') || '[]'),
    );
    expect(stored.length).toBeGreaterThanOrEqual(1);

    // /my-move consolidates to /my; guests are sent to sign in (their
    // device-local saves stay put for the post-sign-in merge).
    await page.goto('/my-move');
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fmy|\/sign-in\?next=\/my/, {
      timeout: 30_000,
    });
  });

  test('guest-saved home is stored with its project title, never a raw id', async ({
    page,
  }) => {
    // The old DEFECT (My Move rendered the raw `c21-<uuid>` id) is fixed
    // at the source: the directory save writes listing_title into
    // `mymove_saved`, and lib/saved-homes.ts never returns a raw id as
    // the client-facing title. Assert the stored record directly.
    const title = await saveFirstCard(page);
    const records: { listing_id: string; listing_title: string | null }[] =
      await page.evaluate(() =>
        JSON.parse(localStorage.getItem('mymove_saved') || '[]'),
      );
    expect(records.length).toBeGreaterThanOrEqual(1);
    expect(records[0].listing_title).toBe(title);
    expect(records[0].listing_title).not.toMatch(/^c21-/);
  });

  test('sign-in rejects invalid synthetic credentials (no session created)', async ({
    page,
  }) => {
    // Phase 2 (Dec 22, 2026): new devices open Create account;
    // ?mode=signin pins the sign-in form, password behind a toggle.
    await page.goto('/sign-in?mode=signin');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await page.getByLabel('Email', { exact: true }).fill('test+qa@example.com');
    await page.getByRole('button', { name: 'Use a password instead' }).click();
    await page.locator('#signin-password').fill('WrongPass123!');
    await page.getByRole('button', { name: 'Sign in with password' }).click();
    // Supabase rejects unknown/wrong credentials (or, in a sandbox with
    // no browser egress to supabase.co, the auth call errors/times out);
    // either way the page must surface an error and must NOT show the
    // signed-in state or leave /sign-in.
    await expect(page.locator('p[role="alert"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('You’re signed in')).toBeHidden();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test.skip('signed-in save → reload → merge into account — SKIPPED: needs a synthetic account', async () => {
    // Requires a provisioned synthetic Supabase Auth account (Admin API with
    // a service-role key, or a staging Auth project). Until then, the merge
    // path (guest save → account sync) is unverified by E2E. Guest-only
    // persistence is covered by the tests above.
  });
});
