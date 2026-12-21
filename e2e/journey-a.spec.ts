import { test, expect } from '@playwright/test';

/**
 * Journey A — Buyer journey, mobile viewport (390px).
 * Search Brampton → apply filters → open a project → save it → compare →
 * open cost estimate → request-details form renders.
 *
 * Runs against the LOCAL server only. The request-details form is rendered
 * and asserted, but NEVER submitted (submitting would create a live lead in
 * the production Supabase `leads` table via /api/service-request).
 *
 * Current UI (Dec 21, 2026): /directory is the Futuristic White listing
 * page (app/futuristic-new-projects/FuturisticNewProjects.tsx); the old
 * dark DirectoryInteractive shell (Featured strip, "Search listings",
 * "Filter by …" selects, "Save to favorites", "Add … to compare") is no
 * longer rendered. Cards are `article.np-card`; save is
 * `Save <title>` / `Remove <title> from saved`; compare is a
 * `Compare <title>` checkbox; project links are /projects/<slug>.
 * There is no bedrooms filter control in the filter bar any more —
 * beds still works as a URL param (used by the compare test below), and
 * the price control is a range chip ($750K–1M sets min+max).
 *
 * Sandbox-network note: the /compare page loads its projects CLIENT-SIDE
 * from Supabase (app/futuristic-compare/FuturisticCompare.tsx). In this
 * sandbox the browser cannot reach supabase.co (requests fail with
 * ERR_TUNNEL_CONNECTION_FAILED, while Node/server-side fetches work
 * fine), so the table cannot load here. The compare test below detects
 * that failure mode and SKIPS with the evidence instead of misreporting
 * it as an app defect. In CI (GitHub runners, where browser egress
 * works) it runs for real. The compare flow is a separate test so a
 * sandbox skip there does not block the rest of the buyer journey
 * (search/save/detail/cost/form), which only uses server-rendered
 * pages and server-side APIs.
 *
 * Known-good fixture: Heritage Heights (Brampton, parseable price) has a
 * cost-estimate button, so the cost step uses it directly.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.describe('Journey A — buyer journey (mobile 390px)', () => {
  test('search Brampton → filters → save → open project → cost estimate → request form renders', async ({
    page,
  }) => {
    await test.step('open directory', async () => {
      await page.goto('/directory');
      await expect(page.getByLabel('Search new projects')).toBeVisible();
    });

    await test.step('search "Brampton"', async () => {
      await page.getByLabel('Search new projects').fill('Brampton');
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page).toHaveURL(/q=Brampton/, { timeout: 30_000 });
    });

    await test.step('apply filters: city Brampton, $750K–1M', async () => {
      await page.getByLabel('City', { exact: true }).selectOption('BRAMPTON');
      await expect(page).toHaveURL(/city=brampton/);
      await page.getByLabel('Price range').selectOption('750-1000');
      await expect(page).toHaveURL(/maxPrice=1000000/);
      // Count line: "<n> confirmed · <n> possible · <live> live projects …"
      // (or "<n> projects shown · …" without intent matching).
      await expect(
        page.getByText(/confirmed|projects shown/).first(),
      ).toBeVisible();
    });

    const cards = page.locator('article.np-card');
    await test.step('filtered results render', async () => {
      await expect(cards.first()).toBeVisible();
      expect(await cards.count()).toBeGreaterThanOrEqual(2);
    });

    const firstTitle = async () =>
      (await cards.first().locator('h3 a').first().innerText()).trim();

    await test.step('save the first project (guest save, localStorage)', async () => {
      const title = await firstTitle();
      await cards.first().getByRole('button', { name: `Save ${title}` }).click();
      await expect(
        cards.first().getByRole('button', { name: `Remove ${title} from saved` }),
      ).toBeVisible();
      const stored = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('findle_favorites') || '[]'),
      );
      expect(stored.length).toBeGreaterThanOrEqual(1);
    });

    await test.step('open the first project detail page', async () => {
      const title = await firstTitle();
      const link = cards.first().locator('h3 a').first();
      const href = await link.getAttribute('href');
      expect(href).toMatch(/^\/projects\//);
      await link.click();
      await expect(page).toHaveURL(new RegExp(href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await expect(page.locator('main').getByText(title, { exact: false }).first()).toBeVisible();
    });

    await test.step('open cost estimate on a parseable-price project', async () => {
      await page.goto('/projects/heritage-heights-brampton');
      await expect(page.locator('main').getByText('Heritage Heights', { exact: false }).first()).toBeVisible();
      // Keyboard activation: in this local build a CSS chunk 500s
      // (_next/static/chunks/1dx2npd4ohm5f.css missing), leaving the
      // Similar-projects fill images unstyled at 374x16497px covering
      // the page and intercepting every pointer click (verified
      // Dec 21, 2026; build/env issue flagged in the report).
      // Focus+Enter is the same user action without the hit-test.
      const costButton = page.getByRole('button', { name: /What will this really cost\?/ }).first();
      await costButton.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { name: /really cost/ })).toBeVisible();
      const calcButton = page.getByRole('button', { name: 'Calculate', exact: true });
      await calcButton.focus();
      await page.keyboard.press('Enter');
      const totalLabel = page.getByText(/Total( of known costs)? \/ month/);
      await expect(totalLabel).toBeVisible();
      const total = await totalLabel.locator('..').innerText();
      expect(total).toMatch(/\$/);
    });

    await test.step('request-details form renders (NOT submitted)', async () => {
      await page.goto('/talk-to-sam');
      await expect(
        page.getByRole('heading', { name: /Talk to Sales About Pre-Construction/ }),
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

    await page.goto('/directory?city=brampton&beds=3&maxPrice=1000000');
    const cards = page.locator('article.np-card');
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(2);

    const compareBoxes = page.locator('input[aria-label^="Compare "][type="checkbox"]');
    const labelOf = async (n: number) =>
      ((await compareBoxes.nth(n).getAttribute('aria-label')) || '').replace(/^Compare /, '');
    const [t1, t2] = [await labelOf(0), await labelOf(1)];
    await compareBoxes.nth(0).check();
    await compareBoxes.nth(1).check();
    // Selecting two projects raises the persistent compare tray.
    const tray = page.getByRole('region', { name: 'Compare tray' });
    await expect(tray).toBeVisible();
    await expect(tray).toContainText('2 homes selected');
    await tray.getByRole('link', { name: 'Compare now' }).click();
    await expect(page).toHaveURL(/\/compare\?ids=/);

    // Both compared titles render in the comparison table. The table loads
    // projects from Supabase after first paint, so allow extra time here.
    // (When Supabase is unreachable the page error-boundaries to "This
    // page couldn't load" instead of rendering the heading at all.)
    try {
      await expect(page.getByRole('heading', { name: 'Compare projects' })).toBeVisible({ timeout: 30_000 });
      // Mobile grouped view + hidden desktop table both carry the
      // titles; assert a VISIBLE copy (Dec 21, 2026 CI: first match
      // was the hidden desktop card title at 390px).
      await expect(
        page.locator('main').getByText(t1, { exact: false }).filter({ visible: true }).first(),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.locator('main').getByText(t2, { exact: false }).filter({ visible: true }).first(),
      ).toBeVisible({ timeout: 30_000 });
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
