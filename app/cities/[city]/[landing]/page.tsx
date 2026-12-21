// Ontario local-SEO landing pages — /cities/[city]/[landing]
// (Dec 3, 2026). Inventory-driven: lib/local-seo.ts decides which
// city x type / budget / type+budget / plan-verified combos are
// eligible (>= 6 active-selling projects; plan pages >= 3 verified
// units across >= 2 projects). Eligible pages are indexable with a
// self-canonical; known combos below threshold render noindex,follow
// with the real count + widened alternatives; unknown combos and
// unknown/Alberta cities 404. Cards are server-rendered in the
// initial HTML. No JSON-LD is added here (standing boundary).

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  LOCAL_SEO_MIN_PROJECTS,
  LOCAL_SEO_PLAN_MIN_PROJECTS,
  LOCAL_SEO_PLAN_MIN_UNITS,
  LOCAL_SEO_TYPES,
  eligibleForCity,
  fetchLocalSeoIndex,
  landingAlternatives,
  parseLandingSlug,
  type LocalSeoCard,
  type LocalSeoLanding,
} from '../../../../lib/local-seo';
import { canonicalCitySlug } from '../../../../lib/city-slugs';
import { vipTalkUrl } from '../../../../lib/enquiry-intent';
import { projectUrl } from '../../../../lib/project-url';
import { LocalSeoLandingView, TrackedLink } from './LocalSeoClient';
import './local-seo.css';

export const revalidate = 3600;

interface PageProps {
  params: Promise<{ city: string; landing: string }>;
}

function snapshotDate(): string {
  return new Date().toLocaleDateString('en-CA', {
    timeZone: 'America/Toronto',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function money(n: number): string {
  return `$${n.toLocaleString('en-CA')}`;
}

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

async function resolve(params: PageProps['params']) {
  const { city, landing } = await params;
  const combo = parseLandingSlug(landing);
  if (!combo) return null;
  const citySlug = canonicalCitySlug(safeDecode(city).trim().toLowerCase());
  let index;
  try {
    index = await fetchLocalSeoIndex();
  } catch {
    return null;
  }
  const cityInfo = index.cities.get(citySlug);
  if (!cityInfo) return null;
  const data = index.landings.get(`${citySlug}/${combo.slug}`);
  if (!data) return null;
  return { cityParam: city, citySlug, combo, index, cityInfo, data };
}

function criteriaText(data: LocalSeoLanding): string {
  const { combo } = data;
  const typePlural = combo.type
    ? LOCAL_SEO_TYPES.find((t) => t.type === combo.type)!.plural.toLowerCase()
    : null;
  if (combo.kind === 'plan') {
    return `plan-verified ${combo.beds}-bedroom ${typePlural} where the same unit record carries the bedroom count, the home type named in its own label or its project's listing, and a price under ${money(combo.band as number)}`;
  }
  const parts: string[] = [];
  if (typePlural) parts.push(`projects whose own listing names the home type as ${typePlural}`);
  if (combo.band !== null) parts.push(`a published starting price under ${money(combo.band)}`);
  return parts.join(' with ');
}

function leadText(data: LocalSeoLanding): string {
  const { combo, cityName } = data;
  if (!data.eligible) {
    if (data.activeCount === 0 && data.unitCount === 0) {
      return `No current matches in ${cityName} for ${criteriaText(data)} among active-selling projects on Findle.`;
    }
    if (combo.kind === 'plan') {
      return `Only ${data.unitCount} plan-verified unit${data.unitCount === 1 ? '' : 's'} across ${data.activeCount} project${data.activeCount === 1 ? '' : 's'} in ${cityName} match ${criteriaText(data)} — below Findle's threshold of ${LOCAL_SEO_PLAN_MIN_UNITS} units across ${LOCAL_SEO_PLAN_MIN_PROJECTS} projects for a dedicated page.`;
    }
    return `Only ${data.activeCount} active-selling project${data.activeCount === 1 ? '' : 's'} in ${cityName} match ${criteriaText(data)} — below Findle's ${LOCAL_SEO_MIN_PROJECTS}-project threshold for a dedicated page.`;
  }
  if (combo.kind === 'plan') {
    return `${data.unitCount} plan-verified ${combo.beds}-bedroom units across ${data.activeCount} active-selling projects in ${cityName} match ${criteriaText(data)}. Each card names the exact plan and its verified price.`;
  }
  return `${data.activeCount} active-selling projects in ${cityName} match ${criteriaText(data)}.`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const resolved = await resolve(params);
  if (!resolved) {
    return { title: 'Page not found | Findle', robots: { index: false, follow: true } };
  }
  const { data } = resolved;
  const title = `${data.heading} | Findle`;
  const description = `${leadText(data)} Inventory snapshot ${snapshotDate()}. A published price is not confirmed availability.`.slice(0, 155);
  const url = `https://www.findle.global${data.href}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: data.eligible ? undefined : { index: false, follow: true },
    openGraph: { title, description, url, type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

function Card({ card }: { card: LocalSeoCard }) {
  const projectHref = projectUrl({ slug: card.slug, id: `c21-${card.id}` });
  const checkHref = vipTalkUrl({
    projectTitle: card.title,
    projectSlug: card.slug,
    city: card.cityName,
    model: card.plan?.planLabel,
  });
  const cashHref = `/tools/pre-construction-cash-needed?project=${card.id}`;
  const plan = card.plan;
  return (
    <article className="ls-card">
      {card.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img decoding="async" src={card.imageUrl} alt={card.title} loading="lazy" />
      ) : null}
      <div className="ls-card-body">
        <h3>
          <TrackedLink href={projectHref} event="project_open" city={card.citySlug} project={card.slug || card.id}>
            {card.title}
          </TrackedLink>
        </h3>
        <p className="ls-builder">
          {card.builder} · {card.cityName} · {card.status}
        </p>
        {plan ? (
          <div className="ls-plan">
            <strong>Plan-verified:</strong> {plan.planLabel} — {plan.beds} bed
            {plan.baths !== null ? `, ${plan.baths} bath` : ''}
            {plan.sqftMin !== null
              ? `, ${plan.sqftMin.toLocaleString('en-CA')}${plan.sqftMax !== null && plan.sqftMax !== plan.sqftMin ? `–${plan.sqftMax.toLocaleString('en-CA')}` : ''} sq. ft.`
              : ''}
            {' · '}
            {money(Math.round(plan.priceCents / 100))} ({plan.basisLabel})
            {plan.lastVerifiedAt
              ? ` · Last verified ${new Date(plan.lastVerifiedAt).toLocaleDateString('en-CA', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })}`
              : ''}
            {plan.source ? ` · Source: ${plan.source}` : ''}
          </div>
        ) : null}
        <dl className="ls-facts">
          <div>
            <dt>{plan ? 'Plan price' : 'Published starting price'}</dt>
            <dd>{plan ? money(Math.round(plan.priceCents / 100)) : card.priceText}</dd>
          </div>
          <div>
            <dt>Price basis</dt>
            <dd>{plan ? plan.basisLabel : card.priceBasisLabel}</dd>
          </div>
          <div>
            <dt>Bedrooms</dt>
            <dd>{plan ? `${plan.beds} bedroom` : card.bedsText}</dd>
          </div>
          <div>
            <dt>Deposit</dt>
            <dd>{card.depositSummary}</dd>
          </div>
          <div>
            <dt>Occupancy</dt>
            <dd>{card.occupancy}</dd>
          </div>
          <div>
            <dt>Source date</dt>
            <dd>
              {plan?.lastVerifiedAt
                ? new Date(plan.lastVerifiedAt).toLocaleDateString('en-CA', {
                    timeZone: 'UTC',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : card.sourceDateLabel}
            </dd>
          </div>
        </dl>
        <div className="ls-ctas">
          <TrackedLink
            href={checkHref}
            event="check_availability_click"
            city={card.citySlug}
            project={card.slug || card.id}
            className="ls-btn ls-btn-primary"
          >
            Check availability
          </TrackedLink>
          <TrackedLink
            href={cashHref}
            event="estimate_cash_click"
            city={card.citySlug}
            project={card.slug || card.id}
            className="ls-btn ls-btn-ghost"
          >
            Estimate cash needed
          </TrackedLink>
        </div>
      </div>
    </article>
  );
}

export default async function LocalSeoLandingPage({ params }: PageProps) {
  const resolved = await resolve(params);
  if (!resolved) notFound();
  const { cityParam, citySlug, combo, index, data } = resolved;
  // One canonical URL per landing: merged/alias city spellings
  // (/cities/etobicoke/..., /cities/st-catharines/...) redirect to the
  // canonical city slug instead of duplicating the page.
  if (safeDecode(cityParam).trim().toLowerCase() !== citySlug) {
    permanentRedirect(data.href);
  }
  const snapshot = snapshotDate();
  const alternatives = data.eligible ? [] : landingAlternatives(index, data);
  const related = eligibleForCity(index, citySlug)
    .filter((l) => l.href !== data.href)
    .slice(0, 12);

  return (
    <div className="fw-local-seo">
      <LocalSeoLandingView city={citySlug} combo={combo.slug} />
      <main className="ls-wrap">
        <nav className="ls-crumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true"> / </span>
          <Link href={`/cities/${citySlug}`}>{data.cityName}</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{data.heading}</span>
        </nav>
        <div className="ls-kicker">Ontario pre-construction · {data.cityName}</div>
        <h1>{data.heading}</h1>
        <p className="ls-lede">
          {leadText(data)} Inventory snapshot: {snapshot}.
          {data.pipelineCount > 0
            ? ` ${data.pipelineCount} pipeline project${data.pipelineCount === 1 ? '' : 's'} (coming soon / registration) also match and ${data.pipelineCount === 1 ? 'is' : 'are'} listed separately below — not counted above.`
            : ''}
        </p>
        <p className="ls-caveat">
          A published price is not confirmed availability — confirm current pricing and
          availability with the builder before deciding.
          {combo.kind === 'plan'
            ? ' Plan prices here come from verified unit records; the project starting price can differ.'
            : ' Budget pages use each project\u2019s published starting price, which does not confirm the price of a specific layout. Home type comes from each listing\u2019s own text; projects that name no type are excluded, so counts can understate the full market.'}{' '}
          The inventory snapshot date is when this page was rendered from Findle&apos;s listings,
          not a builder last-checked date.
        </p>

        {data.cards.length > 0 ? (
          <section className="ls-section" aria-label={`${data.heading} — active-selling projects`}>
            <h2>{combo.kind === 'plan' ? 'Plan-verified units' : 'Active-selling projects'}</h2>
            {combo.kind !== 'plan' && data.cards.length > 24 ? (
              <p className="ls-note" style={{ marginTop: 0, marginBottom: 16 }}>
                Showing the 24 lowest published starting prices of {data.activeCount} matching
                projects. See every {data.cityName} project on the{' '}
                <Link href={`/cities/${citySlug}?show=all`}>{data.cityName} city page</Link>.
              </p>
            ) : null}
            <div className="ls-grid">
              {(combo.kind === 'plan' ? data.cards : data.cards.slice(0, 24)).map((card, i) => (
                <Card key={`${card.id}-${card.plan?.unitId || i}`} card={card} />
              ))}
            </div>
          </section>
        ) : null}

        {data.pipelineCards.length > 0 ? (
          <section className="ls-section" aria-label={`${data.heading} — pipeline projects`}>
            <h2>Pipeline — coming soon / registration</h2>
            <p className="ls-note" style={{ marginTop: 0, marginBottom: 16 }}>
              These projects match the same criteria but are not active-selling yet, so they are
              not included in the count above.
            </p>
            <div className="ls-grid">
              {data.pipelineCards.slice(0, 12).map((card) => (
                <Card key={card.id} card={card} />
              ))}
            </div>
          </section>
        ) : null}

        {!data.eligible ? (
          <section className="ls-section" aria-label="Alternatives">
            <h2>Closest alternatives</h2>
            <p className="ls-note" style={{ marginTop: 0, marginBottom: 16 }}>
              Each option below changes the criteria — the change is named in the link.
            </p>
            <ul className="ls-links">
              {alternatives.map((alt) => (
                <li key={alt.href}>
                  <Link href={alt.href}>{alt.label}</Link>
                </li>
              ))}
            </ul>
          </section>
        ) : related.length > 0 ? (
          <section className="ls-section" aria-label={`More ${data.cityName} searches`}>
            <h2>More {data.cityName} searches</h2>
            <ul className="ls-links">
              {related.map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>
                    {l.anchor} (
                    {l.combo.kind === 'plan'
                      ? `${l.unitCount} plan-verified units across ${l.activeCount} projects`
                      : `${l.activeCount} active-selling projects`}
                    )
                  </Link>
                </li>
              ))}
              <li>
                <Link href={`/cities/${citySlug}`}>
                  {data.cityName} pre-construction homes — all projects in {data.cityName}
                </Link>
              </li>
            </ul>
          </section>
        ) : null}

        <footer className="ls-footer">
          <p>
            All details — pricing, availability, floor plans, incentives — are builder-published
            and subject to change without notice. E.&amp;O.E. Century 21 Property Zone Realty Inc.,
            Brokerage.
          </p>
        </footer>
      </main>
    </div>
  );
}
