import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('brokerage / owner identity (RECO + PropTx IDX/VOW)', () => {
  it('homepage top has no brokerage identity band (Sam, Dec 10 2026)', () => {
    const home = read('app/page.tsx');
    expect(home).not.toContain('BrokerageIdentity');
    // Dec 2026 homepage: SharedNav + SimpleHome (Visual Doors);
    // FuturisticHeader/CinematicHome no longer render on /.
    expect(home).toContain('<SharedNav />');
    expect(home).toContain('<SimpleHome />');
    expect(home).toContain('<FuturisticFooter />');
  });

  it('identity component carries logo, owner, brokerage, address, RECO', () => {
    const c = read('app/components/BrokerageIdentity.tsx');
    expect(c).toContain('/assets/century21-property-zone-brokerage-logo.jpg');
    expect(c).toContain('Century 21 Property Zone Realty Inc., Brokerage');
    expect(c).toContain('Findle is owned and operated by Sam Sharma Realty');
    expect(c).toContain('Owner: Sam Sharma Realty');
    expect(c).toContain('9628895');
    expect(c).toContain('5 Montpelier Street, Unit 313, Brampton, ON');
    expect(existsSync(join(root, 'public/assets/century21-property-zone-brokerage-logo.jpg'))).toBe(true);
  });

  it('both public footers put identity in Contact Us column + IDX/VOW wording', () => {
    for (const p of ['app/components/Footer.tsx', 'app/components/FuturisticFooter.tsx']) {
      const s = read(p);
      expect(s).toContain('Contact Us');
      expect(s.indexOf('Contact Us')).toBeLessThan(s.indexOf('<BrokerageIdentity'));
      expect(s.match(/<BrokerageIdentity/g)).toHaveLength(1);
      expect(s).toContain('owned and operated by Sam Sharma Realty');
      expect(s).toContain('IDX/VOW');
      expect(s).toContain('registered users who sign in');
      expect(s).not.toContain('not itself a licensed brokerage');
    }
  });

  it('contact page carries the owner/brokerage identity block', () => {
    const contact = read('app/contact/page.tsx');
    expect(contact).toContain("from '../components/BrokerageIdentity'");
    expect(contact).toContain('<BrokerageIdentity variant="contact" />');
  });

  it('about and terms align owner wording and MLS data terms', () => {
    const about = read('app/about/page.tsx');
    const terms = read('app/terms/page.tsx');
    expect(about).toContain('Owner: Sam Sharma Realty');
    expect(about).toContain('century21-property-zone-brokerage-logo.jpg');
    expect(terms).toContain('Findle is owned and operated by Sam Sharma Realty');
    expect(terms).toContain('MLS');
    expect(terms).toContain('personal, non-commercial use only');
    expect(terms).toContain('not displayed publicly');
  });
});
