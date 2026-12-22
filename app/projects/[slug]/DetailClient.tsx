'use client';

import { canonicalCitySlug } from '../../../lib/city-slugs';
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import VipModal from '../../components/VipModal';
import ConsentLinks from '../../components/ConsentLinks';
import { parsePriceBasis, parsePriceCents, hstRebate, monthlyMortgagePaymentCents } from '../../../lib/finance';
import { compareUrl, routeIdForUuid } from '../../../lib/project-resolver';
import {
  queueCompareNotice,
  compareAddedNoticeText,
  COMPARE_FULL_NOTICE,
  DUPLICATE_COMPARE_NOTICE,
} from '../../../lib/compare-notice';
import {
  addCompareEntryFront,
  loadCompareEntries,
  writeCompareEntries,
} from '../../../lib/compare-store';
import type { ExploreProject } from '../../components/explore/ExploreNeighbourhood';
import {
  downPaymentDollars,
  rateAssumptionLabel,
  readGuidedJourney,
  resolveGuidedAssumptionsWithSource,
} from '../../../lib/finance-assumptions';

// Leaflet touches `window`/`document` — load the explorer only in the browser.
const ExploreNeighbourhood = dynamic(
  () => import('../../components/explore/ExploreNeighbourhood'),
  {
    ssr: false,
    loading: () => (
      <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-3xl shadow-sm p-6 sm:p-7 type-spec text-[14px] text-[#667085]">
        Loading the neighbourhood map…
      </div>
    ),
  },
);

// --- Interactive islands for the server-rendered project detail page ---

export function Accordion({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border border-[#E5E7EB] bg-[#FFFFFF] rounded-2xl shadow-sm overflow-hidden mb-4">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-6 py-5 text-left"
        aria-expanded={isOpen}
      >
        <span className="type-h3 text-[18px] text-[#101828]">{title}</span>
        <span
          className={`text-[#101828] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>
      {isOpen && (
        <div className="px-6 pb-6 border-t border-[#E5E7EB] pt-5">{children}</div>
      )}
    </div>
  );
}

// P1 fix 2026-11-22: the calculators must never invent a price. The old
// local extractor defaulted unpriced projects ("Pricing TBA") to
// $600,000 and both widgets presented that figure as the project's
// price. The published price now comes from the shared parsePriceCents
// (lib/finance): null when the price text carries no exact figure —
// TBA text, descriptive bands ("from the $700,000s") included — so an
// unpriced project starts in an input-first state and only computes
// once the visitor sets their own price (labelled as theirs).
const publishedPriceDollars = (text: string): number | null => {
  const cents = parsePriceCents(text);
  return cents === null ? null : cents / 100;
};

const formatCAD = (val: number) =>
  val.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });

export function MortgageCalculator({ priceText, exactPriceDollars }: { priceText: string; exactPriceDollars?: number | null }) {
  // Server classification wins when provided: band/TBA/conflicting
  // prices arrive as null and stay input-first (QA Dec 18).
  const publishedPrice = exactPriceDollars !== undefined ? exactPriceDollars : publishedPriceDollars(priceText);
  // The slider needs a resting position even before the visitor acts;
  // 600000 is that position ONLY — no figure is displayed or computed
  // from it until the visitor moves a control (see hasPrice below).
  const [price, setPrice] = useState(publishedPrice ?? 600000);
  const [visitorSetPrice, setVisitorSetPrice] = useState(false);
  // ONE shared assumption source: example defaults first paint, then
  // the buyer's guided journey (if any) on mount — 4.79% example rate
  // retained exactly, never rounded.
  const [assumptions] = useState(() =>
    resolveGuidedAssumptionsWithSource(readGuidedJourney().assumptions),
  );
  const [downPct, setDownPct] = useState(assumptions.downPct);
  const [rate, setRate] = useState(assumptions.ratePct);
  const [years, setYears] = useState(assumptions.amortYears);

  // No published price and the visitor hasn't set one: input-first
  // state — show the note, never an estimate on an invented figure.
  const hasPrice = publishedPrice !== null || visitorSetPrice;
  const ownPrice = publishedPrice === null && visitorSetPrice;

  const down = downPaymentDollars(price, downPct);
  const principal = price - down;
  // Phase A (§6): one shared engine. Canadian semi-annual compounding
  // via lib/finance — the old monthly-compounding formula overstated
  // the payment by ~$19.53/mo on $720K @ 4.79%/25yr.
  const monthly = monthlyMortgagePaymentCents(Math.round(principal * 100), rate, years) / 100;

  return (
    <div className="border border-[#E5E7EB] bg-[#FFFFFF] rounded-2xl shadow-sm p-6">
      <h3 className="type-h3 text-[18px] text-[#101828] mb-1">Mortgage estimate</h3>
      <p className="type-spec text-[13px] text-[#667085] mb-5">Play with the numbers — no commitment.</p>
      {hasPrice ? (
        <div className="text-center bg-white border border-[#E5E7EB] rounded-xl py-5 mb-6">
          <div className="type-caption text-[#667085] mb-1">Estimated monthly (assumption-based)</div>
          <div className="type-price text-3xl text-[#101828]">{formatCAD(monthly)}</div>
          <div className="type-spec text-[12px] text-[#667085] mt-2">
            Assumption-based estimate — {downPct}% down ({formatCAD(down)}),{' '}
            {rateAssumptionLabel(rate, assumptions.rateIsExample && rate === assumptions.ratePct)},{' '}
            {years}-year amortization on {formatCAD(price)}. Not a builder-published figure;
            adjust the assumptions below.
          </div>
          {ownPrice && (
            <div className="type-spec text-[12px] text-[#667085] mt-2">
              Based on your price of {formatCAD(price)} — this project has no published price.
            </div>
          )}
        </div>
      ) : (
        <div className="text-center bg-white border border-[#E5E7EB] rounded-xl py-5 mb-6 px-4">
          <p className="type-spec text-[13px] text-[#475467] leading-relaxed">
            Price not published yet — enter a price to run your own estimate.
          </p>
        </div>
      )}
      <div className="space-y-5 type-spec text-[13px]">
        <div>
          <label className="flex justify-between mb-2">
            <span className="text-[#475467]">Price</span>
            <span className="font-bold text-[#101828]">{hasPrice ? formatCAD(price) : 'Not published'}</span>
          </label>
          <input aria-label="Price" type="range" min={300000} max={2500000} step={1} value={price}
            onChange={(e) => { setPrice(Number(e.target.value)); setVisitorSetPrice(true); }} className="w-full" />
          {ownPrice && (
            <p className="type-spec text-[11px] text-[#667085] mt-1.5">
              Your number — not a published price for this project.
            </p>
          )}
        </div>
        <div>
          <label className="flex justify-between mb-2">
            <span className="text-[#475467]">Down payment</span>
            <span className="font-bold text-[#101828]">
              {downPct}%{hasPrice ? ` · ${formatCAD(down)}` : ''}
            </span>
          </label>
          <input aria-label="Down payment percent" type="range" min={5} max={50} step={1} value={downPct}
            onChange={(e) => setDownPct(Number(e.target.value))} className="w-full" />
        </div>
        <div>
          <label className="flex justify-between mb-2">
            <span className="text-[#475467]">
              Rate{assumptions.rateIsExample && rate === assumptions.ratePct ? ' (example rate)' : ''}
            </span>
            <span className="font-bold text-[#101828]">{rate.toFixed(2)}%</span>
          </label>
          <input aria-label="Mortgage rate percent" type="range" min={1} max={10} step={0.01} value={rate}
            onChange={(e) => setRate(Number(e.target.value))} className="w-full" />
        </div>
        <div className="flex gap-2">
          {[15, 20, 25, 30].map((y) => (
            <button key={y} type="button" onClick={() => setYears(y)}
              className={`flex-1 py-2 rounded-full text-[12px] font-bold transition-colors ${
                years === y ? 'bg-[#42E5F7] text-[#060D36]' : 'bg-white text-[#475467] border border-[#E5E7EB] hover:border-[#42E5F7]'
              }`}>
              {y} yr
            </button>
          ))}
        </div>
      </div>
      <p className="type-spec text-[11px] text-[#667085] mt-5">
        Estimate only. Talk to a mortgage specialist for exact figures.
      </p>
    </div>
  );
}

export function HstCalculator({ priceText, priceBasis, exactPriceDollars }: { priceText: string; priceBasis?: ReturnType<typeof parsePriceBasis>; exactPriceDollars?: number | null }) {
  const publishedPrice = exactPriceDollars !== undefined ? exactPriceDollars : publishedPriceDollars(priceText);
  // Slider resting position only (see MortgageCalculator) — no figure
  // is shown or computed from it until the visitor sets their own.
  const [price, setPrice] = useState(publishedPrice ?? 600000);
  const [visitorSetPrice, setVisitorSetPrice] = useState(false);
  const [intent, setIntent] = useState<'END_USER' | 'INVESTOR'>('END_USER');
  // P1 fix 2026-11-22: same no-invented-price rule as the mortgage
  // widget — an unpriced project shows the input-first note, and any
  // figure the visitor produces is labelled as their own number.
  const hasPrice = publishedPrice !== null || visitorSetPrice;
  const ownPrice = publishedPrice === null && visitorSetPrice;
  // FND-003: branch on the price basis parsed from the builder's price text.
  // A price already "net of HST rebate" has $0 additional rebate — never
  // show the $103,349-style figure on it. Inclusive prices show the HST
  // component (price - price/1.13); exclusive prices show price x 13%.
  // Remediation 2026-11-13 (Q4): a server-resolved typed basis (from the
  // price_basis column via the normalized adapter) wins over the
  // text-derived basis when the page provides one.
  const basis = priceBasis ?? parsePriceBasis(priceText);
  const result = hstRebate(Math.round(price * 100), basis, intent);
  const display = result.rebateCents / 100;
  const hstDisplay = basis === 'net' ? null : result.hstCents / 100;

  return (
    <div className="border border-[#E5E7EB] bg-[#FFFFFF] rounded-2xl shadow-sm p-6">
      <h3 className="type-h3 text-[18px] text-[#101828] mb-1">HST rebate check</h3>
      <p className="type-spec text-[13px] text-[#667085] mb-5">
        Ontario&apos;s enhanced new-housing rebate, to Mar 31, 2027.
      </p>
      <div className="flex gap-2 mb-5">
        {(['END_USER', 'INVESTOR'] as const).map((v) => (
          <button key={v} type="button" onClick={() => setIntent(v)}
            className={`flex-1 py-2.5 rounded-full text-[12px] font-bold transition-colors ${
              intent === v ? 'bg-[#42E5F7] text-[#060D36]' : 'bg-white text-[#475467] border border-[#E5E7EB] hover:border-[#42E5F7]'
            }`}>
            {v === 'END_USER' ? 'Living in it' : 'Investor'}
          </button>
        ))}
      </div>
      {hasPrice ? (
        <>
          {ownPrice && (
            <p className="type-spec text-[12px] text-[#667085] mb-3">
              Based on your price of {formatCAD(price)} — this project has no published price.
            </p>
          )}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-2.5 type-spec text-[13px]">
            <div className="flex justify-between"><span className="text-[#475467]">Price</span><span className="font-bold">{formatCAD(price)}</span></div>
            <div className="flex justify-between"><span className="text-[#475467]">HST (13%)</span><span>{hstDisplay === null ? 'Included in price' : formatCAD(hstDisplay)}</span></div>
            <div className="flex justify-between border-t border-[#E5E7EB] pt-2.5">
              <span className="font-bold text-[#101828]">Est. rebate</span>
              <span className="font-bold text-[#101828]">+ {formatCAD(display)}</span>
            </div>
          </div>
          <p className="type-spec text-[12px] text-[#475467] mt-4 leading-relaxed">
            {result.explanation}
          </p>
        </>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-5">
          <p className="type-spec text-[13px] text-[#475467] leading-relaxed">
            Price not published yet — enter a price below to check the HST rebate on your own number.
          </p>
        </div>
      )}
      <p className="type-spec text-[11px] text-[#667085] mt-2 leading-relaxed">
        Ontario&apos;s enhanced new-housing rebate — up to $130,000 combined relief,
        Apr 1, 2026–Mar 31, 2027. Rebate depends on price, eligibility and
        whether you live in the home. Estimate only — confirm with the builder
        and a tax professional.
      </p>
      <div className="mt-5">
        <label className="type-spec text-[12px] text-[#667085] block mb-2">
          Adjust price: <span className="font-bold text-[#101828]">{hasPrice ? formatCAD(price) : 'Not published'}</span>
        </label>
        <input aria-label="Adjust price" type="range" min={300000} max={2500000} step={1} value={price}
          onChange={(e) => { setPrice(Number(e.target.value)); setVisitorSetPrice(true); }} className="w-full" />
        {ownPrice && (
          <p className="type-spec text-[11px] text-[#667085] mt-1.5">
            Your number — not a published price for this project.
          </p>
        )}
      </div>
    </div>
  );
}

export function EnquiryPanel({
  id,
  projectTitle,
  waLink,
  builderConfirmed = false,
}: {
  id: string;
  projectTitle: string;
  waLink: string;
  builderConfirmed?: boolean;
}) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(`findle_unlocked_${id}`)) setIsUnlocked(true);
    } catch {}
  }, [id]);

  return (
    <>
      {!isUnlocked ? (
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="w-full rounded-full bg-[#42E5F7] hover:opacity-90 py-4 text-[#060D36] font-bold text-[15px] transition-colors shadow-md"
        >
          Get current pricing &amp; availability
        </button>
      ) : (
        <div className="w-full rounded-full border-2 border-[#42E5F7] bg-[#42E5F7] py-4 text-[#060D36] font-bold text-[14px] text-center">
          ✓ You&apos;re on the VIP list
        </div>
      )}
      <p className="type-spec text-[12px] text-[#667085] text-center mt-3">
        {builderConfirmed ? `Current price list, floor plans and availability for ${projectTitle} — confirmed with the builder.` : 'Ask us for the current price list, floor plans and availability.'}
      </p>
      <a
        href={waLink}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#25D366] bg-white py-3.5 text-[#101828] font-bold text-[14px] hover:bg-[#25D366]/10 transition-colors"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-[#25D366]">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
        Chat on WhatsApp
      </a>
      {/* Help me choose (2026-11-26): preselects this project in the
          shared findle_compare tray and opens /compare with it. */}
      <button
        type="button"
        data-testid="help-me-choose-button"
        onClick={() => {
          try {
            const { entries: next, duplicate: wasDuplicate, full } = addCompareEntryFront(
              loadCompareEntries(),
              { id, title: projectTitle },
            );
            writeCompareEntries(next);
            // Phase 3 defect fix round 2: this button navigates straight
            // to /compare, so an in-page toast could never render. Queue
            // the toast before navigating — /compare shows it on arrival.
            queueCompareNotice(
              full
                ? COMPARE_FULL_NOTICE
                : wasDuplicate
                  ? DUPLICATE_COMPARE_NOTICE
                  : compareAddedNoticeText('project', next.length),
            );
            // Open the whole merged selection, never just this id —
            // a single-id URL must not replace the tray.
            window.location.href = compareUrl(next.map((e) => e.id));
            return;
          } catch {}
          window.location.href = compareUrl([id]);
        }}
        className="mt-3 w-full rounded-full border border-[#42E5F7] bg-white py-3.5 text-[#101828] font-bold text-[14px] hover:bg-[#42E5F7]/10 transition-colors"
      >
        Help me choose — compare this project
      </button>
      {/* Bring Your Own Builder Offer (2026-11-26): check a builder offer
          sheet for this project — prefills the project on the tool page. */}
      <a
        href={`/check-a-builder-offer?project=${id}`}
        data-testid="byo-offer-button"
        className="mt-3 flex w-full items-center justify-center rounded-full border border-[#E5E7EB] bg-white py-3.5 text-[#101828] font-bold text-[14px] hover:border-[#42E5F7] transition-colors"
      >
        Check a builder offer for this project
      </a>
      <VipModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        projectTitle={projectTitle}
        onSuccess={() => {
          try {
            localStorage.setItem(`findle_unlocked_${id}`, 'true');
          } catch {}
          setIsUnlocked(true);
        }}
      />
    </>
  );
}

// Phase 1 item 1.1: shown in the Documents section when a project has
// document links on file but none of them is live. Reuses the same
// VipModal enquiry flow as EnquiryPanel (project prefilled via
// projectTitle, posts to /api/vip-lead) — no new backend.
export function RequestFloorPlansButton({ projectTitle }: { projectTitle: string }) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setIsModalOpen(true)}
        className="rounded-full bg-[#42E5F7] hover:opacity-90 px-6 py-3.5 text-[#060D36] font-bold text-[14px] transition-colors shadow-md"
      >
        Request floor plans
      </button>
      <VipModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        projectTitle={projectTitle}
      />
    </>
  );
}

// P1 fix 2026-11-22: sold-out projects get a sold-out treatment instead
// of the VIP banner ("Floor plans, price lists & VIP incentives —
// before the public") and the calculators. The waitlist CTA reuses the
// existing VIP flow (VipModal, same signup as EnquiryPanel) and the
// existing talk-to-an-expert page — nothing new is invented. Price and
// facts stay on the page as historical info (rendered by the page).
export function SoldOutPanel({
  projectTitle,
  waLink,
  city,
}: {
  projectTitle: string;
  waLink: string;
  city?: string | null;
}) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [onWaitlist, setOnWaitlist] = useState(false);

  return (
    <div>
      <div className="w-full rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-5 py-4 text-center mb-4">
        <span className="type-h3 text-[16px] text-[#101828]">Sold out</span>
        <p className="type-spec text-[12px] text-[#667085] mt-1 leading-relaxed">
          {projectTitle} is sold out. The price and details on this page are
          the last published figures, kept for reference.
        </p>
      </div>
      {!onWaitlist ? (
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="w-full rounded-full bg-[#42E5F7] hover:opacity-90 py-4 text-[#060D36] font-bold text-[15px] transition-colors shadow-md"
        >
          Join the waitlist
        </button>
      ) : (
        <div className="w-full rounded-full border-2 border-[#42E5F7] bg-[#42E5F7] py-4 text-[#060D36] font-bold text-[14px] text-center">
          ✓ You&apos;re on the waitlist
        </div>
      )}
      <p className="type-spec text-[12px] text-[#667085] text-center mt-3">
        Waitlist members hear first if a suite comes back — and about similar launches nearby.
      </p>
      <Link
        href="/talk-to-sam"
        className="mt-4 flex w-full items-center justify-center rounded-full border-2 border-[#42E5F7] bg-white py-3.5 text-[#101828] font-bold text-[14px] hover:bg-[#42E5F7]/10 transition-colors"
      >
        Talk to a Findle Expert
      </Link>
      {/* Sold out: "Help me choose" routes to similar projects in the
          same city, never to a dead comparison of a sold-out home. */}
      <Link
        href={city ? `/cities/${canonicalCitySlug(city)}` : '/directory'}
        data-testid="help-me-choose-similar"
        className="mt-3 flex w-full items-center justify-center rounded-full border border-[#42E5F7] bg-white py-3.5 text-[#101828] font-bold text-[14px] hover:bg-[#42E5F7]/10 transition-colors"
      >
        Help me choose a similar project{city ? ` in ${city}` : ''}
      </Link>
      <a
        href={waLink}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#25D366] bg-white py-3.5 text-[#101828] font-bold text-[14px] hover:bg-[#25D366]/10 transition-colors"
      >
        Chat on WhatsApp about similar projects
      </a>
      <VipModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        projectTitle={projectTitle}
        onSuccess={() => setOnWaitlist(true)}
      />
    </div>
  );
}

import {
  PLACE_CATEGORIES,
  RADII_KM,
  type PlaceCategoryId,
} from '../../../lib/places';

/* --- Explore lead CTAs (Findle Explore) ---
 * Contextual calls to action inside the Explore section. Click-only:
 * exploring the map never submits anything — a lead is created only when
 * the visitor explicitly presses "Send request" in the form below.
 * Every form submit POSTs to /api/service-request with a map_context
 * payload (project id + title, project lat/lng, radius, active categories,
 * which CTA was used), so the Sales team sees exactly what the visitor was
 * looking at. "Compare Projects" opens /compare with this project
 * pre-selected; "Ask Sales About This Location" opens WhatsApp with the
 * location in the message text. */

type ExploreCtaId = 'details' | 'floorplans' | 'consultation';

const EXPLORE_CTA_META: Record<ExploreCtaId, { label: string; requestType: string; heading: string }> = {
  details: { label: 'Request Project Details', requestType: 'Explore — Project Details', heading: 'Request project details' },
  floorplans: { label: 'Get Floor Plans', requestType: 'Explore — Floor Plans', heading: 'Get floor plans' },
  consultation: { label: 'Book a Consultation', requestType: 'consultation', heading: 'Book a consultation' },
};

function ExploreLeadCtas({ project }: { project: ExploreProject }) {
  const [activeCta, setActiveCta] = useState<ExploreCtaId | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [categories, setCategories] = useState<PlaceCategoryId[]>(PLACE_CATEGORIES.map((c) => c.id));
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // CASL (Phase 1 item 1.6): service contact (required) is separate from
  // marketing (optional). Both unchecked by default. This form previously
  // sent contactConsent: true with no checkbox at all.
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

  const hasCoords = typeof project.latitude === 'number' && typeof project.longitude === 'number';
  // Phase A (§4): the compare link carries the canonical `c21-<uuid>`
  // route id, never the URL slug — /compare used to receive the slug
  // and render "Nothing to compare yet". project.id here is the bare
  // UUID (see app/projects/[slug]/page.tsx).
  const compareHref = compareUrl([routeIdForUuid(project.id)]);
  const waText = `Hi Sam, I'm looking at ${project.title} (${project.city ?? 'Ontario'}) on Findle's Explore map${
    hasCoords ? ` — ${project.latitude}, ${project.longitude}` : ''
  }. Can you tell me more about this location?`;
  const waLink = `https://wa.me/14374320003?text=${encodeURIComponent(waText)}`;

  const toggleCategory = (id: PlaceCategoryId) =>
    setCategories((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCta) return;
    setFormError(null);
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Please add your name and a valid email.');
      return;
    }
    if (!serviceConsent) {
      setFormError("Please tick the box so the Sales team may contact you about this request.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/service-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          requestType: EXPLORE_CTA_META[activeCta].requestType,
          message: message.trim() || `${EXPLORE_CTA_META[activeCta].label} — ${project.title}`,
          contactConsent: serviceConsent,
          marketingConsent,
          map_context: {
            projectId: project.id,
            projectTitle: project.title,
            latitude: project.latitude ?? null,
            longitude: project.longitude ?? null,
            radiusKm,
            categories,
            cta: EXPLORE_CTA_META[activeCta].label,
            source: 'explore-neighbourhood',
          },
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
      setDone(true);
      setServiceConsent(false);
      setMarketingConsent(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not send your request.');
    } finally {
      setSending(false);
    }
  };

  const ctaBtn =
    'rounded-full border border-[#42E5F7] bg-white px-4 py-2.5 text-[13px] font-bold text-[#101828] hover:bg-[#ECFEFF] transition-colors';
  const ctaBtnPrimary =
    'rounded-full bg-[#42E5F7] px-4 py-2.5 text-[13px] font-bold text-[#060D36] hover:opacity-90 transition-colors';

  return (
    <div className="mt-5 bg-[#FFFFFF] border border-[#E5E7EB] rounded-3xl shadow-sm p-5 sm:p-6">
      <h3 className="type-h3 text-[16px] text-[#101828] mb-1">Interested in this location?</h3>
      <p className="type-spec text-[13px] text-[#667085] mb-4">
        Ask about {project.title} from the map — exploring never sends anything; only the form below does, when you press send.
      </p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(EXPLORE_CTA_META) as ExploreCtaId[]).map((cta) => (
          <button
            key={cta}
            type="button"
            onClick={() => { setActiveCta(cta); setDone(false); setFormError(null); }}
            className={activeCta === cta ? ctaBtnPrimary : ctaBtn}
          >
            {EXPLORE_CTA_META[cta].label}
          </button>
        ))}
        <a href={compareHref} className={ctaBtn}>
          Compare Projects
        </a>
        <a href={waLink} target="_blank" rel="noopener noreferrer" className={ctaBtn}>
          Ask Sales About This Location
        </a>
      </div>

      {activeCta && !done && (
        <form onSubmit={submit} className="mt-5 border-t border-[#E5E7EB] pt-5 space-y-4">
          <h4 className="type-h3 text-[15px] text-[#101828]">{EXPLORE_CTA_META[activeCta].heading} — {project.title}</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text" required placeholder="Your name" value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-white border border-[#E5E7EB] rounded-xl px-4 py-3 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
            />
            <input
              type="email" required placeholder="you@email.com" value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-white border border-[#E5E7EB] rounded-xl px-4 py-3 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
            />
          </div>
          <textarea
            rows={2} placeholder="Anything specific? (optional)" value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full bg-white border border-[#E5E7EB] rounded-xl px-4 py-3 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7] resize-none"
          />
          {/* Map context carried with the enquiry — radius + categories the visitor is asking about. */}
          <div>
            <span className="type-spec text-[12px] font-bold text-[#667085] block mb-2">
              Map context sent with your request {hasCoords ? `· ${project.latitude}, ${project.longitude}` : '· location not yet verified'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="type-spec text-[12px] text-[#475467] font-bold">Within</span>
              {RADII_KM.map((r) => (
                <button key={r} type="button" onClick={() => setRadiusKm(r)} aria-pressed={radiusKm === r}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-bold border ${radiusKm === r ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'bg-white text-[#475467] border-[#E5E7EB]'}`}>
                  {r} km
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mt-2">
              {PLACE_CATEGORIES.map((c) => {
                const on = categories.includes(c.id);
                return (
                  <button key={c.id} type="button" onClick={() => toggleCategory(c.id)} aria-pressed={on}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-bold ${on ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]' : 'bg-white text-[#475467] border-[#E5E7EB]'}`}>
                    {c.icon} {c.label}
                  </button>
                );
              })}
            </div>
          </div>
          {formError && <p className="text-[13px] text-red-600">{formError}</p>}
          {/* Consent: service contact (required) is separate from marketing (optional). */}
          <label className="flex items-start gap-3 text-[13px] text-[#475467] cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={serviceConsent}
              onChange={(e) => setServiceConsent(e.target.checked)}
              className="mt-1 accent-[#42E5F7] w-4 h-4 shrink-0"
            />
            <span>
              <span className="text-[#101828] font-semibold">Required:</span> I agree Sam Sharma Realty
              (Century 21 Property Zone Realty Inc.) may contact me about this request.
            </span>
          </label>
          <label className="flex items-start gap-3 text-[13px] text-[#475467] cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={marketingConsent}
              onChange={(e) => setMarketingConsent(e.target.checked)}
              className="mt-1 accent-[#42E5F7] w-4 h-4 shrink-0"
            />
            <span>
              <span className="text-[#101828] font-semibold">Optional:</span> send me
              market updates and new listings by email. You can unsubscribe anytime.
              You may withdraw consent at any time.
            </span>
          </label>
          <ConsentLinks />
          <button type="submit" disabled={sending} className="w-full sm:w-auto px-6 py-3 rounded-full bg-[#42E5F7] hover:opacity-90 disabled:opacity-60 text-[#060D36] font-bold text-[14px] transition-colors">
            {sending ? 'Sending…' : 'Send request'}
          </button>
          <p className="type-spec text-[12px] text-[#667085]">Nothing is sent until you press “Send request”.</p>
        </form>
      )}
      {activeCta && done && (
        <div className="mt-5 border-t border-[#E5E7EB] pt-5">
          <p className="type-spec text-[14px] font-bold text-[#101828]">✓ Request received — Sam&apos;s team will reply about {project.title}.</p>
          <button type="button" onClick={() => { setDone(false); setActiveCta(null); }} className="mt-2 text-[12px] font-bold text-[#667085] hover:text-[#101828]">Send another request</button>
        </div>
      )}
    </div>
  );
}

export function ExploreSection({ project }: { project: ExploreProject }) {
  const hasCoords =
    typeof project.latitude === 'number' && typeof project.longitude === 'number';
  return (
    <section className="mb-10" aria-label="Explore the neighbourhood">
      <p className="fw-eyebrow">Explore the neighbourhood</p>
      <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-6">
        Explore the Neighbourhood
      </h2>
      {hasCoords ? (
        <ExploreNeighbourhood project={project} />
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-3xl shadow-sm p-6 sm:p-7">
          <p className="type-spec text-[14px] text-[#475467] leading-relaxed">
            We&apos;re confirming this project&apos;s location — the map, nearby places and
            routes will appear here once we&apos;ve verified it.
          </p>
        </div>
      )}
      <ExploreLeadCtas project={project} />
    </section>
  );
}
