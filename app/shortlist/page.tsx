// /shortlist — guided-flow results (preview slice).
// Private, personalised results: noindex, never in the sitemap.
// Server-fetches the public catalogue (same LIST_SELECT as /directory),
// ranks with lib/guided-flow — confirmed and possible are separated and
// a stated city/budget/type/timeline is never silently relaxed.

import type { Metadata } from 'next';
import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import { supabase } from '../../lib/supabase';
import { formatBeds, formatPrice, formatSqft } from '../../lib/format';
import { parseDepositLines } from '../../lib/deposits';
import { findOccupancyLines } from '../../lib/help-me-choose';
import { placeholderImageUrl } from '../../lib/placeholder';
import { projectUrl } from '../../lib/project-url';
import { displayStatusText } from '../../lib/status';
import { extractRecordSourceDate } from '../../lib/normalized-project';
import { parseOccupancyWindow } from '../../lib/project-matching';
import {
  guidedCompleteness,
  guidedPreferenceChips,
  guidedIntakeUrl,
  guidedShortlistUrl,
  hasGuidedCriteria,
  parseGuidedIntent,
  rankGuidedRows,
  type GuidedIntent,
  type GuidedRanked,
  type GuidedRow,
} from '../../lib/guided-flow';
import FuturisticHeader from '../components/FuturisticHeader';
import FuturisticFooter from '../components/FuturisticFooter';
import ShortlistClient, { type ShortlistCard } from './ShortlistClient';
import '../futuristic-home/futuristic-home.css';
import '../components/guided-flow.css';

export const metadata: Metadata = {
  title: 'Your shortlist | Findle',
  description: 'Your personal Findle shortlist, ranked from published project data.',
  robots: { index: false, follow: false },
};

const LIST_SELECT =
  'id, slug, title, price_text, price_basis, beds_text, sqft_text, image_url, city, developer, selling_status, created_at, deposit_list, highlights, incentives_list, latitude, longitude, geo_status';

type RawRow = {
  id: string;
  slug: string | null;
  title: string | null;
  price_text: string | null;
  price_basis: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  image_url: string | null;
  city: string | null;
  developer: string | null;
  selling_status: string | null;
  created_at: string | null;
  deposit_list: string[] | null;
  highlights: string[] | null;
  incentives_list: string[] | null;
  latitude: number | null;
  longitude: number | null;
  geo_status: string | null;
};

type Row = GuidedRow & { raw: RawRow };

function basisLabel(raw: string | null): string | null {
  const v = (raw || '').toLowerCase();
  if (v === 'net' || v === 'net_of_rebate') return 'Net of HST rebate';
  if (v === 'inclusive' || v === 'hst_included') return 'HST included';
  if (v === 'exclusive' || v === 'hst_extra') return 'Plus HST';
  return null;
}

function depositLabel(raw: RawRow): string | null {
  const plans = parseDepositLines(raw.deposit_list ?? []).plans.filter(
    (p) => p.kind !== 'supplement',
  );
  const plan = plans[0];
  if (!plan) return null;
  const parts: string[] = [];
  const first = plan.instalments?.[0];
  if (first) {
    parts.push(
      `First $${first.amount.toLocaleString('en-CA')} (${first.when.toLowerCase()})`,
    );
  }
  if (plan.totalText) parts.push(`Total ${plan.totalText}`);
  else if (plan.total !== null) {
    parts.push(`Total $${plan.total.toLocaleString('en-CA')}`);
  }
  if (!parts.length && plan.summary) parts.push(plan.summary);
  if (!parts.length) return null;
  const label = plan.label ? `${plan.label}: ` : '';
  const more = plans.length > 1 ? ` · ${plans.length} plans published` : '';
  return `${label}${parts.join(' · ')}${more}`;
}

function toRow(raw: RawRow): Row {
  const occupancyLines = findOccupancyLines(
    raw.highlights ?? [],
    raw.incentives_list ?? [],
  );
  const depositPlans = parseDepositLines(raw.deposit_list ?? []).plans.filter(
    (p) => p.kind !== 'supplement',
  );
  const depositPublished = depositPlans.length > 0;
  const depositTotals = depositPlans
    .map((p) => p.total)
    .filter((t): t is number => t !== null);
  const source = extractRecordSourceDate([
    ...(raw.deposit_list ?? []),
    ...(raw.highlights ?? []),
    ...(raw.incentives_list ?? []),
  ]);
  const verifiedAt = source ? new Date(source.dateLabel).toISOString() : null;
  return {
    raw,
    id: raw.id,
    slug: raw.slug,
    title: raw.title,
    city: raw.city,
    developer: raw.developer,
    price_text: raw.price_text,
    beds_text: raw.beds_text,
    sqft_text: raw.sqft_text,
    selling_status: raw.selling_status,
    price_basis: raw.price_basis,
    highlights: raw.highlights,
    occupancyLines,
    depositPublished,
    depositTotal: depositTotals.length ? Math.min(...depositTotals) : null,
    verifiedAt: verifiedAt && !Number.isNaN(Date.parse(verifiedAt)) ? verifiedAt : null,
    image_url: raw.image_url,
  };
}

function toCard(ranked: GuidedRanked<Row>, intent: GuidedIntent): ShortlistCard {
  const raw = ranked.row.raw;
  const title = (raw.title || '').trim() || 'Untitled project';
  const cityLabel = (raw.city || '').trim() || 'Ontario';
  const hasCriteria = hasGuidedCriteria(intent);
  const reasons = ranked.reasons.length
    ? ranked.reasons
    : [
        `Published data on file: ${
          guidedCompleteness(ranked.row).published.join(', ') || 'limited'
        }.`,
      ];
  const askParams = new URLSearchParams({ project: title, city: cityLabel });
  if (raw.slug) askParams.set('slug', raw.slug);
  return {
    id: raw.id,
    slug: raw.slug,
    title,
    cityLabel,
    builderLabel: (raw.developer || '').trim() || null,
    statusLabel: displayStatusText(raw.selling_status),
    imageUrl: (raw.image_url || '').trim() || placeholderImageUrl(raw.selling_status),
    projectHref: projectUrl({ slug: raw.slug, id: raw.id }),
    priceLabel: formatPrice(raw.price_text),
    priceBasisLabel: basisLabel(raw.price_basis),
    bedsLabel: formatBeds(raw.beds_text),
    sqftLabel: formatSqft(raw.sqft_text),
    depositLabel: depositLabel(raw),
    occupancyLabel: ranked.row.occupancyLines?.[0] ?? null,
    verdict: ranked.verdict === 'excluded' ? 'alternative' : ranked.verdict,
    group: ranked.group,
    badgeLabel:
      ranked.verdict === 'possible'
        ? 'Possible match'
        : ranked.verdict === 'excluded'
          ? 'Alternative'
          : ranked.group === 'confirmed-unit'
            ? 'Confirmed unit match'
            : hasCriteria
              ? 'Matching project'
              : 'Best documented',
    detailLabel: ranked.detailLabel,
    reasons,
    unknowns: ranked.unknowns,
    misses: ranked.misses,
    startingPrice: ranked.startingPrice,
    depositTotal: ranked.row.depositTotal ?? null,
    occupancyKey: (() => {
      const win = parseOccupancyWindow(ranked.row.occupancyLines);
      return win ? win.earliest.year * 100 + win.earliest.month : null;
    })(),
    verifiedAt: ranked.row.verifiedAt ?? null,
    askHref: `/talk-to-sam?${askParams.toString()}`,
  };
}

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function ShortlistPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const intent = parseGuidedIntent(sp);

  // Anonymous public catalogue, cached 5 minutes like /directory.
  // A fetch failure renders an honest unavailable state — never a
  // fabricated list.
  const fetchCatalogue = unstable_cache(
    async () => {
      const res = await supabase
        .from('c21_portal_listings')
        .select(LIST_SELECT)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (res.error) throw res.error;
      return (res.data || []) as RawRow[];
    },
    ['guided-shortlist-catalogue-v1'],
    { revalidate: 300, tags: ['directory-catalogue'] },
  );

  let rows: Row[] = [];
  let loadFailed = false;
  try {
    rows = (await fetchCatalogue()).map(toRow);
  } catch {
    loadFailed = true;
  }

  const { confirmed, possible, alternatives } = loadFailed
    ? { confirmed: [], possible: [], alternatives: [] }
    : rankGuidedRows(rows, intent);

  // Top 3 render first in the client; "View all" expands. Pass up to
  // 60 cards so the page stays light, and say so when truncated.
  const CAP = 60;
  const confirmedShown = confirmed.slice(0, CAP);
  const possibleShown = possible.slice(0, Math.max(0, CAP - confirmedShown.length));
  // Alternatives only when nothing matched — never mixed into matches.
  const alternativesShown =
    confirmed.length === 0 && possible.length === 0 ? alternatives.slice(0, 8) : [];
  const shownCount =
    confirmedShown.length + possibleShown.length + alternativesShown.length;
  const totalMatches = confirmed.length + possible.length;

  const removable = guidedPreferenceChips(intent);

  return (
    <div className="fw-home">
      <FuturisticHeader />
      <main className="gf-shortlist">
        <div className="gf-shortlist-wrap">
          <ol className="gf-progress" aria-label="How it works">
            {['Shortlist', 'Compare', 'Numbers', 'Next step'].map((s, i) => (
              <li key={s} aria-current={i === 0 ? 'step' : undefined}>
                <span className="gf-progress-num" aria-hidden="true">
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
          <h1>Your shortlist</h1>
          <p className="gf-section-note">
            {loadFailed
              ? 'Project data could not be loaded just now, so no shortlist was built — nothing here is guessed.'
              : hasGuidedCriteria(intent)
                ? confirmed.length===0 && possible.length>0 ? `${possible.length} options to explore. Model price needs confirmation.` : `${confirmed.length} matching and ${possible.length} possible. Your answers were not widened.`
                : `No answers yet, so these are the best-documented projects from ${rows.length} published projects checked. Add what you know and the list gets personal.`}
          </p>

          <div className="gf-intent-row" aria-label="Your answers">
            {!intent.city ? (
              <span className="gf-intent-chip">Anywhere in Ontario</span>
            ) : null}
            {removable.map((r) => (
              <Link
                key={r.key}
                className="gf-intent-chip"
                href={guidedShortlistUrl(r.without)}
                aria-label={`Remove ${r.label} from your answers`}
                title={`Remove ${r.label}`}
              >
                {r.label} ×
              </Link>
            ))}
            <Link className="gf-intent-chip gf-edit" href={guidedIntakeUrl(intent)}>
              Edit answers
            </Link>
          </div>

          {loadFailed ? (
            <div className="gf-empty">
              <p>Please try again in a moment, or browse the full directory.</p>
              <p>
                <Link href="/directory">Browse all projects →</Link>
              </p>
            </div>
          ) : shownCount === 0 ? (
            <div className="gf-empty">
              <p>
                <b>No project fits those answers from published data.</b> Findle
                did not quietly widen your city, budget, type or timeline.
              </p>
              <p>
                Try removing one answer above, or ask FindleGPT — new launches
                are added as builders publish them.
              </p>
              <p>
                <Link href={guidedIntakeUrl(intent)}>Change my answers</Link>
                {' · '}
                <Link href="/ask">Ask FindleGPT</Link>
                {' · '}
                <Link href="/directory">Browse all projects</Link>
              </p>
            </div>
          ) : (
            <>
              <ShortlistClient
                intent={intent}
                hasCriteria={hasGuidedCriteria(intent)}
                confirmed={confirmedShown.map((r) => toCard(r, intent))}
                possible={possibleShown.map((r) => toCard(r, intent))}
                alternatives={alternativesShown.map((r) => toCard(r, intent))}
              />
              <p className="gf-section-note" style={{ marginTop: 24 }}>
                {totalMatches > shownCount
                  ? `Showing the first ${shownCount} of ${totalMatches} matches. `
                  : ''}
                Prices, deposits and occupancy
                are as published by builders and can change — confirm the
                exact model, price basis and dates before you decide.{' '}
                <Link href="/directory">Browse every project →</Link>
              </p>
            </>
          )}
        </div>
      </main>
      <FuturisticFooter />
    </div>
  );
}
