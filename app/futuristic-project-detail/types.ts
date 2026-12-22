// Futuristic White — Prompt 3 (Project detail page).
// Shared shapes between the server page (app/projects/[slug]/page.tsx)
// and the client shell. Display strings are computed server-side so the
// client never formats a price, date or deposit itself — same rule as
// Prompt 2 (app/futuristic-new-projects/types.ts).
import type { ReactNode } from 'react';
import type { PriceBasis } from '../../lib/finance';
import type { ListingSummary } from '../components/ListingCard';
import type { BuyerSummary } from '../../lib/signup-phase3';

export interface PdVerifiedUnit {
  id: string;
  /** Unit label, or 'Verified unit' when the row carries none. */
  label: string;
  /** "Floor plan name · 2 bed · 2 bath · 1,000 sq. ft." (parts omitted when unpublished). */
  planLine: string;
  /** Beds, for the filter pills. Null when unpublished. */
  beds: number | null;
  /** Baths. Null when unpublished. */
  baths: number | null;
  /** "1,000 sq. ft." or "1,000–1,200 sq. ft.". Null when unpublished. */
  sqftDisplay: string | null;
  /** "$849,900" or null when the unit price is unpublished. */
  priceDisplay: string | null;
  /** "Net of HST rebate" / "HST included" / "HST extra" / "Price basis not published". */
  basisDisplay: string;
  /** "Source: … — verified Oct 1, 2026" or null when no source is on file. */
  sourceLine: string | null;
  /** Test My Purchase with this unit prefilled (?unit=). */
  testMyPurchaseHref: string;
  /** "Compare this floor plan" (?addCompare= + unit). */
  compareHref: string;
}

/** The project shape ExploreSection (neighbourhood map) needs. */
export interface PdExploreProject {
  /** Bare UUID (ExploreSection derives the c21- route id itself). */
  id: string;
  title: string;
  city: string | undefined;
  developer: string | undefined;
  price_text: string;
  latitude: number | null;
  longitude: number | null;
  geo_status: string | null;
}

export interface PdAnswer {
  q: string;
  a: string | null;
}

export interface PdFreshnessRow {
  field: string;
  value: string;
  sourceLabel: string;
  dateLabel: string;
}

export interface PdDocument {
  href: string;
  label: string;
}

export interface FuturisticProjectDetailProps {
  /** PR3: Decision/Special/Truth/Score rendered inside <main> after H1. */
  topCards?: ReactNode;
  /** Signup Phase 3: Truth Sheet + Findle Score, further down (3.3). */
  bottomCards?: ReactNode;
  /** Signup Phase 3 first-screen buyer summary (3.1/3.2), built server-side. */
  buyerSummary: BuyerSummary;
  /** Canonical `c21-<uuid>` route id (EnquiryPanel keys the VIP unlock on it). */
  id: string;
  slug: string;
  title: string;
  city: string | null;
  neighborhood: string | null;
  developer: string | null;
  developerPageRoute: string | null;
  /** Home types from the normalized record (property_type column, else
   *  derived from the same listing text the overview renders), or null
   *  when neither states one. */
  homeTypesFact: string | null;
  /** Storeys from the normalized record, derived from the same listing
   *  text the overview renders, or null when unstated. */
  storeysFact: string | null;
  /** True when the record carries two different location claims — the
   *  hero labels the location as to-confirm and Sources quotes both. */
  locationConflict: boolean;
  /** formatPrice(price_text) — "Pricing TBA" when unpublished. */
  priceLabel: string;
  /** Raw price_text, for the calculators and FinancePreview (unchanged input). */
  priceText: string;
  /** HST note parsed from the price text, or null. */
  hstNote: string | null;
  /** Typed price-basis label, or null when the basis is unpublished. */
  priceBasisLabel: string | null;
  /** "Oct 1, 2026" record-added date, or '' when unrecorded. */
  postedDate: string;
  /** Record last-updated date when it differs from postedDate, else ''. */
  updatedDate: string;
  /** "builder price list dated Nov 24, 2026" cited in the record, or null. */
  sourceDateLabel: string | null;
  bedsDisplay: string | null;
  sqftDisplay: string | null;
  statusText: string;
  /** Raw selling_status — picks the no-image placeholder (Selling -> Now Selling). */
  sellingStatus: string | null;
  isSoldOut: boolean;
  imageUrl: string | null;
  videoUrl: string | null;
  description: string | null;
  canonicalUrl: string;
  shareText: string;
  waLink: string;
  nidhiWhatsappUrl: string;
  /** First exact price figure in the price text, for DetailCostButton. */
  detailPrice: number | undefined;
  /** Typed finance basis (wins over the text-derived basis). */
  priceBasisFinance: PriceBasis | undefined;
  /** First occupancy line from the answers tracker, or null. */
  occupancyLine: string | null;
  /** First deposit plan total / summary, or null when unpublished. */
  depositFact: string | null;
  hasDeposit: boolean;
  depositLines: string[];
  highlights: string[];
  incentives: string[];
  verifiedUnits: PdVerifiedUnit[];
  /** Live document links only (dead-link filtered server-side). */
  documents: PdDocument[];
  /** True when the row carries document links at all (live or dead). */
  hasDocumentLinks: boolean;
  answers: PdAnswer[];
  answeredCount: number;
  samsRead: string | undefined;
  freshnessRows: PdFreshnessRow[];
  related: ListingSummary[];
  /** Live coords + ids for the ExploreSection map (unchanged behaviour). */
  explore: PdExploreProject;
  /** Server-rendered ConstructionUpdates (async server component). */
  constructionUpdates: ReactNode;
  /** Server-rendered AgentsOnProject (async server component). */
  agentsOnProject: ReactNode;
}
