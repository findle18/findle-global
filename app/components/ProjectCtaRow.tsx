'use client';

// app/components/ProjectCtaRow.tsx — ONE per-project CTA row for every
// chat surface (Phase A, Nov 12, 2026). Extracted from the original
// TalkNavigator's card actions so the ChatWidget and /ask render
// the identical row:
//
//   ☆ Save · Send me the VIP package · Get the full breakdown
//
// The breakdown is a link into Findle Finance's Test My Purchase with
// the project pre-selected (?project={id} — the resolver accepts the
// listing id). Value before capture: the row renders WITH the results;
// the VIP button is the only capture, and it opens the consent-gated
// VipModal — nothing here stores anything by itself.
//
// Surfaces that predate the shared labels pass their own labels so
// their UI is unchanged.

import React from 'react';

export interface ProjectCardData {
  id: string;
  slug: string;
  title: string;
  city: string;
  priceText: string;
  priceBasis: string | null;
  bedsText: string | null;
  sqftText: string | null;
  imageUrl: string | null;
  sellingStatus: string | null;
  neighborhood?: string | null;
  /** Shared-policy match label, e.g. "Matches your search". */
  matchReason?: string;
  match?: {
    verdict: 'confirmed-match' | 'possible-match' | 'does-not-match';
    missingLabels?: string[];
    unitPriceNote?: string | null;
  } | null;
}

export interface ProjectCtaRowProps {
  project: ProjectCardData;
  saved?: boolean;
  onToggleSave?: (project: ProjectCardData) => void;
  onVip?: (project: ProjectCardData) => void;
  /** Hide the Save button (surfaces with their own save control, e.g. /ask). */
  hideSave?: boolean;
  vipLabel?: string;
  breakdownLabel?: string;
}

export default function ProjectCtaRow({
  project,
  saved = false,
  onToggleSave,
  onVip,
  hideSave = false,
  vipLabel = 'Send me the VIP package',
  breakdownLabel = 'Get the full breakdown',
}: ProjectCtaRowProps) {
  return (
    <div className="flex flex-wrap gap-2 mt-3">
      {!hideSave && onToggleSave && (
        <button
          type="button"
          onClick={() => onToggleSave(project)}
          aria-label={saved ? 'Unsave this project' : 'Save to My Move'}
          className={`text-[12px] font-semibold px-3 py-2 min-h-[44px] inline-flex items-center justify-center rounded-full border ${
            saved
              ? 'bg-[#151C67] text-white border-[#466BA4]'
              : 'border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] bg-[#0E144E]'
          }`}
        >
          {saved ? '★ Saved' : '☆ Save'}
        </button>
      )}
      {onVip && (
        <button
          type="button"
          onClick={() => onVip(project)}
          className="text-[12px] font-semibold px-3 py-2 min-h-[44px] inline-flex items-center justify-center rounded-full bg-[#151C67] text-white hover:bg-[#060D36]"
        >
          {vipLabel}
        </button>
      )}
      <a
        href={`/finance/test-my-purchase?project=${project.id}`}
        className="text-[12px] font-semibold px-3 py-2 min-h-[44px] inline-flex items-center justify-center rounded-full border border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] bg-[#0E144E]"
      >
        {breakdownLabel}
      </a>
      <a
        href={`/check-a-builder-offer?project=${project.id}`}
        className="text-[12px] font-semibold px-3 py-2 min-h-[44px] inline-flex items-center justify-center rounded-full border border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] bg-[#0E144E]"
      >
        Check a builder offer
      </a>
    </div>
  );
}
