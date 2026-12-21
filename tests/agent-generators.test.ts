// SensAI Tier 1 generators (Dec 12, 2026): verified-fields-only
// grounding, AI gate off without flag+key, no commission/SensAI
// leakage, unpublished price never quoted.
import { describe, expect, it } from 'vitest';
import {
  aiGate,
  buildPrompt,
  composeDraft,
  publishedPrice,
  verifiedFacts,
  type GeneratorProject,
} from '../lib/agent-generators';

const full: GeneratorProject = {
  slug: 'arbor-grove-brampton',
  title: 'Arbor Grove',
  city: 'Brampton',
  developer: 'Royal Pine Homes',
  price_text: '$711,000',
  price_basis: 'net',
  beds_text: '3–5',
  sqft_text: '1,388–2,637 sq ft',
  selling_status: 'Selling Now',
  neighborhood: null,
};

const sparse: GeneratorProject = {
  slug: 'mystery-project',
  title: 'Mystery Project',
  city: null,
  developer: null,
  price_text: 'Pricing TBA',
  price_basis: null,
  beds_text: null,
  sqft_text: null,
  selling_status: null,
  neighborhood: null,
};

describe('aiGate', () => {
  it('off by default, even with keys present', () => {
    expect(aiGate({ GROQ_API_KEY: 'x' }).enabled).toBe(false);
    expect(aiGate({}).enabled).toBe(false);
  });
  it('off when flag on but no key (gate AI no key)', () => {
    const g = aiGate({ FINDLE_AGENT_AI_ENABLED: 'true' });
    expect(g.enabled).toBe(false);
    expect(g.reason).toMatch(/template/i);
  });
  it('on only with flag + a provider key', () => {
    expect(aiGate({ FINDLE_AGENT_AI_ENABLED: 'true', GROQ_API_KEY: 'x' }).enabled).toBe(true);
    expect(aiGate({ FINDLE_AGENT_AI_ENABLED: 'true', GEMINI_API_KEY: 'x' }).enabled).toBe(true);
    expect(aiGate({ FINDLE_AGENT_AI_ENABLED: 'yes', GROQ_API_KEY: 'x' }).enabled).toBe(false);
  });
});

describe('verified fields', () => {
  it('quotes published price with basis, drops TBA', () => {
    expect(publishedPrice(full)).toBe('$711,000 (net)');
    expect(publishedPrice(sparse)).toBeNull();
  });
  it('usedFields lists only present fields', () => {
    expect(verifiedFacts(full).usedFields).toContain('published price');
    expect(verifiedFacts(sparse).usedFields).toEqual(['title']);
  });
});

describe('composeDraft', () => {
  it.each(['social', 'listing', 'email'] as const)('%s draft is grounded and clean', (kind) => {
    const d = composeDraft(kind, full, 'professional', 'Sam Sharma');
    expect(d.mode).toBe('template');
    expect(d.body).toContain('Arbor Grove');
    expect(d.body).toContain('$711,000');
    expect(d.body).toContain('https://www.findle.global/projects/arbor-grove-brampton');
    expect(d.body.toLowerCase()).not.toMatch(/commission|co-op|sensai/);
  });
  it('never invents a price for unpublished projects', () => {
    for (const kind of ['social', 'listing', 'email'] as const) {
      const d = composeDraft(kind, sparse);
      expect(d.body).not.toMatch(/\$\d/);
      expect(d.headline).not.toMatch(/\$\d/);
    }
  });
  it('social draft carries city hashtags and a CTA', () => {
    const d = composeDraft('social', full);
    expect(d.body).toContain('#Brampton');
    expect(d.body).toMatch(/DM me/);
  });
  it('email draft has subject headline and merge placeholder', () => {
    const d = composeDraft('email', full, 'friendly', 'Sam Sharma');
    expect(d.headline).toMatch(/^Subject:/);
    expect(d.body).toContain('{{first_name}}');
    expect(d.body).toContain('Sam Sharma');
  });
});

describe('buildPrompt', () => {
  it('prompt carries only verified facts and hard rules', () => {
    const p = buildPrompt('listing', sparse, 'luxury');
    expect(p.system).toMatch(/Never invent/);
    expect(p.system.toLowerCase()).toMatch(/commission/);
    expect(p.user).not.toMatch(/\$\d/);
    expect(p.user.toLowerCase()).not.toContain('sensai');
  });
});
