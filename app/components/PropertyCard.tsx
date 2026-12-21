'use client';

import React from 'react';

export interface CardListing {
  id: string;
  title: string;
  city: string;
  priceText: string;
  detail?: string;
  meta?: string;
  source: string;
  sourceDetail?: string;
  link?: string;
  matchReason?: string;
  tradeoff?: string;
  demo?: boolean;
  /**
   * Phase C (§13): per-criterion verdict from the shared matching
   * policy. 'possible-match' means some stated criterion is not
   * verified in the listing data — the card must say so, never claim
   * a confirmed match. 'does-not-match' is shown only for a project
   * the buyer asked about by name.
   */
  match?: {
    verdict: 'confirmed-match' | 'possible-match' | 'does-not-match';
    missingLabels?: string[];
    criteria?: { key: string; label: string; status: string; detail: string }[];
    unitPriceNote?: string | null;
  };
}

export default function PropertyCard({ listing }: { listing: CardListing }) {
  const inner = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <div className="min-w-0">
          <div className="font-bold text-[#FFFFFF] text-[16px] leading-snug">
            {listing.demo && (
              <span className="inline-block align-middle mr-2 px-2 py-0.5 rounded-full bg-[#141B52] border border-dashed border-[#42E5F7] text-[#FFFFFF] text-[10px] font-bold tracking-wide">
                DEMO
              </span>
            )}
            {listing.title}
          </div>
          <div className="text-[13px] text-[#9A9CA8] mt-1">{listing.city}</div>
        </div>
        <div className="type-price text-[17px] text-[#FFFFFF] min-w-0 break-words" title={listing.priceText}>
          {listing.priceText}
        </div>
      </div>
      {listing.detail && (
        <div className="text-[13px] text-[#D9D9D9] mt-2 leading-relaxed">{listing.detail}</div>
      )}
      {listing.meta && (
        <div className="text-[12px] text-[#9A9CA8] mt-1.5">{listing.meta}</div>
      )}
      {listing.matchReason && listing.match?.verdict !== 'possible-match' && listing.match?.verdict !== 'does-not-match' && (
        <div className="text-[12px] text-[#FFFFFF] font-semibold mt-2">
          ✓ {listing.matchReason}
        </div>
      )}
      {listing.matchReason && listing.match?.verdict === 'possible-match' && (
        <div className="text-[12px] text-[#F2C14E] font-semibold mt-2">
          ◐ {listing.matchReason}
        </div>
      )}
      {listing.matchReason && listing.match?.verdict === 'does-not-match' && (
        <div className="text-[12px] text-[#9A9CA8] font-semibold mt-2">
          {listing.matchReason}
        </div>
      )}
      {listing.match?.unitPriceNote && (
        <div className="text-[11px] text-[#9A9CA8] mt-1.5 leading-relaxed">
          {listing.match.unitPriceNote}
        </div>
      )}
      {listing.tradeoff && (
        <div className="text-[12px] text-[#9A9CA8] mt-1.5">
          Tradeoff: {listing.tradeoff}
        </div>
      )}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-[#263C6D]">
        <span className="text-[11px] text-[#9A9CA8]">
          {listing.demo ? "DEMO DATA — " : ""}{listing.source}
          {listing.sourceDetail ? ` · ${listing.sourceDetail}` : ""}
        </span>
        {listing.link && (
          <span className="text-[12px] text-[#FFFFFF] font-bold">
            View →
          </span>
        )}
      </div>
    </>
  );

  const cls =
    "block bg-[#0E144E] border rounded-2xl p-5 hover:border-[#42E5F7] transition-colors shadow-sm " +
    (listing.demo ? "border-dashed border-[#263C6D]" : "border-[#263C6D]");

  return listing.link ? (
    <a href={listing.link} target="_blank" rel="noopener noreferrer" className={cls}>
      {inner}
    </a>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
