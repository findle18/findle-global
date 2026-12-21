// lib/city-stats-copy.ts — PR2: ALL city-page numbers from one live
// query (lib/city-page CityPageData), one as-of date. Curated prose in
// lib/city-content.ts carried Dec 1, 2026 hardcoded counts (Brampton
// header 64 vs local-context 52) — any paragraph stating a project /
// listing / type count is stale by construction and never renders;
// the generated paragraph below replaces it from live data.
import type { CityPageData } from './city-page';

const STALE_COUNT =
  /\b\d+\s+(?:projects?|listings?|condos?|townhomes?|towns?|detached)\b|\bof\s+(?:the\s+)?\d+\b|\b\d+\s+of\s+\d+\b/i;

export function hasStaleCount(text: string): boolean {
  return STALE_COUNT.test(text.replaceAll('{count}', ''));
}

/** Curated paragraphs safe to render: no hardcoded counts. {count}
 *  placeholders are substituted with the live total by the caller. */
export function cleanCuratedParagraphs(paras: string[] | undefined): string[] {
  return (paras ?? []).filter((p) => !hasStaleCount(p));
}

const money = (n: number) => `$${n.toLocaleString('en-CA')}`;

/** Local-context paragraph generated from the same live rows as the
 *  header/table/FAQ — one query, one as-of date. */
export function liveLocalContext(data: CityPageData, today: string): string {
  const selling = data.statusCounts.SELLING;
  const comingSoon = data.statusCounts.COMING_SOON;
  const types = data.homeTypes
    .map((t) => `${t.count} ${(t.count === 1 ? t.labelSingular : t.label).toLowerCase()}`)
    .join(', ');
  const parts = [
    `As of ${today}, Findle lists ${data.total} pre-construction projects in ${data.cityName}: ${selling} selling now and ${comingSoon} coming soon.`,
  ];
  if (types) parts.push(`By what each listing names, the mix is ${types}.`);
  if (data.medianPrice !== null) {
    parts.push(
      `The median published starting price is ${money(data.medianPrice)} across the ${data.trackerPricedCount} projects that publish one; ${data.tbaCount} are listed as Pricing TBA.`,
    );
  }
  parts.push(
    data.depositInfoCount > 0
      ? `${data.depositInfoCount} of ${data.total} projects publish deposit information — confirm the schedule with the builder.`
      : `No ${data.cityName} project publishes deposit information — confirm deposit terms with the builder.`,
  );
  if (data.builders.length > 0) {
    const top = data.builders[0];
    parts.push(`${data.builders.length} builders list projects here; the most active is ${top.name} (${top.count}).`);
  }
  return parts.join(' ');
}
