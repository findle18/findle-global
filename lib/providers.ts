// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4, Flow D).
//
// Pure helpers for the provider workspace (/providers). Nothing here
// invents a provider, licence, price, or enquiry — an unpublished
// price renders as a placeholder, never a number.
//
// Status model (migration 20261125_provider_side.sql): an application
// creates a PENDING profile, invisible to the public. An admin
// verifies the licence (regulated categories) and publishes it as
// ACTIVE. 'published' is the legacy value on the seeded anchor row
// (Nidhi Sharma Mortgages) and stays publicly visible alongside
// 'active'. An open complaint suspends the listing; resolving it
// never re-publishes — an admin must verify again.

import { providerLabel } from './client-app';

export { providerLabel };

/** Categories an application may pick (design §4.4 + Inspector). */
export const PROVIDER_APPLICATION_CATEGORIES = [
  'Mortgage',
  'Legal',
  'Moving',
  'Home services',
  'Inspector',
  'Insurance',
] as const;
export type ProviderApplicationCategory = (typeof PROVIDER_APPLICATION_CATEGORIES)[number];

export function isProviderApplicationCategory(v: unknown): v is ProviderApplicationCategory {
  return (
    typeof v === 'string' && (PROVIDER_APPLICATION_CATEGORIES as readonly string[]).includes(v)
  );
}

/** Regulated categories: a licence/registration number is required and verified before publishing. */
export const REGULATED_PROVIDER_CATEGORIES = ['Mortgage', 'Legal', 'Insurance'] as const;

export function providerCategoryNeedsLicence(category: string): boolean {
  return (REGULATED_PROVIDER_CATEGORIES as readonly string[]).includes(category);
}

/** Where an enquiry came from — the monthly report counts by source. */
export const PROVIDER_ENQUIRY_SOURCES = ['directory', 'closing-checklist'] as const;
export type ProviderEnquirySource = (typeof PROVIDER_ENQUIRY_SOURCES)[number];

export function isProviderEnquirySource(v: unknown): v is ProviderEnquirySource {
  return typeof v === 'string' && (PROVIDER_ENQUIRY_SOURCES as readonly string[]).includes(v);
}

/**
 * A listing is publicly visible only when verified and published.
 * Pending, draft, and suspended listings are never public.
 */
export function providerListingVisible(status: string): boolean {
  return status === 'published' || status === 'active';
}

/** Plain-English status for the provider dashboard (never a guess). */
export function providerStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Pending verification';
    case 'active':
    case 'published':
      return 'Listed';
    case 'suspended':
      return 'Suspended — under review';
    case 'draft':
      return 'Draft';
    default:
      return 'Unknown';
  }
}

/** An unresolved complaint takes the listing down. */
export function shouldSuspendListing(openComplaintCount: number): boolean {
  return openComplaintCount > 0;
}

export interface ProviderApplicationInput {
  businessName: string;
  category: string;
  serviceArea: string;
  contactName: string;
  phone: string;
  email: string;
  website: string;
  licenceNumber: string;
  licenceRegulator: string;
  photoUrl: string;
  logoUrl: string;
}

function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isWebAddress(v: string): boolean {
  if (/\s/.test(v)) return false;
  try {
    new URL(v.startsWith('http') ? v : `https://${v}`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate a provider application before it is sent. A regulated
 * category without a licence/registration number is refused here
 * AND by the database CHECK — the licence gate never depends on
 * one layer alone. Returns the error, or null when valid.
 */
export function validateProviderApplication(input: ProviderApplicationInput): string | null {
  if (!input.businessName.trim()) return 'Business name is required.';
  if (input.businessName.trim().length > 120) return 'Business name must be 120 characters or fewer.';
  if (!isProviderApplicationCategory(input.category)) return 'Choose a valid category.';
  if (providerCategoryNeedsLicence(input.category) && !input.licenceNumber.trim()) {
    return 'A licence / registration number is required for this category and must be verified before publishing.';
  }
  if (input.licenceNumber.trim().length > 100) return 'Licence / registration number is too long.';
  if (input.licenceRegulator.trim().length > 200) return 'Licence regulator is too long.';
  if (input.serviceArea.trim().length > 200) return 'Service area is too long.';
  if (input.contactName.trim().length > 120) return 'Contact name is too long.';
  if (input.phone.trim().length > 40) return 'Phone number is too long.';
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return 'A valid email address is required.';
  }
  if (input.website.trim() && !isWebAddress(input.website.trim())) {
    return 'Website must be a valid web address.';
  }
  if (input.photoUrl.trim() && !isHttpUrl(input.photoUrl.trim())) {
    return 'Photo must be a full http(s) URL.';
  }
  if (input.logoUrl.trim() && !isHttpUrl(input.logoUrl.trim())) {
    return 'Logo must be a full http(s) URL.';
  }
  return null;
}

/** A complaint is 1–2000 characters of text about a listing. */
export function validateComplaint(body: string): string | null {
  const text = body.trim();
  if (text.length < 1) return 'Write what went wrong with the listing.';
  if (text.length > 2000) return 'A complaint must be 2000 characters or fewer.';
  return null;
}

export interface ProviderEnquiryCountRow {
  created_at: string;
  source: string | null;
}

function torontoMonthKey(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(iso));
  const year = parts.find((p) => p.type === 'year')?.value || '';
  const month = parts.find((p) => p.type === 'month')?.value || '';
  return `${year}-${month}`;
}

export interface ProviderMonthlyReport {
  thisMonthTotal: number;
  thisMonthBySource: Record<string, number>;
  allTimeTotal: number;
  allTimeBySource: Record<string, number>;
}

/** Simple counts: enquiries this month + all time, by source. */
export function monthlyReport(
  enquiries: ProviderEnquiryCountRow[],
  nowIso: string,
): ProviderMonthlyReport {
  const thisMonth = torontoMonthKey(nowIso);
  const report: ProviderMonthlyReport = {
    thisMonthTotal: 0,
    thisMonthBySource: {},
    allTimeTotal: 0,
    allTimeBySource: {},
  };
  for (const row of enquiries) {
    const source = row.source || 'directory';
    report.allTimeTotal += 1;
    report.allTimeBySource[source] = (report.allTimeBySource[source] || 0) + 1;
    if (torontoMonthKey(row.created_at) === thisMonth) {
      report.thisMonthTotal += 1;
      report.thisMonthBySource[source] = (report.thisMonthBySource[source] || 0) + 1;
    }
  }
  return report;
}

/**
 * Pricing is deliberately undecided (Sam, Nov 24, 2026: design
 * first, pricing later). Placeholders only — no number here is a
 * commitment, no payment is taken, no Stripe flow exists.
 */
export const PROVIDER_LISTING_TIER_PRICING = '[PRICE — TO DECIDE]';
export const PROVIDER_PAY_PER_INTRO_PRICING = '[PRICE — TO DECIDE]';
