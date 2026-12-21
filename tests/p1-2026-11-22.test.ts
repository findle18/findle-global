// tests/p1-2026-11-22.test.ts — P1 audit fix batch (Sam approved
// 2026-11-22). Pins the six fixes so a future edit that reverts one
// fails loudly:
//
//   1. next.config.ts redirects for the three merged duplicate pairs
//      + /blog -> /blogs.
//   2. Project-page calculators never invent a price: the published
//      price comes from parsePriceCents (null for TBA / banded text)
//      and DetailClient carries the input-first copy; the old
//      extractPrice() $600,000 default is gone.
//   3. lib/status.ts: "Selling Now" no longer leaks "Now" as the note
//      (the badge read "Selling · Now"); selling variants produce a
//      clean badge, other statuses unchanged.
//   4. Homepage sections filter/label by the shared displayStatus().
//      (Updated Dec 21, 2026: the Coming soon rail retired with the
//      SimpleHome homepage; SimpleHome now derives its selling counts
//      and hot-projects filter from lib/status, and the redesign data
//      module still derives its status from lib/status.)
//   5. Sold-out project pages: SoldOutPanel replaces EnquiryPanel and
//      the calculators section is gated off. (Updated Dec 21, 2026:
//      page.tsx derives/passes isSoldOut; the swap + gate now live in
//      app/futuristic-project-detail/FuturisticProjectDetail.tsx.)
//   6. app/sitemap.ts is force-dynamic so the projects sitemap reads
//      the live table per request instead of freezing at build time.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { displayStatus, displayStatusText } from '../lib/status';
import { parsePriceCents } from '../lib/finance';

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('P1-3 status badge: selling variants have no "Now" note', () => {
  it.each([
    ['Selling Now', 'Selling'],
    ['Now Selling', 'Selling'],
    ['Selling', 'Selling'],
    ['ACTIVE', 'Selling'],
    ['Active', 'Selling'],
  ])('displayStatusText(%j) === %j', (raw, expected) => {
    expect(displayStatusText(raw)).toBe(expected);
    expect(displayStatus(raw).status).toBe('SELLING');
    expect(displayStatus(raw).note).toBeNull();
  });

  it('keeps genuine selling notes', () => {
    expect(displayStatusText('Selling - Phase 2')).toBe('Selling · Phase 2');
    expect(displayStatusText('Now Selling - Phase 1')).toBe('Selling · Phase 1');
    expect(displayStatusText('Selling - early access')).toBe('Selling · early access');
  });

  it('leaves the other statuses untouched', () => {
    expect(displayStatusText('Sold Out')).toBe('Sold out');
    expect(displayStatusText('Coming soon')).toBe('Coming soon');
    expect(displayStatusText('Coming soon - VIP Preview Nov 28 & 29, 2026')).toBe(
      'Coming soon · VIP Preview Nov 28 & 29, 2026',
    );
    expect(displayStatusText('Registration Phase')).toBe('Registration');
    expect(displayStatusText('On Hold')).toBe('On hold');
    expect(displayStatusText('Cancelled')).toBe('Cancelled');
    expect(displayStatusText('Resale')).toBe('Resale');
    expect(displayStatusText('Launching Soon')).toBe('Coming soon');
  });
});

describe('P1-2 calculators: published price parsing contract', () => {
  it('returns null when no exact price is published', () => {
    expect(parsePriceCents('Pricing TBA')).toBeNull();
    expect(parsePriceCents('')).toBeNull();
    expect(parsePriceCents(null)).toBeNull();
    expect(parsePriceCents(undefined)).toBeNull();
    // A descriptive band is not a purchasable price (F07).
    expect(parsePriceCents('From the $700,000s')).toBeNull();
  });

  it('parses real published prices', () => {
    expect(parsePriceCents('From $309,990')).toBe(30999000);
    expect(parsePriceCents('$230,080')).toBe(23008000);
    expect(parsePriceCents('From $1,198,900 (net of HST rebate)')).toBe(119890000);
  });

  it('DetailClient no longer defaults an unpriced project to $600,000', () => {
    const src = read('../app/projects/[slug]/DetailClient.tsx');
    expect(src).not.toContain('extractPrice');
    expect(src).not.toContain('return 600000');
    expect(src).toContain('parsePriceCents');
    expect(src).toContain('Price not published yet');
    expect(src).toContain('Your number — not a published price for this project.');
  });
});

describe('P1-1 redirects for merged duplicates + /blog', () => {
  const cfg = read('../next.config.ts');
  it.each([
    ['/projects/1515-parkway-pickering', '/projects/1515-pickering-parkway-pickering'],
    ['/projects/carding-house-oakville', '/projects/carding-house-towns-oakville'],
    ['/projects/greenwich-condos-oakville', '/projects/the-greenwich-condos-oakville'],
    ['/blog', '/blogs'],
  ])('redirects %s -> %s permanently', (source, destination) => {
    expect(cfg).toContain(
      `{ source: '${source}', destination: '${destination}', permanent: true }`,
    );
  });
  it('redirects /blog/:path* to /blogs', () => {
    expect(cfg).toContain(
      `{ source: '/blog/:path*', destination: '/blogs', permanent: true }`,
    );
  });
});

describe('P1-4 homepage sections use the shared displayStatus', () => {
  it('SimpleHome homepage derives selling state from displayStatus', () => {
    // The Coming soon rail this originally pinned was removed with the
    // SimpleHome homepage (Sam, Dec 15–16, 2026); the shared-status
    // contract now lives in SimpleHome's city counts + hot strip.
    expect(read('../app/page.tsx')).toContain('<SimpleHome />');
    const src = read('../app/cinematic/SimpleHome.tsx');
    expect(src).toContain('from "../../lib/status"');
    expect(src).toContain('displayStatus(r.selling_status).status === "SELLING"');
    expect(src).toContain('displayStatus(r.selling_status).status !== "SELLING"');
  });

  it('redesign data module derives status from lib/status (no Pre-launch label)', () => {
    const src = read('../app/redesign-preview/lib/data.ts');
    expect(src).toContain("from '../../../lib/status'");
    expect(src).not.toContain("'Pre-launch'");
    const chip = read('../app/redesign-preview/components/helpers.tsx');
    expect(chip).toContain('statusText(p.statusRaw)');
  });
});

describe('P1-5 sold-out project pages', () => {
  it('page swaps EnquiryPanel for SoldOutPanel and gates the calculators', () => {
    // page.tsx derives isSoldOut and passes it down; the panel swap and
    // calculator gate render in FuturisticProjectDetail.
    const page = read('../app/projects/[slug]/page.tsx');
    expect(page).toContain("statusInfo.status === 'SOLD_OUT'");
    expect(page).toContain('isSoldOut={isSoldOut}');
    const detail = read('../app/futuristic-project-detail/FuturisticProjectDetail.tsx');
    expect(detail).toContain('{isSoldOut ? (');
    expect(detail).toContain('<SoldOutPanel');
    expect(detail).toContain('<EnquiryPanel');
    expect(detail).toContain('{!isSoldOut ? (');
    expect(detail).toContain('pd-calculators');
  });

  it('SoldOutPanel reuses the VIP modal + talk-to-sam for the waitlist CTA', () => {
    const src = read('../app/projects/[slug]/DetailClient.tsx');
    expect(src).toContain('Join the waitlist');
    expect(src).toContain('href="/talk-to-sam"');
  });
});

describe('P1-6 sitemap freshness', () => {
  it('app/sitemap.ts is force-dynamic', () => {
    const src = read('../app/sitemap.ts');
    expect(src).toContain('export const dynamic = "force-dynamic"');
  });
});
