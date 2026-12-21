import Link from 'next/link';
import Footer from '../components/Footer';
import type { Metadata } from 'next';
import { supabase } from '../../lib/supabase';
import { groupBuilders } from '../../lib/builder-pages';

// Developer index (2026-12-03; Batch 2 Dec 21): lists the 22 curated developer profile
// pages that exist as app/developers/<slug>/ directories. Names match
// each profile page's H1 verbatim. Styling mirrors a profile page
// (same classes; the segment layout's .fw-public layer renders them
// Futuristic White). Static list — add an entry here (and in
// app/sitemap.ts pageRoutes) when a new profile directory is created.

const DEVELOPERS: { slug: string; name: string }[] = [
  { slug: 'arista-homes', name: 'Arista Homes' },
  { slug: 'bosseini-living', name: 'Bosseini Living' },
  { slug: 'branthaven', name: 'Branthaven' },
  { slug: 'cachet-homes', name: 'Cachet Homes' },
  { slug: 'caivan-communities', name: 'Caivan Homes' },
  { slug: 'castleridge-homes', name: 'Castleridge Homes' },
  { slug: 'countrywide-homes', name: 'CountryWide Homes' },
  { slug: 'empire-communities', name: 'Empire Homes' },
  { slug: 'fernbrook-homes', name: 'Fernbook Homes' },
  { slug: 'fusion-homes', name: 'Fusion Homes' },
  { slug: 'great-gulf', name: 'Great Gulf' },
  { slug: 'hallett-homes', name: 'Hallett Homes' },
  { slug: 'losani-homes', name: 'Losani Homes' },
  { slug: 'mattamy-homes', name: 'Mattamy Homes' },
  { slug: 'minto-homes', name: 'Minto Homes' },
  { slug: 'primont-homes', name: 'Primont Homes' },
  { slug: 'reids-heritage', name: 'Reid’s Heritage Homes' },
  { slug: 'remington-homes', name: 'Remington Homes' },
  { slug: 'solmar-development', name: 'Solmar Development Corp' },
  { slug: 'tridel', name: 'Tridel' },
  { slug: 'trinity-point', name: 'Trinity Point Developments' },
  { slug: 'yorkwood-homes', name: 'Yorkwood Homes' },
];

export const metadata: Metadata = {
  title: 'Ontario Home Builders & Developers | Developer Profiles | Findle',
  description:
    'Browse Findle’s curated Ontario developer profiles — Arista Homes, Mattamy Homes, Tridel, Great Gulf and more — with each builder’s pre-construction communities.',
  alternates: {
    canonical: 'https://www.findle.global/developers',
  },
};

export const revalidate = 3600;

export default async function DevelopersIndexPage() {
  // Batch 2: builders without a curated profile join this index only
  // when they clear the >=3-project gate (lib/builder-pages.ts) — the
  // same gate their /developers/[builder] page and sitemap entry use.
  let dynamicBuilders: { slug: string; name: string; count: number }[] = [];
  try {
    const rows: { developer: string | null }[] = [];
    for (let from = 0; from < 3000; from += 1000) {
      const { data, error } = await supabase
        .from('c21_portal_listings')
        .select('developer')
        .range(from, from + 999);
      if (error || !data?.length) break;
      rows.push(...(data as { developer: string | null }[]));
      if (data.length < 1000) break;
    }
    dynamicBuilders = groupBuilders(rows).map((g) => ({
      slug: g.slug, name: g.name, count: g.rows.length,
    }));
  } catch { dynamicBuilders = []; }
  const allBuilders = [
    ...DEVELOPERS,
    ...dynamicBuilders.map((d) => ({ slug: d.slug, name: d.name })),
  ];
  const itemListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Ontario home builders and developers on Findle',
    numberOfItems: allBuilders.length,
    itemListElement: allBuilders.map((d, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: d.name,
      url: `https://www.findle.global/developers/${d.slug}`,
    })),
  };

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] selection:bg-[#151C67] selection:text-[#FFFFFF] antialiased relative overflow-x-hidden font-sans">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(itemListLd).replace(/</g, '\\u003c'),
        }}
      />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[400px] bg-gradient-to-b from-[#263C6D]/60 via-transparent to-transparent pointer-events-none z-0" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 relative z-10">
        <section className="mb-16 overflow-hidden rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-5 sm:p-7 lg:p-8">
          <div className="mb-3 text-[9px] uppercase tracking-[0.22em] text-[#FFFFFF]">
            Verified Developer Profiles // {allBuilders.length} Builders
          </div>
          <h1 className="text-3xl font-black uppercase tracking-[-0.05em] text-[#FFFFFF] sm:text-4xl">
            Ontario Home Builders &amp; Developers
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-[#D9D9D9] font-sans">
            Profiles for {allBuilders.length} builders on Findle — {DEVELOPERS.length} curated, plus every other builder with at least three projects listed. Open a profile
            to see that builder’s pre-construction communities as listed on Findle.
          </p>
        </section>

        <section aria-label="Developer profiles">
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {DEVELOPERS.map((d) => (
              <li
                key={d.slug}
                className="overflow-hidden rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-5 sm:p-6"
              >
                <h2 className="text-lg font-black uppercase tracking-[-0.03em] text-[#FFFFFF]">
                  <Link href={`/developers/${d.slug}`}>{d.name}</Link>
                </h2>
                <Link
                  href={`/developers/${d.slug}`}
                  className="mt-3 inline-block text-sm font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2"
                >
                  View {d.name} profile →
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {dynamicBuilders.length > 0 ? (
          <section aria-label="More builders on Findle" className="mt-12">
            <h2 className="text-xl font-black uppercase tracking-tight text-[#FFFFFF] mb-4">
              More builders with projects on Findle
            </h2>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {dynamicBuilders.map((d) => (
                <li key={d.slug} className="overflow-hidden rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-5 sm:p-6">
                  <h3 className="text-lg font-black uppercase tracking-[-0.03em] text-[#FFFFFF]">
                    <Link href={`/developers/${d.slug}`}>{d.name}</Link>
                  </h3>
                  <p className="mt-2 text-sm text-[#D9D9D9]">{d.count} projects on Findle</p>
                  <Link href={`/developers/${d.slug}`} className="mt-3 inline-block text-sm font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
                    View {d.name} projects →
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="mt-10 text-sm text-[#D9D9D9]">
          Browse by place instead: <Link href="/cities" className="underline decoration-[#42E5F7] decoration-2 underline-offset-2">city guides</Link>
          {' · '}<Link href="/guides" className="underline decoration-[#42E5F7] decoration-2 underline-offset-2">buyer guides</Link>
          {' · '}<Link href="/directory" className="underline decoration-[#42E5F7] decoration-2 underline-offset-2">all pre-construction projects</Link>
        </p>
      </div>

      <Footer />
    </main>
  );
}
