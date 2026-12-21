// Homepage redesign (2026-11-28) — the prompt's three examples tested
// against the real search / tools, plus the
// deposit-timeline running totals. No live-table access: all fixtures
// are local, matching the shapes the homepage receives as props.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFiltersDeterministic, criteriaFromSearchFilters, hasActiveCriteria } from '../lib/project-matching';
import { parseMentionedPriceDollars } from '../lib/finance';
import { matchSampleRentals, SAMPLE_RENTALS } from '../app/my-findle/lib/sample-rentals';
import { buildDepositTimeline } from '../app/my-findle/lib/deposit-timeline';
import { emptySearchFilters } from '../lib/project-matching';

describe('prompt example 1 — buy', () => {
  it('parses "Show me 3-bedroom townhomes in Brampton under $900K."', () => {
    const f = parseFiltersDeterministic(
      'Show me 3-bedroom townhomes in Brampton under $900K.',
      emptySearchFilters(),
    );
    expect(f.city).toBe('Brampton');
    expect(f.propertyType).toBe('town');
    expect(f.minBeds).toBe(3);
    expect(f.maxPrice).toBe(900000);
    expect(hasActiveCriteria(criteriaFromSearchFilters(f))).toBe(true);
  });

  it('parses the brief\'s exact example — bare "3-bedroom townhomes in Brampton under $900K"', () => {
    const f = parseFiltersDeterministic(
      '3-bedroom townhomes in Brampton under $900K',
      emptySearchFilters(),
    );
    expect(f.city).toBe('Brampton');
    expect(f.propertyType).toBe('town');
    expect(f.minBeds).toBe(3);
    expect(f.maxPrice).toBe(900000);
    expect(hasActiveCriteria(criteriaFromSearchFilters(f))).toBe(true);
  });
});

describe('prompt example 2 — rent', () => {
  it('matches the 3 Mississauga 2-bed samples', () => {
    const matches = matchSampleRentals('Show me 2-bedroom rentals in Mississauga.');
    expect(matches.map((r) => r.id).sort()).toEqual([
      'sample-rent-mississauga-1',
      'sample-rent-mississauga-2',
      'sample-rent-mississauga-3',
    ]);
  });

  it('matches the brief\'s exact example — "2-bedroom rentals near Port Credit GO"', () => {
    expect(matchSampleRentals('2-bedroom rentals near Port Credit GO').map((r) => r.id)).toEqual([
      'sample-rent-mississauga-3',
    ]);
  });

  it('"near" carries no rental meaning — "rentals near Mount Pleasant GO" still matches', () => {
    expect(matchSampleRentals('rentals near Mount Pleasant GO').map((r) => r.id)).toEqual([
      'sample-rent-brampton-1',
    ]);
  });
  it('the old filler-word bug is gone: "show"/"me" no longer empty the results', () => {
    expect(matchSampleRentals('Show me rentals in Brampton.').length).toBe(3);
  });

  it('treats "under $900K" as a $900,000 cap, not $900', () => {
    // Regression: a buy-side price carried into the rent tab ("under
    // $900K") once wiped every rental because the K suffix was dropped.
    // "townhomes" narrows to the Townhouse type, so that phrasing
    // matches the one Brampton townhouse; without a type word all
    // three Brampton 3+ bed samples match.
    expect(matchSampleRentals('Show me 3-bedroom townhomes in Brampton under $900K.').length).toBe(1);
    expect(matchSampleRentals('Show me 3-bedroom rentals in Brampton under $900K.').length).toBe(3);
    expect(matchSampleRentals('Rentals under $2,600').length).toBe(5);
  });

  it('respects the explicit filters too', () => {
    expect(matchSampleRentals('', SAMPLE_RENTALS, { city: 'Brampton', maxRent: 2500 }).map((r) => r.id)).toEqual([
      'sample-rent-brampton-2',
    ]);
  });
});

describe('prompt example 3 — finance', () => {
  it('the brief\'s exact example carries no price — nothing is invented for the cash plan', () => {
    expect(parseMentionedPriceDollars('How much cash do I need before closing?')).toBeNull();
  });

  it('parses "$850K" from a priced finance question', () => {
    expect(
      parseMentionedPriceDollars("I'm looking at an $850K home. How much cash would I need upfront?"),
    ).toBe(850000);
  });

  it('parses plain and million forms, refuses bands and bare numbers', () => {
    expect(parseMentionedPriceDollars('a $850,000 home')).toBe(850000);
    expect(parseMentionedPriceDollars('a $1.2M home')).toBe(1200000);
    expect(parseMentionedPriceDollars('from the $700,000s')).toBeNull();
    expect(parseMentionedPriceDollars('850000 with no dollar sign')).toBeNull();
    expect(parseMentionedPriceDollars('no price here')).toBeNull();
  });
});

describe('deposit timeline running totals', () => {
  const deposits = [
    { label: 'At signing', dueDays: 0, amountCents: 1000000 },
    { label: '30 days after signing', dueDays: 30, amountCents: 500000 },
    { label: '90 days after signing', dueDays: 90, amountCents: 500000 },
  ];
  it('shows payment due AND total due by then per step', () => {
    const { rows, totalCents } = buildDepositTimeline(deposits, null, null);
    expect(rows.map((r) => [r.amountCents, r.runningTotalCents])).toEqual([
      [1000000, 1000000],
      [500000, 1500000],
      [500000, 2000000],
    ]);
    expect(totalCents).toBe(2000000);
  });
  it('preserves builder wording until a signing date is given', () => {
    const { rows } = buildDepositTimeline(deposits, null, null);
    expect(rows[1].dueText).toBe('30 days after signing');
    expect(rows[1].dueDate).toBeNull();
  });
  it('resolves real dates once a signing date is given', () => {
    const { rows } = buildDepositTimeline(deposits, null, '2026-12-01');
    expect(rows[0].dueDate).toBe('2026-12-01');
    expect(rows[1].dueDate).toBe('2026-12-31');
    expect(rows[2].dueDate).toBe('2027-03-01');
    expect(rows[1].dueText).toBe('2026-12-31');
  });
  it('resolves percent-of-price instalments against the price', () => {
    const { rows } = buildDepositTimeline(
      [{ label: '5% on signing', dueDays: 0, percentOfPrice: 5 }],
      85000000,
      null,
    );
    expect(rows[0].amountCents).toBe(4250000);
  });
});

describe('homepage hero — brief §1 (static source checks)', () => {
  const client = readFileSync(join(__dirname, '..', 'app/my-findle/MyFindleClient.tsx'), 'utf8');

  it('production homepage H1 is Visual Doors; MyFindle H1 is the tagline on the token class', () => {
    // Dec 21, 2026 production: / renders SharedNav + SimpleHome, whose
    // VisualDoorsHero carries the one H1. "Ask Findle" is search
    // vocabulary now, not the headline. MyFindleClient (the /my-findle
    // surface this file's other checks cover) keeps its H1 on the
    // .type-ask-findl token class — no inline size.
    const page = readFileSync(join(__dirname, '..', 'app/page.tsx'), 'utf8');
    expect(page).toContain('<SharedNav />');
    expect(page).toContain('<SimpleHome />');
    const hero = readFileSync(
      join(__dirname, '..', 'app/cinematic/VisualDoorsHero.tsx'),
      'utf8',
    );
    expect(hero).toContain('<h1>Four doors.<br /><em>One home.</em><br />Findle.</h1>');
    expect(hero.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(client).toContain('<h1 className="type-ask-findl"');
    expect(client).toContain('>Discover Tomorrow Today</h1>');
    expect(client).not.toContain('>Ask Findle</h1>');
  });

  it('carries the brief\'s exact examples, one per pillar, in pillar order', () => {
    expect(client).toContain("buy: '3-bedroom townhomes in Brampton under $900K'");
    expect(client).toContain("rent: '2-bedroom rentals near Port Credit GO'");
    expect(client).toContain("finance: 'How much cash do I need before closing?'");
    const order = ["'New Projects'", "'Rentals'", "'Finance'"];
    const idx = order.map((label) => client.indexOf(label));
    expect(idx.every((i) => i > 0)).toBe(true);
    expect(idx[0]).toBeLessThan(idx[1]);
    expect(idx[1]).toBeLessThan(idx[2]);
  });

  it('the example never rotates — no rotation timer, no fade state', () => {
    expect(client).not.toContain('EXAMPLE_ROTATE_MS');
    expect(client).not.toContain('setInterval');
    expect(client).not.toContain('exampleFading');
    expect(client).not.toContain('examplePool');
  });

  it('the old headline, hero logo and tagline are off the homepage hero', () => {
    expect(client).not.toContain('Get in before the market');
    expect(client).not.toContain('findle-logo-hero.jpg');
    expect(client).not.toContain('Three journeys');
    expect(client).not.toContain('JourneyCard');
  });

  it('the tagline stays in the footer (and the shared footer / About page carry it)', () => {
    expect(client).toContain('Discover Tomorrow, Today');
    const footer = readFileSync(join(__dirname, '..', 'app/components/Footer.tsx'), 'utf8');
    expect(footer).toContain('Discover Tomorrow, Today');
  });

  it('header carries the official logo artwork top-left; search field is ~680px', () => {
    expect(client).toContain('/images/findle-logo-light.jpg');
    expect(client).toContain('maxWidth: 680');
  });

  it('active pillar gets the cyan logo-geometry underline', () => {
    expect(client).toContain("className={tab === t ? 'findle-pillar-underline' : undefined}");
  });

  it('search input uses the token class, not an inline font size', () => {
    expect(client).toContain('className="type-search-input"');
  });
});
