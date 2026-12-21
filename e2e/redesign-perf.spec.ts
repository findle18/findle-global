// Homepage perf/a11y checks against the LOCAL production build on
// port 3100 — never the live site.
//
// History: this spec originally covered the Nov 2026 redesign
// Explore section (120 capped map pins, clustering, 30-row list +
// Show more, budget slider/chips). That homepage was replaced twice
// since — the cinematic homepage, then Visual Doors ("Four doors.
// One home. Findle.", Dec 16, 2026) — and /redesign-preview now
// 308-redirects to /. The pin/cluster/list-trim feature is REMOVED,
// so those assertions were replaced (Dec 21, 2026) with the current
// homepage's equivalents: four separate doors, bounded card sections
// (no unbounded list), search routing per door, journey switching,
// a11y guards on the hero, reduced motion, and ISR/indexability.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const URL = '/';

test.describe('homepage (Visual Doors) — desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('four doors, kept separate, each linking to its own search', async ({ page }) => {
    await page.goto(URL);
    await expect(
      page.getByRole('heading', { name: /Four doors\. One home\. Findle\./ }),
    ).toBeVisible();
    const hero = page.locator('section.vd');
    // Pre-con and resale/rent/finance never mix: one door, one target.
    await expect(hero.locator('a.vd-door[href="/directory"]')).toHaveCount(1);
    await expect(hero.locator('a.vd-door[href="/mls"]')).toHaveCount(1);
    await expect(hero.locator('a.vd-door[href="/rentals"]')).toHaveCount(1);
    await expect(hero.locator('a.vd-door[href="/finance"]')).toHaveCount(1);
    // The removed Explore pin map must not creep back onto the homepage.
    await expect(page.locator('[data-pin]')).toHaveCount(0);
    await expect(page.locator('[data-cluster]')).toHaveCount(0);
    await expect(page.locator('[data-show-more]')).toHaveCount(0);
  });

  test('card sections are bounded (city cards fixed, hot projects capped)', async ({ page }) => {
    await page.goto(URL);
    // Bounded server-rendered sections replace the old trimmed list:
    // 8 curated city cards, at most 6 hot-selling project cards.
    await expect(page.locator('.sh-city-card')).toHaveCount(8);
    const hot = await page.locator('.sh-hot-card').count();
    expect(hot).toBeGreaterThan(0);
    expect(hot).toBeLessThanOrEqual(6);
  });

  test('search routes by active door; chips switch the journey', async ({ page }) => {
    await page.goto(URL);
    // Journey panel starts on pre-construction.
    await expect(page.getByText('Your pre-construction journey')).toBeVisible();
    // Suggestion chips are visibility:hidden until the search is
    // focused (.vd-searchwrap:focus-within .vd-chips).
    await page.getByLabel('Search Findle', { exact: true }).click();
    // The resale chip switches the active door + journey without navigating.
    await page.getByRole('button', { name: 'Mississauga condos' }).click();
    await expect(page.getByText('Your resale journey')).toBeVisible();
    await expect(page.getByLabel('Search Findle', { exact: true })).toHaveValue('Mississauga');
    // Submitting the pre-con search lands on the directory with the query.
    await page.getByRole('button', { name: /Brampton · under \$900K/ }).click();
    await expect(page.getByText('Your pre-construction journey')).toBeVisible();
    await page.getByRole('button', { name: /Search Findle —/ }).click();
    await expect(page).toHaveURL(/\/directory\?q=Brampton/);
  });

  test('a11y guards: labelled search + doors, no critical axe violations on the hero', async ({ page }) => {
    await page.goto(URL);
    await expect(page.getByLabel('Search Findle', { exact: true })).toBeVisible();
    // Every door link carries an accessible name (title — count/cta).
    const doors = page.locator('section.vd a.vd-door');
    await expect(doors).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      expect(await doors.nth(i).getAttribute('aria-label')).toBeTruthy();
    }
    // Axe on the hero: no critical violations, and the only serious
    // finding allowed is the pre-existing label-content-name-mismatch
    // on the door links (aria-label does not contain the visible card
    // text) — recorded whole-page in e2e/a11y.spec.ts. A new serious
    // rule firing here is a regression.
    const results = await new AxeBuilder({ page }).include('section.vd').analyze();
    const bad = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(bad.filter((v) => v.impact === 'critical')).toEqual([]);
    expect(bad.map((v) => v.id)).toEqual(
      bad.length ? ['label-content-name-mismatch'] : [],
    );
  });
});

test.describe('homepage (Visual Doors) — mobile 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('doors reachable at 390px with no horizontal overflow', async ({ page }) => {
    await page.goto(URL);
    await expect(page.getByLabel('Search Findle', { exact: true })).toBeVisible();
    const doors = page.locator('section.vd a.vd-door');
    await expect(doors).toHaveCount(4);
    await doors.first().scrollIntoViewIfNeeded();
    await expect(doors.first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('bounded sections hold on mobile too', async ({ page }) => {
    await page.goto(URL);
    await expect(page.locator('.sh-city-card')).toHaveCount(8);
    const hot = await page.locator('.sh-hot-card').count();
    expect(hot).toBeLessThanOrEqual(6);
  });
});

test.describe('homepage (Visual Doors) — motion + ISR', () => {
  test('prefers-reduced-motion stops the ticker animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(URL);
    const anim = await page.evaluate(() => {
      const t = document.querySelector('.vd-ticker div') as HTMLElement;
      return getComputedStyle(t).animationName;
    });
    expect(anim).toBe('none');
  });

  test('ISR markers on the homepage; indexable with canonical', async ({ request }) => {
    const res = await request.get(URL);
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toContain('s-maxage=3600');
    const html = await res.text();
    expect(html).not.toContain('noindex');
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('href="https://www.findle.global"');
    expect(html).toContain('preconnect');
  });

  test('/redesign-preview redirects permanently to /', async ({ request }) => {
    const res = await request.get('/redesign-preview', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()['location']).toBe('/');
  });
});
