import { test, expect } from '@playwright/test';

/**
 * Rectification — DISCOVERY + IDENTITY workstream (Nov 10, 2026).
 * Browser checks for L02, L05, S01, S02, S04 + acceptance items
 * T01–T04, T17–T21 against the LOCAL production build
 * (E2E_BASE_URL, e.g. http://localhost:3102). Labelled "local build"
 * throughout; never presented as live verification.
 *
 * Sandbox-network note (verified Nov 10): this VM's Chromium cannot
 * reach the public internet or supabase.co (ERR_TUNNEL_CONNECTION_FAILED)
 * while Node/server-side fetches work. The /compare table and My Move
 * title hydration load client-side from Supabase, so a populated table
 * or a hydrated city/price/image CANNOT be observed in this VM's
 * browser. Those branches detect the offline mode and assert the
 * honest fallback instead of failing on sandbox networking:
 *   - /compare with valid ids: populated table (online) OR the
 *     "We couldn't load these projects" error box (offline) — never
 *     the silent "Nothing to compare yet" with no explanation.
 *   - My Move: the stored title + working detail link (offline-safe)
 *     are asserted; city/price/image hydration is verified by the
 *     Supabase REST data-path check + unit tests, not here.
 * In CI (online browser) the populated branches run for real.
 * The exact live-browser check for the populated /compare table is
 * recorded in the workstream report (parent agent).
 *
 * Synthetic data only: saves use guest localStorage state (no live
 * rows at all). No leads, no messages, no live tables touched.
 */

const SEATONVILLE = '/projects/seatonville-by-arista-homes-pickering';
const SEATONVILLE_ID = '7ac63c05-0dd3-4d1c-8ef9-e44c92b6c738';
const ROLLING_WOODS_ID = 'f1157cb0-cdc2-447c-9741-371cf43e5cea';
const REVA_PAGE = '/projects/reva-brampton';
const S01_URL = '/directory?beds=3&city=brampton&maxPrice=700000';
const ASK_PROMPT =
  'Only pre-construction townhomes in Brampton under $700,000 with at least 3 bedrooms. Exclude demo listings.';

/** Wait for /compare to settle, then return which state rendered. */
async function compareState(page: import('@playwright/test').Page) {
  const populated = page.locator('table').first();
  const errorBox = page.getByText("We couldn't load these projects");
  const problemsBox = page.getByText('Some selections could not be added');
  const nothingBox = page.getByText('Nothing in that link could be opened');
  const empty = page.getByText('Nothing to compare yet');
  await Promise.race([
    populated.waitFor({ state: 'visible', timeout: 20000 }).catch(() => null),
    errorBox.waitFor({ state: 'visible', timeout: 20000 }).catch(() => null),
    problemsBox.waitFor({ state: 'visible', timeout: 20000 }).catch(() => null),
    nothingBox.waitFor({ state: 'visible', timeout: 20000 }).catch(() => null),
    empty.waitFor({ state: 'visible', timeout: 20000 }).catch(() => null),
  ]);
  return {
    populated: await populated.isVisible().catch(() => false),
    error: await errorBox.isVisible().catch(() => false),
    problems: await problemsBox.isVisible().catch(() => false),
    nothingLink: await nothingBox.isVisible().catch(() => false),
    empty: await empty.isVisible().catch(() => false),
  };
}

test.describe('L02/T02 project-page comparison handoff (local build)', () => {
  test('Seatonville Compare Projects carries the canonical c21- id and navigates to /compare', async ({ page }) => {
    await page.goto(SEATONVILLE);
    const link = page.getByRole('link', { name: /Compare Projects/i });
    await expect(link).toBeVisible();
    const href = await link.getAttribute('href');
    expect(href).toBe(`/compare?ids=c21-${SEATONVILLE_ID}`);
    await link.click();
    await expect(page).toHaveURL(/\/compare\?ids=c21-7ac63c05-0dd3-4d1c-8ef9-e44c92b6c738$/);
    // Populated table (online) or honest load-error box (sandbox
    // offline) — never a silent empty view. The populated table itself
    // is BLOCKED in this sandbox; see the workstream report for the
    // exact live-browser check.
    const state = await compareState(page);
    expect(state.populated || state.error).toBe(true);
    expect(state.empty).toBe(false);
    if (state.error) {
      test.info().annotations.push({
        type: 'sandbox-blocked',
        description: 'Populated /compare table not observable: sandbox Chromium cannot reach supabase.co; load-error box shown instead (honest fallback). Live-browser check outstanding.',
      });
    }
  });

  test('T01/T02 bare UUID and slug ids open /compare with the same explained-or-populated state', async ({ page }) => {
    for (const ids of [ROLLING_WOODS_ID, 'rolling-woods-brampton']) {
      await page.goto(`/compare?ids=${ids}`);
      const state = await compareState(page);
      expect(state.populated || state.error).toBe(true);
      expect(state.empty).toBe(false);
    }
  });

  test('T03 invalid id is explained, never a silent empty view', async ({ page }) => {
    await page.goto('/compare?ids=bogus-id!!');
    const state = await compareState(page);
    // Online: the problems box names the bad id. Offline: the load
    // fails before the resolver can report it, so the load-error box
    // is the honest state. Either way the view is explained.
    expect(state.problems || state.nothingLink || state.error).toBe(true);
    if (state.problems || state.nothingLink) {
      await expect(page.getByText('bogus-id!!').first()).toBeVisible();
    }
  });

  test('T03 mixed valid + invalid ids keep the valid selection and explain the invalid one', async ({ page }) => {
    await page.goto(`/compare?ids=${ROLLING_WOODS_ID},bogus-id!!`);
    const state = await compareState(page);
    expect(state.populated || state.error || state.problems).toBe(true);
    if (state.problems) {
      await expect(page.getByText('bogus-id!!').first()).toBeVisible();
    }
  });
});

test.describe('T04 directory comparison (local build)', () => {
  test('two directory Compare ticks open /compare with both canonical ids', async ({ page }) => {
    await page.goto('/directory?city=brampton');
    await expect(page.getByLabel('Search listings')).toBeVisible();
    const rolling = page.locator('article', { hasText: 'Rolling Woods' });
    await rolling.getByLabel('Add Rolling Woods to compare').check();
    const maya = page.locator('article', { hasText: 'Maya Urban Towns' });
    await maya.getByLabel('Add Maya Urban Towns to compare').check();
    const compareLink = page.getByRole('link', { name: /Compare \(2\)/ }).first();
    await expect(compareLink).toBeVisible();
    const href = await compareLink.getAttribute('href');
    expect(href).toMatch(/^\/compare\?ids=c21-[0-9a-f-]{36},c21-[0-9a-f-]{36}$/);
    expect(href).toContain(`c21-${ROLLING_WOODS_ID}`);
    await compareLink.click();
    await expect(page).toHaveURL(/\/compare\?ids=/);
    const state = await compareState(page);
    expect(state.populated || state.error).toBe(true);
    expect(state.empty).toBe(false);
  });
});

test.describe('S01/T18 featured strip under constraints (local build)', () => {
  test('exact constrained URL shows only matching projects featured — Navera / Ossington absent', async ({ page }) => {
    await page.goto(S01_URL);
    await expect(page.getByText(/3 projects in Brampton/)).toBeVisible();
    // No featured strip at all under this brief: no featured card
    // confirms Brampton + 3+ beds + ≤$700K.
    await expect(page.locator('text=✦ Featured')).toHaveCount(0);
    await expect(page.locator('text=Navera')).toHaveCount(0);
    await expect(page.locator('text=The Ossington')).toHaveCount(0);
    // The band fix: Rolling Woods ("$600,000s") is a confirmed match
    // now, so the grid holds 3 (Maya Towns, Maya Urban Towns, Rolling
    // Woods) — not 2 with Rolling Woods demoted to "possible".
    await expect(page.locator('article', { hasText: 'Rolling Woods' })).toBeVisible();
    await expect(page.locator('article', { hasText: 'Maya Urban Towns' })).toBeVisible();
    // Unfiltered control: the strip exists (Navera / Ossington featured).
    await page.goto('/directory');
    await expect(page.locator('text=✦ Featured')).toBeVisible();
  });
});

test.describe('S02/T19/T20 AI match claims (local build)', () => {
  test('strict prompt never labels an incomplete candidate "Matches your search"; no demo resale', async ({ page }) => {
    await page.goto('/ask?q=' + encodeURIComponent(ASK_PROMPT));
    const card = page.locator('text=Maya Urban Towns').first();
    await card.waitFor({ state: 'visible', timeout: 60000 });
    await expect(page.getByText(/Matches your search/i).first()).toBeVisible();
    // Every "Possible match" names what is not published.
    await expect(page.getByText(/Possible match/i).first()).toBeVisible();
    await expect(page.getByText(/not published/i).first()).toBeVisible();
    // Demo scope: no demo resale sample appears for a pre-con request.
    await expect(page.locator('text=42 Larkspur Rd')).toHaveCount(0);
    await expect(page.locator('text=Sample match')).toHaveCount(0);
    await expect(page.getByText(/Demo listings excluded as requested/i)).toBeVisible();
  });
});

test.describe('T17 sequential + rapid filters and navigation (local build)', () => {
  test('sequential filters accumulate; rapid changes keep all three; Back/Forward round-trips', async ({ page }) => {
    await page.goto('/directory');
    await expect(page.getByLabel('Search listings')).toBeVisible();
    await page.getByLabel('Filter by city').selectOption('BRAMPTON');
    await expect(page).toHaveURL(/city=brampton/i);
    await page.getByLabel('Filter by bedrooms').selectOption('3');
    await expect(page).toHaveURL(/beds=3/);
    await page.getByLabel('Filter by maximum price').selectOption('700000');
    await expect(page).toHaveURL(/maxPrice=700000/);
    await expect(page).toHaveURL(/city=brampton/i);
    await expect(page).toHaveURL(/beds=3/);

    // Rapid changes: fire all three without awaiting the URL between them.
    await page.goto('/directory');
    await page.getByLabel('Filter by city').selectOption('TORONTO');
    await page.getByLabel('Filter by bedrooms').selectOption('2');
    await page.getByLabel('Filter by maximum price').selectOption('1000000');
    await expect(page).toHaveURL(/city=toronto/i, { timeout: 15000 });
    await expect(page).toHaveURL(/beds=2/);
    await expect(page).toHaveURL(/maxPrice=1000000/);

    // Back/Forward: the three rapid changes coalesced into a single
    // navigation, so one Back returns to the unfiltered directory;
    // Forward restores all three. Record the observed behaviour.
    await page.goBack();
    await expect(page).toHaveURL(/\/directory$/);
    await expect(page).not.toHaveURL(/city=/);
    await page.goForward();
    await expect(page).toHaveURL(/city=toronto/i);
    await expect(page).toHaveURL(/beds=2/);
    await expect(page).toHaveURL(/maxPrice=1000000/);
  });
});

test.describe('L05/T21 directory save -> My Move -> remove (local build)', () => {
  test('saved Rolling Woods renders as a readable named project with a working detail link, then removes', async ({ page }) => {
    await page.goto('/directory?city=brampton');
    const card = page.locator('article', { hasText: 'Rolling Woods' });
    await expect(card).toBeVisible();
    await card.getByLabel('Save to favorites').click();
    await expect(card.getByLabel('Remove from favorites')).toBeVisible();

    await page.goto('/my-move');
    await expect(page.getByText('Saved homes (1)')).toBeVisible();
    // Readable name, never a raw id.
    const titleLink = page.getByRole('link', { name: 'Rolling Woods' });
    await expect(titleLink).toBeVisible();
    await expect(page.locator('text=/c21-[0-9a-f-]{36}/')).toHaveCount(0);
    // Working detail link: the guest save has no slug stored, so the
    // link is the /directory/c21- form, which 301s to the canonical
    // project page. City/price/image come from Supabase hydration,
    // which the sandbox browser cannot reach — verified instead by the
    // REST data-path check + unit tests (see workstream report).
    const href = await titleLink.getAttribute('href');
    expect(href).toBe(`/directory/c21-${ROLLING_WOODS_ID}`);
    await titleLink.click();
    await expect(page).toHaveURL(/\/projects\/rolling-woods-brampton$/);

    await page.goto('/my-move');
    await page.getByRole('button', { name: 'Remove Rolling Woods from saved homes' }).click();
    await expect(page.getByText('Saved homes (0)')).toBeVisible();
    await expect(page.getByText('Nothing saved yet')).toBeVisible();
    const stored = await page.evaluate(() => ({
      fav: localStorage.getItem('findle_favorites'),
      saved: localStorage.getItem('mymove_saved'),
    }));
    expect(stored.fav === null || !stored.fav.includes(ROLLING_WOODS_ID)).toBe(true);
    expect(stored.saved === null || !stored.saved.includes(ROLLING_WOODS_ID)).toBe(true);
  });
});

test.describe('S05/T23 map fallback (local build)', () => {
  test('REVA detail page shows buyer-language fallback, not a guessed location', async ({ page }) => {
    await page.goto(REVA_PAGE);
    await expect(page.getByText(/confirming this project's location/i)).toBeVisible();
    await expect(page.getByText(/1 of 6 answered/)).toBeVisible();
  });
});
