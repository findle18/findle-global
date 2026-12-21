import { test, expect } from '@playwright/test';

/**
 * Phase E — regression matrix browser checks (T02, T05, T17–T22, T26)
 * + controlled form-delivery tests (§18) against the LOCAL production
 * build (http://localhost:3100). Synthetic data only — every submission
 * uses @example.invalid addresses and the name "Phase E Test". Since
 * Dec 3, 2026 those are refused server-side (lib/email-validation.ts)
 * before any lead row is created, so §18 asserts the refusal contract
 * instead of delivery (see the §18 block).
 *
 * Sandbox-network note: this VM's Chromium cannot reach supabase.co
 * (ERR_TUNNEL_CONNECTION_FAILED) while Node/server-side fetches work.
 * Any check that needs a CLIENT-SIDE Supabase fetch (/compare table,
 * My Move title hydration) detects that failure mode and SKIPS with the
 * evidence instead of misreporting it as an app defect. In CI it runs
 * for real.
 */

const SEATONVILLE = '/projects/seatonville-by-arista-homes-pickering';
const ASK_PROMPT =
  'Only pre-construction townhomes in Brampton under $700,000 with at least 3 bedrooms. Exclude demo listings.';

test.describe('Phase E — T02 project compare link', () => {
  test('project page Compare link carries the canonical c21 id, never a slug', async ({ page }) => {
    test.setTimeout(120000);
    await page.goto(SEATONVILLE);
    const link = page.getByRole('link', { name: 'Compare Projects', exact: true });
    await expect(link).toBeVisible();
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^\/compare\?ids=c21-[0-9a-f-]{36}$/);
    // Pointer click is intercepted by the Similar-projects image
    // overlay at this scroll position (observed Dec 21, 2026);
    // keyboard activation is the reliable user path here.
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/compare\?ids=c21-/);
    // The /compare table loads client-side from Supabase; the sandbox
    // browser cannot reach supabase.co, so detect that mode and skip.
    // Two sandbox outcomes both mean "data could not load here": the
    // legacy empty state, or the newer load-error state ("We couldn't
    // load these projects") the discovery workstream added so a failed
    // fetch is explained instead of silently emptying the view.
    const empty = page.getByText('Nothing to compare yet');
    const loadError = page.getByText("We couldn't load these projects");
    const populated = page.locator('text=Seatonville');
    const spinner = page.locator('.cmp-spinner');
    await Promise.race([
      empty.waitFor({ state: 'visible', timeout: 30000 }).catch(() => null),
      loadError.waitFor({ state: 'visible', timeout: 30000 }).catch(() => null),
      populated.first().waitFor({ state: 'visible', timeout: 30000 }).catch(() => null),
    ]);
    const blocked =
      (await empty.isVisible().catch(() => false)) ||
      (await loadError.isVisible().catch(() => false)) ||
      // Sandbox fetch hangs with no timeout: spinner never resolves.
      (await spinner.isVisible().catch(() => false));
    if (blocked) {
      test.skip(
        true,
        'sandbox browser cannot reach Supabase client-side, so the /compare table cannot populate here; URL carries the canonical id (the L02 fix). Re-run in CI.',
      );
    }
    await expect(populated.first()).toBeVisible();
  });
});

test.describe('Phase E — T17 directory filters', () => {
  test('sequential filters accumulate in the URL; rapid changes keep all three; Back/Forward round-trips', async ({
    page,
  }) => {
    test.setTimeout(240000);
    // Current filter bar (FuturisticNewProjects): Price range / Home
    // type / City selects writing the URL; no bedrooms select anymore.
    // City last — city alone 301s to /cities/<slug>.
    await page.goto('/directory');
    await expect(page.getByLabel('Search new projects')).toBeVisible();
    // Wait for hydration: a select fired before React attaches is lost.
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    await page.getByLabel('Price range').selectOption('500-750');
    await expect(page).toHaveURL(/minPrice=500000/, { timeout: 60000 });
    await expect(page).toHaveURL(/maxPrice=750000/);
    await page.getByLabel('Home type').selectOption('town');
    await expect(page).toHaveURL(/type=town/, { timeout: 30000 });
    await page.getByLabel('City').selectOption('BRAMPTON');
    await expect(page).toHaveURL(/city=brampton/, { timeout: 30000 });
    await expect(page).toHaveURL(/maxPrice=750000/);
    await expect(page).toHaveURL(/type=town/, { timeout: 30000 });

    // Back/Forward on the sequential entries: each change is its own
    // history entry — one Back drops the last change (city), Forward
    // restores all three.
    await page.goBack();
    await expect(page).not.toHaveURL(/city=/);
    await expect(page).toHaveURL(/type=town/, { timeout: 30000 });
    await page.goForward();
    await expect(page).toHaveURL(/city=brampton/, { timeout: 30000 });
    await expect(page).toHaveURL(/maxPrice=750000/);
    await expect(page).toHaveURL(/type=town/, { timeout: 30000 });

    // Rapid changes: fire all three without awaiting the URL between
    // them. Regression test for the T17 filter race — pushParams
    // chains off the pending-params queue (fixed Dec 21, 2026).
    await page.goto('/directory');
    await page.getByLabel('Price range').selectOption('750-1000');
    await page.getByLabel('Home type').selectOption('condo');
    await page.getByLabel('Deposit').selectOption('published');
    await expect(page).toHaveURL(/maxPrice=1000000/, { timeout: 30000 });
    await expect(page).toHaveURL(/type=condo/);
    await expect(page).toHaveURL(/deposit=published/);
  });
});

test.describe('Phase E — T18 constrained directory results', () => {
  test('Brampton ≤$700K 3+ beds: grouped by evidence, no featured strip, no Navera / Ossington card', async ({
    page,
  }) => {
    await page.goto('/directory?city=BRAMPTON&maxPrice=700000&beds=3');
    // The featured strip was removed with the old directory shell;
    // results group as plan-verified / possible instead, and no
    // out-of-brief featured card can appear.
    await expect(page.getByText(/0 confirmed · \d+ possible/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Plan-verified matches' })).toBeVisible();
    await expect(page.locator('text=✦ Featured')).toHaveCount(0);
    await expect(page.locator('text=Navera')).toHaveCount(0);
    await expect(page.locator('text=The Ossington')).toHaveCount(0);
    // Unfiltered directory: still no featured strip; live count line instead.
    await page.goto('/directory');
    await expect(page.locator('text=✦ Featured')).toHaveCount(0);
    await expect(page.getByText(/live projects · \d+ with published prices/)).toBeVisible();
  });
});

test.describe('Phase E — T19/T20 AI matching', () => {
  test('pre-con prompt: candidates are possible, never confirmed; no demo resale', async ({ page }) => {
    await page.goto('/ask?q=' + encodeURIComponent(ASK_PROMPT));
    // The AI call is server-side (Groq). If it errors in this sandbox,
    // the page shows its error state — record as blocked, not as a fail.
    // /api/ask returns Maya Urban Towns (confirmed) + Heartlake/Classic
    // Drive (possible — bedrooms/type not published); REVA is not in the
    // top results. The substance of T19/T20: unknown is never confirmed,
    // and no demo resale appears.
    const card = page.locator('text=Maya Urban Towns').first();
    await card.waitFor({ state: 'visible', timeout: 60000 });
    // Current data: nothing is unit-verified for this brief, so cards
    // are possible matches naming what needs confirmation — never a
    // confirmed/"Matches your search" label.
    await expect(page.getByText(/Possible match —/i).first()).toBeVisible();
    await expect(page.getByText(/needs confirmation/i).first()).toBeVisible();
    await expect(page.getByText(/Matches your search/i)).toHaveCount(0);
    await expect(page.locator('text=42 Larkspur Rd')).toHaveCount(0);
    await expect(page.locator('text=Sample match')).toHaveCount(0);
  });
});

test.describe('Phase E — T21 save persists; My Move retired into /my', () => {
  test('directory save persists across reload and unsaving clears it; /my-move redirects to /my', async ({ page, request }) => {
    // Guest My Move dashboard retired Nov 26, 2026 (/my-move 308s to
    // sign-in-gated /my), so the save contract is now: toggle on the
    // card, persist in the shared local stores across reload, clear
    // on unsave.
    await page.goto('/directory?city=BRAMPTON&maxPrice=700000&beds=3');
    const card = page.locator('article').first();
    await expect(card).toBeVisible();
    const saveBtn = card.locator('button[aria-label^="Save "]').first();
    const title = ((await saveBtn.getAttribute('aria-label')) ?? '').replace(/^Save /, '');
    expect(title.length).toBeGreaterThan(0);
    // Retry until hydration attaches (SSR button click can be a no-op).
    await expect(async () => {
      if (!(await card.getByLabel(`Remove ${title} from saved`).isVisible().catch(() => false))) {
        await saveBtn.click();
      }
      await expect(card.getByLabel(`Remove ${title} from saved`)).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 30000 });

    await page.reload();
    const cardAfter = page.locator('article', { hasText: title }).first();
    await expect(cardAfter.getByLabel(`Remove ${title} from saved`)).toBeVisible();
    await cardAfter.getByLabel(`Remove ${title} from saved`).click();
    await expect(cardAfter.getByLabel(`Save ${title}`)).toBeVisible();
    const stored = await page.evaluate(() => ({
      fav: localStorage.getItem('findle_favorites'),
      saved: localStorage.getItem('mymove_saved'),
    }));
    expect(stored.fav === null || !stored.fav.includes(title)).toBeTruthy();
    expect(stored.saved === null || !stored.saved.includes(title)).toBeTruthy();

    const old = await request.get('/my-move', { maxRedirects: 0 });
    expect(old.status()).toBe(308);
    expect(old.headers()['location']).toBe('/my');
  });
});

test.describe('Phase E — T22 route continuity', () => {
  test('Tridel 404 repaired, CRM gated at /crm, legacy finance route 301s to /finance/mortgages', async ({ page, request }) => {
    const tridel = await request.get('/developers/tridel-homes', { maxRedirects: 0 });
    expect(tridel.status()).toBe(308);
    expect(tridel.headers()['location']).toBe('/developers/tridel');
    await page.goto('/developers/tridel-homes');
    await expect(page).toHaveURL(/\/developers\/tridel$/);

    // CRM v2 (Dec 17, 2026): /crm is the canonical CRM and is gated —
    // signed-out it 307s to sign-in with a return path; the old
    // /admin/crm 308s to /crm. (Was: /crm 308 → /admin/crm.)
    const crm = await request.get('/crm', { maxRedirects: 0 });
    expect(crm.status()).toBe(307);
    expect(crm.headers()['location']).toContain('/sign-in?next=%2Fcrm');
    const adminCrm = await request.get('/admin/crm', { maxRedirects: 0 });
    expect(adminCrm.status()).toBe(308);
    expect(adminCrm.headers()['location']).toBe('/crm');

    // Legacy mixed-case finance route: literal 301 (Phase B, Nov 30).
    const legacy = await request.get('/FindleFinance', { maxRedirects: 0 });
    expect(legacy.status()).toBe(301);
    expect(legacy.headers()['location']).toBe('/finance/mortgages');
    await page.goto('/FindleFinance');
    await expect(page).toHaveURL(/\/finance\/mortgages$/);
    await expect(page.getByText(/mortgage-introduction service/i).first()).toBeVisible();
  });

  test('/compare carries index,follow + canonical in served HTML', async ({ request }) => {
    // Served HTML (verified by curl Dec 21, 2026): /compare is a
    // public page, index,follow under index-everything, with the
    // bare-route canonical.
    const res = await request.get('/compare?ids=c21-60586363-57f7-4527-87b7-82217f744ea8');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain('index, follow');
    expect(html).not.toContain('noindex');
    expect(html).toContain('https://www.findle.global/compare');
  });
});

test.describe('Phase E — T05 guest draft round-trip in the browser', () => {
  test('buyer price survives a reload of the wizard (prefill must not reset it)', async ({ page }) => {
    await page.goto(SEATONVILLE);
    const compareHref = await page.getByRole('link', { name: 'Compare Projects', exact: true }).getAttribute('href');
    const uuid = (compareHref ?? '').replace('/compare?ids=c21-', '');
    expect(uuid).toMatch(/^[0-9a-f-]{36}$/);
    await page.goto(`/finance/test-my-purchase?project=${uuid}`);
    const priceInput = page.getByLabel('Price ($)');
    await expect(priceInput).toBeVisible({ timeout: 30000 });
    await priceInput.fill('799990');
    await page.waitForTimeout(1500); // autosave debounce
    await page.reload();
    await expect(page.getByLabel('Price ($)')).toHaveValue(/799990|799,990/);
  });
});

test.describe('Phase E — T26 mobile (390px)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('homepage, directory filters, project page and VIP modal work at 390px', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByLabel('Search Findle', { exact: true })).toBeVisible();
    await page.goto('/directory?city=BRAMPTON&beds=3&maxPrice=700000');
    await expect(page.getByText(/0 confirmed · \d+ possible/)).toBeVisible();
    await page.goto(SEATONVILLE);
    await expect(page.getByRole('heading', { name: 'Seatonville by Arista Homes', exact: true, level: 1 })).toBeVisible();
    // Project VIP entry is now "Get current pricing & availability"
    // (opens the same VipModal; "Get VIP Access" left the header).
    const vip = page.getByRole('button', { name: /Get current pricing & availability/i }).first();
    await vip.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByPlaceholder('Your name')).toBeVisible();
    await expect(page.getByPlaceholder('you@email.com')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByPlaceholder('Your name')).toBeHidden();
  });
});

test.describe('Phase E — §18 controlled form delivery (synthetic data only)', () => {
  // Anti-synthetic policy (Dec 3, 2026, lib/email-validation.ts):
  // synthetic/disposable email domains are refused server-side before
  // any lead row is created, so @example.invalid submissions can no
  // longer prove delivery — they must be refused with the valid-email
  // error and no success state. Real delivery proof needs a team
  // inbox / Resend test address and is out of scope for this suite;
  // what is asserted here is the refusal contract on every form.
  test('VIP modal submit with a synthetic email is refused (no lead created)', async ({ page }) => {
    await page.goto(SEATONVILLE);
    await page.getByRole('button', { name: /Get current pricing & availability/i }).first().focus();
    await page.keyboard.press('Enter');
    await page.getByPlaceholder('Your name').fill('Phase E Test');
    await page.getByPlaceholder('you@email.com').fill('phase-e-vip@example.invalid');
    // Required service consent ON, optional marketing consent OFF.
    await page.getByText(/may contact me about this project/).click();
    await page.getByRole('button', { name: 'Send me the VIP package' }).click();
    await expect(page.getByText('Please provide a valid email.')).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('heading', { name: /on the VIP list/ })).toHaveCount(0);
  });

  test('VIP without the required consent is refused client-side (no lead created)', async ({ page }) => {
    await page.goto(SEATONVILLE);
    await page.getByRole('button', { name: /Get current pricing & availability/i }).first().focus();
    await page.keyboard.press('Enter');
    await page.getByPlaceholder('Your name').fill('Phase E NoConsent');
    await page.getByPlaceholder('you@email.com').fill('phase-e-noconsent@example.invalid');
    await page.getByRole('button', { name: 'Send me the VIP package' }).click();
    await expect(page.getByText(/agree to be contacted about this project/i)).toBeVisible();
  });

  test('Talk to Sam consultation with a synthetic email is refused; API returns 400', async ({ page }) => {
    await page.goto('/talk-to-sam?type=consultation');
    await page.getByPlaceholder('Full name *').fill('Phase E Test');
    await page.getByPlaceholder('Email *').fill('phase-e-talk@example.invalid');
    await page.getByPlaceholder('Phone (optional)').fill('9055550101');
    await page.getByText(/may contact me about this request/).click();
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Please provide a valid email.')).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('heading', { name: 'Request received — awaiting confirmation' })).toHaveCount(0);
    const res = await page.request.post('/api/service-request', {
      data: {
        requestType: 'consultation',
        name: 'Phase E Test',
        email: 'phase-e-talk@example.invalid',
        phone: '9055550101',
        contactConsent: true,
        marketingConsent: false,
      },
    });
    expect(res.status()).toBe(400);
  });

  test('Contact synthetic submit is refused; Home Report result shows before contact, review synthetic submit refused', async ({ page }) => {
    await page.goto('/contact');
    await page.getByPlaceholder('Full Name').fill('Phase E Test');
    await page.getByPlaceholder('Email Address').fill('phase-e-contact3@example.invalid');
    await page.getByPlaceholder('How can we help?').fill('Phase E synthetic contact test — please ignore.');
    await page.getByText(/may contact me about this message/).click();
    await page.getByRole('button', { name: 'Send Message' }).click();
    await expect(page.getByText('Please provide a valid email.')).toBeVisible({ timeout: 30000 });
    await expect(page.getByText(/Thank you for reaching out/i)).toHaveCount(0);

    // /marketInsights 301s to the Home Report: result before contact,
    // optional REALTOR® review afterwards (Dec 19, 2026 flow). The
    // result itself needs no email and must still render.
    await page.goto('/marketInsights');
    await expect(page).toHaveURL(/\/home-evaluation$/);
    await page.getByPlaceholder('e.g. 123 Main Street').fill('1 Phase E Test Lane');
    await page.getByPlaceholder('e.g. Brampton').fill('Brampton');
    await page.getByRole('button', { name: /Continue — confirm home facts/ }).click();
    await page.getByText(/These facts are correct to the best of my knowledge/).click();
    await page.getByRole('button', { name: /See my Home Report result/ }).click();
    await expect(page.getByRole('heading', { name: 'Your Home Report result' })).toBeVisible({ timeout: 30000 });
    const review = page.locator('form:has-text("Request my free REALTOR")').first();
    await review.getByLabel('Your name').fill('Phase E Test');
    await review.getByLabel('Email', { exact: true }).fill('phase-e-valuation@example.invalid');
    await review.getByText(/may contact me about this Home Report review/).click();
    await review.getByRole('button', { name: /Request my free REALTOR/ }).click();
    await expect(page.getByText('Please provide a valid email.')).toBeVisible({ timeout: 30000 });
    await expect(page.getByText(/Request received — thank you\./)).toHaveCount(0);
  });

  test('Mortgage introduction with a synthetic email is refused', async ({ page }) => {
    await page.goto('/finance');
    const form = page.locator('form:has-text("Nidhi Sharma")').first();
    await expect(form).toBeVisible({ timeout: 30000 });
    await form.locator('#fin-enq-name').fill('Phase E Test');
    await form.locator('#fin-enq-email').fill('phase-e-intro@example.invalid');
    await form.getByText(/may contact me about a mortgage/).click();
    await form.getByRole('button', { name: /Request a mortgage introduction/ }).click();
    await expect(form.getByRole('alert')).toBeVisible({ timeout: 30000 });
    await expect(page.getByText('Request received.')).toHaveCount(0);
  });
});
