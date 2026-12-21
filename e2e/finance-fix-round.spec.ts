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
    // SharedNav + FuturisticFooter now carry the constellation logo
    // (/assets/findle-logo.webp); the old gold jpg header/footer logo
    // is no longer rendered on the homepage.
    await expect(page.locator('header img[src="/assets/findle-logo.webp"]')).toBeVisible();
    await expect(page.locator('footer img[src="/assets/findle-logo.webp"]')).toBeVisible();
    await page.goto('/finance');
    await expect(page.locator('img[src="/images/findle-logo-light.jpg"]').first()).toBeVisible();
    // /FindleFinance 301-redirects to /finance/mortgages, which still
    // renders the light logo.
    await page.goto('/FindleFinance');
    await expect(page).toHaveURL(/\/finance\/mortgages$/);
    await expect(page.locator('img[src="/images/findle-logo-light.jpg"]').first()).toBeVisible();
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
    // The warnings list is the taller card (437px in the Dec 21 run —
    // the list is shorter than the old >800px); the assumptions card
    // must NOT stretch to match it (items-start grid).
    expect(boxes.warnings).toBeGreaterThan(300);
    expect(boxes.assumptions).toBeLessThan(400);
    expect(boxes.assumptions).toBeLessThan(boxes.warnings);
  });
});

test.describe('Fix round — header with a session (issue 5)', () => {
  // The legacy SiteNavbar (72px row, "Get VIP Access" pill, ADMIN/LOGOUT
  // session links) is gone: every surface now renders SharedNav — the
  // Four Doors + Saved Homes + Sign in + Call Sales pill in one row
  // (~61px tall at desktop widths, measured Dec 21). There is no
  // session-link slot any more, so the signed-in case simulates two
  // extra door links to prove the row still holds one clean line.
  async function injectSessionLinks(page: Page) {
    await page.evaluate(() => {
      const doors = document.querySelector('header .sn-doors');
      if (!doors || doors.querySelector('[data-simulated-session]')) return;
      for (const label of ['ADMIN', 'LOGOUT']) {
        const a = document.createElement('a');
        a.href = '/admin/add-listing';
        a.textContent = label;
        a.dataset.simulatedSession = '1';
        a.className = 'sn-door';
        a.style.cssText =
          'padding:8px 10px;font-weight:750;font-size:14px;color:#40536B;text-decoration:none;white-space:nowrap';
        doors.appendChild(a);
      }
    });
  }

  async function measureHeader(page: Page) {
    return page.evaluate(() => {
      const header = document.querySelector('header')!;
      const nav = document.querySelector('header nav')!;
      const items = [...document.querySelectorAll('header .sn-doors > a, header .sn-call')];
      // Flex items are vertically CENTERED, so compare center-Y (one
      // flex line), not tops. Also record each item's height: a
      // wrapped label would be ~2 lines tall.
      const centers = items.map((el) => {
        const r = el.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      });
      const linkHeights = items.map((el) => Math.round(el.getBoundingClientRect().height));
      return {
        headerH: Math.round(header.getBoundingClientRect().height),
        navH: Math.round(nav.getBoundingClientRect().height),
        centers,
        linkHeights,
        navScroll: nav.scrollWidth,
        navClient: nav.clientWidth,
        docScroll: document.documentElement.scrollWidth,
        docClient: document.documentElement.clientWidth,
      };
    });
  }

  function expectOneCleanLine(m: Awaited<ReturnType<typeof measureHeader>>) {
    // One SharedNav row: ~61px at desktop widths (54px min-height row
    // + borders), never the old 72px navbar or a wrapped second line.
    expect(m.navH).toBeGreaterThanOrEqual(54);
    expect(m.navH).toBeLessThanOrEqual(64);
    expect(m.headerH).toBe(m.navH);
    expect(Math.max(...m.centers) - Math.min(...m.centers)).toBeLessThanOrEqual(2);
    expect(Math.max(...m.linkHeights)).toBeLessThanOrEqual(44);
    expect(m.navScroll).toBeLessThanOrEqual(m.navClient + 1);
    expect(m.docScroll).toBeLessThanOrEqual(m.docClient + 1);
  }

  for (const width of [1920, 1440]) {
    test(`signed-in header stays one clean line at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await injectSessionLinks(page);
      expectOneCleanLine(await measureHeader(page));
    });
  }

  test('logged-out header stays one clean line at 1920px', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto('/');
    expectOneCleanLine(await measureHeader(page));
  });
});

test.describe('Fix round — chat button at narrow widths (issue 6)', () => {
  test.use({ viewport: { width: 500, height: 900 } });

  test('FindleGPT pill stays visible and the intro form stays reachable', async ({ page }) => {
    // The old ChatWidget ("Chat with Findle", which hid while
    // #mortgage-help was on screen) has been replaced by the FindleGPT
    // pill ("Open FindleGPT guide"), which does NOT hide over the intro
    // form. Assert current behaviour plus the issue-6 intent: the Name
    // field is reachable and fillable with nothing covering it.
    await page.goto('/finance');
    const chat = page.getByRole('button', { name: 'Open FindleGPT guide' });
    await expect(chat).toBeVisible();
    await page.locator('#mortgage-help').scrollIntoViewIfNeeded();
    await expect(chat).toBeVisible();
    const name = page.locator('#fin-enq-name');
    await name.scrollIntoViewIfNeeded();
    await expect(name).toBeVisible();
    // Fill performs Playwright's hit-target check — it fails if the
    // floating pill covers the field.
    await name.fill('Test Visitor');
    await expect(name).toHaveValue('Test Visitor');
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

    await expect(page.getByText('Step 3 of 3 — Your estimate')).toBeVisible();
    await expect(page.getByTestId('verdict')).toContainText('You need $121,673 in cash and about $3,352 a month.');
    await expect(page.getByText('$121,672.80').first()).toBeVisible();
    await expect(page.getByText('$2,552.25').first()).toBeVisible();
    await expect(page.getByText('$100,000.00').first()).toBeVisible();
    // The 30' schedule is now published as a window, not dated
    // instalments: no resolved due date is shown (the old spec
    // expected a computed 2027-04-05).
    await expect(
      page.getByText('Within 150 days of signing — exact day per instalment not published').first(),
    ).toBeVisible();
    await expect(page.getByText('$28,327.20').first()).toBeVisible();
    // Plain meanings, not jargon.
    await expect(page.getByText('Everything you pay before you get the keys — down payment plus closing costs. Excludes the reserve.')).toBeVisible();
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
    // Picking a project seeds the disclosed 20% example down payment,
    // so the live line starts set (it used to read "Not set yet").
    await expect(page.locator('#fin-down-live')).toContainText('$111,998.00 · 20% of $559,990.00');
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
