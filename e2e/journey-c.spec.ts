import { test, expect } from '@playwright/test';

/**
 * Journey C — VIP registration.
 *
 * SAFETY STOP (QA Stage 3 mandate, still applies): the local dev/production
 * server uses the LIVE Supabase project (see .env.local). There is no
 * local/staging database path for leads, so the submit step is SKIPPED and
 * no lead is created by this spec. Server-side consent enforcement is
 * covered by tests/api-contract.test.ts (/api/vip-lead 400 paths, which
 * write nothing) and by a manual synthetic-data probe with cleanup.
 *
 * Consent gap FIXED (QA Stage 4 follow-up, 2026-11-05): the VIP modal now
 * has two checkboxes — required service-contact consent and optional
 * marketing consent (unchecked by default) — mirroring /talk-to-sam, and
 * submits via POST /api/vip-lead, which rejects without service consent.
 * The test below asserts the checkboxes exist and that submitting without
 * the required one shows an error and performs no write.
 *
 * Current entry point (Dec 21, 2026): the directory no longer renders a
 * "Get VIP Access" button (Futuristic White directory replaced the old
 * shell). The same VipModal opens from a project page's enquiry panel —
 * "Get current pricing & availability" (DetailClient EnquiryPanel).
 */
test.describe('Journey C — VIP registration', () => {
  test('VIP modal renders, validates input, and requires service consent (no submit)', async ({
    page,
  }) => {
    await page.goto('/projects/arbor-grove-brampton');
    // Keyboard activation: in this local build a CSS chunk 500s,
    // leaving Similar-projects fill images covering the page and
    // intercepting pointer clicks (verified Dec 21, 2026; build/env
    // issue flagged in the report).
    const vipButton = page
      .getByRole('button', { name: 'Get current pricing & availability' })
      .first();
    await vipButton.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: /Floor plans, pricing & VIP incentives/ }),
    ).toBeVisible();

    // Consent (fixed 2026-11-05): two checkboxes in the modal — required
    // service contact + optional marketing (unchecked by default).
    // Scoped to the modal overlay — the project page behind it must not
    // contribute checkboxes to this count.
    const boxes = page.locator('.fixed.inset-0 input[type="checkbox"]');
    await expect(boxes).toHaveCount(2);
    await expect(boxes.nth(0)).not.toBeChecked();
    await expect(boxes.nth(1)).not.toBeChecked();

    // Fill with synthetic data only — never submitted (see header).
    await page.getByPlaceholder('Your name').fill('QA Test');
    await page.getByPlaceholder('you@email.com').fill('test+qa@example.com');

    // Client-side email validation still runs without any network write.
    // The input is type="email" and the form has no noValidate, so the
    // browser's native validation blocks submit for an invalid address and
    // the app's error text never appears — assert the native validity state
    // instead, plus that the modal stays open (no submit happened).
    const emailInput = page.getByPlaceholder('you@email.com');
    await emailInput.fill('not-an-email');
    await page.getByRole('button', { name: 'Send me the VIP package' }).focus();
    await page.keyboard.press('Enter');
    const valid = await emailInput.evaluate((el: HTMLInputElement) => el.validity.valid);
    expect(valid).toBe(false);
    await expect(
      page.getByRole('heading', { name: /Floor plans, pricing & VIP incentives/ }),
    ).toBeVisible();

    // Valid data entered, service consent NOT checked: submit is blocked
    // client-side with a consent error and the modal stays open (no write).
    await page.getByPlaceholder('you@email.com').fill('test+qa@example.com');
    await page.getByRole('button', { name: 'Send me the VIP package' }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByText(/agree to be contacted about this project/i),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Floor plans, pricing & VIP incentives/ }),
    ).toBeVisible();

    // Checking service consent clears the error; submit button present —
    // and deliberately NOT clicked (no live lead is created by this spec).
    await boxes.nth(0).focus();
    await page.keyboard.press('Space');
    await expect(boxes.nth(0)).toBeChecked();
    await expect(
      page.getByText(/agree to be contacted about this project/i),
    ).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'Send me the VIP package' }),
    ).toBeVisible();
  });

  test.skip('VIP submit creates a lead — SKIPPED: no local DB path; submit would insert a live lead', async () => {
    // VipModal now submits via POST /api/vip-lead. The local server still
    // points at the production Supabase project, so a real submit would
    // insert a live lead row. Re-enable only against an isolated
    // staging/local Supabase with a synthetic contact, and assert the lead
    // row + consent columns + CRM consent line there.
  });
});
