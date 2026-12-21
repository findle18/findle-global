import { describe, expect, it } from 'vitest';
import { estimateHst, validateToolLead, TOOLS, HST_CONFIG } from '../lib/seo-phase3';
import { gibberishNameScore } from '../lib/finance-spam-guard';

const base = { primaryResidence: true, firstTimeBuyer: false };

describe('HST calculator boundaries', () => {
  it('enhanced window: full relief at $1M, flat $130k to $1.5M', () => {
    const a = estimateHst({ ...base, price: 1_000_000, agreementDate: '2026-06-01' });
    expect(a.scenario).toBe('enhanced-window');
    expect(a.hst).toBe(130_000);
    expect(a.estimatedRelief).toBe(130_000);
    expect(a.netHst).toBe(0);
    const b = estimateHst({ ...base, price: 1_500_000, agreementDate: '2027-03-31' });
    expect(b.estimatedRelief).toBe(130_000);
    expect(b.netHst).toBe(65_000);
  });
  it('enhanced window edges: Mar 31 2027 in, Apr 1 2027 out; Apr 1 2026 in, Mar 31 2026 out', () => {
    expect(estimateHst({ ...base, price: 800_000, agreementDate: '2027-03-31' }).scenario).toBe('enhanced-window');
    expect(estimateHst({ ...base, price: 800_000, agreementDate: '2027-04-01' }).scenario).toBe('standing');
    expect(estimateHst({ ...base, price: 800_000, agreementDate: '2026-04-01' }).scenario).toBe('enhanced-window');
    expect(estimateHst({ ...base, price: 800_000, agreementDate: '2026-03-31' }).scenario).toBe('standing');
  });
  it('phase-out $1.5M–$1.85M reaches $24k at $1.85M and above', () => {
    const mid = estimateHst({ ...base, price: 1_675_000, agreementDate: '2026-06-01' });
    expect(mid.estimatedRelief).toBe(77_000);
    expect(estimateHst({ ...base, price: 1_850_000, agreementDate: '2026-06-01' }).estimatedRelief).toBe(24_000);
    expect(estimateHst({ ...base, price: 2_500_000, agreementDate: '2026-06-01' }).estimatedRelief).toBe(24_000);
  });
  it('standing: federal full ≤$350k, nil ≥$450k, Ontario capped $24k', () => {
    const a = estimateHst({ ...base, price: 350_000, agreementDate: null });
    // federal min(6300, 350k*5%*36%=6300) + Ontario min(24000, 350k*8%*.75=21000)
    expect(a.estimatedRelief).toBe(27_300);
    const b = estimateHst({ ...base, price: 450_000, agreementDate: null });
    expect(b.estimatedRelief).toBe(24_000);
    const c = estimateHst({ ...base, price: 400_000, agreementDate: null });
    expect(c.estimatedRelief).toBe(24_000 + 3_150);
  });
  it('non-primary residence estimates $0 relief; invalid price handled', () => {
    const a = estimateHst({ price: 900_000, primaryResidence: false, firstTimeBuyer: false, agreementDate: '2026-06-01' });
    expect(a.estimatedRelief).toBe(0);
    expect(a.netHst).toBe(a.hst);
    expect(estimateHst({ ...base, price: 0, agreementDate: null }).scenario).toBe('invalid');
  });
  it('config carries source + verified date + may-qualify disclaimer', () => {
    expect(HST_CONFIG.verifiedAt).toBe('2026-12-15');
    expect(HST_CONFIG.sources[0].url).toContain('news.ontario.ca');
    expect(HST_CONFIG.disclaimer).toContain('may qualify');
    expect(HST_CONFIG.disclaimer).toContain('Confirm with the builder');
  });
});

describe('tool lead validation', () => {
  const good = { tool: 'price-change-tracker', name: 'Priya Shah', email: 'priya@example.com', phone: '905-555-1234', city: 'Brampton', consent: true };
  it('accepts a consented lead with tool source tag', () => {
    const r = validateToolLead(good, gibberishNameScore);
    expect(r.ok && !r.spam && r.lead.source).toBe('tool:price-tracker');
  });
  it('requires unticked-by-default consent to be ticked', () => {
    expect(validateToolLead({ ...good, consent: false }, gibberishNameScore).ok).toBe(false);
  });
  it('honeypot and gibberish are silent spam', () => {
    const h = validateToolLead({ ...good, website: 'http://spam' }, gibberishNameScore);
    expect(h.ok && h.spam).toBe(true);
    const g = validateToolLead({ ...good, name: 'Xqzwkjplm Asdfghjkl' }, gibberishNameScore);
    expect(g.ok && g.spam).toBe(true);
  });
  it('rejects bad email/phone/city and unknown tool', () => {
    expect(validateToolLead({ ...good, email: 'nope' }, gibberishNameScore).ok).toBe(false);
    expect(validateToolLead({ ...good, phone: '123' }, gibberishNameScore).ok).toBe(false);
    expect(validateToolLead({ ...good, city: '' }, gibberishNameScore).ok).toBe(false);
    expect(validateToolLead({ ...good, tool: 'nope' }, gibberishNameScore).ok).toBe(false);
  });
  it('every tool has a source tag, FAQ and compliance-safe copy', () => {
    for (const t of TOOLS) {
      expect(t.sourceTag.startsWith('tool:')).toBe(true);
      expect(t.faq.length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(t).toLowerCase()).not.toContain('co-op');
      expect(JSON.stringify(t).toLowerCase()).not.toContain('commission');
    }
  });
});
