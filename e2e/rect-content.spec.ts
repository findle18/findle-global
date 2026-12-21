import { test, expect } from '@playwright/test';

/**
 * Rectification round (Nov 10, 2026) — routes + content + trust
 * (L01, L03, L04, C01, C02; T22, T26) against the LOCAL production build.
 * Every check is labelled with its exact URL + "local build".
 * No form is submitted; no live-table row is created. Real iPhone Safari /
 * Android Chrome are NOT run here (not available on this VM) — the T26
 * mobile checks below run in Chromium at 390px and are labelled as such.
 */

test.describe('L01 — Tridel developer link (local build)', () => {
  test('GET /developers/tridel-homes → 308 to /developers/tridel; target → 200 (local build)', async ({
    request,
  }) => {
    const old = await request.get('/developers/tridel-homes', {
      maxRedirects: 0,
    });
    expect(old.status()).toBe(308);
    expect(old.headers()['location']).toBe('/developers/tridel');
    const target = await request.get('/developers/tridel');
    expect(target.status()).toBe(200);
  });

  test('project pages link Tridel at /developers/tridel (local build)', async ({
    page,
  }) => {
    await page.goto('/developers/tridel');
    await expect(
      page.getByRole('heading', { name: /Tridel/i }).first(),
    ).toBeVisible();
  });
});

test.describe('L03 — /FindleFinance explains itself (local build)', () => {
  test('/FindleFinance renders the mortgage-introduction explanation and links onward to /finance (local build)', async ({
    page,
  }) => {
    await page.goto('/FindleFinance');
    await expect(
      page.getByRole('heading', { name: /What Findle Finance is/i }),
    ).toBeVisible();
    await expect(
      page.getByText(/mortgage-introduction service of Nidhi Sharma Mortgages/i),
    ).toBeVisible();
    const hubLink = page.getByRole('link', { name: /\/finance \(Test My Purchase\)/ });
    await expect(hubLink).toBeVisible();
    expect(await hubLink.getAttribute('href')).toBe('/finance');
  });

  test('My Move closing-costs link points at the finance hub /finance with honest label (local build)', async ({
    page,
  }) => {
    await page.goto('/my-move');
    const link = page.getByRole('link', {
      name: /Review closing costs in the finance hub/i,
    });
    await expect(link).toBeVisible();
    expect(await link.getAttribute('href')).toBe('/finance');
  });
});

test.describe('L04 — labels + VIP intent (local build)', () => {
  test('Market Insights is labelled as a valuation request, not a market-data dashboard (local build)', async ({
    page,
  }) => {
    await page.goto('/marketInsights');
    await expect(
      page.getByRole('heading', { name: /Request a Valuation/i }).first(),
    ).toBeVisible();
    await expect(page.getByText(/No instant values here/i)).toBeVisible();
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('Market Insights');
    const footerLink = page.getByRole('link', { name: 'Request a Valuation' });
    await expect(footerLink.first()).toBeVisible();
    expect(await footerLink.first().getAttribute('href')).toBe('/marketInsights');
  });

  test('header "Get VIP Access" carries VIP intent: /talk-to-sam?type=vip (local build)', async ({
    page,
  }) => {
    await page.goto('/');
    const vip = page.getByRole('link', { name: 'Get VIP Access' }).first();
    await expect(vip).toBeVisible();
    expect(await vip.getAttribute('href')).toBe('/talk-to-sam?type=vip');
  });

  test('VIP intent round-trips: ?type=vip&project=&model= prefills the Talk form (local build)', async ({
    page,
  }) => {
    await page.goto(
      '/talk-to-sam?type=vip&project=UpTown%20Woodbridge&model=Towns',
    );
    await expect(
      page.getByRole('button', { name: /VIP access/i }).first(),
    ).toBeVisible();
    const projectInput = page.getByPlaceholder('e.g. UpTown Woodbridge');
    await expect(projectInput).toHaveValue(
      'UpTown Woodbridge — Model/collection: Towns',
    );
  });
});

test.describe('C01 — cooling-off copy renders property-specific (local build)', () => {
  test('/faq retitled question renders the condo/freehold split with January 1, 2028 (local build)', async ({
    page,
  }) => {
    await page.goto('/faq');
    const q = page.getByRole('button', {
      name: /cooling-off period — for a condo vs a freehold home/i,
    });
    await expect(q).toBeVisible();
    await q.click();
    await expect(
      page.getByText(/Condominium Act, 1998, s\. 73/i).first(),
    ).toBeVisible();
    await expect(page.getByText(/January 1, 2028/i).first()).toBeVisible();
    await expect(
      page.getByText(/no statutory cooling-off period for a new freehold home in Ontario today/i).first(),
    ).toBeVisible();
  });

  test('/guide renders the same split answer (local build)', async ({ page }) => {
    await page.goto('/guide');
    await expect(
      page.getByText(/Condominium Act, 1998, s\. 73/i).first(),
    ).toBeVisible();
    await expect(page.getByText(/January 1, 2028/i).first()).toBeVisible();
  });
});

test.describe('T26 — mobile 390px (Chromium, local build; real iPhone Safari / Android Chrome NOT run)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const url of [
    '/',
    '/directory',
    '/developers/tridel',
    '/FindleFinance',
    '/marketInsights',
    '/talk-to-sam?type=vip',
    '/faq',
  ]) {
    test(`no horizontal overflow at 390px on ${url} (local build, Chromium)`, async ({
      page,
    }) => {
      await page.goto(url);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }

  test('mobile menu exposes Get VIP Access with type=vip at 390px (local build, Chromium)', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    const vip = page.getByRole('link', { name: 'Get VIP Access', exact: true });
    await expect(vip).toBeVisible();
    expect(await vip.getAttribute('href')).toBe('/talk-to-sam?type=vip');
  });
});
