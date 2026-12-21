// app/components/BuilderProfileSeo.tsx — Organization + ItemList +
// BreadcrumbList JSON-LD and city-hub links for builder profiles
// (Principal SEO Batch 2, Dec 21, 2026). Callers pass the EXACT
// project list their page renders visibly, so the ItemList never
// claims a project the visitor cannot see. The Organization node is
// the builder named in the page H1; no founding date, rating, review
// or address is asserted here.
import Link from 'next/link';
import { canonicalCitySlug } from '../../lib/city-slugs';
import { projectUrl } from '../../lib/project-url';
import {
  breadcrumbNode,
  graph,
  itemListNode,
  jsonLdScript,
  SITE_URL,
} from '../../lib/seo-schema';

export interface BuilderSeoProject {
  id: string;
  slug?: string | null;
  title: string;
  city?: string | null;
}

export default function BuilderProfileSeo(input: {
  name: string;
  slug: string;
  projects: BuilderSeoProject[];
  cities: string[];
}) {
  const path = `/developers/${input.slug}`;
  const jsonLd = graph(
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}${path}#builder`,
      name: input.name,
      url: `${SITE_URL}${path}`,
    },
    itemListNode(
      `${input.name} pre-construction projects on Findle`,
      input.projects.map((p) => ({
        name: p.title,
        path: projectUrl({ slug: p.slug, id: p.id }),
      })),
    ),
    breadcrumbNode([
      { name: 'Findle', path: '/' },
      { name: 'Builders and developers', path: '/developers' },
      { name: input.name, path },
    ]),
  );
  const cityLinks = [...new Set(input.cities.filter(Boolean))].slice(0, 12);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      {cityLinks.length > 0 ? (
        <nav
          aria-label={`${input.name} cities on Findle`}
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-10 text-sm text-[#D9D9D9]"
        >
          <span className="font-semibold text-[#FFFFFF]">{input.name} on Findle by city: </span>
          {cityLinks.map((city, i) => (
            <span key={city}>
              {i > 0 ? ' · ' : ''}
              <Link
                href={`/cities/${canonicalCitySlug(city)}`}
                className="underline decoration-[#42E5F7] decoration-2 underline-offset-2"
              >
                {city} pre-construction homes
              </Link>
            </span>
          ))}
          {' · '}
          <Link href="/developers" className="underline decoration-[#42E5F7] decoration-2 underline-offset-2">
            All builders on Findle
          </Link>
        </nav>
      ) : null}
    </>
  );
}
