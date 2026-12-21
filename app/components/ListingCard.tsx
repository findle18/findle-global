'use client';

import Link from 'next/link';
import FavoriteButton from './FavoriteButton';
import SafeImage from './SafeImage';
import { projectUrl } from '../../lib/project-url';
import { displayStatus, displayStatusText } from '../../lib/status';
import { placeholderLocalPath } from '../../lib/placeholder';
import { projectImageAlt } from '../../lib/project-image';
import { formatPrice, formatBeds, formatSqft } from '../../lib/format';
import { splitPriceRows, priceVerificationLabel } from '../../lib/ux-labels';
import { VerifiedBadge, MonthlyLine, MediaBadge } from './Phase2Bayut';
import { parsePriceDollars } from '../../lib/phase2-bayut';
import { locationLabel } from '../../lib/location-label';

export interface ListingSummary {
  id: string;
  /** SEO Phase 1b: canonical project slug (DB column, NOT NULL). Links go
   *  through projectUrl() — /projects/{slug} when present. */
  slug?: string | null;
  title: string;
  price_text?: string;
  beds_text?: string;
  sqft_text?: string;
  image_url?: string;
  video_url?: string;
  virtual_tour_url?: string;
  city?: string;
  developer?: string;
  selling_status?: string;
  neighborhood?: string;
  /** Verified builder-sheet date for the price, when on file — shown
   *  beside the price (typography redesign §3). Null/undefined renders
   *  the "not available" state; never an invented date. */
  priceVerifiedDate?: string | null;
}

function statusStyle(status: string): string {
  const d = displayStatus(status);
  if (d.status === 'COMING_SOON' || d.status === 'REGISTRATION')
    return 'bg-white text-[#101828] border-[#E5E7EB]';
  if (d.status === 'SOLD_OUT' || d.status === 'CANCELLED' || d.status === 'ON_HOLD')
    return 'bg-white text-[#667085] border-[#E5E7EB]';
  return 'bg-[#101828] text-white border-[#101828]';
}

export default function ListingCard({
  listing,
  onEnquire,
  compareChecked,
  onToggleCompare,
}: {
  listing: ListingSummary;
  onEnquire?: (listing: ListingSummary) => void;
  compareChecked?: boolean;
  onToggleCompare?: () => void;
}) {
  const title = listing.title || 'Untitled project';
  // Sold-out rows with no photo get NO graphic at all (Sam's call,
  // Nov 30: "Remove") — placeholderLocalPath returns null for them,
  // and the card renders without an image. fallbackSrc keeps a broken
  // builder photo from resurrecting the placeholder on a sold-out card.
  const image = listing.image_url || placeholderLocalPath(listing.selling_status);
  const fallback = placeholderLocalPath(listing.selling_status);
  // FND-002/FND-005: one shared status + formatted fields, so a card can
  // never show "ACTIVE" next to a "Coming soon" price, and "$500000"
  // always renders "$500,000". Status phrases in beds/sqft are dropped.
  const price = listing.price_text ? formatPrice(listing.price_text) : 'Contact for pricing';
  const beds = formatBeds(listing.beds_text);
  const sqft = formatSqft(listing.sqft_text);
  const status = listing.selling_status || 'Selling';

  return (
    <article className="group flex flex-col bg-[#FFFFFF] rounded-2xl overflow-hidden border border-[#E5E7EB] card-lift transition-all duration-300 hover:-translate-y-1">
      {/* Image — omitted entirely for sold-out rows with no photo
          (no placeholder graphic); the badge + favorite stay. */}
      <div className="relative aspect-[16/10] overflow-hidden bg-[#FFFFFF] img-zoom">
        {image ? (
          <Link href={projectUrl(listing)} aria-label={`View ${title}`}>
            <SafeImage
              src={image}
              alt={projectImageAlt({ title, city: listing.city, developer: listing.developer })}
              className="h-full w-full object-cover"
              fallbackSrc={fallback}
            />
          </Link>
        ) : null}
        {/* Status badge — top left, clear of image edges */}
        <div className="absolute top-3 left-3">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold border backdrop-blur-sm ${statusStyle(status)}`}
          >
            {displayStatusText(status)}
          </span>
        </div>
        {/* Favorite — top right */}
        <div className="absolute top-3 right-3">
          <FavoriteButton listingId={listing.id} title={title} />
        </div>
        {(listing.video_url || listing.virtual_tour_url) && (
          <div className="absolute bottom-3 right-3">
            <MediaBadge videoUrl={listing.video_url} virtualTourUrl={listing.virtual_tour_url} />
          </div>
        )}
      </div>

      {/* Body — generous padding, clear hierarchy */}
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="type-label text-[#101828] mb-2">
          {listing.developer || 'Independent builder'}
        </div>
        <Link href={projectUrl(listing)} className="block">
          <h3 className="type-project-name line-clamp-2 group-hover:text-[#101828] transition-colors">
            {title}
          </h3>
        </Link>
        <p className="type-label text-[#667085] mt-1.5">
          {locationLabel(listing.neighborhood, listing.city)}
        </p>

        {/* Specs */}
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-4 type-label text-[#475467]">
          {beds && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6"/><path d="M3 18h18M5 10V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"/></svg>
              {beds}
            </span>
          )}
          {sqft && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>
              {sqft}
            </span>
          )}
        </div>

        {/* Price + actions — price is the card's featured price; a real
            verification date sits beside it when one is on file, and
            nothing renders when it is not (Dec 3, 2026 audit — the null
            "not available" label repeated on every card). */}
        <div className="mt-5 pt-5 border-t border-[#E5E7EB] flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="type-label text-[#667085] mb-1">Starting from</div>
            {splitPriceRows(price).map((row)=>(<div key={row} className="type-featured-price text-[#101828] leading-tight" style={{overflowWrap:'anywhere'}}>{row}</div>))}
            <div style={{ marginTop: 6 }}><VerifiedBadge verifiedDate={listing.priceVerifiedDate} /></div>
            {listing.priceVerifiedDate ? (
              <div className="type-label text-[#667085] mt-1">
                {priceVerificationLabel({exactPricePublished:true,verifiedDate:listing.priceVerifiedDate})}
              </div>
            ) : null}
            <MonthlyLine price={parsePriceDollars(listing.price_text)} />
          </div>
          {onToggleCompare && (
            <label className="flex shrink-0 items-center gap-2 text-[11px] font-semibold text-[#667085] bg-white px-3 py-2 min-h-[44px] rounded-full border border-[#E5E7EB] cursor-pointer hover:text-[#101828]">
              <input
                type="checkbox"
                checked={!!compareChecked}
                onChange={onToggleCompare}
                className="w-5 h-5 shrink-0 accent-[#42E5F7]"
                aria-label={`Add ${title} to compare`}
              />
              Compare
            </label>
          )}
        </div>
        <div className="flex gap-2 mt-4">
          <Link
            href={projectUrl(listing)}
            className="findle-btn-secondary flex-1 text-center"
          >
            View home
          </Link>
        </div>
      </div>
    </article>
  );
}
