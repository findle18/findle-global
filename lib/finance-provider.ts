// lib/finance-provider.ts — the verified licensed mortgage provider for
// Findle Finance introductions.
//
// SOURCE OF TRUTH for provider identity. Every fact here is verified:
// Sam sent Nidhi Sharma's Mortgage Alliance business card on 2026-11-06
// and the brokerage was verified independently the same day (FSRA
// enforcement documents + agent disclosures). Use exactly these facts —
// nothing more. Never invent a licence number, a lender panel, rates,
// testimonials or compensation terms.
//
// OPEN ITEM (do not close silently): Nidhi Sharma's PERSONAL agent
// licence number (M-number) is NOT on the card and NOT verified. Only
// the BROKERAGE licence #10530 is displayed, exactly as printed on the
// card. If Sam supplies the personal number, add it here as
// agentLicenceNumber with its source + date.
//
// Compensation: Sam confirmed on Dec 12, 2026 that Findle and Sam
// Sharma Realty do not receive a referral fee or other benefit for
// these introductions. Mortgage Alliance written approval of these
// materials is not evidenced in the repo and remains a production and
// promotion gate.

export const INTRODUCTIONS_ENABLED = true;

/** Consent + disclosure version strings stored on every intro request. */
export const FINANCE_CONSENT_VERSION = 'v3';
export const FINANCE_DISCLOSURE_VERSION = 'mortgage-alliance-v3';

/**
 * Relationship disclosure (Dec 7, 2026 audit fix): Findle is operated by
 * Sam Sharma, Nidhi Sharma's spouse, and Findle mortgage introductions
 * go exclusively to Nidhi. Sam confirmed the no-fee/no-benefit
 * compensation statement on Dec 12, 2026.
 */
export const REFERRAL_COMPENSATION_CONFIRMED = true;
export const RELATIONSHIP_DISCLOSURE: string =
  'Findle is operated by Sam Sharma, who is Nidhi Sharma\u2019s spouse. ' +
  'Findle mortgage introductions go exclusively to Nidhi Sharma at Mortgage Alliance — ' +
  'Findle does not compare mortgage agents or lenders for you. ' +
  'Findle and Sam Sharma Realty do not receive a referral fee or other benefit for these introductions.';

export interface FinanceProvider {
  /** Brokerage legal name. */
  brokerageLegalName: string;
  /** Trading name. */
  brokerageTradingName: string;
  /** FSRA mortgage brokerage licence number (as printed on the card). */
  brokerageLicence: string;
  /** Licensing regulator. */
  regulator: string;
  /** Authorized representative who receives introductions. */
  representativeName: string;
  representativeRole: string;
  /** Personal agent licence number — UNKNOWN. Never invent; leave null. */
  agentLicenceNumber: string | null;
  phone: string;
  email: string;
  website: string;
  address: string;
  services: string[];
  /** Where + when this was verified. */
  verifiedOn: string;
  verifiedFrom: string;
}

export const FINANCE_PROVIDER: FinanceProvider = {
  brokerageLegalName: 'Mortgage Alliance Company of Canada Inc.',
  brokerageTradingName: 'Mortgage Alliance',
  brokerageLicence: '10530',
  regulator: 'Financial Services Regulatory Authority of Ontario (FSRA)',
  representativeName: 'Nidhi Sharma',
  representativeRole: 'Mortgage Agent Level 2',
  agentLicenceNumber: null,
  phone: '437-580-0999',
  // Introductions address per Sam (Nov 28, 2026): finance@findle.global.
  // Her Mortgage Alliance email (nisharma@mortgagealliance.com) is no
  // longer the Findle introductions destination — do not "correct" back.
  email: 'finance@findle.global',
  website: 'mortgagealliance.com/NidhiSharma',
  address: '1410 - 5140 Yonge Street, Toronto, ON M2N 6L7',
  services: [
    'Purchases',
    'Renewals',
    'Refinances',
    'Debt Consolidation',
    'Self-Employed',
    'New to Canada',
    'Home Renovations',
    'Investments',
  ],
  verifiedOn: '2026-11-06',
  verifiedFrom:
    "Nidhi Sharma's Mortgage Alliance business card (sent by Sam Sharma) + independent FSRA verification (enforcement documents + agent disclosures), 2026-11-06.",
};

/**
 * Direct WhatsApp chat with Nidhi Sharma — her ONLY number is
 * 437-580-0999 (Sam, Nov 26, 2026: the second number previously on file
 * is NOT hers — never use or display any other number for her). The
 * wa.me link uses the verified number only.
 */
export const NIDHI_WHATSAPP_URL = 'https://wa.me/14375800999';

/** Direct call link — rings Nidhi's verified number, never Findle's. */
export const NIDHI_PHONE_TEL = 'tel:+14375800999';

/**
 * Nidhi's booking link (supplied by Sam Dec 3, 2026; also stored on her
 * broker row and live on /finance/nidhi).
 */
export const NIDHI_BOOKING_URL =
  'https://calendly.com/mortgagebynidhi/one-on-one-meeting-with-nidhi';

// Performance figures from Nidhi's creative were pulled from public
// pages Dec 17, 2026 (RECO disclosure sweep gap 2) until a dated
// source and Mortgage Alliance approval are filed. Do not re-add
// numeric stats or an internal filing note to public copy before then.

/** Short provider line for the admin page and intro-request records. */
export function providerSummary(): string {
  return (
    `${FINANCE_PROVIDER.representativeName}, ${FINANCE_PROVIDER.representativeRole}, ` +
    `${FINANCE_PROVIDER.brokerageLegalName} (FSRA Brokerage Licence #${FINANCE_PROVIDER.brokerageLicence})`
  );
}

/**
 * The referral disclosure shown to the buyer BEFORE they request an
 * introduction. States exactly who receives the information and why,
 * that Mortgage Alliance acts as an intermediary connecting borrowers
 * with lenders, and that the buyer will receive Mortgage Alliance's own
 * disclosure documents before proceeding. The relationship disclosure
 * also states Sam's Dec 12, 2026 confirmation that Findle and Sam
 * Sharma Realty receive no referral fee or other benefit.
 */
export const PROVIDER_DISCLOSURE: string =
  'Your introduction request goes to Nidhi Sharma, Mortgage Agent Level 2, ' +
  'at Mortgage Alliance Company of Canada Inc. (trading as Mortgage Alliance), ' +
  'FSRA Mortgage Brokerage Licence #10530, 1410 – 5140 Yonge Street, Toronto, ON M2N 6L7. ' +
  RELATIONSHIP_DISCLOSURE +
  ' Mortgage Alliance acts as an intermediary connecting borrowers with lenders. ' +
  'Nidhi will contact you about a mortgage for your purchase plan. ' +
  'You will receive Mortgage Alliance\u2019s own disclosure documents before proceeding. ' +
  'Your mortgage professional will explain how they are compensated. ' +
  'Only your name, email, phone, project reference and the mortgage service and ' +
  'property type you selected are shared — no financial details, scenarios or chat history.';

/** Recipient value stored on finance_intro_requests for provider introductions. */
export const PROVIDER_RECIPIENT = 'mortgage-alliance';

/**
 * Mortgage service options on the introduction form — exactly as Sam
 * states them (Nov 6): the residential services from the Mortgage
 * Alliance card (singular labels) plus Commercial. The selected service
 * travels with the request as a plain label only.
 *
 * Nov 27, 2026 (Sam, grand Finance landing page): 'First-Time Buyer'
 * added — Sam listed first-time buyers among the residential services.
 */
export const MORTGAGE_SERVICE_OPTIONS = [
  'Purchase',
  'Renewal',
  'Refinance',
  'Debt Consolidation',
  'First-Time Buyer',
  'Self-Employed',
  'New to Canada',
  'Home Renovation',
  'Investment',
  'Commercial',
] as const;
export type MortgageService = (typeof MORTGAGE_SERVICE_OPTIONS)[number];

/** Property type on the introduction form: residential or commercial. */
export const PROPERTY_TYPE_OPTIONS = ['residential', 'commercial'] as const;
export type PropertyType = (typeof PROPERTY_TYPE_OPTIONS)[number];

/**
 * Property type after a mortgage-service change (fix 2026-11-06).
 *
 * Choosing Commercial sets the property type to commercial (and the form
 * shows the residential-estimates-do-not-apply notice). Switching back to
 * ANY residential service must reset the property type to residential and
 * hide the notice — the previous code only handled the Commercial
 * direction, so the type and the notice stuck. A user who deliberately
 * picks a commercial property type with a residential service keeps it
 * until they change the service again.
 */
export function resolvePropertyTypeOnServiceChange(
  nextService: string,
  currentPropertyType: PropertyType,
): PropertyType {
  if (nextService === 'Commercial') return 'commercial';
  if (currentPropertyType === 'commercial') return 'residential';
  return currentPropertyType;
}
