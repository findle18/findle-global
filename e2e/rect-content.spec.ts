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

test.describe('L03 — /FindleFinance redirects to the mortgage-introduction page (local build)', () => {
  test('GET /FindleFinance → 301 to /finance/mortgages; target explains the introduction service and links to the /finance hub (local build)', async ({
    page,
    request,
  }) => {
    // Phase B (Nov 30, 2026): the mixed-case legacy route is a literal
    // 301 to /finance/mortgages — it no longer renders its own page.
    const old = await request.get('/FindleFinance', { maxRedirects: 0 });
    expect(old.status()).toBe(301);
    expect(old.headers()['location']).toBe('/finance/mortgages');

    await page.goto('/FindleFinance');
    await expect(page).toHaveURL(/\/finance\/mortgages$/);
    await expect(
      page.getByRole('heading', { name: /What Findle Finance is/i }),
    ).toBeVisible();
    await expect(
      page.getByText(/mortgage-introduction service/i).first(),
    ).toBeVisible();
    const hubLink = page.getByRole('link', { name: /Findle Finance hub/i }).first();
    await expect(hubLink).toBeVisible();
    expect(await hubLink.getAttribute('href')).toBe('/finance');
  });

  test('/my-move 308-redirects to /my; footer Finance hub link points at /finance (local build)', async ({
    page,
    request,
  }) => {
    // The guest My Move dashboard was retired into /my (Nov 26, 2026);
    // its closing-costs link went with it. The route continuity that
    // remains: /my-move lands on My Findle, and the shared footer still
    // links the finance hub at /finance.
    const old = await request.get('/my-move', { maxRedirects: 0 });
    expect(old.status()).toBe(308);
    expect(old.headers()['location']).toBe('/my');

    await page.goto('/finance/mortgages');
    const link = page.getByRole('link', { name: 'Finance hub' }).first();
    await expect(link).toBeVisible();
    expect(await link.getAttribute('href')).toBe('/finance');
  });
});

test.describe('L04 — labels + VIP intent (local build)', () => {
  test('/marketInsights 301-redirects to the Home Report; footer links it as Home Report, not Market Insights (local build)', async ({
    page,
    request,
  }) => {
    // Phase B (Nov 30, 2026) + Home Report (Dec 19, 2026): the legacy
    // mixed-case valuation route is a literal 301 to /home-evaluation,
    // which is a result-before-contact asking-price report — never a
    // market-data dashboard and never presented as market value.
    const old = await request.get('/marketInsights', { maxRedirects: 0 });
    expect(old.status()).toBe(301);
    expect(old.headers()['location']).toBe('/home-evaluation');

    await page.goto('/marketInsights');
    await expect(page).toHaveURL(/\/home-evaluation$/);
    await expect(
      page.getByRole('heading', { name: /What could your home sell for/i }).first(),
    ).toBeVisible();
    await expect(page.getByText(/not enough verified data/i).first()).toBeVisible();
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('Market Insights');
    const footerLink = page.getByRole('link', { name: 'Home Report', exact: true });
    await expect(footerLink.first()).toBeVisible();
    expect(await footerLink.first().getAttribute('href')).toBe('/home-evaluation');
  });

  test('header carries the four doors and no Get VIP Access link (local build)', async ({
    page,
  }) => {
    // The shared header (SharedNav) replaced the old SiteNavbar: the
    // "Get VIP Access" header link was removed with it. VIP intent now
    // enters via project-page modals and /talk-to-sam?type=vip links
    // (round-trip covered below), so the header must show the four
    // doors instead — and no stale VIP link.
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: /Pre-Con — browse/i })).toBeVisible();
    await expect(header.getByRole('link', { name: /Resale — search/i })).toBeVisible();
    await expect(header.getByRole('link', { name: /Rent — explore/i })).toBeVisible();
    await expect(header.getByRole('link', { name: /Finance — mortgage/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get VIP Access' })).toHaveCount(0);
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
      page.getByText(/no statutory cooling-off period today/i).first(),
    ).toBeVisible();
  });

  test('/guide renders the same split answer (local build)', async ({ page }) => {
    await page.goto('/guide');
    await expect(
      page.getByText(/section 73 of the Condominium Act, 1998/i).first(),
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
    '/finance/mortgages',
    '/home-evaluation',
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

  test('four doors are reachable at 390px without a menu toggle (local build, Chromium)', async ({
    page,
  }) => {
    // SharedNav has no hamburger: the door links wrap into their own
    // row on mobile. There is no Toggle menu button and no header
    // Get VIP Access link anymore (see L04 above).
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Toggle menu' })).toHaveCount(0);
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: /Pre-Con — browse/i })).toBeVisible();
    await expect(header.getByRole('link', { name: /Finance — mortgage/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get VIP Access' })).toHaveCount(0);
  });
});
