import { describe, expect, it } from 'vitest';
import { normalizeProjectRow } from '../lib/normalized-project';
import { findleScore } from '../lib/findle-score';
import { buildTruthSheet } from '../lib/truth-sheet';
import { fieldStatusFromTruth } from '../lib/field-status';

const fullRow = {
  id: 't', title: 'Arbor-like', developer: 'Builder', city: 'Brampton',
  price_text: 'From $711,000', price_basis: 'net',
  beds_text: '3 - 5 bedrooms', sqft_text: '1,388 - 2,637 Sq.Ft',
  deposit_list: ['Towns: $80,000 total — $10,000 on signing, $10,000 in 30 days, $20,000 in 90 days, $20,000 in 180 days, $20,000 in 270 days (per builder price list, Nov 24, 2026)'],
  selling_status: 'Selling Now', latitude: 43.7315, longitude: -79.7624,
};

describe('PR2 score cannot contradict Truth Sheet', () => {
  it('unknown levy/assignment/occupancy + unverified floor plans + unrecorded availability caps below 85, never 100', () => {
    const sheet = buildTruthSheet(fullRow);
    expect(sheet.unknownLabels.length).toBeGreaterThan(0); // levy/assignment/occupancy
    const s = findleScore(normalizeProjectRow(fullRow), {
      documentsCount: 1,
      fieldStatus: fieldStatusFromTruth(sheet, {
        floorPlansVerified: false, availabilityRecorded: false,
        locationConflict: true, priceConflict: false,
      }),
    });
    expect(s.score).toBeLessThan(85);
    expect(s.score).not.toBe(100);
    expect(s.label).not.toBe('Well documented');
    expect(s.deductions.join(' ')).toMatch(/floor plans/i);
    expect(s.deductions.join(' ')).toMatch(/Availability/);
    expect(s.deductions.join(' ')).toMatch(/location/i);
    expect(s.confidence).not.toBe('High');
  });

  it('fully known field status keeps 100', () => {
    const sheet = { ...buildTruthSheet(fullRow), unknownLabels: [] };
    const s = findleScore(normalizeProjectRow(fullRow), {
      documentsCount: 1,
      fieldStatus: fieldStatusFromTruth(sheet, {
        floorPlansVerified: true, availabilityRecorded: true,
        locationConflict: false, priceConflict: false,
      }),
    });
    expect(s.score).toBe(100);
    expect(s.deductions).toEqual([]);
  });
});
