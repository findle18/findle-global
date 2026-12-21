// app/cities/page.tsx — city guides index (Principal SEO Batch 2,
// Dec 21, 2026). Dynamic from the live catalogue: a city is listed
// only with >=6 projects on Findle (the sitemap hub gate) or when it
// is one of the curated guide cities with projects listed. Counts are
// live row counts, never hand-typed. If the DB read fails, the
// curated list still renders so the index never goes blank.
import type { Metadata } from "next";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { ALBERTA_CITY_SLUGS, canonicalCitySlug, displayNameForSlug } from "../../lib/city-slugs";
import { breadcrumbNode, graph, itemListNode, jsonLdScript, organizationNode } from "../../lib/seo-schema";

export const metadata: Metadata = {
  title: "City Guides | Findle",
  description: "Explore pre-construction homes, prices and neighbourhood guides by city across Canada on Findle.",
  alternates: { canonical: "https://www.findle.global/cities" },
};
export const revalidate = 3600;

const CURATED: [string, string][] = [
  ["Brampton", "brampton"], ["Mississauga", "mississauga"], ["Caledon", "caledon"],
  ["Oakville", "oakville"], ["Toronto", "toronto"], ["Vaughan", "vaughan"],
  ["Markham", "markham"], ["Richmond Hill", "richmond-hill"], ["Pickering", "pickering"],
  ["Whitby", "whitby"], ["Milton", "milton"], ["Hamilton", "hamilton"],
  ["Kitchener", "kitchener"], ["Oshawa", "oshawa"], ["Burlington", "burlington"],
  ["Halton Hills", "halton-hills"], ["Calgary", "calgary"], ["Edmonton", "edmonton"],
  ["Vancouver", "vancouver"], ["Surrey", "surrey"],
];
const CURATED_SLUGS = new Set(CURATED.map(([, slug]) => slug));
const OTHER_PROVINCE_SLUGS = new Set([...ALBERTA_CITY_SLUGS, "edmonton", "vancouver", "surrey"]);
const CITY_INDEX_MIN_PROJECTS = 6;

interface CityEntry { name: string; slug: string; count: number | null }

async function loadCities(): Promise<CityEntry[]> {
  try {
    const counts = new Map<string, number>();
    for (let from = 0; from < 3000; from += 1000) {
      const { data, error } = await supabase.from("c21_portal_listings").select("city").range(from, from + 999);
      if (error || !data?.length) break;
      for (const row of data as { city: string | null }[]) {
        const city = String(row.city || "").trim();
        if (!city) continue;
        const slug = canonicalCitySlug(city);
        counts.set(slug, (counts.get(slug) || 0) + 1);
      }
      if (data.length < 1000) break;
    }
    if (counts.size === 0) throw new Error("empty catalogue read");
    const entries: CityEntry[] = [];
    for (const [slug, count] of counts) {
      if (count >= CITY_INDEX_MIN_PROJECTS || CURATED_SLUGS.has(slug)) {
        entries.push({ name: displayNameForSlug(slug), slug, count });
      }
    }
    const curatedOrder = new Map(CURATED.map(([, slug], i) => [slug, i]));
    entries.sort((a, b) => {
      const ao = curatedOrder.get(a.slug);
      const bo = curatedOrder.get(b.slug);
      if (ao !== undefined && bo !== undefined) return ao - bo;
      if (ao !== undefined) return -1;
      if (bo !== undefined) return 1;
      return (b.count ?? 0) - (a.count ?? 0) || a.name.localeCompare(b.name);
    });
    return entries;
  } catch {
    return CURATED.map(([name, slug]) => ({ name, slug, count: null }));
  }
}

function CityGrid({ cities }: { cities: CityEntry[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 16 }}>
      {cities.map((city) => (
        <Link key={city.slug} href={`/cities/${city.slug}`}
          style={{ display: "block", padding: "22px 20px", borderRadius: 16, border: "1px solid rgba(21,28,103,.15)", fontSize: 20, fontWeight: 700 }}>
          {city.name} →
          {city.count !== null ? (
            <span style={{ display: "block", fontSize: 14, fontWeight: 500, opacity: 0.75, marginTop: 6 }}>
              {city.count} pre-construction projects
            </span>
          ) : null}
        </Link>
      ))}
    </div>
  );
}

export default async function CitiesPage() {
  const cities = await loadCities();
  const ontario = cities.filter((c) => !OTHER_PROVINCE_SLUGS.has(c.slug));
  const other = cities.filter((c) => OTHER_PROVINCE_SLUGS.has(c.slug));
  const jsonLd = graph(
    organizationNode(),
    {
      "@type": "CollectionPage",
      name: "City Guides | Findle",
      url: "https://www.findle.global/cities",
      description: "Explore pre-construction homes, prices and neighbourhood guides by city across Canada on Findle.",
    },
    itemListNode("Pre-construction city guides on Findle",
      cities.map((c) => ({ name: `${c.name} pre-construction homes`, path: `/cities/${c.slug}` }))),
    breadcrumbNode([{ name: "Findle", path: "/" }, { name: "City guides", path: "/cities" }]),
  );
  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "48px 20px 72px" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
      <h1 style={{ fontSize: 40, margin: "0 0 12px" }}>City guides</h1>
      <p style={{ fontSize: 18, opacity: 0.8, margin: "0 0 32px" }}>
        Pre-construction projects, prices and neighbourhood detail by city.
        Prices and incentives subject to change. Confirm with the builder.
      </p>
      <h2 style={{ fontSize: 24, margin: "0 0 16px" }}>Ontario</h2>
      <CityGrid cities={ontario} />
      {other.length > 0 ? (
        <>
          <h2 style={{ fontSize: 24, margin: "40px 0 16px" }}>Other provinces</h2>
          <CityGrid cities={other} />
        </>
      ) : null}
      <p style={{ marginTop: 32 }}>
        <Link href="/directory">Browse all pre-construction projects →</Link>
        {" · "}<Link href="/developers">Builders and developers →</Link>
        {" · "}<Link href="/guides">Buyer guides →</Link>
        {" · "}<Link href="/finance/monthly-payment">Monthly payment calculator →</Link>
      </p>
    </main>
  );
}
