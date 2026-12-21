import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Accessibility checks (axe-core) — QA Stage 3.
 *
 * Policy: violations are RECORDED, not failed on. These pages carry
 * pre-existing violations this workstream did not introduce; failing the
 * suite on them would block unrelated work. The full violation list is
 * written to e2e/a11y-violations.json on every run and summarised in the
 * test output. A future pass can flip individual pages to fail-on-violation
 * once the recorded findings are triaged and fixed.
 */
const PAGES: Array<{ name: string; url: string; ready: string }> = [
  { name: 'homepage', url: '/', ready: 'main' },
  { name: 'directory', url: '/directory', ready: 'text=projects' },
  {
    name: 'detail',
    url: '/directory/c21-60586363-57f7-4527-87b7-82217f744ea8',
    ready: 'text=Heritage Heights',
  },
  // The ask input is labelled "FindleGPT" (app/ask/page.tsx, verified
  // Dec 21, 2026 — the old "Ask Findle" label no longer exists, which
  // made this scan time out and record a scan error instead of scanning).
  { name: 'ask', url: '/ask', ready: 'input[aria-label="FindleGPT"]' },
  // /my-move 308-redirects to /my (My Findle) since Nov 26, 2026; scan
  // the canonical page, not the redirect.
  { name: 'my-findle', url: '/my', ready: 'text=My Findle' },
];

type ViolationSummary = {
  page: string;
  url: string;
  violationCount: number;
  scanError?: string;
  violations: Array<{
    id: string;
    impact: 'minor' | 'moderate' | 'serious' | 'critical' | null | undefined;
    description: string;
    nodes: number;
    sampleTargets: string[];
  }>;
};

test.describe('Accessibility — axe-core (recorded, not failed on)', () => {
  test('axe scan: homepage, directory, detail, ask, my-findle', async ({ page }) => {
    const results: ViolationSummary[] = [];

    for (const p of PAGES) {
      await test.step(`scan ${p.name} (${p.url})`, async () => {
        try {
          await page.goto(p.url);
          await page.locator(p.ready).first().waitFor({ timeout: 30_000 });
          const scan = await new AxeBuilder({ page }).analyze();
          results.push({
            page: p.name,
            url: p.url,
            violationCount: scan.violations.length,
            violations: scan.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              description: v.description,
              nodes: v.nodes.length,
              sampleTargets: v.nodes.slice(0, 3).flatMap((n) => n.target as string[]),
            })),
          });
          console.log(
            `[a11y] ${p.name}: ${scan.violations.length} violation(s) — ` +
              (scan.violations.map((v) => `${v.id}(${v.nodes.length})`).join(', ') || 'none'),
          );
        } catch (err) {
          // A page failing to load/scan is recorded, not fatal to the other
          // pages — the JSON below must still be written.
          const msg = err instanceof Error ? err.message : String(err);
          results.push({ page: p.name, url: p.url, violationCount: -1, scanError: msg, violations: [] });
          console.log(`[a11y] ${p.name}: SCAN FAILED — ${msg}`);
        }
      });
    }

    writeFileSync(
      join(process.cwd(), 'e2e', 'a11y-violations.json'),
      JSON.stringify({ scannedAt: new Date().toISOString(), results }, null, 2),
    );

    const total = results.reduce((n, r) => n + Math.max(0, r.violationCount), 0);
    const failedScans = results.filter((r) => r.scanError).map((r) => r.page);
    test.info().annotations.push({
      type: 'a11y-violations',
      description: `Total ${total} axe violations across ${results.length} pages (recorded in e2e/a11y-violations.json, suite not failed on pre-existing findings).${failedScans.length ? ` Scans failed on: ${failedScans.join(', ')}.` : ''}`,
    });
    console.log(`[a11y] TOTAL violations: ${total} across ${results.length} pages`);
    // Deliberately no assertion on violations — see header. The scan itself
    // must complete; a page failing to load/scan is a real failure, not a
    // recorded finding (a stale ready-selector previously hid behind this).
    expect(results.length).toBe(PAGES.length);
    expect(failedScans).toEqual([]);
  });
});
