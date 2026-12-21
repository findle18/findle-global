// lib/market-pulse.ts — Market Pulse city snapshot (preview, Dec 13, 2026).
//
// Adapted from SensAI's MarketPulseBot idea (weekly city market
// snapshot content for SEO, ~/workspace/sensai/SENSAI-TO-FINDLE-MAP.md)
// into Findle's city pages — as a deterministic snapshot, NOT an AI
// market call. Every number is computed from the city's own live
// Findle rows (lib/city-page.ts CityPageData, the same rows the page
// already prints), so the copy can never go stale the way hardcoded
// city copy did. Findle holds no verified historical series, sales
// volumes, or appreciation data for these cities, so this module
// never claims a trend, a direction, or a forecast: it states what
// the listings show today, names what is not on file, and dates
// itself. Unknown = named, never filled.
//
// Standing rules: no commission/co-op, no SensAI branding or claims,
// no invented price/deposit/date/availability. A published starting
// price is not confirmed availability, and "recently added" means
// added to Findle (row created_at) — never presented as a launch.

import type { CityPageData } from './city-page';

export interface MarketPulseMetric {
  label: string;
  value: string;
  detail: string;
}

export interface MarketPulse {
  /** City-leading H2, e.g. "Brampton Market Pulse". */
  headline: string;
  /** Answer-first summary sentence(s), all figures live-computed. */
  summary: string;
  metrics: MarketPulseMetric[];
  /** What the listings show — threshold wording, no market direction. */
  signals: string[];
  /** What is not on file, named plainly. */
  unknowns: string[];
  disclaimer: string;
}

export const MARKET_PULSE_DISCLAIMER =
  'Market Pulse is a snapshot of the projects listed on Findle today — counts, published starting prices and deposit coverage as listed. It is not a price trend, a forecast, or financial advice. A published price is not confirmed availability; confirm the current price list with the builder before an offer.';

const pct = (n: number, total: number): number =>
  total > 0 ? Math.round((n / total) * 100) : 0;

const money = (n: number): string => `$${n.toLocaleString('en-CA')}`;

/**
 * Build the pulse for one city. `asOf` is injected (never read from
 * the clock here) so the same rows + same date always produce the
 * same snapshot; `asOfLabel` is the Toronto-formatted date the page
 * already prints.
 */
export function marketPulse(
  data: CityPageData,
  asOf: Date,
  asOfLabel: string,
): MarketPulse {
  const { cityName, total } = data;
  const selling = data.statusCounts.SELLING;
  const pipeline = data.statusCounts.COMING_SOON + data.statusCounts.REGISTRATION;
  const sellingPct = pct(selling, total);
  const pricedPct = pct(data.trackerPricedCount, total);
  const depositPct = pct(data.depositInfoCount, total);

  // Recently added to Findle (row created_at within 30 days of asOf).
  // Rows without a date are not counted either way.
  const DAY = 24 * 60 * 60 * 1000;
  const dated = data.listings.filter((r) => r.created_at);
  const recent = dated.filter((r) => {
    const t = new Date(r.created_at as string).getTime();
    return Number.isFinite(t) && t <= asOf.getTime() && asOf.getTime() - t <= 30 * DAY;
  }).length;

  const namedTypes = data.homeTypes.reduce((s, h) => s + h.count, 0);
  const unnamedTypes = Math.max(0, total - namedTypes);
  const topType = data.homeTypes[0] ?? null;
  const topBuilder = data.builders[0] ?? null;

  const summary =
    `${cityName} Market Pulse, ${asOfLabel}: Findle lists ${total} pre-construction ` +
    `project${total === 1 ? '' : 's'} in ${cityName} — ${selling} selling now (${sellingPct}%)` +
    (pipeline > 0 ? ` and ${pipeline} coming soon or in registration` : '') +
    `. ${data.trackerPricedCount} of ${total} publish a starting price` +
    (data.medianPrice !== null
      ? `; the median published starting price is ${money(data.medianPrice)}`
      : '') +
    (data.lowestPrice !== null
      ? `, from ${money(data.lowestPrice)}${data.lowestPriceTitle ? ` (${data.lowestPriceTitle})` : ''}`
      : '') +
    '.';

  const metrics: MarketPulseMetric[] = [
    {
      label: 'Selling now',
      value: `${selling} of ${total}`,
      detail: `${sellingPct}% of listed projects` +
        (pipeline > 0 ? ` · ${pipeline} in the pipeline` : ' · none in the pipeline'),
    },
    {
      label: 'Publish a starting price',
      value: `${data.trackerPricedCount} of ${total}`,
      detail: `${pricedPct}% price coverage` +
        (data.tbaCount > 0 ? ` · ${data.tbaCount} Pricing TBA` : '') +
        (data.rangeCount > 0 ? ` · ${data.rangeCount} price range only` : ''),
    },
    ...(data.medianPrice !== null
      ? [
          {
            label: 'Median starting price',
            value: money(data.medianPrice),
            detail:
              data.minPrice !== null && data.maxPrice !== null
                ? `Range ${money(data.minPrice)}–${money(data.maxPrice)}, priced rows only`
                : 'Priced rows only',
          },
        ]
      : []),
    {
      label: 'Publish deposit info',
      value: `${data.depositInfoCount} of ${total}`,
      detail: `${depositPct}% deposit coverage · ${data.depositStatedTotalCount} state a dollar total`,
    },
    {
      label: 'Builders listing here',
      value: String(data.builders.length),
      detail: topBuilder
        ? `Most active: ${topBuilder.name} (${topBuilder.count} project${topBuilder.count === 1 ? '' : 's'})`
        : 'No builder named on file',
    },
    ...(dated.length > 0
      ? [
          {
            label: 'Added to Findle, last 30 days',
            value: String(recent),
            detail: 'Listing date on Findle — not a launch date',
          },
        ]
      : []),
  ];

  const signals: string[] = [];
  signals.push(
    sellingPct >= 60
      ? `Most listed ${cityName} projects are selling now (${sellingPct}%), so the catalogue is mostly buyable today rather than pipeline.`
      : sellingPct >= 40
        ? `About half of listed ${cityName} projects are selling now (${sellingPct}%) — check status on each project page before planning around a launch.`
        : `Fewer than half of listed ${cityName} projects are selling now (${sellingPct}%) — much of the catalogue is pipeline, sold out, or on hold.`,
  );
  if (pipeline > 0) {
    signals.push(
      `${pipeline} project${pipeline === 1 ? ' is' : 's are'} coming soon or in registration — the near-term pipeline to watch for price releases.`,
    );
  }
  signals.push(
    pricedPct >= 80
      ? `Price coverage is high: ${pricedPct}% of listings publish a starting price, so the median rests on most of the catalogue.`
      : pricedPct >= 50
        ? `Price coverage is partial: ${pricedPct}% of listings publish a starting price, so the median describes only the priced share.`
        : `Price coverage is low: only ${pricedPct}% of listings publish a starting price — treat any median as a partial picture.`,
  );
  if (topType) {
    signals.push(
      `By what each listing names, ${topType.label.toLowerCase()} lead the mix (${topType.count} of ${total})` +
        (unnamedTypes > 0
          ? `; ${unnamedTypes} listing${unnamedTypes === 1 ? '' : 's'} name no home type, so the named mix understates the rest.`
          : '.'),
    );
  }
  if (recent > 0) {
    signals.push(
      `${recent} project${recent === 1 ? ' was' : 's were'} added to Findle in the last 30 days — new to the catalogue, which is not the same as a new launch.`,
    );
  }

  const unknowns: string[] = [];
  if (data.tbaCount > 0) {
    unknowns.push(
      `${data.tbaCount} project${data.tbaCount === 1 ? ' is' : 's are'} listed as Pricing TBA — no starting price on file.`,
    );
  }
  if (data.rangeCount > 0) {
    unknowns.push(
      `${data.rangeCount} project${data.rangeCount === 1 ? ' publishes' : 's publish'} a price range instead of an exact starting price.`,
    );
  }
  if (data.depositInfoCount < total) {
    unknowns.push(
      `${total - data.depositInfoCount} of ${total} projects publish no deposit information — confirm the schedule with the builder.`,
    );
  }
  if (unnamedTypes > 0) {
    unknowns.push(
      `${unnamedTypes} listing${unnamedTypes === 1 ? '' : 's'} name no home type in their text.`,
    );
  }
  unknowns.push(
    data.province === 'Alberta'
      ? 'Availability is not confirmed by a published price — confirm with the builder.'
      : 'Price basis (net, inclusive or exclusive of HST) varies by builder, and a published price is not confirmed availability.',
  );

  return {
    headline: `${cityName} Market Pulse`,
    summary,
    metrics,
    signals,
    unknowns,
    disclaimer: MARKET_PULSE_DISCLAIMER,
  };
}
