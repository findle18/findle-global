// tests/let-builders-find-me.test.ts — "Let builders find me" (2026-11-27).
//
// Pure-logic tests: the NL draft parser, the single rep-facing
// projection (PII-leak test), the deposit-gap math, per-requirement
// verdicts, and the two-business-day pilot metric. No live data, no
// network — the same style as tests/help-me-choose.test.ts.

import { describe, it, expect } from 'vitest';
import {
  parseBriefDraft,
  projectBrief,
  BRIEF_PRIVATE_FIELDS,
  evaluateOffer,
  depositGaps,
  cashAvailableOn,
  parkingVerdict,
  businessDaysBetween,
  usableOfferWithinTwoBusinessDays,
  countBriefsWithUsableOffer,
  fmtCents,
  type BuyerBrief,
  type ReplyTerms,
  type BriefCriteria,
} from '../lib/let-builders-find-me';

// Re-exported for the summary check below.
import { fmtCents as hmcFmt } from '../lib/help-me-choose';

const EXAMPLE_TEXT =
  'I want a three-bedroom townhome within 20 minutes of my parents in Brampton. ' +
  'I have $40,000 now and another $30,000 in June. I need two parking spots.';

function exampleBrief(): BriefCriteria {
  return {
    cities: ['Brampton'],
    nearbyPlace: "My parents's place",
    travelMode: null,
    homeTypes: ['townhouse'],
    bedrooms: 3,
    priceCeilingCents: null,
    cashTranches: [
      { amountCents: 4_000_000, availableDate: null, label: 'Now' },
      { amountCents: 3_000_000, availableDate: '2027-06-01', label: 'June 2027' },
    ],
    moveInWindow: null,
    mustHaves: [
      { text: '2 parking spots', kind: 'deal_breaker' },
      { text: 'Within 20 minutes of my parents', kind: 'preference' },
    ],
    preferredProjectIds: [],
  };
}

function exampleReply(overrides: Partial<ReplyTerms> = {}): ReplyTerms {
  return {
    id: 'reply-1',
    projectTitle: 'Heritage Heights',
    projectId: '60586363-57f7-4527-87b7-82217f744ea8',
    unitLabel: 'The Archdale — 21 ft Urban Town',
    unitId: '99cd3aff-daf6-4333-8ab7-1653e9aab8c6',
    unitBeds: 3,
    kind: 'offer',
    priceCents: 61_999_000,
    priceBasis: 'hst_included',
    priceNeedsConfirmation: false,
    deposits: [
      { label: 'At signing', dueDate: '2026-12-15', dueDays: 0, amountCents: 2_500_000 },
      { label: '30 days after signing', dueDate: '2027-01-15', dueDays: 30, amountCents: 2_000_000 },
    ],
    depositNeedsConfirmation: false,
    parkingCount: 1,
    parkingNeedsConfirmation: true,
    occupancyDate: '2027-09-01',
    occupancyText: 'Estimated occupancy September 2027',
    occupancyNeedsConfirmation: true,
    offerExpiresAt: '2027-01-31T00:00:00Z',
    verification: 'rep_stated',
    sheetDate: null,
    suppliedBy: 'Paradise Developments rep',
    suppliedByRole: 'rep',
    submittedAt: '2026-11-27T12:00:00Z',
    status: 'submitted',
    ...overrides,
  };
}

describe('parseBriefDraft — the example brief', () => {
  it('parses the acceptance example into an editable draft', () => {
    const draft = parseBriefDraft(EXAMPLE_TEXT, new Date('2026-11-27T00:00:00Z'));
    expect(draft.bedrooms).toBe(3);
    expect(draft.homeTypes).toContain('townhouse');
    expect(draft.cities).toContain('Brampton');
    expect(draft.cashTranches).toHaveLength(2);
    expect(draft.cashTranches[0].amountCents).toBe(4_000_000);
    expect(draft.cashTranches[1].amountCents).toBe(3_000_000);
    expect(draft.cashTranches[1].label).toBe('June 2027');
    // The day in June is unknown — no date is invented.
    expect(draft.cashTranches[1].availableDate).toBeNull();
    expect(draft.needs).toContain('trancheDate');
    expect(draft.needs).toContain('nearbyPlace');
    expect(draft.needs).toContain('travelMode');
    expect(draft.mustHaves.some((m) => /2 parking spots/.test(m.text))).toBe(true);
    expect(draft.rawMessage).toBe(EXAMPLE_TEXT);
  });

  it('does not invent a price ceiling the buyer never stated', () => {
    expect(parseBriefDraft(EXAMPLE_TEXT).priceCeilingCents).toBeNull();
  });

  it('parses an explicit ceiling when the buyer states one', () => {
    const draft = parseBriefDraft('Looking in Brampton, up to $700,000, 3 bedrooms.');
    expect(draft.priceCeilingCents).toBe(70_000_000);
    expect(draft.bedrooms).toBe(3);
  });
});

describe('projectBrief — one projection, no PII', () => {
  it('exposes criteria only; names, contacts, exact addresses and the raw chat never appear', () => {
    const brief: BuyerBrief = {
      ...exampleBrief(),
      id: 'brief-1',
      status: 'submitted',
      contactName: 'Test Buyer',
      contactEmail: 'buyer@example.invalid',
      contactPhone: '+1 905-555-0100',
      rawMessage: EXAMPLE_TEXT,
    };
    const projection = projectBrief(brief);
    const json = JSON.stringify(projection);
    expect(json).not.toContain('Test Buyer');
    expect(json).not.toContain('buyer@example.invalid');
    expect(json).not.toContain('905-555-0100');
    expect(json).not.toContain('three-bedroom townhome within 20 minutes');
    for (const field of BRIEF_PRIVATE_FIELDS) {
      expect(Object.keys(projection)).not.toContain(field);
    }
    // And the criteria DO survive the projection.
    expect(projection.cities).toEqual(['Brampton']);
    expect(projection.bedrooms).toBe(3);
    expect(projection.cashTranches).toHaveLength(2);
    expect(projection.mustHaves[0].kind).toBe('deal_breaker');
  });
});

describe('deposit gaps — cumulative deposits vs dated cash', () => {
  it('spots the $5,000 gap: $45,000 due before the June funds arrive', () => {
    const brief = exampleBrief();
    const reply = exampleReply();
    const { gaps, unplaceableCents } = depositGaps(reply.deposits, brief.cashTranches);
    expect(unplaceableCents).toBe(0);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].dueDate).toBe('2027-01-15');
    expect(gaps[0].cumulativeDueCents).toBe(4_500_000);
    expect(gaps[0].cashAvailableCents).toBe(4_000_000);
    expect(gaps[0].gapCents).toBe(500_000);
    expect(hmcFmt(gaps[0].gapCents)).toBe('$5,000');
  });

  it('no gap once the June tranche is available', () => {
    const brief = exampleBrief();
    const { gaps } = depositGaps(
      [{ label: 'June instalment', dueDate: '2027-06-15', dueDays: 180, amountCents: 4_500_000 }],
      brief.cashTranches,
    );
    expect(gaps).toHaveLength(0);
  });

  it('cashAvailableOn counts only tranches available by that date', () => {
    const brief = exampleBrief();
    expect(cashAvailableOn(brief.cashTranches, '2027-01-15')).toBe(4_000_000);
    expect(cashAvailableOn(brief.cashTranches, '2027-06-01')).toBe(7_000_000);
    // A tranche with an unknown date never covers a deadline.
    expect(
      cashAvailableOn(
        [{ amountCents: 9_999_000, availableDate: null, label: 'June 2027' }],
        '2027-06-15',
      ),
    ).toBe(0);
  });
});

describe('evaluateOffer — verdicts, deal-breakers first', () => {
  it('example reply: bedrooms meet, parking needs confirmation, deposits fall short', () => {
    const ev = evaluateOffer(exampleBrief(), exampleReply(), new Date('2026-11-27T00:00:00Z'));
    expect(ev.expired).toBe(false);
    expect(ev.gaps).toHaveLength(1);
    const beds = ev.verdicts.find((v) => /bedroom/i.test(v.label));
    expect(beds?.verdict).toBe('meets');
    const parking = ev.verdicts.find((v) => /parking/i.test(v.label));
    expect(parking?.verdict).toBe('needs_confirmation');
    expect(parking?.detail).toContain('second spot');
    const deposits = ev.verdicts.find((v) => /Deposits fit/i.test(v.label));
    expect(deposits?.verdict).toBe('falls_short');
    expect(deposits?.detail).toContain('$5,000');
    expect(deposits?.detail).toContain('2027-01-15');
    // The parking deal-breaker sorts before core requirements.
    expect(ev.verdicts[0].kind).toBe('deal_breaker');
    expect(ev.hasOpenDealBreaker).toBe(true);
  });

  it('two confirmed spots meet the parking deal-breaker', () => {
    const ev = evaluateOffer(
      exampleBrief(),
      exampleReply({ parkingCount: 2, parkingNeedsConfirmation: false }),
      new Date('2026-11-27T00:00:00Z'),
    );
    const parking = ev.verdicts.find((v) => /parking/i.test(v.label));
    expect(parking?.verdict).toBe('meets');
    expect(ev.hasOpenDealBreaker).toBe(false);
  });

  it('price over the ceiling falls short; a flagged price needs confirmation', () => {
    const brief = { ...exampleBrief(), priceCeilingCents: 60_000_000 };
    const over = evaluateOffer(brief, exampleReply(), new Date('2026-11-27T00:00:00Z'));
    expect(over.verdicts.find((v) => /Price within/i.test(v.label))?.verdict).toBe('falls_short');
    const flagged = evaluateOffer(
      brief,
      exampleReply({ priceNeedsConfirmation: true }),
      new Date('2026-11-27T00:00:00Z'),
    );
    expect(flagged.verdicts.find((v) => /Price within/i.test(v.label))?.verdict).toBe('needs_confirmation');
  });

  it('an expired offer is marked expired', () => {
    const ev = evaluateOffer(
      exampleBrief(),
      exampleReply({ offerExpiresAt: '2026-11-01T00:00:00Z' }),
      new Date('2026-11-27T00:00:00Z'),
    );
    expect(ev.expired).toBe(true);
  });

  it('a reply with no unit cannot confirm bedrooms', () => {
    const ev = evaluateOffer(
      exampleBrief(),
      exampleReply({ unitId: null, unitLabel: null, unitBeds: null, kind: 'follow_up' }),
      new Date('2026-11-27T00:00:00Z'),
    );
    expect(ev.verdicts.find((v) => /bedroom/i.test(v.label))?.verdict).toBe('needs_confirmation');
  });
});

describe('parkingVerdict', () => {
  it('documents confirming one spot leave the second an open question', () => {
    const p = parkingVerdict(2, exampleReply());
    expect(p.verdict).toBe('needs_confirmation');
    expect(p.detail).toContain('second spot');
  });
});

describe('pilot metrics — two business days, briefs counted once', () => {
  it('Friday share → Tuesday reply is two business days', () => {
    // 2026-11-27 is a Friday; Mon 30 + Tue Dec 1 = 2 business days.
    expect(
      businessDaysBetween(new Date('2026-11-27T10:00:00Z'), new Date('2026-12-01T10:00:00Z')),
    ).toBe(2);
  });

  it('weekends do not count', () => {
    expect(
      businessDaysBetween(new Date('2026-11-27T10:00:00Z'), new Date('2026-11-30T10:00:00Z')),
    ).toBe(1);
  });

  it('usableOfferWithinTwoBusinessDays gates on the two-day window', () => {
    expect(usableOfferWithinTwoBusinessDays('2026-11-27T10:00:00Z', '2026-12-01T10:00:00Z')).toBe(true);
    expect(usableOfferWithinTwoBusinessDays('2026-11-27T10:00:00Z', '2026-12-02T10:00:00Z')).toBe(false);
    expect(usableOfferWithinTwoBusinessDays(null, '2026-12-01T10:00:00Z')).toBeNull();
  });

  it('three replies from one builder still count as one brief', () => {
    expect(
      countBriefsWithUsableOffer([
        { briefId: 'a', usable: true },
        { briefId: 'a', usable: true },
        { briefId: 'a', usable: true },
        { briefId: 'b', usable: false },
      ]),
    ).toBe(1);
  });
});

describe('fmtCents passthrough', () => {
  it('formats the gap in whole dollars', () => {
    expect(fmtCents(500_000)).toBe('$5,000');
  });
});
