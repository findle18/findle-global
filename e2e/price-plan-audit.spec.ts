// e2e/price-plan-audit.spec.ts — Price & Floor Plan Audit (2026-11-27).
//
// Runs against the preview URL (E2E_BASE_URL) or the local production
// build. Assertions are on REAL live surfaces the audit flags:
//   (a) a Sold Out project still advertises its price on the project page
//       (Classic Drive, $1,579,900 — real, verified in the inspect);
//   (b) Rolling Woods' banded price renders as "from the $600,000s" on
//       the project page while /compare shows no monthly cost ("—");
//   admin gate: the audit API rejects unauthenticated calls (401) and
//       the admin page redirects to /admin/login without a session.
// The admin dashboard itself is NOT exercised here (no admin session
// in scope — only Sam's own AIs touch Findle admin); it is verified by
// code + unit test + the seeded first-run data in 02-build.md.
// No test writes to any live table. Screenshots land in
// ~/workspace/findle-qa/price-plan-audit-2026-11-26/.
//
// Sandbox note: same as e2e/help-me-choose.spec.ts — the VM's egress
// proxy needs preemptive Proxy-Authorization on CONNECT, so the spec
// routes the browser through the test-only forwarder /tmp/hmc-proxy.mjs
// (HMC_PROXY_SERVER, default http://127.0.0.1:8899).

import { test, expect } from '@playwright/test';

const PROXY_SERVER = process.env.HMC_PROXY_SERVER || 'http://127.0.0.1:8899';
test.use({
  proxy: { server: PROXY_SERVER, bypass: 'localhost,127.0.0.1' },
});

const SHOT = '/home/hatch/workspace/findle-qa/price-plan-audit-2026-11-26';

test('audit API rejects unauthenticated calls (401)', async ({ request }) => {
  const res = await request.get('/api/admin/price-plan-audit');
  expect(res.status()).toBe(401);
});

test('admin audit page redirects to login without a session', async ({ page }) => {
  await page.goto('/admin/price-plan-audit');
  await expect(page).toHaveURL(/\/admin\/login/);
});

// Case (a) — REAL: Classic Drive is Sold Out and still shows $1,579,900.
test('(a) sold-out project page still advertises its price', async ({ page }) => {
  await page.goto('/projects/classic-drive-brampton-branthaven');
  await expect(page.locator('body')).toContainText('$1,579,900');
  await expect(page.locator('body')).toContainText(/sold out/i);
  await page.screenshot({ path: `${SHOT}/case-a-sold-out-classic-drive.png`, fullPage: false });
});

// Case (b) — REAL: Rolling Woods band price on the project page;
// /compare shows no monthly cost for the banded row.
test('(b) banded price renders as a band; compare shows no monthly cost', async ({ page }) => {
  await page.goto('/projects/rolling-woods-brampton');
  await expect(page.locator('body')).toContainText(/\$600,000s/);
  await page.goto('/compare?ids=c21-f1157cb0-cdc2-447c-9741-371cf43e5cea');
  await expect(page.locator('body')).toContainText('Rolling Woods');
  // Monthly cost (est.) is "—" for a banded price: the exact-only rule
  // refuses the band floor as a price.
  await expect(page.locator('body')).toContainText('—');
  await page.screenshot({ path: `${SHOT}/case-b-rolling-woods-compare.png`, fullPage: false });
});

// Pilot project pages render their headline prices (the values the audit
// reconciles against builder evidence).
test('pilot project pages render headline prices', async ({ page }) => {
  await page.goto('/projects/heritage-heights-brampton');
  await expect(page.locator('body')).toContainText('$799,990');
  await page.goto('/projects/parkside-heights-brampton');
  await expect(page.locator('body')).toContainText('$759,990');
  await page.goto('/projects/maya-towns-brampton');
  await expect(page.locator('body')).toContainText('$619,990');
});
