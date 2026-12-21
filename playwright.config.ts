import { defineConfig } from '@playwright/test';

/**
 * Findle.global E2E — Playwright config (QA Stage 3).
 *
 * Chromium project only for this run (Firefox/WebKit explicitly out of scope).
 * Tests run against the LOCAL production build on port 3100 — never the live
 * site, never production data.
 *
 * PREREQUISITE: run `npm run build` first. The webServer below starts
 * `next start` against the existing .next production build; it does NOT
 * build for you. If no build exists, the server fails to start and every
 * test fails fast with a clear error.
 *
 * DEV-SERVER FALLBACK: if the production build is broken (see QA Stage 3
 * report — `npm run build` currently fails on a pre-existing type error in
 * app/blogs/page.tsx), start a dev server yourself on another port and point
 * the suite at it, e.g.:
 *   (PORT=3101 npx next dev -p 3101 > /tmp/qa-dev3101.log 2>&1 &)
 *   E2E_BASE_URL=http://localhost:3101 npm run test:e2e
 * With reuseExistingServer, Playwright reuses the already-running server
 * and never invokes the `next start` command. Results from a dev server
 * must be labelled provisional and re-run against the production build.
 *
 * Safety rules (QA Stage 3 mandate):
 * - Synthetic data only (e.g. test+qa@example.com). No real leads, no live
 *   emails, no use of Sam's real admin account.
 * - Tests that would write to the LIVE Supabase tables (leads, auth users)
 *   are test.skip()ed with the reason recorded — see journey-c / journey-d.
 */
const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3100';
const PORT = new URL(BASE_URL).port || '3100';
export default defineConfig({
  testDir: './e2e',
  // CI: 4 workers (runner cores) — serial E2E exceeded the 30m job
  // timeout on its first run Dec 21, 2026 (~168 tests, retries on).
  fullyParallel: true,
  workers: process.env.CI ? 4 : 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI
    ? [['github'], ['list'], ['html', { open: 'never', outputFolder: 'e2e/playwright-report' }]]
    : [['list'], ['html', { open: 'never', outputFolder: 'e2e/playwright-report' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
  webServer: {
    // Serves the local production build. Requires `npm run build` first.
    command: `npx next start -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
