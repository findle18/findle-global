'use client';

import { useState } from 'react';
import CostCalculator from './CostCalculator';

/**
 * Detail-page cost tool — the same deterministic /api/cost-estimate math
 * as the Ask page, without touching DetailClient.tsx or page.tsx.
 *
 * Renders a "What will this really cost?" button that opens the shared
 * CostCalculator modal, prefilled with the listing's starting price.
 * Renders nothing when no parseable starting price is available
 * (e.g. "Price on request") — never invents a price.
 *
 * Wiring: see DETAIL_COST_WIRING.md in the project root.
 */
export default function DetailCostButton({ defaultPrice }: { defaultPrice?: number }) {
  const [open, setOpen] = useState(false);

  if (!defaultPrice || defaultPrice <= 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full bg-[#151C67] hover:bg-[#060D36] px-5 py-3 text-[14px] font-bold text-white transition-colors"
      >
        What will this really cost?
      </button>
      <CostCalculator open={open} onClose={() => setOpen(false)} defaultPrice={defaultPrice} />
    </>
  );
}
