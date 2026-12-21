// tests/qr-assistant.test.ts — QR-powered project assistant (2026-11-26).
//
// Pure-logic tests for all five features. Money math is integer cents;
// the acceptance fixtures below reproduce verbatim.

import { describe, it, expect } from 'vitest';
import {
  ARBOR_GROVE_FIXTURE,
  addDaysToDate,
  depositFitVerdict,
  evaluateCashTimeline,
  extractDepositInstalments,
  isDuplicateSheetUpload,
  mentionedBeds,
  mentionsParking,
  parseCashTimeline,
  parseQrPlacement,
  qrParkingAnswer,
  qrTappableAnswers,
  revisionForDateChange,
} from '../lib/qr-assistant';
import { resolveInstalments } from '../lib/help-me-choose';
import { extractSheetDate } from '../lib/help-me-choose';

const ARBOR_DEPOSIT_LINE =
  '$80,000 total — $10,000 with offer; $10,000 in 60 days; $10,000 in 90 days; $10,000 in 120 days; $10,000 in 180 days; $10,000 in 220 days; $10,000 in 280 days; $10,000 in 320 days (per Royal Pine price list, Nov 24, 2026)';

describe('QR placement', () => {
  it('accepts only qr-sign / qr-brochure', () => {
    expect(parseQrPlacement('qr-sign')).toBe('qr-sign');
    expect(parseQrPlacement('qr-brochure')).toBe('qr-brochure');
    expect(parseQrPlacement('qr')).toBeNull();
    expect(parseQrPlacement(null)).toBeNull();
  });
});

describe('Arbor Grove pilot fixture', () => {
  it('records the real deposit schedule and the missing pieces', () => {
    expect(ARBOR_GROVE_FIXTURE.depositTotalCents).toBe(8_000_000);
    expect(ARBOR_GROVE_FIXTURE.depositInputs).toHaveLength(8);
    expect(ARBOR_GROVE_FIXTURE.hasUnits).toBe(false);
    expect(ARBOR_GROVE_FIXTURE.hasBuilderConfirmedSheet).toBe(false);
    expect(ARBOR_GROVE_FIXTURE.hasParkingTerms).toBe(false);
    expect(ARBOR_GROVE_FIXTURE.documentsNeeded.length).toBe(6);
  });

  it('extracts the 8-instalment schedule from the published text line', () => {
    const out = extractDepositInstalments([ARBOR_DEPOSIT_LINE]);
    expect(out).not.toBeNull();
    expect(out!.inputs).toHaveLength(8);
    expect(out!.statedTotalCents).toBe(8_000_000);
    expect(out!.sumMatchesTotal).toBe(true);
    expect(out!.inputs[0].dueDays).toBe(0);
    expect(out!.inputs[7].dueDays).toBe(320);
  });
});

describe('cash timeline — acceptance fixture', () => {
  it('$35k now + $25k in 6 months vs $40k due in 30 days = $5,000 shortfall at day 30', () => {
    const cash = parseCashTimeline('I have $35,000 now and another $25,000 in six months. What can I buy in Brampton?');
    expect(cash).toEqual([
      { availableDays: 0, amountCents: 3_500_000 },
      { availableDays: 180, amountCents: 2_500_000 },
    ]);
    const { instalments } = resolveInstalments(
      [{ dueDays: 30, amountCents: 4_000_000, label: '30 days after signing' }],
      null,
    );
    const evald = evaluateCashTimeline(instalments, cash!, '2026-11-27');
    expect(evald.points).toHaveLength(1);
    expect(evald.points[0].gapCents).toBe(-500_000);
    expect(evald.points[0].cashAvailableCents).toBe(3_500_000);
    expect(evald.points[0].cumulativeDueCents).toBe(4_000_000);
    expect(evald.points[0].calendarDate).toBe('2026-12-27');
    expect(evald.fits).toBe(false);
    expect(evald.tightest?.dueDays).toBe(30);
    expect(depositFitVerdict(evald.tightest, evald.fits)).toContain('$5,000');
  });

  it('the same cash fits once the $25k arrives (day 180)', () => {
    const cash = [
      { availableDays: 0, amountCents: 3_500_000 },
      { availableDays: 180, amountCents: 2_500_000 },
    ];
    const { instalments } = resolveInstalments(
      [
        { dueDays: 30, amountCents: 4_000_000, label: '30 days after signing' },
        { dueDays: 180, amountCents: 1_000_000, label: '180 days after signing' },
      ],
      null,
    );
    const evald = evaluateCashTimeline(instalments, cash, null);
    expect(evald.points[0].gapCents).toBe(-500_000);
    expect(evald.points[1].gapCents).toBe(1_000_000);
    expect(evald.tightest?.dueDays).toBe(30);
  });

  it('signing date turns day-counts into calendar dates; no date stays relative', () => {
    expect(addDaysToDate('2026-11-27', 30)).toBe('2026-12-27');
    expect(addDaysToDate(null, 30)).toBeNull();
    expect(addDaysToDate('not-a-date', 30)).toBeNull();
  });

  it('extracts "Nov 24, 2026" — the month-day-year shape in builder deposit text', () => {
    expect(extractSheetDate('per Royal Pine price list, Nov 24, 2026')).toBe('2026-11-24');
  });
});

describe('QR tappable answers — listing row only', () => {
  const facts = {
    title: 'Arbor Grove',
    city: 'Brampton',
    neighborhood: 'Castlemore',
    developer: 'Royal Pine Homes',
    priceText: 'From $711,000',
    priceBasis: 'net',
    statusText: 'Coming Soon',
    depositLines: [ARBOR_DEPOSIT_LINE],
    highlights: [
      'Freehold townhomes from $711,000 net (Royal Pine Homes)',
      '1,600–2,150 sq ft, 3-storey towns, 3–4 bedrooms',
      'Estimated completion 2028',
    ],
    lastUpdatedAt: '2026-11-24',
    sheetDate: null,
  };

  it('answers price, deposit and occupancy from the record', () => {
    const answers = qrTappableAnswers(facts);
    expect(answers).toHaveLength(3);
    expect(answers[0].answer).toContain('$711,000');
    expect(answers[0].answer).toContain('net of HST rebate');
    expect(answers[1].answer).toContain('$80,000');
    expect(answers[2].state).toBe('estimate');
    expect(answers[2].answer).toContain('Estimated completion 2028');
  });

  it('parking is "not published" — never inferred from beds or price', () => {
    expect(mentionsParking('I want a three-bedroom with two parking spots')).toBe(true);
    expect(mentionedBeds('I want a three-bedroom with two parking spots')).toBe(3);
    const a = qrParkingAnswer(facts, 3);
    expect(a.state).toBe('not-published');
    expect(a.answer).toContain('not published');
    expect(a.answer).toContain('Ask the sales team to confirm');
  });
});

describe('floor-plan watch duplicate suppression', () => {
  it('same fingerprint + same values = duplicate, no alert', () => {
    expect(
      isDuplicateSheetUpload('fp-1', 'fp-1', { price: 71100000, status: 'available' }, { price: 71100000, status: 'available' }),
    ).toBe(true);
  });

  it('new fingerprint or changed value = a real change', () => {
    expect(
      isDuplicateSheetUpload('fp-1', 'fp-2', { price: 71100000 }, { price: 71100000 }),
    ).toBe(false);
    expect(
      isDuplicateSheetUpload('fp-1', 'fp-1', { price: 71100000 }, { price: 72100000 }),
    ).toBe(false);
    expect(isDuplicateSheetUpload(null, 'fp-1', {}, {})).toBe(false);
  });
});

describe('reservation checklist revisions', () => {
  it('a revised date keeps the previous value beside the updated one', () => {
    const r = revisionForDateChange('due_date', '2027-01-15', '2027-02-01', 'Builder update');
    expect(r.previousValue).toBe('2027-01-15');
    expect(r.updatedValue).toBe('2027-02-01');
    expect(r.field).toBe('due_date');
  });
});
