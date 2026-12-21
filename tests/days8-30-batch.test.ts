import { describe, expect, it } from 'vitest';
import {
  cleanOccupancyLines,
  occupancyLineContainsPrice,
  validateListingRow,
} from '../lib/data-quality';
import { findOccupancyLines } from '../lib/help-me-choose';
import { documentLabel, documentTypeLabel } from '../lib/format';

describe('data-quality guards (Days 8–30)', () => {
  it('flags occupancy lines carrying a price, keeps clean dates', () => {
    expect(occupancyLineContainsPrice('Occupancy from $711,000')).toBe(true);
    expect(occupancyLineContainsPrice('Estimated occupancy Fall 2027')).toBe(false);
    expect(cleanOccupancyLines([
      'Occupancy from $711,000',
      'Closing Spring 2028',
      'Prices from $500K',
    ])).toEqual(['Closing Spring 2028']);
  });

  it('findOccupancyLines no longer surfaces price highlights', () => {
    expect(findOccupancyLines(['Occupancy 2027 — from $699,990'], ['Ready 2028']))
      .toEqual(['Ready 2028']);
  });

  it('classifies a malformed Selling Now row', () => {
    const issues = validateListingRow({
      selling_status: 'Selling Now',
      price_basis: null,
      beds_text: 'Condos',
      sqft_text: 'See documents',
      deposit_list: [],
      highlights: [],
      incentives_list: [],
      document_links: ['https://drive.google.com/file/d/abc/view'],
    });
    expect(issues).toEqual(expect.arrayContaining([
      'beds_no_digit', 'sqft_no_digit', 'price_basis_unknown',
      'deposit_missing', 'occupancy_missing', 'document_drive_only',
    ]));
  });

  it('clean row raises nothing; completeness only for Selling Now', () => {
    expect(validateListingRow({
      selling_status: 'Coming Soon',
      price_basis: 'net',
      beds_text: '3',
      sqft_text: '1,200 sq. ft.',
      deposit_list: [],
      highlights: [],
      incentives_list: [],
      document_links: ['https://builder.example.com/price-list.pdf'],
    })).toEqual([]);
  });
});

describe('document labelling (Days 8–30)', () => {
  it('labels type from filename evidence, date only when present', () => {
    expect(documentTypeLabel('Arbor Grove Price List Nov 24 2026'))
      .toBe('Price list — Nov 24, 2026');
    expect(documentTypeLabel('deposit-structure')).toBe('Deposit structure');
    expect(documentTypeLabel('random-scan-0042')).toBeNull();
    expect(documentLabel('https://builder.example.com/files/brochure.pdf', 0)).toBe('Brochure');
  });

  it('Drive links stay generic-numbered (no invented type)', () => {
    expect(documentLabel('https://drive.google.com/file/d/abc/view', 1))
      .toBe('Builder document 2 (Google Drive)');
  });
});
