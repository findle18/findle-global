// Subscription plans backed by project details (preview, Dec 15 2026).
// Pricing coming soon — no final prices before any
// live offer. Stripe is gated: no checkout, no signup charge, no keys
// required. Premium project data is entitlement-gated by tier.
export type PlanId = 'free' | 'agent-pro' | 'team-builder';
export type PremiumFeature =
  | 'deposits' | 'incentives' | 'floorplans' | 'cash-to-close'
  | 'launch-alerts' | 'crm' | 'featured' | 'analytics' | 'leads';

export interface Plan {
  id: PlanId; name: string; audience: string;
  pricePlaceholder: string; cta: string; highlighted?: boolean;
  includes: string[]; features: PremiumFeature[];
}

export const PLANS: Plan[] = [
  {
    id: 'free', name: 'Free', audience: 'Buyers & browsers',
    pricePlaceholder: '$0', cta: 'Start free',
    includes: ['Search 858+ Ontario pre-construction projects', 'Basic starting price & city guides', 'Resale & rental search', 'Save homes'],
    features: [],
  },
  {
    id: 'agent-pro', name: 'Agent Pro', audience: 'REALTORS® who sell pre-construction',
    pricePlaceholder: 'Coming soon', cta: 'Join waitlist', highlighted: true,
    includes: ['Builder-published deposit schedules, sourced and dated', 'Incentives & price-change alerts', 'Floor plans & availability', 'Cash-to-close calculator per project', 'Launch alerts', 'Findle CRM follow-up'],
    features: ['deposits', 'incentives', 'floorplans', 'cash-to-close', 'launch-alerts', 'crm'],
  },
  {
    id: 'team-builder', name: 'Team / Builder', audience: 'Teams, brokerages & builders',
    pricePlaceholder: 'Coming soon', cta: 'Talk to Findle',
    includes: ['Everything in Agent Pro', 'Featured project placement', 'Qualified lead routing', 'Builder & campaign analytics', 'Multi-agent seats & roles'],
    features: ['deposits', 'incentives', 'floorplans', 'cash-to-close', 'launch-alerts', 'crm', 'featured', 'analytics', 'leads'],
  },
];

export const STRIPE_GATED = true; // flip only with Sam go + keys + approved pricing
export function canAccess(plan: PlanId, feature: PremiumFeature): boolean {
  return PLANS.find((p) => p.id === plan)?.features.includes(feature) ?? false;
}
export function checkoutUrl(_plan: PlanId): null { return null; } // gated: no checkout
