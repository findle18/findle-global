import { describe, expect, it } from 'vitest';
import { isFeaturedSponsor, isVerifiedPro, parseTagList, reviewSummary, type AgentProfile, type AgentReview } from '../lib/agents';

const base: AgentProfile = {
  id: 'a1', user_id: 'u1', handle: 'test', display_name: 'Test', tagline: null,
  bio: 'Bio', brokerage: 'Brokerage', phone: null, email_public: null,
  avatar_url: 'https://x/y.jpg', socials: {}, is_featured: false, status: 'active',
  created_at: '2026-01-01', areas_served: ['Brampton'],
  identity_verified: true, brokerage_verified: true,
  subscription_status: 'active', subscription_expires_at: '2027-01-01',
};
const now = new Date('2026-12-24');

describe('Verified Pro (12)', () => {
  it('active sub + verified + complete = badge', () => expect(isVerifiedPro(base, now)).toBe(true));
  it('no subscription = no badge', () => expect(isVerifiedPro({ ...base, subscription_status: 'none' }, now)).toBe(false));
  it('expired = badge removed', () => expect(isVerifiedPro({ ...base, subscription_expires_at: '2026-01-01' }, now)).toBe(false));
  it('unverified identity = no badge', () => expect(isVerifiedPro({ ...base, identity_verified: false }, now)).toBe(false));
  it('incomplete profile = no badge', () => expect(isVerifiedPro({ ...base, areas_served: [] }, now)).toBe(false));
});

describe('Featured sponsor (11)', () => {
  it('only while term runs', () => {
    expect(isFeaturedSponsor({ ...base, featured_city: 'Brampton', featured_until: '2027-01-01' }, now)).toBe(true);
    expect(isFeaturedSponsor({ ...base, featured_city: 'Brampton', featured_until: '2026-01-01' }, now)).toBe(false);
    expect(isFeaturedSponsor(base, now)).toBe(false);
  });
});

describe('reviews (4)', () => {
  const r = (rating: number, status: string): AgentReview => ({
    id: String(rating), agent_id: 'a1', reviewer_name: 'X', rating, body: 'b', status, created_at: '2026-01-01',
  });
  it('approved only, honest null when none', () => {
    expect(reviewSummary([])).toBeNull();
    expect(reviewSummary([r(5, 'pending')])).toBeNull();
    expect(reviewSummary([r(5, 'approved'), r(4, 'approved'), r(1, 'rejected')])).toEqual({ count: 2, average: 4.5 });
  });
});

describe('parseTagList (2)', () => {
  it('trims dedupes caps', () => {
    expect(parseTagList(' English, Punjabi ,English,, Hindi ')).toEqual(['English', 'Punjabi', 'Hindi']);
  });
});

import { listingShareText, samProfileShareText } from '../lib/share-card';
describe('share cards — Sam only out', () => {
  it('profile share has Sam + brokerage disclosure', () => {
    const t = samProfileShareText();
    expect(t).toContain('Sam Sharma');
    expect(t).toContain('Century 21 Property Zone Realty Inc., Brokerage');
    expect(t).toContain('905-805-4955');
  });
  it('listing share never carries other agent/commission', () => {
    const t = listingShareText({ address: '1 Main St', city: 'Brampton', priceText: '$899,900', mlsNumber: 'W123' });
    expect(t).toContain('Sam Sharma');
    expect(t).toContain('MLS® W123');
    expect(t.toLowerCase()).not.toContain('commission');
    expect(t.toLowerCase()).not.toContain('co-op');
  });
  it('rental share labelled lease/month', () => {
    expect(listingShareText({ city: 'Milton', priceText: '$2,500', rental: true })).toContain('/month');
  });
});

import { realmShareText } from '../lib/share-card';
describe('REALM share example — Lionhead, Sam only', () => {
  it('no listing agent/brokerage/commission', () => {
    const t = realmShareText({ address: '123 Lionhead Golf Club Rd, Brampton', priceText: '$1,199,900', realmUrl: 'https://example.realm/share' });
    expect(t).toContain('Sam Sharma');
    expect(t).toContain('Century 21 Property Zone Realty Inc., Brokerage');
    expect(t).not.toContain('Vitug');
    expect(t).not.toContain('RE/MAX');
    expect(t.toLowerCase()).not.toContain('commission');
  });
});
