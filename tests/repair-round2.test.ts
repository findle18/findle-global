import { describe, expect, it } from 'vitest';
import { resolvePin } from '../lib/mls-map-pins';
import { classifyPriceEvidence } from '../lib/project-conflicts';
import { buildVipPackageEmail, ENCLAVE_DRY_RUN } from '../lib/vip-package-email';
import { SPECIALS, validateSpecial } from '../lib/specials';

describe('R2 coords: null geo_source is never exact', () => {
  const base = { ListingKey: 'X1', Latitude: 43.7, Longitude: -79.7, City: 'Brampton', PostalCode: 'L6Y 1A1' };
  it('null geo_source -> approximate postal', () => {
    const p = resolvePin({ ...base });
    expect(p?.precision).toBe('approximate'); expect(p?.tier).toBe('postal');
  });
  it('address geo_source -> exact', () => {
    expect(resolvePin({ ...base, GeoSource: 'address' })?.tier).toBe('exact');
  });
  it('postal geo_source stays postal', () => {
    expect(resolvePin({ ...base, GeoSource: 'postal' })?.tier).toBe('postal');
  });
});

describe('R2 classifier: Rolling possible-only, Cornerstone conflict', () => {
  it('TBA price (Rolling Woods shape) is possible-only', () => {
    const c = classifyPriceEvidence('Pricing TBA', []);
    expect(c.kind).toBe('tba'); expect(c.confirmRequired).toBe(true); expect(c.exactDollars).toBeNull();
  });
  it('conflicting claims (Cornerstone shape) withheld', () => {
    const c = classifyPriceEvidence('$899,990', ['Starting from $949,990']);
    expect(c.kind).toBe('conflict'); expect(c.confirmRequired).toBe(true); expect(c.exactDollars).toBeNull();
  });
  it('clean exact price confirms', () => {
    const c = classifyPriceEvidence('$889,990', []);
    expect(c.kind).toBe('exact'); expect(c.exactDollars).toBe(889990);
  });
});

describe('R2 VIP package email (Enclave dry-run, no send)', () => {
  const mail = buildVipPackageEmail('Alex Example', ENCLAVE_DRY_RUN);
  it('subject + preheader carry verified figures', () => {
    expect(mail.subject).toContain('The Enclave');
    expect(mail.preheader).toContain('$889,990');
  });
  it('bullets, CTA, Sales Team signature, legal footer', () => {
    for (const s of ['$889,990', '$100,000', 'Nov–Dec 2027', '$10,000 in upgrades',
      'the-enclave-milton', 'Sales Team, Findle', 'Century 21 Property Zone Realty Inc.',
      'confirm', 'Talk to Sales Team']) expect(mail.text).toContain(s);
    expect(mail.html).toContain('View package');
    expect(mail.text).not.toContain('— Sam');
  });
  it('unverified fields are omitted, never invented', () => {
    const bare = buildVipPackageEmail('Alex', { projectName: 'X', projectUrl: 'https://www.findle.global/projects/x' });
    expect(bare.text).not.toMatch(/\$\d/);
    expect(bare.text).toContain('View your package');
  });
});

describe('R2 Honeyfield special shape', () => {
  it('requireCityMatch + direct-inquiry fallback configured', () => {
    const h = SPECIALS.find((s) => s.id === 'honeyfield-townes-hst');
    expect(h?.requireCityMatch).toBe(true);
    expect(h && validateSpecial(h)).toEqual([]);
  });
});
