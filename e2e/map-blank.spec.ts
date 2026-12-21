import { test, expect } from '@playwright/test';

// Dec 16, 2026 blank-map regression: the map must render tiles + pins,
// not a grey box. Pixel-variance check catches blank canvas even when
// the DOM looks fine.
//
// Current surface (Dec 21, 2026): the homepage no longer renders a map
// (SimpleHome/VisualDoorsHero replaced CinematicLanding, the only
// HomeMap consumer — `.hm-map` is gone from /). The live map is the
// directory map view (/directory?view=map, NpMap, OpenFreeMap tiles),
// so the regression check runs there.
//
// Env note: tiles come from tiles.openfreemap.org. In a sandbox whose
// browser has no egress to that host, NpMap's paint watchdog falls
// back to list view with a "Map could not load" notice — that is an
// environment block, not a blank-map defect, so the test skips with
// the tile-failure evidence (CI, with egress, runs it for real).
test('directory map renders tiles and pins (not blank grey)', async ({ page }) => {
  const tileFailures: string[] = [];
  page.on('requestfailed', (req) => {
    if (req.url().includes('openfreemap.org')) {
      tileFailures.push(`${req.url()} — ${req.failure()?.errorText}`);
    }
  });

  await page.goto('/directory?view=map&city=brampton');

  // Wait for either a real paint (loading overlay clears only after
  // NpMap's watchdog sees canvas + tiles + rendered features) or the
  // explicit could-not-load fallback/notice. The map element can be
  // replaced by the fallback mid-wait, so poll state instead of
  // holding a locator across the transition.
  const loading = page.getByText('Loading map…');
  const fallback = page.getByText(/Map could not load/);
  const state = await expect
    .poll(
      async () => {
        if (await fallback.isVisible().catch(() => false)) return 'fallback';
        const canvas = page.locator('.np-map-wrap canvas').first();
        if (
          (await canvas.isVisible().catch(() => false)) &&
          !(await loading.isVisible().catch(() => false))
        ) {
          return 'painted';
        }
        return 'loading';
      },
      { timeout: 45_000 },
    )
    .not.toBe('loading')
    .then(async () =>
      (await fallback.isVisible().catch(() => false)) ? 'fallback' : 'painted',
    );

  if (state === 'fallback') {
    test.skip(
      tileFailures.length > 0,
      `Map tiles unreachable from this browser (${tileFailures[0]}). Re-run in CI.`,
    );
    // Fallback with no tile failure is a real defect: fail loudly.
    throw new Error('Map fell back to list view with no tile request failure recorded.');
  }

  const map = page.locator('.np-map-wrap').first();
  await map.scrollIntoViewIfNeeded();
  await page.waitForTimeout(3_000);
  const shot = await map.screenshot();
  // Count distinct byte values as a cheap variance proxy: a blank grey
  // canvas compresses to a tiny, low-variety PNG.
  expect(shot.length).toBeGreaterThan(20_000);
  expect(new Set(shot).size).toBeGreaterThan(120);
});
