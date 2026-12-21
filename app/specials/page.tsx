// Findle Specials (Sam, Dec 18, 2026): all current builder promotions,
// shown like Top Projects. Expired specials auto-hide (lib/specials.ts);
// countdown only on verified expiry. Pre-construction only — resale and
// rentals stay separate. Public buyer terms only, never broker terms.
import type { Metadata } from "next";
import FuturisticHeader from "../components/FuturisticHeader";
import FuturisticFooter from "../components/FuturisticFooter";
import { SpecialCard } from "../components/FindleSpecials";
import { loadActiveSpecials, SPECIAL_TYPE_LABELS, type SpecialType } from "../../lib/specials";
import { breadcrumbNode, graph, itemListNode, jsonLdScript, organizationNode } from "../../lib/seo-schema";

export const revalidate = 600; // aligns with 10-min in-memory cache; empty results are not held for an hour

export const metadata: Metadata = {
  title: "Findle Specials — current builder promotions | Findle",
  description:
    "Current pre-construction builder promotions across Canada: HST savings, cash off, free upgrades and year-end events, with source dates and countdowns where the builder gave an end date.",
  alternates: { canonical: "https://www.findle.global/specials" },
};

export default async function SpecialsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;
  const all = await loadActiveSpecials().catch(() => []);
  const activeType = (Object.keys(SPECIAL_TYPE_LABELS) as SpecialType[]).includes(
    type as SpecialType,
  )
    ? (type as SpecialType)
    : null;
  const specials = activeType ? all.filter((s) => s.type === activeType) : all;

  const jsonLd = graph(
    organizationNode(),
    {
      "@type": "CollectionPage",
      name: "Findle Specials — current builder promotions | Findle",
      url: "https://www.findle.global/specials",
      description: "Current pre-construction builder promotions across Canada, with source dates and countdowns where the builder gave an end date.",
    },
    itemListNode(
      activeType ? `Findle Specials: ${SPECIAL_TYPE_LABELS[activeType]}` : "Findle Specials — current builder promotions",
      specials.map((s) => ({ name: `${s.projectName} — ${s.headline}`, path: s.href })),
    ),
    breadcrumbNode([{ name: "Findle", path: "/" }, { name: "Findle Specials", path: "/specials" }]),
  );
  return (
    <div className="fw-home">
      <FuturisticHeader />
      <main className="fs-page">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
        <h1>Findle Specials 🔥</h1>
        <p>
          {all.length} current builder promotions, soonest ending first.
          Countdown shows only where the builder gave an end date — expired
          specials remove themselves automatically. Ask Sales to confirm any
          offer before you rely on it.
        </p>
        <nav className="fs-filters" aria-label="Filter specials by type">
          <a href="/specials" aria-current={!activeType}>All specials</a>
          {(Object.keys(SPECIAL_TYPE_LABELS) as SpecialType[]).map((t) => (
            <a key={t} href={`/specials?type=${t}`} aria-current={activeType === t}>
              {SPECIAL_TYPE_LABELS[t]}
            </a>
          ))}
        </nav>
        {specials.length > 0 ? (
          <div className="fs-grid">
            {specials.map((s) => (
              <SpecialCard key={s.id} s={s} />
            ))}
          </div>
        ) : (
          <p>No specials in this group right now — check All specials.</p>
        )}
        <p>
          Prices and incentives subject to change. Confirm with the builder.
          HST savings are for eligible buyers only, subject to program rules.
        </p>
        <p>
          <a href="/cities">City guides</a> · <a href="/developers">Builders and developers</a>
          {" · "}<a href="/guides">Buyer guides</a>
          {" · "}<a href="/finance/monthly-payment">Monthly payment calculator</a>
          {" · "}<a href="/directory">All pre-construction projects</a>
        </p>
      </main>
      <FuturisticFooter />
    </div>
  );
}
