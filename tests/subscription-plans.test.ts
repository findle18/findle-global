import { describe, it, expect } from 'vitest';
import { PLANS, canAccess, checkoutUrl, STRIPE_GATED } from '../lib/subscription-plans';

describe('subscription plans', () => {
  it('three tiers, placeholder pricing only', () => {
    expect(PLANS.map(p => p.id)).toEqual(['free', 'agent-pro', 'team-builder']);
    expect(PLANS[0].pricePlaceholder).toBe('$0');
    // Sam Dec 15: no approval-placeholder wording public.
    expect(PLANS[1].pricePlaceholder).toBe('Coming soon');
    expect(PLANS[2].pricePlaceholder).toBe('Coming soon');
  });
  it('premium data gated from free, unlocked pro/team', () => {
    for (const f of ['deposits','incentives','floorplans','cash-to-close','launch-alerts','crm'] as const) {
      expect(canAccess('free', f)).toBe(false);
      expect(canAccess('agent-pro', f)).toBe(true);
      expect(canAccess('team-builder', f)).toBe(true);
    }
    expect(canAccess('agent-pro', 'featured')).toBe(false);
  });
  it('copy makes no verified / pre-release / WhatsApp overclaim', () => {
    const copy = PLANS.flatMap(p => p.includes).join(' ');
    expect(copy).not.toMatch(/verified|before public release|WhatsApp/i);
    expect(copy).toContain('Builder-published deposit schedules, sourced and dated');
  });
  it('stripe gated, no checkout', () => {
    expect(STRIPE_GATED).toBe(true);
    expect(checkoutUrl('agent-pro')).toBeNull();
  });
});
