import { test, expect } from '@playwright/test';

/**
 * Journey A — Buyer journey, mobile viewport (390px).
 * Search Brampton 3-bed under budget → apply filters → open a project →
 * save it → compare → open cost estimate → request-details form renders.
 *
 * Runs against the LOCAL server only. The request-details form is rendered
 * and asserted, but NEVER submitted (submitting would create a live lead in
 * the production Supabase `leads` table via /api/service-request).
 *
 * Selector note: the directory page has a Featured strip above the results
 * grid, and both use the same ListingCard. All steps below are scoped to
 * the RESULTS GRID (each grid item is a `div.relative` holding a compare
 * checkbox) — scoping to the page's first "View" link would pick a featured
 * card that has no compare checkbox and is not in the compared set.
 *
 * Sandbox-network note: the /compare page loads its projects CLIENT-SIDE
 * from Supabase (app/compare/page.tsx). In this sandbox the browser cannot
 * reach supabase.co (requests fail with ERR_TUNNEL_CONNECTION_FAILED, while
 * Node/server-side fetches work fine), so the table renders "Nothing to
 * compare yet" here. The compare test below detects that failure mode and
 * SKIPS with the evidence instead of misreporting it as an app defect.
 * In CI (GitHub runners, where browser egress works) it runs for real.
 * The compare flow is a separate test so a sandbox skip there does not
 * block the rest of the buyer journey (search/save/detail/cost/form),
 * which only uses server-rendered pages and server-side APIs.
 *
 * Known-good fixture: Heritage Heights (Brampton, $799,990, 3 Bedroom) has a
 * parseable price, so the cost-estimate step uses it when the first filtered
 * card is TBA-priced and renders no cost button.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const HERITAGE_HEIGHTS_ID = 'c21-60586363-57f7-4527-87b7-82217f744ea8';

test.describe('Journey A — buyer journey (mobile 390px)', () => {
  test('search Brampton 3-bed under $1M → filters → save → open project → cost estimate → request form renders', async ({
    page,
  }) => {
    await test.step('open directory', async () => {
      await page.goto('/directory');
      await expect(page.getByLabel('Search listings')).toBeVisible();
    });

    await test.step('search "Brampton" (AI parse falls back to plain text search)', async () => {
      await page.getByLabel('Search listings').fill('Brampton');
      // /api/parse-search may call Groq; the fallback still pushes q= to the URL.
      await expect(page).toHaveURL(/q=Brampton/, { timeout: 30_000 });
    });

    await test.step('apply filters: city Brampton, 3+ beds, up to $1M', async () => {
      await page.getByLabel('Filter by city').selectOption('BRAMPTON');
      await expect(page).toHaveURL(/city=BRAMPTON/);
      await page.getByLabel('Filter by bedrooms').selectOption('3');
      await expect(page).toHaveURL(/beds=3/);
      await page.getByLabel('Filter by maximum price').selectOption('1000000');
      await expect(page).toHaveURL(/maxPrice=1000000/);
      await expect(page.getByText(/^\d+ projects in Brampton$/)).toBeVisible();
    });

    // Results-grid cards only (see header note about the Featured strip).
    const gridCards = page.locator('div.relative:has(input[aria-label^="Add "])');
    await test.step('filtered results render', async () => {
      await expect(gridCards.first()).toBeVisible();
      expect(await gridCards.count()).toBeGreaterThanOrEqual(2);
    });

    const firstTitle = async () => {
      const label = await gridCards.first().locator('a[aria-label^="View "]').first().getAttribute('aria-label');
      return (label || '').replace(/^View /, '');
    };

    await test.step('save the first grid project (guest save, localStorage)', async () => {
      await gridCards.first().getByLabel('Save to favorites').click();
      await expect(gridCards.first().getByLabel('Remove from favorites')).toBeVisible();
      const stored = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('findle_favorites') || '[]'),
      );
      expect(stored.length).toBeGreaterThanOrEqual(1);
    });

    let title1 = '';
    await test.step('open the first grid project detail page', async () => {
      title1 = await firstTitle();
      const href = await gridCards.first().locator('a[aria-label^="View "]').first().getAttribute('href');
      expect(href).toMatch(/^\/directory\/c21-/);
      await gridCards.first().locator('a[aria-label^="View "]').first().click();
      await expect(page).toHaveURL(new RegExp(href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await expect(page.locator('main').getByText(title1, { exact: false }).first()).toBeVisible();
    });

    await test.step('open cost estimate on a parseable-price project', async () => {
      await page.goto(`/directory/${HERITAGE_HEIGHTS_ID}`);
      await expect(page.locator('main').getByText('Heritage Heights', { exact: false }).first()).toBeVisible();
      await page.getByRole('button', { name: /What will this really cost\?/ }).click();
      await expect(page.getByRole('heading', { name: /really cost/ })).toBeVisible();
      await page.getByRole('button', { name: 'Calculate', exact: true }).click();
      await expect(page.getByText('Total / month')).toBeVisible();
      const total = await page.locator('main').getByText('Total / month').locator('..').innerText();
      expect(total).toMatch(/\$/);
    });

    await test.step('request-details form renders (NOT submitted)', async () => {
      await page.goto('/talk-to-sam');
      await expect(
        page.getByRole('heading', { name: /Talk to a Findle Expert/ }),
      ).toBeVisible();
      await expect(page.getByPlaceholder('Full name *')).toBeVisible();
      await expect(page.getByPlaceholder('Email *')).toBeVisible();
      // Service-contact consent checkbox (required) is present.
      expect(await page.locator('input[type="checkbox"]').count()).toBeGreaterThanOrEqual(1);
      // Deliberately no submit: POST /api/service-request would insert a
      // live lead row in the production Supabase `leads` table.
    });
  });

  test('compare two grid projects side by side', async ({ page }) => {
    // Track browser→Supabase failures: the compare table is client-side
    // fetched, and this sandbox's browser cannot reach supabase.co.
    const supabaseFailures: string[] = [];
    page.on('requestfailed', (req) => {
      if (req.url().includes('supabase.co')) {
        supabaseFailures.push(`${req.url()} — ${req.failure()?.errorText}`);
      }
    });

    await page.goto('/directory?city=BRAMPTON&beds=3&maxPrice=1000000');
    const gridCards = page.locator('div.relative:has(input[aria-label^="Add "])');
    await expect(gridCards.first()).toBeVisible();
    expect(await gridCards.count()).toBeGreaterThanOrEqual(2);

    const compareBoxes = page.locator('input[aria-label^="Add "][type="checkbox"]');
    const labelOf = async (n: number) =>
      ((await compareBoxes.nth(n).getAttribute('aria-label')) || '')
        .replace(/^Add /, '')
        .replace(/ to compare$/, '');
    const [t1, t2] = [await labelOf(0), await labelOf(1)];
    await compareBoxes.nth(0).check();
    await compareBoxes.nth(1).check();
    const compareLink = page.getByRole('link', { name: /^Compare \(2\)$/ });
    await expect(compareLink).toBeVisible();
    await compareLink.click();
    await expect(page).toHaveURL(/\/compare\?ids=/);
    await expect(page.getByRole('heading', { name: 'Compare projects' })).toBeVisible();

    // Both compared titles render in the comparison table. The table loads
    // projects from Supabase after first paint (dev-server cold compile can
    // be slow), so allow extra time here.
    try {
      await expect(page.locator('main').getByText(t1, { exact: false }).first()).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('main').getByText(t2, { exact: false }).first()).toBeVisible({ timeout: 30_000 });
    } catch (e) {
      if (supabaseFailures.length > 0) {
        // Sandbox-only: the browser cannot reach Supabase, so the
        // client-side compare fetch fails and the table stays empty.
        // Not an app defect — skip with the evidence (CI re-runs for real).
        test.skip(
          true,
          `Compare table did not load: sandbox browser cannot reach Supabase (${supabaseFailures[0]}). Re-run in CI.`,
        );
      }
      throw e;
    }
  });
});
