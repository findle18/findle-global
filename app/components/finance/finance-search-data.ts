// app/components/finance/finance-search-data.ts — shared data for the
// Finance hub's service buttons and the on-page Finance search.
//
// Single source of truth: MORTGAGE_SERVICE_OPTIONS (lib/finance-provider)
// is the service list. SERVICE_SUBS is the one-line next step under each
// service button. serviceHref is the destination: Purchase goes to the
// full purchase flow; every other service opens the introduction form on
// /finance with that service preselected via ?service= (the form and the
// /api/finance/intro-requests route validate it against the same list).
// FINANCE_SEARCH_ENTRIES is what the on-page search filters: the 7 tools
// + the 10 services + the Nidhi intro fallback.

import { MORTGAGE_SERVICE_OPTIONS } from '../../../lib/finance-provider';

export const SERVICE_SUBS: Record<string, string> = {
  Purchase: 'Build your full purchase plan',
  Renewal: 'Talk to Nidhi about your renewal',
  Refinance: 'Talk to Nidhi about refinancing',
  'Debt Consolidation': 'Talk to Nidhi about consolidating debt',
  'First-Time Buyer': 'Talk to Nidhi about your first home',
  'Self-Employed': 'Talk to Nidhi — self-employed mortgages',
  'New to Canada': 'Talk to Nidhi — new to Canada',
  'Home Renovation': 'Talk to Nidhi about renovation financing',
  Investment: 'Talk to Nidhi about investment property',
  Commercial: 'Talk to Nidhi about commercial mortgages',
};

export const RESIDENTIAL_SERVICES = MORTGAGE_SERVICE_OPTIONS.filter((s) => s !== 'Commercial');

export function serviceHref(service: string): string {
  if (service === 'Purchase') return '/finance/test-my-purchase';
  return `/finance?service=${encodeURIComponent(service)}#mortgage-help`;
}

export interface FinanceSearchEntry {
  id: string;
  kind: 'tool' | 'service' | 'intro';
  title: string;
  sub: string;
  href: string;
  keywords: string;
}

export const FINANCE_TOOLS: { title: string; sub: string; href: string; keywords: string }[] = [
  {
    title: 'Test My Purchase',
    sub: 'Full plan for one project',
    href: '/finance/test-my-purchase',
    keywords: 'purchase buy plan deposits down payment closing monthly full plan',
  },
  {
    title: 'Monthly Payment',
    sub: 'Mortgage + amortization',
    href: '/finance/monthly-payment',
    keywords: 'mortgage monthly payment rate amortization interest',
  },
  {
    title: 'Affordability',
    sub: 'Income → price range',
    href: '/finance/affordability',
    keywords: 'afford affordability income budget how much can i afford price range',
  },
  {
    title: 'Land Transfer Tax',
    sub: 'Ontario LTT + first-time buyer rebate',
    href: '/finance/land-transfer-tax',
    keywords: 'land transfer tax ltt tax first-time buyer rebate toronto municipal',
  },
  {
    title: 'Minimum Down Payment',
    sub: 'Minimum down on any price',
    href: '/finance/minimum-down-payment',
    keywords: 'minimum down payment downpayment how much down do i need tiers first-time repeat',
  },
  {
    title: 'CMHC Insurance',
    sub: 'Default insurance premium',
    href: '/finance/cmhc-insurance',
    keywords: 'cmhc mortgage insurance premium default insurance high-ratio 20 percent',
  },
  {
    title: 'Deposit Schedule',
    sub: 'Dated payment calendar',
    href: '/tools/deposit-schedule',
    keywords: 'deposit schedule milestones instalments installments calendar payments',
  },
  {
    title: 'Closing Cash',
    sub: 'Cash needed at closing',
    href: '/tools/pre-construction-cash-needed',
    keywords: 'closing cash needed down payment balance legal levies ltt',
  },
  {
    title: 'Compare',
    sub: 'Line up 2–3 projects',
    href: '/tools/pre-construction-comparison',
    keywords: 'compare comparison side by side two projects three projects',
  },
];

const SERVICE_KEYWORDS: Record<string, string> = {
  Purchase: 'buy purchase first home',
  Renewal: 'renewal renew mortgage renewal',
  Refinance: 'refinance refinancing',
  'Debt Consolidation': 'debt consolidate consolidation loans',
  'First-Time Buyer': 'first time buyer first home ftb',
  'Self-Employed': 'self employed business owner stated income',
  'New to Canada': 'new to canada newcomer immigrant',
  'Home Renovation': 'renovation renovate home improvement',
  Investment: 'investment investor rental property',
  Commercial: 'commercial business property',
};

export const FINANCE_SEARCH_ENTRIES: FinanceSearchEntry[] = [
  ...FINANCE_TOOLS.map((t) => ({
    id: `tool-${t.title}`,
    kind: 'tool' as const,
    title: t.title,
    sub: t.sub,
    href: t.href,
    keywords: t.keywords,
  })),
  ...MORTGAGE_SERVICE_OPTIONS.map((s) => ({
    id: `service-${s}`,
    kind: 'service' as const,
    title: s,
    sub: SERVICE_SUBS[s] ?? 'Talk to Nidhi',
    href: serviceHref(s),
    keywords: SERVICE_KEYWORDS[s] ?? s.toLowerCase(),
  })),
  {
    id: 'intro-nidhi',
    kind: 'intro' as const,
    title: 'Talk to Nidhi',
    sub: 'Mortgage help with Nidhi Sharma — 437-580-0999',
    href: '#mortgage-help',
    keywords: 'nidhi mortgage help broker agent pre-approval preapproval talk contact',
  },
];
