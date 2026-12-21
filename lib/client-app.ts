// Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2).
//
// Pure helpers for the /my client app. Money is integer cents; dates
// are plain 'YYYY-MM-DD' strings in America/Toronto terms (callers pass
// `today` so the logic is deterministic and unit-testable). Nothing here
// invents a price, count, date, or availability — an unpublished price
// renders as "Not published".

import { daysUntil } from './deals';
import { livePriceBasis, livePriceCents, priceBasisLabel, formatCents } from './alerts';
import type { AlertListingRow } from './alerts';

export { formatCents, priceBasisLabel };

/** Provider categories (design §4.2 / §4.4). */
export const PROVIDER_CATEGORIES = ['Mortgage', 'Legal', 'Moving', 'Home services'] as const;
export type ProviderCategory = (typeof PROVIDER_CATEGORIES)[number];

export function isProviderCategory(v: unknown): v is ProviderCategory {
  return typeof v === 'string' && (PROVIDER_CATEGORIES as readonly string[]).includes(v);
}

export interface ProviderProfile {
  id: string;
  business_name: string;
  category: string;
  service_area: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  licence_number: string | null;
  licence_regulator: string | null;
  photo_url: string | null;
  logo_url: string | null;
  featured: boolean;
  status: string;
  created_at: string;
}

/** The §4.4 label every provider card must carry. */
export function providerLabel(p: Pick<ProviderProfile, 'featured'>): string {
  return p.featured ? 'Featured provider — advertising' : 'Listed provider';
}

/** Regulated categories show a licence number; the rest show none. */
export function providerNeedsLicence(category: string): boolean {
  return category === 'Mortgage' || category === 'Legal';
}

/** One saved project row (client_saved_projects). */
export interface ClientSavedProject {
  id: string;
  user_id: string;
  listing_id: string;
  project_slug: string | null;
  project_title: string | null;
  alert_price_change: boolean;
  alert_new_release: boolean;
  alert_status_change: boolean;
  created_at: string;
}

export type AlertToggleKey = 'alert_price_change' | 'alert_new_release' | 'alert_status_change';

export const ALERT_TOGGLE_LABELS: Record<AlertToggleKey, string> = {
  alert_price_change: 'Price change',
  alert_new_release: 'New release',
  alert_status_change: 'Selling-status change',
};

/**
 * Live price display for a saved project, read from the canonical
 * c21_portal_listings row. Never a second copy of the data, never a
 * zero for an unpublished price.
 */
export function savedProjectPriceDisplay(row: AlertListingRow): {
  text: string;
  basisLabel: string;
} {
  const cents = livePriceCents(row);
  if (cents === null) return { text: 'Not published', basisLabel: priceBasisLabel('unknown') };
  return { text: `From ${formatCents(cents)}`, basisLabel: priceBasisLabel(livePriceBasis(row)) };
}

/**
 * Countdown label for a key date: "Today", "Tomorrow", "In 5 days",
 * "Overdue by 3 days". `date` and `today` are 'YYYY-MM-DD'.
 */
export function countdownLabel(date: string, today: string): string {
  const d = daysUntil(date, today);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d > 1) return `In ${d} days`;
  if (d === -1) return 'Overdue by 1 day';
  return `Overdue by ${-d} days`;
}

/** Short day-count for the Home card stack ("due in 3 days" / "3 days overdue"). */
export function dueInLabel(date: string, today: string): string {
  const d = daysUntil(date, today);
  if (d === 0) return 'due today';
  if (d === 1) return 'due tomorrow';
  if (d > 1) return `due in ${d} days`;
  if (d === -1) return '1 day overdue';
  return `${-d} days overdue`;
}

/** Provider-enquiry payload the client sends (contact + reference only). */
export interface ProviderEnquiryInput {
  providerId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  serviceConsent: boolean;
  marketingConsent: boolean;
}

/**
 * Validate a provider enquiry before it is sent. Service-contact
 * consent is mandatory (server-enforced too); marketing consent is
 * optional and separate. Returns the error, or null when valid.
 */
export function validateProviderEnquiry(input: ProviderEnquiryInput): string | null {
  if (!input.providerId) return 'Choose a provider first.';
  if (!input.clientName.trim()) return 'Your name is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.clientEmail.trim())) {
    return 'A valid email address is required.';
  }
  if (!input.serviceConsent) {
    return 'Service-contact consent is required before an introduction can be sent.';
  }
  return null;
}

/** Consent wording shown on the enquiry form (stored with the row). */
export const PROVIDER_ENQUIRY_CONSENT_VERSION = 'v1';
export const PROVIDER_ENQUIRY_SERVICE_CONSENT_TEXT =
  'I agree that Findle may share my name, email and phone number with this provider so they can contact me about their service. Only my contact details and the provider reference are shared — no financial details.';
export const PROVIDER_ENQUIRY_MARKETING_CONSENT_TEXT =
  'Optional: I also agree to receive marketing messages from Findle about providers and services. I can opt out at any time.';
