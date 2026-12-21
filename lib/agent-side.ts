// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// Pure helpers + types for the agent workspace. No I/O here: every
// figure the UI shows comes from stored rows (or is labelled as a
// placeholder). Prices are NEVER numbers in this file — every tier,
// founding offer and prepay term is '[PRICE — TO DECIDE]' per Sam
// (Nov 24: "We can discuss the pricing later. Let's design the
// platform first").

export type AgentProfileStatus = 'pending' | 'active' | 'suspended';

export type AgentRegistration = {
  id: string;
  agent_id: string;
  project_slug: string;
  project_title: string;
  status: 'registered' | 'waitlist' | 'withdrawn';
  registered_at: string;
  created_at: string;
};

export type AgentLeadRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  target_property: string | null;
  buyer_type: string | null;
  status: string | null;
  source: string | null;
  stage: string | null;
  budget: string | null;
  areas: string | null;
  next_action: string | null;
  next_action_due: string | null;
  agent_id: string | null;
  created_at: string;
};

/** Pipeline stages shown in the agent workspace (stored in leads.stage). */
export const AGENT_LEAD_STAGES = ['New', 'Contacted', 'Qualified', 'Viewing', 'Offer', 'Closed', 'Lost'] as const;

/**
 * Per-agent storage quota.
 *
 * 100 MB per agent. Reasoning: it equals the existing single-video
 * 100 MB cap, so an agent can always upload at least one full video;
 * the shared `images` bucket held ~35 MB on 2026-11-25 of the 1 GB
 * Supabase free tier, so Sam plus ~9 agents at full cap fit before
 * the bucket fills; usage is visible to the agent in the Studio and
 * enforced at upload-mint time in /api/agents/upload. A Supabase Pro
 * storage upgrade is the lever if agents fill it — the cap is a
 * product guardrail, not a hard platform limit.
 */
export const AGENT_STORAGE_QUOTA_BYTES = 100 * 1024 * 1024; // 100 MB

export function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${n} B`;
}

export type QuotaCheck = {
  allowed: boolean;
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
};

/** Pure quota check: would adding `newFileBytes` exceed the cap? */
export function storageQuotaStatus(
  usedBytes: number,
  newFileBytes: number,
  quotaBytes: number = AGENT_STORAGE_QUOTA_BYTES,
): QuotaCheck {
  const used = Math.max(0, Math.floor(usedBytes));
  const next = Math.max(0, Math.floor(newFileBytes));
  const remaining = Math.max(0, quotaBytes - used);
  return {
    allowed: used + next <= quotaBytes,
    usedBytes: used,
    quotaBytes,
    remainingBytes: remaining,
  };
}

/** Only an active profile may work the workspace or publish. */
export function canWorkAsAgent(status: string | null | undefined): boolean {
  return status === 'active';
}

/** A pending profile is invisible on /agents until an admin activates it. */
export function isPendingProfile(status: string | null | undefined): boolean {
  return status === 'pending';
}

// ---------------------------------------------------------------------------
// Billing — subscription management screen. PLACEHOLDERS ONLY.
// Every price is the literal string '[PRICE — TO DECIDE]'; no number
// anywhere in this section is a price, a charge, or a commitment.
// There is no payment flow, no card field, and nothing is charged.
// ---------------------------------------------------------------------------
export const PRICE_TO_DECIDE = '[PRICE — TO DECIDE]';

export type BillingTier = {
  name: string;
  price: string;
  period: string;
  features: string[];
};

export const BILLING_TIERS: BillingTier[] = [
  {
    name: 'Solo',
    price: PRICE_TO_DECIDE,
    period: 'per month',
    features: ['Your own CRM tenancy', 'Client app seats for your buyers', 'Launch digest + registrations'],
  },
  {
    name: 'Growth',
    price: PRICE_TO_DECIDE,
    period: 'per month',
    features: ['Everything in Solo', 'Social layer + leaderboard', 'Weekly digest to your followers'],
  },
  {
    name: 'Team',
    price: PRICE_TO_DECIDE,
    period: 'per month',
    features: ['Everything in Growth', 'Per-seat plans for your team', 'HQ view across your agents'],
  },
];

export const BILLING_FOUNDING_OFFER = {
  title: 'Founding offer',
  price: PRICE_TO_DECIDE,
  detail: 'Founding terms for the first agents on Findle Experts — to be decided.',
};

export const BILLING_PREPAY_TERMS = {
  title: 'Prepay terms',
  monthly: PRICE_TO_DECIDE,
  annual: PRICE_TO_DECIDE,
  detail: 'Monthly and annual prepay terms — to be decided.',
};
