// app/developers/[builder]/page.tsx — programmatic builder profile
// (Principal SEO Batch 2, Dec 21, 2026). A builder without a curated
// static profile earns this page with >=1 project on Findle
// (lib/builder-pages.ts; >=3 gate removed Dec 21, 2026, index
// everything); joint-venture credits and unknown slugs 404. Copy
// states only
// what the live rows show: project count, cities, published prices
// where released. No founding dates, ratings or history are invented.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import Footer from '../../components/Footer';
import BuilderProfileSeo from '../../components/BuilderProfileSeo';
import { supabase } from '../../../lib/supabase';
import { groupBuilders, type BuilderGroup } from '../../../lib/builder-pages';
import { formatPrice } from '../../../lib/format';
import { projectUrl } from '../../../lib/project-url';

export const revalidate = 3600;

interface Row {
  id: string;
  slug: string | null;
  title: string;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  beds_text: string | null;
  selling_status: string | null;
  image_url: string | null;
}

const fetchGroup = cache(async (slug: string): Promise<BuilderGroup<Row> | null> => {
  const rows: Row[] = [];
  for (let from = 0; from < 3000; from += 1000) {
    const { data, error } = await supabase
      .from('c21_portal_listings')
      .select('id,slug,title,city,developer,price_text,beds_text,selling_status,image_url')
      .range(from, from + 999);
    if (error || !data?.length) break;
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  return groupBuilders(rows).find((g) => g.slug === slug) ?? null;
});

export async function generateMetadata(props: {
  params: Promise<{ builder: string }>;
}): Promise<Metadata> {
  const { builder } = await props.params;
  const group = await fetchGroup(builder);
  if (!group) {
    return { title: 'Builder not found | Findle', robots: { index: false, follow: true } };
  }
  const cities = [...new Set(group.rows.map((r) => r.city).filter(Boolean))];
  const title = `${group.name} | Pre-Construction Homes & Communities | Findle`;
  const description =
    `${group.rows.length} ${group.name} pre-construction projects on Findle` +
    (cities.length ? ` in ${cities.slice(0, 4).join(', ')}` : '') +
    ', with published prices where released. Confirm with the builder.';
  const url = `https://www.findle.global/developers/${group.slug}`;
  return {
    title,
    description: description.slice(0, 155),
    alternates: { canonical: url },
    openGraph: { title, description: description.slice(0, 155), url, type: 'website' },
  };
}

export default async function BuilderPage(props: {
  params: Promise<{ builder: string }>;
}) {
  const { builder } = await props.params;
  const group = await fetchGroup(builder);
  if (!group) notFound();
  const cities = [...new Set(group.rows.map((r) => r.city).filter((c): c is string => Boolean(c)))];
  const projects = group.rows.map((r) => ({ ...r, id: `c21-${r.id}` }));
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] antialiased relative overflow-x-hidden font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 relative z-10">
        <p className="text-sm text-[#D9D9D9] mb-4">
          <Link href="/" className="underline underline-offset-2">Findle</Link>
          {' / '}
          <Link href="/developers" className="underline underline-offset-2">Builders and developers</Link>
          {' / '}{group.name}
        </p>
        <section className="mb-10 overflow-hidden rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-5 sm:p-7 lg:p-8">
          <h1 className="text-3xl font-black uppercase tracking-[-0.05em] sm:text-4xl">{group.name}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-[#D9D9D9]">
            {group.rows.length} {group.name} pre-construction projects are listed on Findle
            {cities.length ? ` across ${cities.join(', ')}` : ''}. Published starting prices are
            shown where the builder has released them; where pricing is not published, Findle
            says so instead of estimating. Prices and incentives subject to change. Confirm
            with the builder.
          </p>
        </section>
        <section aria-label={`${group.name} projects`}>
          <h2 className="text-xl font-black uppercase tracking-tight mb-4">
            {group.name} projects on Findle ({group.rows.length})
          </h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <li key={p.id} className="overflow-hidden rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-5">
                <h3 className="text-base font-bold">
                  <Link href={projectUrl({ slug: p.slug, id: p.id })}>{p.title}</Link>
                </h3>
                <p className="mt-2 text-sm text-[#D9D9D9]">
                  {[p.city, p.beds_text].filter(Boolean).join(' · ') || 'Details on the project page'}
                </p>
                <p className="mt-1 text-sm text-[#D9D9D9]">
                  Published starting price: {formatPrice(p.price_text)}
                </p>
                <Link
                  href={projectUrl({ slug: p.slug, id: p.id })}
                  className="mt-3 inline-block text-sm font-semibold underline decoration-[#42E5F7] decoration-2 underline-offset-2"
                >
                  View project →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <BuilderProfileSeo name={group.name} slug={group.slug} projects={projects} cities={cities} />
      <Footer />
    </main>
  );
}
