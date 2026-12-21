// Shared editorial helpers for the Findle Learn guides (Days 15–30).
//
// DRAFT STATUS: every guide in this batch carries legal/financial guidance
// and is published with robots noindex until a qualified reviewer signs
// off. The shared components below make that status visible on every page.
//
// CITATION RULE: every URL in SOURCES was fetched or returned verbatim by
// a search result on Nov 6, 2026. Never add a source URL you have not
// verified the same way. Facts whose source is the F03 source map or the
// F02 verification log are named in text (e.g. "Ontario 2026 Budget;
// Bill 114") rather than linked to an unverified URL.

import Link from 'next/link';
import { projectUrl } from './project-url';
import type { ReactNode } from 'react';

export const GUIDE_CHECKED_DATE = 'November 6, 2026';
export const GUIDE_AUTHOR = 'Findle Global Editorial Team';
export const GUIDE_REVIEWER = 'Pending qualified review';

/** Primary sources. All URLs verified Nov 6, 2026 (fetched or verbatim search result) — except hcraDirectives and oReg290, verified Nov 10, 2026 (Phase D cooling-off correction; HCRA + e-Laws, verbatim search results). */
export const SOURCES = {
  bocRate:
    'https://www.bankofcanada.ca/core-functions/monetary-policy/key-interest-rate/',
  condoAct: 'https://www.ontario.ca/laws/statute/98c19',
  hcraDirectives:
    'https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/',
  oReg290: 'https://www.ontario.ca/laws/regulation/260290',
  craFthbRebate:
    'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/19-3-10/first-time-home-buyers-gst-hst-rebate.html',
  craFthbWhoCanApply:
    'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/gst-hst-rebates/first-time-home-buyers-gst-hst-rebate/who-can-apply.html',
  osfiMqr:
    'https://www.osfi-bsif.gc.ca/en/supervision/financial-institutions/banks/minimum-qualifying-rate-uninsured-mortgages',
  fcacDownPayment:
    'https://www.canada.ca/en/financial-consumer-agency/services/mortgages/down-payment.html',
  fcacPreparingMortgage:
    'https://www.canada.ca/en/financial-consumer-agency/services/mortgages/preparing-mortgage.html',
  tarion: 'https://www.tarion.com/',
} as const;

/** Verified top-20 projects (F02 log, Nov 5–6, 2026) for "relevant projects" links. */
export const TOP_PROJECTS = {
  fiveOaks: {
    id: 'cb979544-f156-4be2-ab72-07b14750ae4e',
    slug: 'five-oaks-oakville',
    name: 'Five Oaks',
    city: 'Oakville',
    note: 'Freehold towns from $799,106 (net of HST rebate); singles from $1,549,990',
  },
  northGateTrails: {
    id: '13e7a826-deb5-4886-aa8f-1291f6367b89',
    slug: 'north-gate-trails-ajax',
    name: 'North Gate Trails',
    city: 'Ajax',
    note: 'Freehold towns from $559,990 and detached from $799,990 (net of HST)',
  },
  uptownWoodbridge: {
    id: 'e48448b5-9708-4112-a3de-fb276723cd23',
    slug: 'uptown-woodbridge-vaughan',
    name: 'UpTown Woodbridge',
    city: 'Vaughan',
    note: 'Freehold towns from $699,990 and singles to $1,749,990 (incl. HST, net of rebate)',
  },
  soleil: {
    id: '2f766731-3055-4591-848c-4eb262a6ba09',
    slug: 'soleil-milton',
    name: 'Soleil',
    city: 'Milton',
    note: 'Freehold towns $822,115–$886,717 (net of HST rebate); ready March 2027',
  },
  derryLane: {
    id: 'dfedf3af-a399-4818-877d-51eb7d042204',
    slug: 'derry-lane-mississauga',
    name: 'Derry Lane',
    city: 'Mississauga',
    note: 'Towns net from $794,990; $150/mo POTL (towns); closings towns July 2028',
  },
  condos360: {
    id: 'd73d09a5-abea-4cac-80cf-005035dcd35d',
    slug: '360-condos-ottawa',
    name: '360 Condos',
    city: 'Ottawa',
    note: 'Mattamy Homes condo in Wateridge Village; pricing TBA',
  },
  ogUrbanTowns: {
    id: 'c8e3faf3-8e82-401a-ae96-222f702146c0',
    slug: 'og-urban-towns-mississauga',
    name: 'OG Urban Towns',
    city: 'Mississauga',
    note: 'Condo towns from $399,990; occupancy April 2028',
  },
} as const;

export type TopProjectKey = keyof typeof TOP_PROJECTS;

/** Visible draft notice. Every Learn guide in this batch shows it at the top. */
export function DraftNotice({ note }: { note?: string }) {
  return (
    <div className="mb-8 rounded-xl border border-[#C6A66B] bg-[#C6A66B]/10 p-4 sm:p-5">
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-[#0B3D35]">
        Draft — pending qualified review
      </p>
      <p className="mt-2 text-sm leading-relaxed text-[#3D4642]">
        {note ??
          'This guide has not yet been reviewed by a qualified professional (real-estate lawyer, licensed mortgage professional, or tax adviser). It is published for review only and is not indexed by search engines. Do not rely on it for a purchase decision — verify every figure with your lawyer, lender, and the builder.'}
      </p>
    </div>
  );
}

/** Author / reviewer / checked-date line, shown under every guide header. */
export function GuideMeta({ checked = GUIDE_CHECKED_DATE }: { checked?: string }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#7A837F]">
      <span>
        <strong className="text-[#0B3D35]">Author:</strong> {GUIDE_AUTHOR}
      </span>
      <span>
        <strong className="text-[#0B3D35]">Reviewer:</strong> {GUIDE_REVIEWER}
      </span>
      <span>
        <strong className="text-[#0B3D35]">Checked:</strong> {checked}
      </span>
    </div>
  );
}

/** Inline primary-source citation, placed beside the claim it supports. */
export function Cite({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="whitespace-nowrap text-xs font-semibold text-[#0B3D35] underline decoration-[#C6A66B] decoration-2 underline-offset-2 hover:text-[#C6A66B]"
    >
      [{label}]
    </a>
  );
}

/** Link to a real verified project page. */
export function ProjectLink({ project, children }: { project: TopProjectKey; children?: ReactNode }) {
  const p = TOP_PROJECTS[project];
  return (
    <Link
      href={projectUrl(p)}
      className="font-semibold text-[#0B3D35] underline decoration-[#C6A66B] decoration-2 underline-offset-2 hover:text-[#C6A66B]"
    >
      {children ?? `${p.name} — ${p.city}`}
    </Link>
  );
}

/** Next-step call-to-action panel used at the foot of every guide. */
export function GuideNextStep({ children }: { children?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#0B3D35]/20 bg-[#0B3D35] p-6 sm:p-8 text-white">
      <h2 className="text-xs uppercase tracking-[0.2em] text-[#C6A66B] mb-3">Your next step</h2>
      {children ?? (
        <p className="leading-relaxed text-white/90">
          Run your numbers in the{' '}
          <Link href="/tools/deposit-schedule" className="font-semibold text-white underline decoration-[#C6A66B] decoration-2 underline-offset-2">
            deposit schedule builder
          </Link>
          , then{' '}
          <Link href="/talk-to-sam" className="font-semibold text-white underline decoration-[#C6A66B] decoration-2 underline-offset-2">
            talk to a Findle Expert
          </Link>{' '}
          about the project and the closing timeline that fits your budget.
        </p>
      )}
    </section>
  );
}

/** Shared heading / panel classes (same visual language as the blog pages). */
export const headingClass = 'text-2xl font-bold uppercase tracking-tight text-[#242B29] mb-4 font-sans';
export const panelClass = 'border border-[#e9e2d2] bg-white/70 p-6 sm:p-8 rounded-xl';
