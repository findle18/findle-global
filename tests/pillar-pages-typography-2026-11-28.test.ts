// Pillar pages — typography redesign §3 (Worker C, 2026-11-28).
// Static source checks only: no live data, no Auth, no network.
// Guards the section-3 contract: New Projects cards + map pairing,
// Rentals cards + the Buy-highlighted bug fix, Finance answer-first +
// deposit timeline, Saved/Compare alignment, forms/FAQ/articles
// typography, and the .font-serif-d migration on the touched surfaces.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const client = read('app/my-findle/MyFindleClient.tsx');
const listing = read('app/components/ListingCard.tsx');
const costCalc = read('app/components/CostCalculator.tsx');
const deposits = read('app/components/DepositStructure.tsx');
const faq = read('app/faq/page.tsx');

describe('Rentals active-state bug (§3 Rentals)', () => {
  it('every rent entry sets the pillar tab, not just the view', () => {
    // "See all sample rentals" (home preview) moves tab + view together.
    expect(client).toContain(
      "onClick={() => { setTab('rent'); setTabExplicit(true); setView('rent'); }}",
    );
    // No bare setView('rent') entry point remains.
    expect(client).not.toContain("onClick={() => setView('rent')}");
    // The same class of mismatch is fixed for Finance entries.
    expect(client).toContain("setTab('finance'); setTabExplicit(true); setView('finance')");
    expect(client).not.toMatch(/onFinance=\{\(\) => \{[^}]*setView\('finance'\)[^}]*\}\}/);
  });

  it('the compact results header lists pillars New Projects · Rentals · Finance', () => {
    expect(client).toContain("(['buy', 'rent', 'finance'] as Tab[])");
  });
});

describe('New Projects cards (§3)', () => {
  it('BuyCard leads with the featured price, basis and real verification date', () => {
    expect(client).toContain('className="type-featured-price"');
    // Dec 3 audit: the date renders only when a verified sheet is on
    // file; with none, nothing renders — the old repeated
    // "Price verification date not available" label is gone for good.
    expect(client).toContain(
      "{p.sheetDate ? <span className=\"type-label\">{`Verified ${p.sheetDate}`}</span> : null}",
    );
    expect(client).not.toContain('Price verification date not available');
    expect(client).toContain('className="type-project-name"');
  });

  it('BuyCard shows occupancy and next deposit in consistent positions', () => {
    expect(client).toContain('Occupancy: {p.occupancyLines.length');
    expect(client).toContain('Next deposit: ${money(firstInstalment.amount)}');
    expect(client).toContain('Deposit schedule not published');
  });

  // REMOVED 2026-11-29: 'BuyList pairs results with the map on desktop
  // and a List/Map switch on mobile' asserted on the Google HomeMap
  // pairing in MyFindleClient (buy-view-list / buy-view-map testids,
  // <HomeMap pins apiKey mapId>, 'verified map location') — all removed
  // in the Sam-approved Google dead-code cleanup. The map pairing now
  // lives in the free map (app/futuristic-new-projects/NpMap.tsx) on
  // /directory, verified live in a real browser 2026-11-29.

  it('ListingCard carries the same price + verification-date treatment', () => {
    expect(listing).toContain('priceVerifiedDate');
    // Same Dec 3 treatment via the shared label helper: dated label
    // only when a verified date is on file, otherwise nothing renders.
    expect(listing).toContain('<VerifiedBadge verifiedDate={listing.priceVerifiedDate} />');
    expect(listing).toContain(
      'priceVerificationLabel({exactPricePublished:true,verifiedDate:listing.priceVerifiedDate})',
    );
    expect(listing).toContain('{listing.priceVerifiedDate ? (');
    expect(listing).not.toContain('Price verification date not available');
    // The helper's vocabulary stays honest: a starting price is never
    // dressed up as a verified model price.
    const uxLabels = read('lib/ux-labels.ts');
    expect(uxLabels).toContain('Starting price verified ${opts.verifiedDate}');
    expect(uxLabels).toContain('Model price needs confirmation');
    expect(listing).toContain('className="type-featured-price');
    expect(listing).toContain('className="type-project-name');
  });

  // REMOVED 2026-11-29: 'the selected map pin carries the motif node'
  // asserted on app/components/ExploreMap.tsx, deleted in the Sam-approved
  // Google dead-code cleanup. The mechanism is gone from the live site:
  // the free map (app/futuristic-new-projects/NpMap.tsx) marks the
  // selected pin with a cyan halo ring (np-selected layer), not a
  // findle-motif-node DOM node. The motif node survives only in the
  // Finance deposit timeline, already covered by the Finance test below.
});

describe('Rentals cards (§3)', () => {
  it('one shared RentalCard leads with rent, /month smaller on the same baseline', () => {
    expect(client).toContain('function RentalCard(');
    expect(client).toContain('<span className="type-label">/month</span>');
    expect(client).toContain('{r.beds} bed · {r.baths} bath · {r.parking}');
    expect(client).toContain('Available {r.availableDate}');
  });

  it('"Sample listing" is visible on every sample property in a neutral treatment, never cyan', () => {
    expect(client).toContain('>Sample listing</span>');
    expect(client).toContain('className="type-sample-label"');
    expect(client).not.toContain('>SAMPLE<');
  });

  it('the showing action is pinned to the card foot so it aligns when an address wraps', () => {
    expect(client).toContain("marginTop: 'auto'");
    expect(client).toContain('primaryLabel="Request a showing"');
  });
});

describe('Finance (§3)', () => {
  it('leads with one question and one prominent answer, assumptions directly beneath', () => {
    expect(client).toContain('Cash needed by closing');
    expect(client).toContain('<p className="type-featured-price"');
    expect(client).toContain('Assumption: {a}');
  });

  it('the deposit timeline distinguishes paid from still due, node on the next-due date', () => {
    expect(client).toContain('timelineStatuses');
    expect(client).toContain("findIndex((s) => s !== 'Paid')");
    expect(client).toContain('Paid so far');
    expect(client).toContain('Still due');
    expect(client).toContain('className="findle-motif-node is-selected"');
  });

  it('CostCalculator keeps its logic and renders token typography', () => {
    expect(costCalc).toContain("fetch('/api/cost-estimate'");
    expect(costCalc).toContain('className="type-featured-price"');
    expect(costCalc).toContain('className="findle-btn-primary');
    expect(costCalc).not.toContain('font-serif-d');
  });

  it('DepositStructure keeps its table shape with tabular amounts', () => {
    expect(deposits).toContain('Paid so far');
    expect(deposits).toContain('className="findle-amount');
  });
});

describe('Saved homes + comparisons (§3)', () => {
  it('comparison money rows right-align with tabular numerals and names stick', () => {
    expect(client).toContain("money?: boolean");
    expect(client).toContain("position: 'sticky', top: 0");
    expect(client).toContain("style={r.money ? { textAlign: 'right' } : undefined}");
  });
});

describe('Forms / account / FAQ / articles (§3)', () => {
  it('.font-serif-d is fully migrated off the touched MyFindle surfaces', () => {
    expect(client).not.toContain('font-serif-d');
    expect(listing).not.toContain('font-serif-d');
    expect(deposits).not.toContain('font-serif-d');
  });

  it('FAQ is a light page on the token system with a narrow reading column', () => {
    expect(faq).toContain('className="type-page-title');
    expect(faq).toContain('max-w-3xl');
    // Page shell is white; navy #060D36 survives only as the single
    // guide-CTA button fill (plus a hover:text), never as a page or
    // section background.
    expect(faq).toContain('className="min-h-screen bg-white text-[#101828] font-sans"');
    expect(faq).not.toContain('min-h-screen bg-[#060D36]');
    expect(faq.match(/bg-\[#060D36\]/g)).toHaveLength(1);
    expect(faq).toContain(
      '<a href="/guide" className="inline-block bg-[#060D36] text-white',
    );
    expect(faq).not.toContain('bg-[#0E144E]');
  });

  it('finance hub + calculator pages use the page-title token', () => {
    for (const f of [
      'app/finance/page.tsx',
      'app/finance/test-my-purchase/page.tsx',
      'app/finance/affordability/page.tsx',
      'app/finance/monthly-payment/page.tsx',
      'app/finance/minimum-down-payment/page.tsx',
      'app/finance/land-transfer-tax/page.tsx',
      'app/finance/cmhc-insurance/page.tsx',
    ]) {
      expect(read(f)).toContain('className="type-page-title');
    }
  });

  it('no broker commission / co-op wording in the touched files', () => {
    for (const src of [client, listing, costCalc, deposits, faq]) {
      expect(src.toLowerCase()).not.toContain('commission');
      expect(src.toLowerCase()).not.toContain('co-op');
    }
  });
});

describe('Finance deposit timeline — unit schedule reaches the timeline (§3 Finance)', () => {
  it('a loader-shaped unit deposit resolves to a timeline row (regression 2026-11-28)', async () => {
    // The MyFindleClient loader hands unitToVerified camelCase
    // DepositInputs; unitScheduleToInputs must not drop them, or the
    // FinanceView timeline renders its "No published deposit schedule"
    // empty state for every unit-backed project (Heritage Heights:
    // $30,000 "With offer — closing within 120 days", due day 0).
    const { unitScheduleToInputs } = await import('../lib/help-me-choose');
    const { buildDepositTimeline } = await import('../app/my-findle/lib/deposit-timeline');
    const inputs = unitScheduleToInputs([
      { dueDays: 0, amountCents: 30_000_00, label: 'With offer — closing within 120 days' },
    ]);
    const timeline = buildDepositTimeline(inputs, 619_990_00, null);
    expect(timeline.rows).toHaveLength(1);
    expect(timeline.rows[0].amountCents).toBe(30_000_00);
    expect(timeline.totalCents).toBe(30_000_00);
  });
});

describe('Suggestion dropdown dismisses on pillar switch (QA wart, 2026-11-28)', () => {
  it('both tab-switch paths close the dropdown after focusing the field', () => {
    // Root cause: selectTab/goTab focus the search field, and the
    // field's onFocus re-opens "Popular questions"; the open dropdown
    // then covers the example line and the pillar's primary-action
    // button (elementFromPoint hits a dropdown item, not the button).
    // The close must run AFTER focusSearch() — focus fires onFocus
    // synchronously, so a close queued last wins the batch.
    const selectTab = client.slice(client.indexOf('function selectTab(t: Tab) {'));
    expect(selectTab).toMatch(/focusSearch\(\);\s*\/\/ Dropdown-dismiss on pillar switch[\s\S]*?setSuggOpen\(false\);\s*setSuggActive\(-1\);/);
    const goTab = client.slice(client.indexOf('function goTab(t: Tab) {'));
    expect(goTab).toMatch(/focusSearch\(\);\s*\/\/ Dropdown-dismiss on pillar switch[\s\S]*?setSuggOpen\(false\);\s*setSuggActive\(-1\);/);
  });
});
