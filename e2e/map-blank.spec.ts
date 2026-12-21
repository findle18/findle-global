import { test, expect } from '@playwright/test';

// Dec 16, 2026 blank-map regression: homepage map must render tiles +
// pins, not a grey box. Pixel-variance check catches blank canvas even
// when the DOM looks fine.
test('homepage map renders tiles and pins (not blank grey)', async ({ page }) => {
  await page.goto('/');
  const map = page.locator('.hm-map');
  await map.scrollIntoViewIfNeeded();
  await expect(map.locator('canvas')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(8_000);
  const shot = await map.screenshot();
  // Count distinct byte values as a cheap variance proxy: a blank grey
  // canvas compresses to a tiny, low-variety PNG.
  expect(shot.length).toBeGreaterThan(20_000);
  expect(new Set(shot).size).toBeGreaterThan(120);
});
