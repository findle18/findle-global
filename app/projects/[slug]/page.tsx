import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { SAMS_READS } from '../../../lib/sams-reads';
import { displayStatus, displayStatusText } from '../../../lib/status';
import { canonicalCitySlug } from '../../../lib/city-slugs';
import { formatPrice, formatBeds, formatSqft, cleanSpecField, documentLabel, datedBuilderDocument } from '../../../lib/format';
import { generateMetaDescription } from '../../../lib/project-meta';
import { isDeadDocumentLink } from '../../../lib/dead-document-links';
import { isPublicBuilderDocument } from '../../../lib/builder-documents';
import { parseDepositLines } from '../../../lib/deposits';
import {
  normalizeProjectRow,
  fieldFreshness,
  toFinanceBasis,
} from '../../../lib/normalized-project';
import { parsePriceBand } from '../../../lib/finance';
import { classifyPriceEvidence, detectLocationConflict, detectPriceConflict } from '../../../lib/project-conflicts';
import { priceBasisLabel } from '../../../lib/talk-helpers';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';
import QrAssistantGate from './QrAssistantGate';
import DecisionCard from './DecisionCard';
import { buildBuyerSummary } from '../../../lib/signup-phase3';
import TruthSheetCard from '../../components/TruthSheetCard';
import { buildTruthSheet } from '../../../lib/truth-sheet';
import FindleScoreCard from '../../components/FindleScoreCard';
import { findleScore } from '../../../lib/findle-score';
import { fieldStatusFromTruth } from '../../../lib/field-status';
import ConstructionUpdates from '../../components/ConstructionUpdates';
import AgentsOnProject from '../../components/AgentsOnProject';
import { qrTappableAnswers } from '../../../lib/qr-assistant';
import FuturisticProjectDetail from '../../futuristic-project-detail/FuturisticProjectDetail';
import { specialForProjectTitle, countdownLabel } from '../../../lib/specials';
import { SpecialCard } from '../../components/FindleSpecials';
import { buildProjectQa, COMPLIANCE_LINE } from '../../../lib/seo-phase2';
import { phase4ProjectTitle } from '../../../lib/signup-phase4';
import { VerifiedBadge, MediaBadge, MonthlyBreakdownPanel } from '../../components/Phase2Bayut';
import { projectRobots } from '../../../lib/project-indexability';
import { provinceForCity } from '../../../lib/province';
import { badgeSnippet, badgeUrl } from '../../../lib/builder-badge';
import Link from 'next/link';
import type { PdVerifiedUnit } from '../../futuristic-project-detail/types';

// Server-rendered project detail page (F01/F02), Futuristic White
// (Prompt 3): the project facts, title, description, canonical and
// JSON-LD are all in the initial HTML. Data fetching + metadata stay
// here in the server component; rendering lives in the scoped client
// shell (FuturisticProjectDetail), which receives display strings as
// props and imports the interactive islands untouched. Only the
// interactive islands hydrate on the client.

interface Project {
  id: string;
  slug?: string;
  title: string;
  price_text: string;
  beds_text: string;
  sqft_text: string;
  image_url: string;
  video_url?: string;
  city: string;
  developer: string;
  selling_status: string;
  neighborhood?: string;
  description?: string;
  incentives_list?: string[];
  deposit_list?: string[];
  facts_list?: string[];
  highlights?: string[];
  document_links?: string[];
  created_at?: string;
  updated_at?: string;
  price_basis?: string;
  property_type?: string;
  geocode_source?: string;
  geocode_verified_at?: string;
  latitude?: number | null;
  longitude?: number | null;
  geo_status?: string | null;
  address_text?: string | null;
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

// SEO Phase 1b (2026-11-07): the canonical detail URL is
// /projects/{slug}. Old /directory/c21-<uuid> URLs 301 to it via the
// app/directory/[id]/route.ts shim, so this page only ever looks a project
// up by its slug. The `slug` column is NOT NULL (backfilled 1b, auto-set
// by trigger on insert), so a missing slug means the row does not exist.
const fetchProject = cache(async (slug: string): Promise<Project | null> => {
  const { data, error } = await supabase
    .from('c21_portal_listings')
    .select('*')
    .eq('slug', slug)
    .single();
  if (!error && data) return data as unknown as Project;
  return null;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const project = await fetchProject(slug);
  // D3 (2026-12-01): the meta description is generated per row by
  // lib/project-meta (template + deposit/occupancy/beds/status middle
  // clause, word-boundary truncation, 120–160 chars, unique). The old
  // `project.description || …` branch was dead — the listings table has
  // no description column, so every live meta was the hard-sliced fallback.
  const url = `https://www.findle.global/projects/${slug}`;
  if (!project) {
    return { title: 'Project not found', robots: { index: false, follow: true } };
  }
  // SEO round 2: honest title parts from what is on file only.
  const sheet = buildTruthSheet(project);
  const { count: floorPlanCount } = await supabase
    .from('project_units')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', project.id)
    .eq('verification_state', 'verified')
    .eq('status', 'available');
  const title = phase4ProjectTitle({title:project.title,developer:project.developer,city:project.city,slug,hasPrice:sheet.exactPriceDollars!==null,hasDeposit:sheet.depositPlans.length>0,hasFloorPlans:(floorPlanCount??0)>0});
  const description = generateMetaDescription(project);
  return {
    title,
    description,
    // Index-everything (Dec 21, 2026): explicit index,follow, always.
    robots: projectRobots(project),
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      // D4 (2026-12-01): no images here — the colocated
      // opengraph-image.tsx route supplies og:image. Next 16 ignores a
      // file-based image when this segment's metadata sets openGraph.images.
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      // D4: with generateImageMetadata the file-based image URL gains
      // the /<id> suffix (id = slug) — the bare opengraph-image path 404s.
      images: [`/projects/${slug}/opengraph-image/${slug}`],
    },
  };
}

// --- Six-question answer tracker ("What's answered, and what's not") ---
interface Answer { q: string; a: string | null }

function buildAnswers(
  project: Project,
  highlights: string[],
  incentives: string[],
  deposits: string[]
): Answer[] {
  const blob = [...highlights, ...incentives, project.description || '', project.title || ''].join(' | ');
  const lower = blob.toLowerCase();
  const findLine = (re: RegExp): string | null => {
    const hit = blob.split(' | ').find((line) => re.test(line));
    return hit ? hit.trim().slice(0, 140) : null;
  };
  const priceOk = project.price_text && !/contact for pricing/i.test(project.price_text);
  return [
    {
      q: 'Ownership',
      a: /freehold/i.test(lower) ? 'Freehold' : /condo/i.test(lower) ? 'Condominium' : null,
    },
    { q: 'Price', a: priceOk ? formatPrice(project.price_text) : null },
    {
      q: 'Deposit structure',
      a: (() => {
        const parsed = parseDepositLines(deposits);
        return parsed.plans.length > 0 ? 'Deposit plan published below' : null;
      })(),
    },
    { q: 'Occupancy', a: findLine(/occupancy|tentative closing|completion|move.?in|closing/i) },
    { q: 'Assignment', a: findLine(/assignment/i) },
    // Remediation 2026-11-13 (Q6): the bare `capped` alternative matched
    // any incentive containing the word — e.g. "Capped mortgage rates"
    // (a rate promo) answered the Closing-costs question. "capped" now
    // only counts with a closing/levy/development context word.
    { q: 'Closing costs', a: findLine(/closing cost|development charge|levy|capped\s+(closing|levies|levy|development)/i) },
  ];
}

function hstNote(priceText?: string): string | null {
  const p = (priceText || '').toLowerCase();
  if (!p) return null;
  if (p.includes('net of hst') || p.includes('net of the hst'))
    return 'Shown net of the HST rebate — rebate eligibility conditions apply. Confirm with the builder.';
  if (p.includes('incl') && p.includes('hst'))
    return 'Shown inclusive of HST.';
  if (p.includes('excl') && p.includes('hst'))
    return 'Shown excluding HST — HST applies on top of this price.';
  return null;
}

function provenanceDate(createdAt?: string): string {
  if (!createdAt) return '';
  const d = new Date(createdAt);
  return isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

const normalizeDeveloperName = (value: string = '') =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const getDeveloperPageRoute = (developerName?: string): string | null => {
  const normalized = normalizeDeveloperName(developerName || '');
  if (!normalized) return null;
  const routes: [string, string][] = [
    ['hallett', '/developers/hallett-homes'],
    ['caivan', '/developers/caivan-communities'],
    ['mattamy', '/developers/mattamy-homes'],
    ['countrywide', '/developers/countrywide-homes'],
    ['minto', '/developers/minto-homes'],
    ['castleridge', '/developers/castleridge-homes'],
    ['reids', '/developers/reids-heritage'],
    ['primont', '/developers/primont-homes'],
    ['branthaven', '/developers/branthaven'],
    ['losani', '/developers/losani-homes'],
    ['fusion', '/developers/fusion-homes'],
    ['great gulf', '/developers/great-gulf'],
    ['arista', '/developers/arista-homes'],
    ['bosseini', '/developers/bosseini-living'],
    ['empire', '/developers/empire-communities'],
    ['tridel', '/developers/tridel'],
    ['remington', '/developers/remington-homes'],
    ['cachet', '/developers/cachet-homes'],
    ['solmar', '/developers/solmar-development'],
  ];
  for (const [key, route] of routes) {
    if (normalized.includes(key)) return route;
  }
  return null;
};

export const revalidate = 300; // Phase 5: public ISR cache, price change visible <=5 min. No cookies/headers/searchParams read here; saved state is client-side.

// Cache fix (Dec 22, 2026): revalidate alone left this route dynamic
// (private/no-store) — a dynamic segment needs generateStaticParams
// for on-demand ISR. Empty array = nothing prerendered at build, every
// project generated on first hit then cached 300s (dynamicParams
// defaults true, so unknown slugs still reach notFound()). Public
// data only — saved/signed-in state is client-side, never cached.
export function generateStaticParams() {
  return [];
}

export default async function ProjectDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const project = await fetchProject(slug);
  if (!project) notFound();
  // QR-powered sales assistant (2026-11-26): a scan lands on this same
  // stable branded URL with ?src=qr-sign / ?src=qr-brochure. The panel
  // renders only for those two values — DetailClient is untouched.
  // `id` stays the `c21-<uuid>` route id on purpose: EnquiryPanel keys the
  // VIP unlock in localStorage on it (`findle_unlocked_${id}`), and
  // FinancePreview / ?project= both strip the `c21-` prefix themselves.
  // Changing it to the bare uuid would silently re-lock every visitor who
  // already unlocked a project.
  const id = `c21-${project.id}`;

  // Related: same city, different project
  let related: any[] = [];
  if (project.city) {
    const { data: rel } = await supabase
      .from('c21_portal_listings')
      .select('id, slug, title, price_text, beds_text, sqft_text, image_url, video_url, city, developer, selling_status, neighborhood')
      .eq('city', project.city)
      .neq('id', project.id)
      .limit(3);
    if (rel) related = rel.map((r: any) => ({ ...r, id: `c21-${r.id}` }));
  }

  const developerPageRoute = getDeveloperPageRoute(project.developer);
  // Phase 3 (item 3): verified specific units — a unit price is a
  // different fact from the project starting price, with its own basis
  // and source. Only verified + available units render; the project page
  // never invents a unit. (Unit 62 / Maya Urban Towns is the first.)
  let verifiedUnits: Array<{
    id: string;
    unit_label: string | null;
    floor_plan_name: string | null;
    beds: number | null;
    baths: number | null;
    sqft_min: number | null;
    sqft_max: number | null;
    price_cents: number | null;
    price_basis: string | null;
    source: string | null;
    last_verified_at: string | null;
  }> = [];
  {
    const { data: units } = await supabase
      .from('project_units')
      .select('id,unit_label,floor_plan_name,beds,baths,sqft_min,sqft_max,price_cents,price_basis,source,last_verified_at')
      .eq('project_id', project.id)
      .eq('verification_state', 'verified')
      .eq('status', 'available')
      .order('price_cents', { ascending: true });
    if (units) verifiedUnits = units;
  }
  const incentives = project.incentives_list || [];
  const deposits = project.deposit_list || [];
  const highlights = project.highlights || project.facts_list || [];
  // Phase 1 item 1.1: only LIVE document links render. Links on the
  // verified-dead list (lib/dead-document-links.ts, refreshed by
  // scripts/recheck-document-links.py) are suppressed everywhere below —
  // including the "builder documents on file" claim, which must reflect
  // live documents only. Dead URLs stay in the DB (auditable) and are
  // never rendered as working links.
  // PR1 owner decision: builder documents render ONLY when
  // is_public=true (lib/builder-documents.ts allowlist, empty until
  // owner review). Dead-link suppression still applies on top.
  const liveDocumentLinks = (project.document_links || []).filter(
    (l) => documentLabel(l, 0) && !isDeadDocumentLink(l) && isPublicBuilderDocument(l),
  );
  // FND-002: one shared status — the badge, the facts row and the
  // "coming soon" styling all derive from the same displayStatus().
  const statusInfo = displayStatus(project.selling_status);
  // P1 fix 2026-11-22: sold-out pages drop the VIP banner + calculators
  // for a waitlist treatment (SoldOutPanel); price/facts stay as history.
  const isSoldOut = statusInfo.status === 'SOLD_OUT';
  const answers = buildAnswers(project, highlights, incentives, deposits);
  const answeredCount = answers.filter((x) => x.a).length;
  const samsRead = SAMS_READS[project.id];
  const waLink = `https://wa.me/14374320003?text=${encodeURIComponent(
    `Hi Findle, I'm interested in ${project.title || 'this project'}${project.city ? ` in ${project.city}` : ''}. Please send me details.`,
  )}`;
  const sqftDisplay = formatSqft(project.sqft_text);

  // Phase D (§5/§17): per-field source + freshness labels, from the Phase A
  // normalized adapter. The DB cannot yet carry per-field source dates, so
  // the adapter's sourceDate stays null and the label says so — the date
  // shown is the record's last update, never presented as a verification.
  const normalized = normalizeProjectRow(
    project as unknown as Record<string, unknown>,
  );
  // Remediation 2026-11-13 (Q5): the hero Bedrooms cell previously printed
  // beds_text verbatim, so "4 bedrooms, 3 bathrooms" appeared AS the
  // bedroom figure while the source panel parsed the same string into a
  // different answer. The hero now uses the adapter's unit-aware bedroom
  // range — the same value the source panel shows. Raw text is only the
  // fallback when no bedroom figure can be parsed at all.
  const bedsDisplay =
    normalized.beds.state === 'known' && normalized.beds.value
      ? normalized.beds.value.min === normalized.beds.value.max
        ? `${normalized.beds.value.min} bedrooms`
        : `${normalized.beds.value.min}–${normalized.beds.value.max} bedrooms`
      : formatBeds(project.beds_text);
  const basisLabel: Record<string, string> = {
    net_of_rebate: 'Net of HST rebate',
    hst_included: 'HST included',
    hst_extra: 'HST extra',
    unknown: 'Not published — confirm with the builder',
  };
  const rangeLabel = (
    r: { min: number; max: number } | null,
    unit: string,
  ): string =>
    r
      ? r.min === r.max
        ? `${r.min} ${unit}`
        : `${r.min}–${r.max} ${unit}`
      : 'Not published';
  // Remediation 2026-11-13 (Q1/Q2): when the published price is a
  // descriptive band, the source panel says so — it no longer claims
  // "Not published" under a hero that publishes the band. And when a
  // listing highlight cites a DIFFERENT band than the headline price
  // (Queensville: headline "high $700s" vs a dated highlight "low
  // $800s"), the conflict is surfaced here instead of either figure
  // being presented as settled. Neither band enters a calculation.
  const highlightBandConflict = (() => {
    const headBand = normalized.priceBand.state === 'known' ? normalized.priceBand.value : null;
    if (!headBand) return null;
    const highlights = Array.isArray(project.highlights) ? project.highlights : [];
    for (const h of highlights) {
      if (typeof h !== 'string') continue;
      const b = parsePriceBand(h);
      if (b && b.floor !== headBand.floor) return h;
    }
    return null;
  })();
  // Phase 3 defect fix: a dated builder document cited for a verified
  // unit (Maya Unit 62: LIV spec sheet, Oct 1, 2026) IS the builder
  // document date — the freshness row must agree with the unit section.
  const unitDoc = datedBuilderDocument(verifiedUnits);
  // ONE documents list (live links only) feeds the header provenance
  // line, the documents section and the Sources rows below — Dec 3,
  // 2026 audit: the header said "builder documents on file" while
  // Sources said "No source on file · Pending verification" because
  // the row never read the document list.
  const documents = liveDocumentLinks
    .map((link, i) => {
      const label = documentLabel(link, i, {
        unitSources: verifiedUnits.map((u) => u.source),
      });
      return label ? { href: link, label } : null;
    })
    .filter((d): d is { href: string; label: string } => d !== null);
  const recordSource = normalized.recordSource;
  // Availability is confirmed by the verified available units on file:
  // their latest verification date is the availability check date.
  // Without verified units it stays honestly "not recorded".
  const latestUnitVerifiedAt = verifiedUnits
    .map((u) => u.last_verified_at)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);
  const availabilityConfirmedLabel = latestUnitVerifiedAt
    ? provenanceDate(latestUnitVerifiedAt)
    : null;
  const locationConflict = detectLocationConflict(project.neighborhood, highlights);
  // Single-source classification (repair preview): same classify the
  // directory matcher uses — conflict/TBA/band = confirm-required here too.
  const priceClass = classifyPriceEvidence(project.price_text, [
    ...highlights, ...incentives,
    ...(Array.isArray(project.facts_list) ? project.facts_list : []),
    ...(project.description ? [project.description] : []),
  ]);
  const priceConflict = priceClass.conflict ?? detectPriceConflict(project.price_text, [
    ...highlights,
    ...incentives,
  ]);
  const freshnessRows = [
    {
      field: 'Starting price',
      value:
        normalized.priceCents.state === 'known'
          ? formatPrice(project.price_text)
          : normalized.priceBand.state === 'known'
            ? `${formatPrice(project.price_text)} — published as a descriptive range; no exact starting price is published`
            : 'Not published',
      // A dated builder price list cited in the record is the price
      // source — show its date, not the older record-add date.
      freshness: recordSource
        ? {
            state: 'known' as const,
            sourceLabel: `Source: ${recordSource.sourceLabel} · verified ${recordSource.dateLabel}`,
            dateLabel: '',
          }
        : fieldFreshness(normalized.priceCents),
    },
    ...(highlightBandConflict
      ? [
          {
            field: 'Starting price — conflict on file',
            value: `Listing highlights cite a different range: "${highlightBandConflict}". Pricing is unconfirmed until the builder confirms which range governs — neither figure is used in calculations.`,
            freshness: fieldFreshness(normalized.priceBand),
          },
        ]
      : []),
    ...(priceConflict
      ? [
          {
            field: 'Starting price — conflict on file',
            value: `Listing text cites a different starting figure: "${priceConflict.claimLine}". The headline price and this figure disagree — pricing is unconfirmed until the builder confirms which governs.`,
            freshness: fieldFreshness(normalized.priceCents),
          },
        ]
      : []),
    {
      field: 'Price basis (HST)',
      value:
        normalized.priceBasis.state === 'known'
          ? basisLabel[normalized.priceBasis.value ?? 'unknown']
          : 'Not published — confirm with the builder',
      freshness: fieldFreshness(normalized.priceBasis),
    },
    {
      field: 'Bedrooms',
      value:
        normalized.beds.state === 'known'
          ? rangeLabel(normalized.beds.value, 'bedrooms')
          : 'Not published',
      freshness: fieldFreshness(normalized.beds),
    },
    {
      field: 'Size',
      value:
        normalized.sqft.state === 'known'
          ? rangeLabel(normalized.sqft.value, 'sq. ft.')
          : 'Not published',
      freshness: fieldFreshness(normalized.sqft),
    },
    {
      field: 'Deposit schedule',
      value:
        normalized.deposits.state === 'known'
          ? `${normalized.deposits.value?.length ?? 0} deposit plan${(normalized.deposits.value?.length ?? 0) === 1 ? '' : 's'} on file`
          : 'Not published',
      freshness: fieldFreshness(normalized.deposits),
    },
    {
      field: 'Status',
      value:
        normalized.status.state === 'known'
          ? displayStatusText(project.selling_status)
          : 'Not published',
      freshness: fieldFreshness(normalized.status),
    },
    {
      field: 'Location',
      value:
        locationConflict
          ? 'Conflicting location claims — not settled'
          : normalized.geo.state === 'known'
            ? 'Verified coordinates on file'
          : 'Not yet verified — we\u2019re confirming this project\u2019s location',
      freshness: fieldFreshness(normalized.geo),
    },
    ...(locationConflict
      ? [
          {
            field: 'Location — conflicting claims on file',
            value: `This record states two different locations: "${locationConflict.neighbourhoodClaim}" and "${locationConflict.highlightClaim}". Neither is presented as settled — confirm the exact location with the builder.`,
            freshness: {
              state: 'unknown',
              sourceLabel: 'Conflicting claims in this record',
              dateLabel: 'Pending builder confirmation',
            },
          },
        ]
      : []),
    // Phase 3 defect fix: a dated builder document cited for a verified
    // unit (Maya Unit 62: LIV spec sheet, Oct 1, 2026) IS the builder
    // document date — the row must agree with the unit section, and
    // must say the document covers that unit only. The listings table
    // carries no builder-document date of its own; without a dated
    // unit document the row stays "not on file", never invented.
    {
      field: 'Builder document date',
      value: unitDoc
        ? `${unitDoc.date} — ${unitDoc.docName}`
        : recordSource
          ? `${recordSource.dateLabel} — ${recordSource.sourceLabel} cited in this record`
          : documents.length > 0
            ? `${documents.length} builder document${documents.length === 1 ? '' : 's'} on file — document date not on file`
            : 'Not on file — no dated builder document for this listing',
      freshness: unitDoc
        ? {
            state: 'known',
            sourceLabel: `Verified unit document — covers ${unitDoc.unitLabel} only`,
            dateLabel: 'No dated builder document for the project as a whole',
          }
        : recordSource
          ? {
              state: 'known',
              sourceLabel:
                documents.length > 0
                  ? `Builder documents on file (${documents.length})`
                  : 'Source cited in this record',
              dateLabel: `Source dated ${recordSource.dateLabel}`,
            }
          : documents.length > 0
            ? {
                state: 'known',
                sourceLabel: `Builder documents on file (${documents.length})`,
                dateLabel: 'Document date not on file',
              }
            : { state: 'unknown', sourceLabel: 'No source on file', dateLabel: 'Pending verification' },
    },
    {
      field: 'Findle record updated',
      value: (() => {
        const added = provenanceDate(project.created_at);
        const updated = provenanceDate(project.updated_at);
        if (added && updated && updated !== added)
          return `Record added ${added} · last updated ${updated}`;
        if (added) return `Record added ${added}`;
        if (updated) return `Record last updated ${updated}`;
        return 'Not recorded';
      })(),
      freshness: {
        state: 'known',
        sourceLabel: recordSource
          ? `Builder source cited in this record dated ${recordSource.dateLabel}`
          : '',
        dateLabel: 'Record dates are when Findle added/updated the record, not a builder re-verification',
      },
    },
    {
      field: 'Availability last confirmed',
      value: availabilityConfirmedLabel
        ? `${availabilityConfirmedLabel} — ${verifiedUnits.length} verified available unit${verifiedUnits.length === 1 ? '' : 's'} on file; confirm availability with the builder before any offer`
        : 'Not recorded — confirm availability with the builder before any offer',
      freshness: availabilityConfirmedLabel
        ? {
            state: 'known' as const,
            sourceLabel: 'Verified available units on file',
            dateLabel: `Last verified ${availabilityConfirmedLabel}`,
          }
        : { state: 'unknown' as const, sourceLabel: 'No source on file', dateLabel: 'Pending verification' },
    },
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: project.title,
    description: project.description || `${project.title} — new ${bedsDisplay || 'homes'} in ${project.city || 'Ontario'} by ${project.developer || 'a builder'}.`,
    url: `https://www.findle.global/projects/${slug}`,
    image: project.image_url || undefined,
    address: {
      '@type': 'PostalAddress',
      ...(project.address_text ? { streetAddress: project.address_text } : {}),
      addressLocality: project.city || undefined,
      // SEO Phase 4: real province for the city, never hardcoded ON;
      // unknown city omits the region rather than guessing.
      ...(provinceForCity(project.city) ? { addressRegion: provinceForCity(project.city) } : {}),
      addressCountry: 'CA',
    },
    // Offers only with an exact published starting price; band/TBA
  };

  // F05: BreadcrumbList matching the visible breadcrumb trail. The existing
  // RealEstateListing block above is untouched.
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Projects', item: 'https://www.findle.global/directory' },
      ...(project.city
        ? [
            {
              '@type': 'ListItem',
              position: 2,
              name: project.city,
              item: `https://www.findle.global/cities/${canonicalCitySlug(project.city)}`,
            },
          ]
        : []),
      {
        '@type': 'ListItem',
        position: project.city ? 3 : 2,
        name: project.title,
        item: `https://www.findle.global/projects/${slug}`,
      },
    ],
  };

  // Share text: project + city + price basis, all from the verified
  // on-page data only. No price is invented: when the listing has no
  // published starting price, the text names the project and city only.
  const shareBasisLabel = priceBasisLabel(project.price_basis);
  const priceShown =
    project.price_text && !/contact for pricing/i.test(project.price_text);
  const projectShareText = priceShown
    ? `${project.title} in ${project.city} — ${formatPrice(project.price_text)}${
        shareBasisLabel !== 'Price basis not published' ? `, ${shareBasisLabel}` : ''
      } — see it on Findle.`
    : `${project.title} in ${project.city} — see it on Findle.`;

  // --- Display strings for the Futuristic shell (computed server-side;
  // the client shell never formats a price, date or deposit itself) ---
  const parsedDeposits = parseDepositLines(deposits);
  const hasDeposit = parsedDeposits.plans.length > 0 || !!parsedDeposits.payee;
  const depositFact =
    parsedDeposits.plans.length === 0
      ? null
      : parsedDeposits.plans[0].summary ||
        parsedDeposits.plans[0].note ||
        parsedDeposits.plans[0].totalText ||
        `${parsedDeposits.plans.length} deposit plan${parsedDeposits.plans.length === 1 ? '' : 's'} on file — see below`;
  const occupancyLine = answers.find((x) => x.q === 'Occupancy')?.a ?? null;
  const priceBasisKnown =
    normalized.priceBasis.state === 'known' &&
    normalized.priceBasis.value &&
    normalized.priceBasis.value !== 'unknown';
  const priceBasisLabelProp = priceBasisKnown
    ? basisLabel[normalized.priceBasis.value as keyof typeof basisLabel] ?? null
    : null;
  const priceBasisFinance = priceBasisKnown
    ? toFinanceBasis(normalized.priceBasis.value!)
    : undefined;
  // Exact price for finance/monthly math ONLY when the single-source
  // classification is exact. Band/TBA (Rolling Woods "$600,000s") and
  // conflicting claims (Cornerstone detached) are withheld — the old
  // first-figure regex fed the band floor / disputed figure into
  // calculations as if purchasable (QA Dec 18).
  const detailPrice =
    priceClass.kind === 'exact' && priceClass.exactDollars !== null
      ? priceClass.exactDollars
      : undefined;
  const pdUnits: PdVerifiedUnit[] = verifiedUnits.map((u) => {
    const sqftDisplay =
      u.sqft_min != null
        ? `${u.sqft_min.toLocaleString('en-CA')}${u.sqft_max != null && u.sqft_max !== u.sqft_min ? `–${u.sqft_max.toLocaleString('en-CA')}` : ''} sq. ft.`
        : null;
    return {
      id: u.id,
      label: u.unit_label || 'Verified unit',
      planLine: [
        u.floor_plan_name,
        u.beds != null ? `${u.beds} bed` : null,
        u.baths != null ? `${u.baths} bath` : null,
        sqftDisplay,
      ]
        .filter(Boolean)
        .join(' · '),
      beds: u.beds,
      baths: u.baths,
      sqftDisplay,
      priceDisplay:
        u.price_cents != null
          ? `$${Math.round(u.price_cents / 100).toLocaleString('en-CA')}`
          : null,
      basisDisplay: priceBasisLabel(u.price_basis),
      sourceLine: u.source
        ? `Source: ${u.source}${u.last_verified_at ? ` — verified ${provenanceDate(u.last_verified_at)}` : ''}`
        : null,
      testMyPurchaseHref: `/finance/test-my-purchase?project=${encodeURIComponent(id)}&unit=${encodeURIComponent(u.id)}`,
      compareHref: `/?addCompare=${encodeURIComponent(project.id)}&unit=${encodeURIComponent(u.id)}`,
    };
  });
  // Guided-flow decision card props — all derived from the same
  // normalized record / parsed deposits / verified units computed
  // above; nothing new is invented for the card. A price conflict on
  // file removes the exact price from the Cash Snapshot (neither
  // figure is used in calculations until the builder confirms).
  const decisionPlan =
    parsedDeposits.plans.find((p) => p.kind !== 'supplement') ?? null;
  const decisionProps = {
    id,
    slug,
    title: project.title,
    city: project.city ?? null,
    priceLabel: formatPrice(project.price_text),
    exactPriceDollars:
      normalized.priceCents.state === 'known' &&
      normalized.priceCents.value !== null &&
      !priceConflict &&
      !highlightBandConflict
        ? normalized.priceCents.value / 100
        : null,
    priceBasisLabel: priceBasisLabelProp,
    priceConfidence:
      priceConflict || highlightBandConflict
        ? 'Conflicting price claims on file — confirm with the builder before relying on this figure'
        : recordSource
          ? `Builder source cited in this record (${recordSource.dateLabel}) — not re-verified since`
          : documents.length > 0
            ? 'Builder documents on file — price not re-verified against a dated builder sheet'
            : 'Not verified against a builder sheet yet — confirm before an offer',
    depositFirst: decisionPlan?.instalments?.[0] ?? null,
    depositTotalDollars: decisionPlan?.total ?? null,
    depositTotalText:
      decisionPlan?.totalText ??
      (decisionPlan?.total != null
        ? `$${decisionPlan.total.toLocaleString('en-CA')}`
        : (decisionPlan?.summary ?? decisionPlan?.note ?? null)),
    depositPlanCount: parsedDeposits.plans.filter((p) => p.kind !== 'supplement').length,
    occupancyLine,
    floorPlanStatus:
      verifiedUnits.length > 0
        ? `${verifiedUnits.length} verified unit${verifiedUnits.length === 1 ? '' : 's'} with floor-plan details on file — see verified units below`
        : documents.length > 0
          ? 'Builder documents on file — no verified floor plan published here yet'
          : 'No floor plan published here yet',
    availabilityStatus: availabilityConfirmedLabel
      ? `${displayStatusText(project.selling_status)} · Availability last confirmed ${availabilityConfirmedLabel} (${verifiedUnits.length} verified available) — confirm with the builder`
      : `${displayStatusText(project.selling_status)} · Availability last confirmed: not recorded — confirm with the builder`,
    waLink,
    whyLine: highlights[0] ?? incentives[0] ?? null,
  };
  // PR2: one field-status source — Truth Sheet and Findle Score read
  // the same sheet object, so the score cannot contradict the sheet.
  const truthSheet = buildTruthSheet(project);
  const flatFreshnessRows = freshnessRows.map((row) => ({
    field: row.field,
    value: row.value,
    sourceLabel: row.freshness.sourceLabel || '',
    dateLabel: row.freshness.dateLabel || '',
  }));

  // Visible Q&A (SEO round 2: no FAQPage schema).
  const projectQa = buildProjectQa({
    title: project.title, developer: project.developer, city: project.city,
    priceLabel: formatPrice(project.price_text), priceBasis: priceBasisLabelProp,
    depositFact, occupancyLine, bedsDisplay, sqftDisplay,
    homeTypes: normalized.homeTypes.state === 'known' ? normalized.homeTypes.value : null,
    statusText: displayStatusText(project.selling_status),
  });

  // Signup Phase 3 (3.1–3.3): first-screen buyer summary from DB facts
  // only. Unverified/conflicting price keeps its honest label; a price
  // that is not published reads "Price not released", never a guess.
  const buyerSummary = buildBuyerSummary({
    title: project.title,
    builder: project.developer || null,
    city: project.city || null,
    homeTypes: normalized.homeTypes.state === 'known' ? normalized.homeTypes.value : null,
    priceLabel:
      priceShown && formatPrice(project.price_text) !== 'Pricing TBA'
        ? formatPrice(project.price_text)
        : null,
    priceNote: [
      hstNote(project.price_text),
      priceBasisLabelProp ? `Price basis: ${priceBasisLabelProp}` : null,
      decisionProps.priceConfidence,
    ].filter(Boolean).join(' · '),
    deposit: depositFact,
    moveIn: occupancyLine,
    lastChecked: provenanceDate(project.updated_at || project.created_at) || null,
  });

  return (
    <>
      <script
        async
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        async
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      {/* QR assistant — renders only on a QR scan (?src=qr-sign / ?src=qr-brochure) */}
      <QrAssistantGate
          projectId={id}
          slug={slug}
          title={project.title}
          location={`${project.neighborhood ? `${project.neighborhood} · ` : ''}${project.city || 'Ontario'}`}
          statusText={displayStatusText(project.selling_status)}
          lastUpdated={provenanceDate(project.updated_at || project.created_at) || 'not recorded'}
          answers={qrTappableAnswers({
            title: project.title,
            city: project.city ?? null,
            neighborhood: project.neighborhood ?? null,
            developer: project.developer ?? null,
            priceText: project.price_text,
            priceBasis: project.price_basis ?? null,
            statusText: displayStatusText(project.selling_status),
            depositLines: deposits,
            highlights,
            lastUpdatedAt: project.updated_at || project.created_at || null,
            sheetDate: null,
          })}
          parkingFacts={{ title: project.title }}
          depositSearchHref={`/tools/deposit-search?city=${encodeURIComponent((project.city || 'Brampton').toLowerCase())}&project=${encodeURIComponent(id)}`}
      />

      <FuturisticProjectDetail
        topCards={<>
      {/* Guided-flow decision card — near the top, above the detail
          shell. SEO/JSON-LD/sources sections below are untouched. */}
      {!buyerSummary.hasMissing ? <DecisionCard {...decisionProps} /> : null}

      {/* Findle Special (Sam, Dec 18): current builder promotion for this
          project, countdown only on verified expiry, auto-hides when the
          promotion ends — the project page itself stays live. */}
      {(() => {
        const special = specialForProjectTitle(project.title);
        if (!special) return null;
        return (
          <div className="fs-banner" aria-label="Findle Special">
            <SpecialCard
              s={{
                ...special,
                href: `/projects/${slug}`,
                imageUrl: project.image_url || special.imageUrl,
                priceText: special.priceText || formatPrice(project.price_text),
                countdown: countdownLabel(special),
                ctaLabel: 'View project →',
              }}
            />
          </div>
        );
      })()}

      {/* One small book line near pricing/deposits (Sam, Dec 15). */}
      <p style={{ maxWidth: 1180, margin: '0 auto', padding: '10px 16px 0', color: '#40536B', fontSize: 14 }}>
        New to pre-construction?{' '}
        <a href="/book#chapter-4" style={{ color: '#0E7490', fontWeight: 600 }}>
          Read Chapter 4 — The Numbers Don&rsquo;t Negotiate — free
        </a>
      </p>

        </>}
        bottomCards={<>
      {/* Precon Truth Sheet (Phase 2) — deterministic, unknowns labelled;
          full sheet at /truth/[slug], 3-way compare at /decision. */}
      <div style={{ maxWidth: 1180, margin: '0 auto', padding: '0 16px' }}>
        <TruthSheetCard title={project.title} slug={slug} sheet={truthSheet} />
      </div>

      {/* Findle Score (preview) — deterministic documentation score
          from the same normalized record; hidden on sparse pages
          where it only duplicates the Truth Sheet (Phase 3, 3.2). */}
      {!buyerSummary.hasMissing ? (
      <FindleScoreCard
        title={project.title}
        result={findleScore(normalized, {
          priceConflict: Boolean(priceConflict || highlightBandConflict),
          documentsCount: documents.length,
          fieldStatus: fieldStatusFromTruth(truthSheet, {
            floorPlansVerified: verifiedUnits.length > 0,
            availabilityRecorded: Boolean(availabilityConfirmedLabel),
            locationConflict: Boolean(locationConflict),
            priceConflict: Boolean(priceConflict || highlightBandConflict),
          }),
        })}
      />

      ) : null}
        </>}
        buyerSummary={buyerSummary}
        id={id}
        slug={slug}
        title={project.title}
        city={project.city}
        neighborhood={project.neighborhood ?? null}
        developer={project.developer}
        developerPageRoute={developerPageRoute}
        homeTypesFact={
          normalized.homeTypes.state === 'known' ? normalized.homeTypes.value : null
        }
        storeysFact={
          normalized.storeys.state === 'known' ? normalized.storeys.value : null
        }
        locationConflict={Boolean(locationConflict)}
        priceLabel={formatPrice(project.price_text)}
        priceText={project.price_text}
        hstNote={hstNote(project.price_text)}
        priceBasisLabel={priceBasisLabelProp}
        postedDate={provenanceDate(project.created_at)}
        updatedDate={
          provenanceDate(project.updated_at) !== provenanceDate(project.created_at)
            ? provenanceDate(project.updated_at)
            : ''
        }
        sourceDateLabel={
          recordSource
            ? `${recordSource.sourceLabel} dated ${recordSource.dateLabel}`
            : null
        }
        bedsDisplay={bedsDisplay}
        sqftDisplay={sqftDisplay}
        statusText={displayStatusText(project.selling_status)}
        sellingStatus={project.selling_status}
        isSoldOut={isSoldOut}
        imageUrl={project.image_url || null}
        videoUrl={project.video_url || null}
        description={project.description ?? null}
        canonicalUrl={`https://www.findle.global/projects/${slug}`}
        shareText={projectShareText}
        waLink={waLink}
        nidhiWhatsappUrl={NIDHI_WHATSAPP_URL}
        detailPrice={detailPrice}
        priceBasisFinance={priceBasisFinance}
        occupancyLine={occupancyLine}
        depositFact={depositFact}
        hasDeposit={hasDeposit}
        depositLines={deposits}
        highlights={highlights}
        incentives={incentives}
        verifiedUnits={pdUnits}
        documents={documents}
        hasDocumentLinks={(project.document_links?.length ?? 0) > 0}
        answers={answers}
        answeredCount={answeredCount}
        samsRead={samsRead}
        freshnessRows={flatFreshnessRows.filter(
          (r) => !/^(Not published|Not recorded|Not yet verified|Not on file)/i.test(r.value),
        )}
        related={related}
        explore={{
          id: project.id,
          title: project.title,
          city: project.city,
          developer: project.developer,
          price_text: project.price_text,
          latitude: typeof project.latitude === 'number' ? project.latitude : null,
          longitude: typeof project.longitude === 'number' ? project.longitude : null,
          geo_status: project.geo_status ?? null,
        }}
        constructionUpdates={
          <ConstructionUpdates projectId={project.id} projectTitle={project.title} />
        }
        agentsOnProject={<AgentsOnProject slug={project.slug || slug} />}
      />

      {/* Phase 2 Bayut layer: verified state, monthly breakdown,
          similar homes, price-drop WhatsApp option, media badge. */}
      <section aria-label="Price, monthly and similar homes" style={{ maxWidth: 1180, margin: '0 auto', padding: '8px 16px 8px', color: '#0B1533', display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <VerifiedBadge verifiedDate={latestUnitVerifiedAt ? provenanceDate(latestUnitVerifiedAt) : null} />
          <MediaBadge videoUrl={project.video_url || null} />
          <span style={{ fontSize: 13, color: '#52657D' }}>{latestUnitVerifiedAt ? 'Verified unit document on file for this project.' : 'No verified price document on file — confirm price and availability with the builder through Sales.'}</span>
        </div>
        {detailPrice != null ? <MonthlyBreakdownPanel price={detailPrice} title={project.title} /> : null}
      </section>

      {/* SEO/AI Phase 2 §5.2/§5.3/§5.5: answer-first Q&A (visible text =
          FAQ schema above) + descriptive internal links. Futuristic White. */}
      {!buyerSummary.hasMissing ? (
      <section aria-label={`Questions buyers ask about ${project.title}`}
        style={{ maxWidth: 1180, margin: '0 auto', padding: '8px 16px 48px', color: '#0B1533' }}>
        <h2 style={{ fontSize: 28, letterSpacing: '-.02em' }}>Questions buyers ask about {project.title}</h2>
        {projectQa.map((f) => (
          <div key={f.q} style={{ borderTop: '1px solid #DCE8EE', padding: '14px 0' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>{f.q}</h3>
            <p style={{ margin: 0, color: '#40536B', lineHeight: 1.55 }}>{f.a}</p>
          </div>
        ))}
        <nav aria-label="More on Findle" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
          {project.city && <Link href={`/cities/${canonicalCitySlug(project.city)}`}>{project.city} pre-construction homes</Link>}
          {developerPageRoute && <Link href={developerPageRoute}>{project.developer} projects on Findle</Link>}
          <Link href="/tools/deposit-schedule">Deposit schedule builder</Link>
          <Link href="/hst-rebate-new-homes-ontario">Ontario HST rebate deadline check</Link>
          <Link href="/tools/pre-construction-comparison">Compare projects side by side</Link>
          <Link href="/low-deposit-pre-construction-ontario">Lowest-deposit pre-construction homes in Ontario</Link>
        </nav>
        <p style={{ color: '#63758D', marginTop: 16 }}>{COMPLIANCE_LINE}</p>
        {/* SEO round 4 Phase 6: builder link program — collapsed
            "For builders" badge snippet (normal follow link). */}
        <details style={{ marginTop: 24, border: '1px solid #DCE8EE', borderRadius: 12, padding: '12px 16px' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>For builders</summary>
          <p style={{ color: '#40536B', lineHeight: 1.55 }}>
            Building {project.title}? Add the “View on Findle” badge to your project
            page — copy this snippet. <Link href="/builders/featured">How the builder badge works</Link>
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={badgeUrl(slug)} alt={`View ${project.title} on Findle`} width={220} height={48} loading="lazy" />
          <textarea readOnly rows={3} value={badgeSnippet(slug, project.title)}
            aria-label={`Badge HTML snippet for ${project.title}`}
            style={{ display: 'block', width: '100%', marginTop: 10, fontFamily: 'monospace', fontSize: 12, padding: 10, borderRadius: 8, border: '1px solid #DCE8EE' }} />
        </details>
      </section>
      ) : null}
    </>
  );
}
