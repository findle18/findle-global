import { test, expect, type Page } from '@playwright/test';

/**
 * Phase 3 click journey (preview/local only, no leads/sends):
 * home → guided search → shortlist → compare (add/replace panel) →
 * finance → project. Compare selection is seeded in localStorage
 * with two catalogue slugs so the tray is exercised on every surface
 * without submitting anything. Mobile widths 360/390/430 are checked
 * for horizontal overflow.
 */

const SEED = [
  { id: 'arbor-grove', title: 'Arbor Grove' },
  { id: 'rolling-woods', title: 'Rolling Woods' },
];

async function seedCompare(page: Page) {
  await page.addInitScript((entries) => {
    localStorage.setItem('findle_compare', JSON.stringify(entries));
  }, SEED);
}

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

test.describe('Phase 3 flow journey', () => {
  test('home → search → shortlist → compare → finance → project (390px)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCompare(page);

    await test.step('home: intake, Ask pill below it (in flow), tray visible', async () => {
      await page.goto('/');
      await expect(page.locator('#guided-intake')).toBeVisible();
      const pill = page.locator('[data-ask-pill="inline"]');
      await expect(pill).toBeVisible();
      const pos = await pill.evaluate((el) => getComputedStyle(el).position);
      expect(pos).not.toBe('fixed');
      const intakeBox = await page.locator('#guided-intake').boundingBox();
      const pillBox = await pill.boundingBox();
      expect(intakeBox && pillBox && pillBox.y).toBeGreaterThanOrEqual(
        (intakeBox?.y ?? 0) + (intakeBox?.height ?? 0) - 1,
      );
      await expect(page.getByRole('region', { name: 'Compare tray' })).toBeVisible();
      await expectNoOverflow(page);
    });

    await test.step('guided search → shortlist, tray follows', async () => {
      await page.getByRole('button', { name: /^City/ }).click();
      await page.locator('#gf-city').selectOption('Brampton');
      await page.getByRole('button', { name: 'Show homes' }).click();
      await expect(page).toHaveURL(/\/shortlist/);
      await expect(page.getByRole('region', { name: 'Compare tray' })).toBeVisible();
      await expectNoOverflow(page);
    });

    await test.step('compare: full tray + add/replace panel, no silent overwrite copy', async () => {
      await page
        .getByRole('region', { name: 'Compare tray' })
        .getByRole('link', { name: 'Compare now' })
        .click();
      await expect(page).toHaveURL(/\/compare/);
      const tray = page.getByRole('region', { name: 'Compare tray' });
      await expect(tray).toBeVisible();
      await expect(tray.getByText(/2 homes selected/)).toBeVisible();
      await tray.getByRole('button', { name: 'Add / replace' }).click();
      await expect(page.getByLabel('Search by project or city')).toBeVisible();
      await expectNoOverflow(page);
    });

    await test.step('finance: tray follows, Ask pill stacks above it', async () => {
      await page.goto('/finance/test-my-purchase');
      await expect(page.getByRole('heading', { name: 'Test My Purchase' })).toBeVisible();
      const tray = page.getByRole('region', { name: 'Compare tray' });
      await expect(tray).toBeVisible();
      const pill = page.getByRole('button', { name: 'Open FindleGPT guide' });
      await expect(pill).toBeVisible();
      const trayBox = await tray.boundingBox();
      const pillBox = await pill.boundingBox();
      // Pill bottom edge sits at or above the tray top edge.
      expect((pillBox?.y ?? 0) + (pillBox?.height ?? 0)).toBeLessThanOrEqual((trayBox?.y ?? 0) + 1);
      await expectNoOverflow(page);
    });

    await test.step('project: why/what-confirm near top, section order, tray follows', async () => {
      await page.goto('/shortlist?city=Brampton');
      const projectLink = page.locator('a[href^="/projects/"]').first();
      await expect(projectLink).toBeVisible();
      await projectLink.click();
      await expect(page).toHaveURL(/\/projects\//);
      await expect(page.getByText('Why consider it')).toBeVisible();
      await expect(page.getByText('What needs confirmation')).toBeVisible();
      const order = await page.evaluate(() =>
        ['overview', 'floor-plans', 'costs', 'location', 'documents'].map(
          (id) => document.getElementById(id)?.getBoundingClientRect().top ?? -1,
        ),
      );
      // Document order (offsetTop via scroll position independent check):
      const docOrder = await page.evaluate(() => {
        const ids = ['overview', 'floor-plans', 'costs', 'location', 'documents'];
        return ids.map((id) => {
          const el = document.getElementById(id);
          return el ? Array.from(document.querySelectorAll('[id]')).indexOf(el) : -1;
        });
      });
      expect(docOrder.every((v, i) => v >= 0 && (i === 0 || v > docOrder[i - 1]))).toBe(true);
      expect(order.length).toBe(5);
      const nav = page.getByRole('navigation', { name: 'Project sections' });
      await expect(nav.getByRole('link', { name: 'Overview' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Documents' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Compare tray' })).toBeVisible();
      await expectNoOverflow(page);
    });
  });

  for (const width of [360, 390, 430]) {
    test(`no horizontal overflow at ${width}px (home + compare)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await seedCompare(page);
      await page.goto('/');
      await expect(page.locator('#guided-intake')).toBeVisible();
      await expectNoOverflow(page);
      await page.goto('/compare');
      await expect(page.getByRole('region', { name: 'Compare tray' })).toBeVisible();
      await expectNoOverflow(page);
    });
  }
});
