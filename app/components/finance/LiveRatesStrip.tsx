// app/components/finance/LiveRatesStrip.tsx — the always-visible live
// mortgage rates strip on Findle Finance (Defect 9, Sam Nov 27, 2026).
//
// Live state (Nov 27, 2026): Sam signed up for the Ratehub Partners
// Portal (connect@findle.global, aff_id 1115, confirmed) and supplied
// the rate-comparison widget snippet from the portal. The real widget
// now renders inline in the "Live mortgage rates" section below the
// hero (app/components/finance/RatehubRatesWidget.tsx) — this strip is
// the compact header for it: it anchors down to the live table and
// keeps Sam's affiliate link for the full rates page. Nothing here is
// invented or scraped; Findle's own calculators are untouched.
export default function LiveRatesStrip() {
  return (
    <div
      className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1"
      role="region"
      aria-label="Live mortgage rates"
    >
      <span className="flex items-center gap-2 text-[12px] font-bold text-[#101828]">
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#22C55E] opacity-60" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#22C55E]" />
        </span>
        Live mortgage rates
      </span>
      <span className="text-[12px] text-[#475467]">
        Top-bank mortgage rates, updated daily by Ratehub.ca.
      </span>
      <a
        href="#live-rates"
        className="text-[12px] font-bold text-[#0E7490] hover:underline"
      >
        See live rates ↓
      </a>
      <a
        href="https://www.ratehub.ca/mortgages?aff_id=1115"
        target="_blank"
        rel="noopener noreferrer"
        className="text-[12px] font-bold text-[#0E7490] hover:underline"
      >
        See all rates on Ratehub.ca →
      </a>
      <span className="text-[11px] text-[#667085]">
        Published market rates, not an offer.
      </span>
    </div>
  );
}
