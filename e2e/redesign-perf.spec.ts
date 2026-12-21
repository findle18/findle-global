// Findle Demo 2 perf-fix checks (map-ai-performance-plan Part 2a + Part 4).
// Runs against the LOCAL production build on port 3100 — never the live site.
// Covers: pin cap + note, mobile clustering + tap targets, list trim +
// Show more, Explore wiring (budget/chips/select), a11y guards (skip link,
// focus, aria states, reduced motion), and ISR markers.
// Stage 3 go-live (2026-11-11): the redesign is the homepage now, so the
// checks target / (they previously targeted /redesign-preview), the
// noindex assertion became an indexable+canonical assertion, and the old
// "homepage 200" check became a /redesign-preview → / redirect check.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const URL = '/';

test.describe('redesign homepage perf fix — desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('pins capped at 120 with cap note; list trimmed to 30 + Show more', async ({ page }) => {
    await page.goto(URL);
    await expect(page.locator('[data-pin]')).toHaveCount(120);
    await expect(page.locator('[data-pin-note]')).toContainText('Showing 120 of 393');
    await expect(page.locator('.xlist [data-row]')).toHaveCount(30);
    const more = page.locator('[data-show-more]');
    await expect(more).toBeVisible();
    await expect(more).toContainText('90 remaining');
    // No clustering on desktop.
    await expect(page.locator('[data-cluster]')).toHaveCount(0);
  });

  test('Show more reveals rows in batches until exhausted', async ({ page }) => {
    await page.goto(URL);
    await page.locator('#explore').scrollIntoViewIfNeeded();
    const more = page.locator('[data-show-more]');
    await more.click();
    await expect(page.locator('.xlist [data-row]')).toHaveCount(60);
    await expect(more).toContainText('60 remaining');
    await more.click();
    await expect(page.locator('.xlist [data-row]')).toHaveCount(90);
    await more.click();
    await expect(page.locator('.xlist [data-row]')).toHaveCount(120);
    await expect(more).toHaveCount(0);
  });

  test('Explore wiring: budget slider, chips, pin select fill the map card', async ({ page }) => {
    await page.goto(URL);
    await page.locator('#explore').scrollIntoViewIfNeeded();
    const summary = page.locator('[data-summary]');
    await expect(summary).not.toBeEmpty({ timeout: 15000 });
    await expect(summary).toContainText('projects start at $1,000,000 or less');
    const slider = page.locator('[data-budget]');
    await slider.fill('500000');
    await expect(summary).toContainText('$500,000');
    // Status chip filters + aria-pressed.
    const selling = page.locator('[data-filter="selling"]');
    await selling.click();
    await expect(selling).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'false');
    // Pin click fills the map card.
    await page.locator('[data-filter="all"]').click();
    await slider.fill('1500000');
    const firstVisible = page.locator('.pins [data-pin]:not(.is-off)').first();
    await firstVisible.click();
    await expect(page.locator('[data-map-card]')).not.toBeEmpty();
    await expect(page.locator('[data-map-card] .mc-link')).toHaveAttribute('href', /\/projects\//);
  });

  test('a11y guards: skip link first, axe clean on the explore section', async ({ page }) => {
    await page.goto(URL);
    // Wait for hydration (RedesignClient adds .js on mount) before Tab.
    await page.waitForFunction(() => document.querySelector('.rd-preview')?.classList.contains('js'), null, { timeout: 15000 });
    // Skip link is the first tab stop.
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.className);
    expect(String(focused)).toContain('skip');
    await expect(page.locator('a.skip')).toBeFocused();
    // Chips carry aria-pressed; icon buttons carry aria-labels.
    await expect(page.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
    const iconBtns = page.locator('.rd-preview button[aria-label]');
    expect(await iconBtns.count()).toBeGreaterThan(0);
    // Axe on the whole page (violations recorded, not failed — same policy
    // as e2e/a11y.spec.ts), but the explore section must have zero
    // critical/serious violations.
    const results = await new AxeBuilder({ page }).include('#explore').analyze();
    const bad = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(bad).toEqual([]);
  });
});

test.describe('redesign homepage perf fix — mobile 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('pins cluster on mobile; tap targets >=24px apart; cluster expands to a list', async ({ page }) => {
    await page.goto(URL);
    await page.locator('#explore').scrollIntoViewIfNeeded();
    // Wait for the lazy Explore wiring (near-viewport init).
    await expect(page.locator('[data-cluster]').first()).toBeVisible({ timeout: 15000 });
    const clusterCount = await page.locator('[data-cluster]').count();
    expect(clusterCount).toBeGreaterThan(0);
    // Every visible pin/cluster button centre is >=24px from every other.
    const minGap = await page.evaluate(() => {
      const els = [...document.querySelectorAll('.pins .pin:not([hidden])')] as HTMLElement[];
      const centres = els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      let min = Infinity;
      for (let i = 0; i < centres.length; i++)
        for (let j = i + 1; j < centres.length; j++)
          min = Math.min(min, Math.hypot(centres[i].x - centres[j].x, centres[i].y - centres[j].y));
      return { n: centres.length, min };
    });
    expect(minGap.n).toBeGreaterThan(0);
    expect(minGap.min).toBeGreaterThanOrEqual(24);
    // Tap a cluster: expands to a list of project links in the map card.
    const cluster = page.locator('[data-cluster]').first();
    const label = await cluster.getAttribute('aria-label');
    expect(label).toMatch(/projects near/);
    await cluster.click();
    await expect(cluster).toHaveAttribute('aria-expanded', 'true');
    const card = page.locator('[data-map-card]');
    await expect(card.locator('.mc-cluster li a').first()).toHaveAttribute('href', /\/projects\//);
    // Tap again collapses.
    await cluster.click();
    await expect(cluster).toHaveAttribute('aria-expanded', 'false');
  });

  test('list trim + Show more work on mobile', async ({ page }) => {
    await page.goto(URL);
    await page.locator('#explore').scrollIntoViewIfNeeded();
    // Wait for the lazy Explore wiring (chunk loads on proximity).
    await expect(page.locator('[data-summary]')).not.toBeEmpty({ timeout: 15000 });
    await expect(page.locator('.xlist [data-row]')).toHaveCount(30);
    await page.locator('[data-show-more]').click();
    await expect(page.locator('.xlist [data-row]')).toHaveCount(60);
  });
});

test.describe('redesign homepage perf fix — motion + ISR', () => {
  test('prefers-reduced-motion respected from first load', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(URL);
    const anim = await page.evaluate(() => {
      const t = document.querySelector('.marquee-track') as HTMLElement;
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
    expect(html).toContain('dtmgulknjiogxnrcutgl.supabase.co');
  });

  test('/redesign-preview redirects permanently to /', async ({ request }) => {
    const res = await request.get('/redesign-preview', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()['location']).toBe('/');
  });
});
