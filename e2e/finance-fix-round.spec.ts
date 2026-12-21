// e2e/finance-fix-round.spec.ts — Fix round + streamline verification
// (2026-11-06): the 6 browser defects + the admin-login root cause +
// the official logos + the streamlined 3-step flow.
//
// Guest-only except the admin-login test, which signs in as a SYNTHETIC
// admin created for this purpose (TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD);
// it is skipped without those env vars and the synthetic user is deleted
// after the round. No real leads, no live emails, no use of Sam's account.
//
// Run against a preview deploy (Supabase-dependent):
//   E2E_BASE_URL=https://<preview>.vercel.app npx playwright test e2e/finance-fix-round.spec.ts
// In the sandbox, the browser needs the egress forward proxy:
//   E2E_PROXY=http://127.0.0.1:18080 E2E_IGNORE_HTTPS_ERRORS=1
import { test, expect, type Page } from '@playwright/test';

const NGT_ID = '13e7a826-deb5-4886-aa8f-1291f6367b89';

test.use({
  // Sandbox-only: the browser reaches the internet through a local CONNECT
  // forward proxy, but localhost must bypass it (the forward proxy only
  // speaks CONNECT; plain-http localhost requests would 405).
  ...(process.env.E2E_PROXY ? { proxy: { server: process.env.E2E_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  ...(process.env.E2E_IGNORE_HTTPS_ERRORS ? { ignoreHTTPSErrors: true } : {}),
});

async function driveToStep3NGT(page: Page, collection: RegExp) {
  await page.goto(`/finance/test-my-purchase?project=${NGT_ID}`);
  await expect(page.locator('#fin-price')).toHaveValue('559990');
  await page.getByRole('radio', { name: collection }).click();
  await page.locator('#fin-start-date').fill('2026-11-06');
  await page.getByRole('button', { name: 'Continue to your plan →' }).click();
  // Down payment: 20% of $559,990 = $111,998.00 (the % field, slider and
  // $ field stay in sync — the slider itself is exercised separately
  // below, because setting it to its resting value fires no change event).
  await expect(page.locator('#fin-down-slider')).toBeVisible();
  await page.locator('#fin-down-pct').fill('20');
  await expect(page.locator('#fin-down-cents')).toHaveValue('111998');
  await expect(page.locator('#fin-down-slider')).toHaveValue('20');
  await page.locator('#fin-rate').fill('4.79');
}

test.describe('Fix round — logos', () => {
  test('official logos render in the header, footer, /finance hub and /FindleFinance', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('header img[src="/images/findle-logo-gold.jpg"]')).toBeVisible();
    await expect(page.locator('footer img[src="/images/findle-logo-gold.jpg"]')).toBeVisible();
    await page.goto('/finance');
    await expect(page.locator('img[src="/images/findle-logo-light.jpg"]').first()).toBeVisible();
    await page.goto('/FindleFinance');
    await expect(page.locator('img[src="/images/findle-logo-light.jpg"]')).toBeVisible();
    // The old invisible wordmark is gone.
    await expect(page.locator('img[src="/findlefinance2.png"]')).toHaveCount(0);
  });
});

test.describe('Fix round — intro form Commercial reset (issue 3)', () => {
  test('Commercial → Purchase → Commercial resets property type + notice', async ({ page }) => {
    await page.goto('/finance');
    await page.locator('#mortgage-help').scrollIntoViewIfNeeded();
    const commercial = page.locator('input[name="fin-enq-property-type"][value="commercial"]');
    const residential = page.locator('input[name="fin-enq-property-type"][value="residential"]');
    const notice = page.getByText('Commercial property: the residential estimates');

    await page.selectOption('#fin-enq-service', 'Commercial');
    await expect(commercial).toBeChecked();
    await expect(notice).toBeVisible();

    await page.selectOption('#fin-enq-service', 'Purchase');
    await expect(residential).toBeChecked();
    await expect(notice).toBeHidden();

    await page.selectOption('#fin-enq-service', 'Commercial');
    await expect(commercial).toBeChecked();
    await expect(notice).toBeVisible();
  });
});

test.describe('Fix round — Step 3 blank panel (issue 1)', () => {
  test('Assumptions card sizes to its content, not to the Warnings card', async ({ page }) => {
    await driveToStep3NGT(page, /Back-to-Back Towns/);
    await page.getByRole('button', { name: 'See my numbers →' }).click();
    await expect(page.getByTestId('verdict')).toBeVisible();
    const boxes = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('h3')];
      const warn = heads.find((h) => h.textContent!.includes('Warnings'))!;
      const grid = warn.closest('.grid')!;
      const [a, w] = [...grid.children].map((c) => Math.round(c.getBoundingClientRect().height));
      return { assumptions: a, warnings: w };
    });
    // The warnings list is long; the assumptions card must NOT stretch to match it.
    expect(boxes.warnings).toBeGreaterThan(800);
    expect(boxes.assumptions).toBeLessThan(400);
    expect(boxes.assumptions).toBeLessThan(boxes.warnings);
  });
});

test.describe('Fix round — header with a session (issue 5)', () => {
  async function injectSessionLinks(page: Page) {
    await page.evaluate(() => {
      const nav = document.querySelector('header nav div.hidden.md\\:flex');
      if (!nav || nav.querySelector('[data-simulated-session]')) return;
      const a = document.createElement('a');
      a.href = '/admin/add-listing';
      a.textContent = 'ADMIN';
      a.dataset.simulatedSession = '1';
      a.className = 'text-[12px] font-semibold tracking-wide uppercase text-red-600 hover:text-red-500 transition duration-300';
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'LOGOUT';
      b.dataset.simulatedSession = '1';
      b.className = 'text-[12px] font-semibold tracking-wide uppercase text-[#8a8578] hover:text-red-600 cursor-pointer transition duration-300';
      nav.appendChild(a);
      nav.appendChild(b);
    });
  }

  async function measureHeader(page: Page) {
    return page.evaluate(() => {
      const header = document.querySelector('header')!;
      const nav = document.querySelector('header nav')!;
      const items = [...document.querySelectorAll('header nav div.hidden.md\\:flex > a, header nav div.hidden.md\\:flex > button')];
      // Flex items are vertically CENTERED, so compare center-Y (one flex
      // line), not tops — the tall CTA pill and the plain text links have
      // different tops by design. Also record each text link's height: a
      // wrapped label ("Talk to Findle / Expert") would be ~2 lines tall.
      const centers = items.map((el) => {
        const r = el.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      });
      const linkHeights = items
        .filter((el) => !el.textContent!.includes('Get VIP Access'))
        .map((el) => Math.round(el.getBoundingClientRect().height));
      const cta = [...document.querySelectorAll('header nav a')].find((a) => a.textContent!.includes('Get VIP Access'))!;
      const brand = [...document.querySelectorAll('header nav span')].find((s) => s.textContent === 'Findle Global')!;
      const tagline = [...document.querySelectorAll('header nav span')].find((s) => s.textContent === 'Early Access · Maximum Value')!;
      return {
        headerH: Math.round(header.getBoundingClientRect().height),
        navH: Math.round(nav.getBoundingClientRect().height),
        centers,
        linkHeights,
        ctaH: Math.round(cta.getBoundingClientRect().height),
        navScroll: nav.scrollWidth,
        navClient: nav.clientWidth,
        taglineTop: Math.round(tagline.getBoundingClientRect().top),
        brandBottom: Math.round(brand.getBoundingClientRect().bottom),
      };
    });
  }

  for (const width of [1920, 1440]) {
    test(`signed-in header stays one clean 72px line at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await injectSessionLinks(page);
      const m = await measureHeader(page);
      // 72px nav row + the 2px gold hairline above it = 74px header.
      expect(m.navH).toBe(72);
      expect(m.headerH).toBe(74);
      // All items share one vertical center (one flex line) and no label
      // wraps to two lines (single-line height for 13px text).
      expect(Math.max(...m.centers) - Math.min(...m.centers)).toBeLessThanOrEqual(2);
      expect(Math.max(...m.linkHeights)).toBeLessThanOrEqual(24);
      expect(m.ctaH).toBeGreaterThanOrEqual(30);
      expect(m.ctaH).toBeLessThanOrEqual(48); // a normal pill, not a tall oval
      expect(m.taglineTop).toBeGreaterThanOrEqual(m.brandBottom - 1); // no overlap
      expect(m.navScroll).toBeLessThanOrEqual(m.navClient + 1);
    });
  }

  test('logged-out header stays one clean 72px line at 1920px', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto('/');
    const m = await measureHeader(page);
    expect(m.navH).toBe(72);
    expect(m.headerH).toBe(74);
    expect(Math.max(...m.centers) - Math.min(...m.centers)).toBeLessThanOrEqual(2);
    expect(Math.max(...m.linkHeights)).toBeLessThanOrEqual(24);
    expect(m.navScroll).toBeLessThanOrEqual(m.navClient + 1);
  });
});

test.describe('Fix round — chat button at narrow widths (issue 6)', () => {
  test.use({ viewport: { width: 500, height: 900 } });

  test('floating button hides while the intro form is on screen', async ({ page }) => {
    await page.goto('/finance');
    const chat = page.getByRole('button', { name: 'Chat with Findle' });
    await expect(chat).toBeVisible();
    await page.locator('#mortgage-help').scrollIntoViewIfNeeded();
    await expect(chat).toBeHidden();
    // The Name field is reachable with nothing covering it.
    await expect(page.locator('#fin-enq-name')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(chat).toBeVisible();
  });
});

test.describe('Fix round — admin login (root cause: localStorage session, cookie gate)', () => {
  const email = process.env.TEST_ADMIN_EMAIL;
  const password = process.env.TEST_ADMIN_PASSWORD;
  test.skip(!email || !password, 'needs TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD (synthetic admin)');

  test('synthetic admin signs in and lands on /admin/add-listing, then /admin/finance loads', async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('input[type="email"]', email!);
    await page.fill('input[type="password"]', password!);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/admin\/add-listing/);
    await expect(page.getByText('Add Pre-con Listing')).toBeVisible();
    // The session now lives in a cookie, which is what proxy.ts gates on.
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'))).toBe(true);
    await page.goto('/admin/finance');
    await expect(page.getByText(/automated email delivery to the provider, which is LIVE/)).toBeVisible();
  });

  test('wrong password shows an error and stays on the login page', async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('input[type="email"]', email!);
    await page.fill('input[type="password"]', 'wrong-password-0000');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByText(/AUTH FAILED|Invalid login/i).first()).toBeVisible();
  });
});

test.describe('Streamline — NGT acceptance via the new 3-step flow', () => {
  test('verdict + exact engine figures (30\' Detached, funds $150,000, 4.79%)', async ({ page }) => {
    await driveToStep3NGT(page, /30' Detached/);
    // Funds + monthly costs live behind the optional-details toggle.
    await page.getByRole('button', { name: 'Add more detail — optional ↓' }).click();
    await page.locator('#fin-funds').fill('150000');
    await page.locator('#fin-funds-date').fill('2026-11-06');
    await page.locator('#fin-tax').fill('450');
    await page.locator('#fin-condo').fill('0');
    await page.locator('#fin-util').fill('200');
    await page.locator('#fin-ins').fill('150');
    await page.locator('#fin-other-mo').fill('0');
    await page.getByRole('button', { name: 'See my numbers →' }).click();

    await expect(page.getByText('Step 3 of 3 — Your answer')).toBeVisible();
    await expect(page.getByTestId('verdict')).toContainText('You need $121,673 in cash and about $3,352 a month.');
    await expect(page.getByText('$121,672.80').first()).toBeVisible();
    await expect(page.getByText('$2,552.25').first()).toBeVisible();
    await expect(page.getByText('$100,000.00').first()).toBeVisible();
    await expect(page.getByText('2027-04-05').first()).toBeVisible();
    await expect(page.getByText('$28,327.20').first()).toBeVisible();
    // Plain meanings, not jargon.
    await expect(page.getByText('Everything you pay before you get the keys.')).toBeVisible();
    await expect(page.getByText('Closing Shield')).toHaveCount(0);
  });

  test('monthly Unknown shows the explanation + Nidhi path, not a dead end', async ({ page }) => {
    await driveToStep3NGT(page, /Back-to-Back Towns/);
    await page.getByRole('button', { name: 'See my numbers →' }).click();
    await expect(page.getByText(/full monthly figure is unknown — not \$0/)).toBeVisible();
    await page.getByRole('button', { name: 'Ask Nidhi for the full monthly picture →' }).click();
    await expect(page.getByText('Want Nidhi to check this for you?')).toBeVisible();
    await expect(page.locator('#fin-enq-service')).toBeVisible();
  });

  test('intro step is optional and consent-gated', async ({ page }) => {
    await driveToStep3NGT(page, /Back-to-Back Towns/);
    await page.getByRole('button', { name: 'See my numbers →' }).click();
    // Collapsed by default — no consent checkbox in view until opened.
    await expect(page.locator('#fin-enq-service')).toHaveCount(0);
    await page.getByRole('button', { name: 'Ask Nidhi to review →' }).click();
    await expect(page.locator('#fin-enq-service')).toBeVisible();
    // Consent checkbox is present and unchecked by default.
    const consent = page.locator('input[type="checkbox"]').first();
    await expect(consent).not.toBeChecked();
  });

  test('down-payment slider moves the $ and % fields and the live totals', async ({ page }) => {
    await page.goto(`/finance/test-my-purchase?project=${NGT_ID}`);
    await page.getByRole('radio', { name: /Back-to-Back Towns/ }).click();
    await page.getByRole('button', { name: 'Continue to your plan →' }).click();
    const slider = page.locator('#fin-down-slider');
    await expect(slider).toBeVisible();
    await expect(slider).toHaveValue('20');
    await expect(page.locator('#fin-down-live')).toContainText('Not set yet');
    // Real keyboard interaction (a click would position the slider by
    // click-point, not by step): focus, left to 19%, then right to 20%.
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#fin-down-cents')).toHaveValue('106398.1');
    await expect(page.locator('#fin-down-pct')).toHaveValue('19');
    await expect(page.locator('#fin-down-live')).toContainText('19% of $559,990.00');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#fin-down-cents')).toHaveValue('111998');
    await expect(page.locator('#fin-down-live')).toContainText('20% of $559,990.00');
    // Live totals follow the slider: cash needed appears without leaving Step 2.
    await expect(page.getByText(/With this down payment, you need about \$121,673 in cash/)).toBeVisible();
  });
});
