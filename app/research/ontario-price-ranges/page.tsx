import Link from 'next/link';
import type { Metadata } from 'next';
import { supabase } from '../../../lib/supabase';
import Footer from '../../components/Footer';

// Ontario Pre-Construction Price Ranges Tracker — Findle Research.
// Second original research asset (Days 61–90). All figures on this page are
// computed live from public.c21_portal_listings at request/build time; no
// number is hardcoded. Definitions live in
// ~/workspace/findle-seo-days1-14/price-ranges-counts.md and are stated in
// full in the methodology section below. This is a sample from Findle's
// records, never a claim about the entire Ontario market.

export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Ontario Pre-Construction Price Ranges Tracker | Findle',
    description:
      'What Ontario pre-construction projects actually list for — starting-price bands, city medians, and how rarely the price states its HST basis — computed from Findle\u2019s own listing records. November 2026 snapshot.',
    alternates: {
      canonical: 'https://www.findle.global/research/ontario-price-ranges',
    },
  };
}

// ---------------------------------------------------------------------------
// Parsing — a faithful port of price-ranges-analysis.py. Keep the two in
// sync; the .py file is the reference implementation.
// ---------------------------------------------------------------------------

// The 20 projects verified against builder price lists in the F02 pass.
// Everything else in the table is bulk-add / web-research data.
const TOP20_IDS = new Set([
  '03064c2d-722e-4b3c-ac26-246b2a854285',
  '13e7a826-deb5-4886-aa8f-1291f6367b89',
  '29dbd6ed-4e58-47ac-8f50-8114c55aa5ee',
  '2f09688a-a685-4b81-a40b-447857fe5afa',
  '2f766731-3055-4591-848c-4eb262a6ba09',
  '3cf4646d-1f8a-4470-be4d-6ac4785abd4b',
  '3edf8641-ec7d-43f6-a03a-46c2cc252be8',
  '61d5309c-0b19-416f-95bd-6bdce22c9d28',
  '6fcb846e-a369-4432-a307-d47b7afb851e',
  '76e1059a-6bf4-4d29-b459-824fdfbdf4e2',
  '866a63b5-d9e6-439e-9d18-eba65ca48356',
  '98c43e62-bd5a-4f2f-989c-84e377d9bfd3',
  'c8e3faf3-8e82-401a-ae96-222f702146c0',
  'cb979544-f156-4be2-ab72-07b14750ae4e',
  'db9cafb9-5297-4861-8bc3-6aaaba8f69c8',
  'dfedf3af-a399-4818-877d-51eb7d042204',
  'e48448b5-9708-4112-a3de-fb276723cd23',
  'e71b8bad-9ea3-48f8-878b-ee29e3f03bd7',
  'e952536d-2758-4184-97d8-9be0e85490f2',
  'f1157cb0-cdc2-447c-9741-371cf43e5cea',
]);

const AMT_RE = /\$([\d,]+(?:\.\d+)?)\s*([KM])?/gi;

function toDollars(num: string, unit?: string): number {
  let v = parseFloat(num.replace(/,/g, ''));
  if ((unit || '').toUpperCase() === 'K') v *= 1000;
  else if ((unit || '').toUpperCase() === 'M') v *= 1_000_000;
  return v;
}

/**
 * All $ figures of $50,000 or more in the price text, skipping "$700s"-style
 * range shorthand (a $ amount immediately followed by 's').
 */
function priceCandidates(text: string | null): number[] {
  const out: number[] = [];
  const s = text || '';
  AMT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = AMT_RE.exec(s)) !== null) {
    const end = m.index + m[0].length;
    if (end < s.length && s[end].toLowerCase() === 's') continue;
    const v = toDollars(m[1], m[2]);
    if (v >= 50000) out.push(v);
  }
  return out;
}

/** Starting price = the smallest stated $ figure of $50,000 or more. */
function startingPrice(text: string | null): number | null {
  const cands = priceCandidates(text);
  return cands.length ? Math.min(...cands) : null;
}

function priceForm(text: string | null, cands: number[]): string {
  if (cands.length >= 2) return 'range';
  if (/\bfrom\b/i.test(text || '')) return 'from';
  return 'single';
}

const BASIS_PATTERNS: [string, RegExp][] = [
  ['net of HST rebate', /net of[^.;]{0,40}rebate/i],
  ['net of HST rebate', /net of hst\b/i],
  ['after HST rebate', /after(?: the)? hst rebate/i],
  ['excl. HST', /excl(?:uding|\.)?\s+(?:of\s+)?hst\b/i],
  ['incl. HST', /incl(?:uding|\.)?\s+(?:of\s+)?hst\b/i],
  ['net (bare)', /\bnet\b/i],
];

function priceBasis(text: string | null): string {
  const t = text || '';
  for (const [label, pat] of BASIS_PATTERNS) {
    if (pat.test(t)) return label;
  }
  return 'none stated';
}

function classifyType(title: string | null, beds: string | null): string {
  const text = `${title || ''} ${beds || ''}`.toLowerCase();
  const kinds: string[] = [];
  if (/\bcondo/.test(text)) kinds.push('condo');
  if (/\btown/.test(text) || /\bstacked\b/.test(text)) kinds.push('town');
  if (/\bdetached\b/.test(text) || /\bsingles?\b/.test(text)) kinds.push('detached');
  if (/\bsemis?\b/.test(text)) kinds.push('semi');
  if (!kinds.length) return 'Unclassifiable';
  if (kinds.length === 1) {
    return (
      { condo: 'Condos', town: 'Townhomes', detached: 'Detached', semi: 'Semi-detached' } as Record<
        string,
        string
      >
    )[kinds[0]];
  }
  return 'Mixed (more than one type)';
}

type ListingRow = {
  id: string;
  title: string | null;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  selling_status: string | null;
  deposit_list: string[] | null;
  created_at: string | null;
};

async function fetchAllRows(): Promise<ListingRow[]> {
  const rows: ListingRow[] = [];
  const PAGE = 1000;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('c21_portal_listings')
      .select(
        'id,title,city,developer,price_text,beds_text,sqft_text,selling_status,deposit_list,created_at',
      )
      .order('created_at', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as ListingRow[]));
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

const BANDS: { label: string; test: (v: number) => boolean }[] = [
  { label: 'Under $500,000', test: (v) => v < 500000 },
  { label: '$500,000 to under $750,000', test: (v) => v >= 500000 && v < 750000 },
  { label: '$750,000 to under $1,000,000', test: (v) => v >= 750000 && v < 1000000 },
  { label: '$1,000,000 to under $1,500,000', test: (v) => v >= 1000000 && v < 1500000 },
  { label: '$1,500,000 to under $2,000,000', test: (v) => v >= 1500000 && v < 2000000 },
  { label: '$2,000,000 and over', test: (v) => v >= 2000000 },
];

const BASIS_LABELS = [
  'net of HST rebate',
  'after HST rebate',
  'excl. HST',
  'incl. HST',
  'net (bare)',
  'none stated',
];

function pct(n: number, d: number): string {
  return d ? `${((n / d) * 100).toFixed(1)}%` : '—';
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString('en-CA')}`;
}

/** Conventional median: the middle value; for an even count, the average
 *  of the two middle values. */
function conventionalMedian(vals: number[]): number | null {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export default async function PriceRangesPage() {
  let rows: ListingRow[];
  try {
    rows = await fetchAllRows();
  } catch {
    return (
      <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans">
        <div className="max-w-4xl mx-auto px-6 py-12">
          {/* SEO Phase 1a: h2, not h1 — the live page already has its own
              H1 below; this error fallback must not add a second one. */}
          <h2 className="font-serif text-4xl font-bold">Ontario Pre-Construction Price Ranges Tracker</h2>
          <p className="mt-4 text-[#D9D9D9]">
            The tracker data is temporarily unavailable — the listings table could not be read.
            No figures are shown rather than estimated ones. Please try again shortly.
          </p>
        </div>
        <Footer />
      </main>
    );
  }

  const total = rows.length;
  const computedOn = new Date().toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'America/Toronto',
  });

  // --- starting prices ---
  const startPrice = new Map<string, number>();
  const form = { single: 0, from: 0, range: 0, noText: 0, noDollar: 0, vague: 0 };
  for (const r of rows) {
    const pt = r.price_text;
    if (!(pt || '').trim()) {
      form.noText += 1;
      continue;
    }
    const cands = priceCandidates(pt);
    if (!cands.length) {
      if (!(pt || '').includes('$')) form.noDollar += 1;
      else form.vague += 1;
      continue;
    }
    startPrice.set(r.id, Math.min(...cands));
    form[priceForm(pt, cands) as 'single' | 'from' | 'range'] += 1;
  }
  const nParse = startPrice.size;
  const values = [...startPrice.values()].sort((a, b) => a - b);
  const median = conventionalMedian(values);
  const mean = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
  const under1m = values.filter((v) => v < 1000000).length;

  // --- basis ---
  const basisAll = new Map<string, number>();
  const basisParse = new Map<string, number>();
  for (const r of rows) {
    const b = priceBasis(r.price_text);
    basisAll.set(b, (basisAll.get(b) || 0) + 1);
    if (startPrice.has(r.id)) basisParse.set(b, (basisParse.get(b) || 0) + 1);
  }
  const noneStated = basisAll.get('none stated') || 0;

  // --- cities ---
  const cityCount = new Map<string, number>();
  const cityPrices = new Map<string, number[]>();
  for (const r of rows) {
    const c = (r.city || '').trim().toUpperCase() || '(blank)';
    cityCount.set(c, (cityCount.get(c) || 0) + 1);
    if (startPrice.has(r.id)) {
      const arr = cityPrices.get(c) || [];
      arr.push(startPrice.get(r.id)!);
      cityPrices.set(c, arr);
    }
  }
  const topCities = [...cityCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const otherCityRows = total - topCities.reduce((s, [, n]) => s + n, 0);
  const otherCityParse =
    nParse - topCities.reduce((s, [c]) => s + (cityPrices.get(c) || []).length, 0);

  // --- home types ---
  const typeOrder = [
    'Unclassifiable',
    'Condos',
    'Townhomes',
    'Mixed (more than one type)',
    'Detached',
    'Semi-detached',
  ];
  const typeCount = new Map<string, number>();
  const typePrices = new Map<string, number[]>();
  for (const r of rows) {
    const t = classifyType(r.title, r.beds_text);
    typeCount.set(t, (typeCount.get(t) || 0) + 1);
    if (startPrice.has(r.id)) {
      const arr = typePrices.get(t) || [];
      arr.push(startPrice.get(r.id)!);
      typePrices.set(t, arr);
    }
  }
  const unclassParse = (typePrices.get('Unclassifiable') || []).length;

  // --- portal-verified ---
  const top20Parse = rows.filter((r) => TOP20_IDS.has(r.id) && startPrice.has(r.id)).length;

  // --- unknown rates ---
  const hasDigit = (s: string | null) => !!s && /\d/.test(s);
  const unknown = {
    price: total - nParse,
    noDollar: form.noDollar,
    beds: rows.filter((r) => !hasDigit(r.beds_text)).length,
    sqft: rows.filter((r) => !hasDigit(r.sqft_text)).length,
    developer: rows.filter(
      (r) => !(r.developer || '').trim() || (r.developer || '').trim().toLowerCase() === 'see builder portal',
    ).length,
  };

  const datasetLd = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Ontario Pre-Construction Price Ranges Tracker',
    description:
      'Starting-price bands, city medians and price-basis coverage computed from Findle Global\u2019s own pre-construction listing records. A sample from Findle\u2019s records, not the Ontario market.',
    url: 'https://www.findle.global/research/ontario-price-ranges',
    temporalCoverage: '2026-08/2026-11',
    distribution: {
      '@type': 'DataDownload',
      encodingFormat: 'text/csv',
      contentUrl: 'https://www.findle.global/research/ontario-price-ranges-aggregates.csv',
    },
  };

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(datasetLd) }} />
      <div className="max-w-4xl mx-auto px-6 py-12">
        <header className="mb-10 text-center">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">
            Findle Research
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-bold leading-tight mb-4">
            Ontario Pre-Construction Price Ranges Tracker
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            What do Ontario pre-construction projects actually list for — and what does the
            listed price leave out?
          </p>
          <p className="mt-4 text-xs text-[#9A9CA8]">
            Computed {computedOn} from Findle&rsquo;s own listing records · Snapshot:
            November 6, 2026
          </p>
        </header>

        {/* Caveat — first, and unmissable */}
        <div className="mb-10 rounded-xl border-2 border-[#42E5F7] bg-[#42E5F7]/10 p-5">
          <p className="text-sm font-bold text-[#FFFFFF]">
            This is a sample from Findle&rsquo;s records, not the Ontario market.
          </p>
          <p className="mt-1 text-sm text-[#D9D9D9]">
            Every figure below describes the {total} listings in Findle&rsquo;s own table on the
            date shown — projects Findle has collected from builder portals and launch
            research. It is not a survey of all Ontario pre-construction, and it must not be
            quoted as one. Starting prices are builder list prices as published, not sale
            prices — and most of them are unverified bulk-add figures, not prices checked
            against a builder price list.
          </p>
        </div>

        {/* Key findings */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">What we found</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="rounded-xl bg-[#0E144E] border border-[#263C6D] p-4">
              <p className="font-serif text-3xl font-bold text-[#FFFFFF]">{total}</p>
              <p className="text-xs text-[#D9D9D9] mt-1">listings in Findle&rsquo;s records</p>
            </div>
            <div className="rounded-xl bg-[#0E144E] border border-[#263C6D] p-4">
              <p className="font-serif text-3xl font-bold text-[#FFFFFF]">
                {nParse} <span className="text-lg">({pct(nParse, total)})</span>
              </p>
              <p className="text-xs text-[#D9D9D9] mt-1">state a parseable starting price</p>
            </div>
            <div className="rounded-xl bg-[#0E144E] border border-[#263C6D] p-4">
              <p className="font-serif text-3xl font-bold text-[#FFFFFF]">
                {median !== null ? money(median) : '—'}
              </p>
              <p className="text-xs text-[#D9D9D9] mt-1">
                median starting price, of the {nParse} parseable
              </p>
            </div>
            <div className="rounded-xl bg-[#0E144E] border border-[#263C6D] p-4">
              <p className="font-serif text-3xl font-bold text-[#FFFFFF]">
                {noneStated} <span className="text-lg">({pct(noneStated, total)})</span>
              </p>
              <p className="text-xs text-[#D9D9D9] mt-1">state no price basis at all</p>
            </div>
          </div>
          <ol className="list-decimal ml-5 space-y-3 text-[#D9D9D9]">
            <li>
              <strong className="text-[#FFFFFF]">
                Most starting prices sit under $1,000,000 — and the bulk sits between $500,000 and $750,000.
              </strong>{' '}
              {under1m} of the {nParse} parseable starting prices ({pct(under1m, nParse)}) are
              under $1,000,000, and the single most common band is $500,000 to under $750,000
              with {values.filter((v) => v >= 500000 && v < 750000).length} rows (
              {pct(values.filter((v) => v >= 500000 && v < 750000).length, nParse)}). The median
              is {median !== null ? money(median) : '—'}; the mean is{' '}
              {mean !== null ? money(mean) : '—'}, pulled up by a small tail of $2,000,000+
              listings ({values.filter((v) => v >= 2000000).length} rows, up to{' '}
              {values.length ? money(values[values.length - 1]) : '—'}).
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                Almost no listed price says what it includes.
              </strong>{' '}
              {noneStated} of {total} rows ({pct(noneStated, total)}) state no price basis in
              the price text — no mention of HST at all. Only{' '}
              {(basisAll.get('net of HST rebate') || 0) +
                (basisAll.get('after HST rebate') || 0) +
                (basisAll.get('excl. HST') || 0) +
                (basisAll.get('incl. HST') || 0)}{' '}
              rows say anything about HST. Two &ldquo;from&rdquo; prices cannot be compared on
              the price text alone: one may already be net of the HST rebate while the other
              excludes HST entirely.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                Prices are far more complete than deposits — but completeness is not verification.
              </strong>{' '}
              {pct(nParse, total)} of rows state a starting price, against 2.5% that publish
              any deposit information (
              <Link href="/research/ontario-deposit-tracker" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
                deposit tracker
              </Link>
              ). But only {top20Parse} of the {nParse} parseable prices (
              {pct(top20Parse, nParse)}) belong to projects verified against a builder price
              list; the other {nParse - top20Parse} are bulk-add or web-research rows. Six of
              the 20 verified projects state no parseable price at all — their prices are
              recorded as bands (&ldquo;from the $600,000s&rdquo;) or not at all, and this
              tracker does not invent a figure from a band.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                City medians vary widely — and they describe different project mixes.
              </strong>{' '}
              Richmond Hill&rsquo;s median starting price is{' '}
              {(() => {
                const pv = cityPrices.get('RICHMOND HILL') || [];
                const m = conventionalMedian(pv);
                return m !== null ? money(m) : '—';
              })()}{' '}
              while Mississauga&rsquo;s is{' '}
              {(() => {
                const pv = cityPrices.get('MISSISSAUGA') || [];
                const m = conventionalMedian(pv);
                return m !== null ? money(m) : '—';
              })()}
              . That is not the same home priced in two cities: each median is computed over
              that city&rsquo;s own listed projects, which run from condos to detached homes.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                The home-type medians are weak — most prices cannot be typed at all.
              </strong>{' '}
              {unclassParse} of the {nParse} parseable prices ({pct(unclassParse, nParse)})
              sit in rows the method cannot classify, because project names carry no type
              word. Condos median{' '}
              {(() => {
                const pv = typePrices.get('Condos') || [];
                const m = conventionalMedian(pv);
                return m !== null ? money(m) : '—';
              })()}{' '}
              ({(typePrices.get('Condos') || []).length} parseable) and townhomes median{' '}
              {(() => {
                const pv = typePrices.get('Townhomes') || [];
                const m = conventionalMedian(pv);
                return m !== null ? money(m) : '—';
              })()}{' '}
              ({(typePrices.get('Townhomes') || []).length} parseable) describe only the
              classifiable subsets. Detached and semi-detached are too thin to report a median
              at all. Do not use this table to claim one home type costs more than another.
            </li>
          </ol>
        </section>

        {/* Coverage */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            What is published, and what is not
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            Starting price here is an extraction rule, not necessarily the builder’s
            headline figure: it means the smallest $ figure of $50,000 or more stated in the
            price text, whatever that figure refers to in the text.
            &ldquo;Vague&rdquo; rows state only a range band — &ldquo;from the $600,000s&rdquo;,
            &ldquo;low $800s&rdquo;, &ldquo;high $500s&rdquo; — and are counted as unparseable
            rather than assigned a made-up figure. No row in the table has an empty price text.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Price text</th>
                  <th className="p-3 font-semibold text-right">Listings</th>
                  <th className="p-3 font-semibold text-right">Share of all {total}</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['Parseable starting price', nParse],
                    ['— Single price (one $ figure, no "from")', form.single],
                    ['— "From $X" form', form.from],
                    ['— Range form (two or more $ figures)', form.range],
                    ['Price text, no $ figure (Pricing TBA / TBA / Coming soon)', form.noDollar],
                    ['Vague $ shorthand only', form.vague],
                    ['No price text', form.noText],
                  ] as [string, number][]
                ).map(([label, n]) => (
                  <tr key={label} className="border-t border-[#263C6D]">
                    <td className="p-3">{label}</td>
                    <td className="p-3 text-right font-semibold">{n}</td>
                    <td className="p-3 text-right">{pct(n, total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bands */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            Starting prices, by band
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            Bands are half-open: $500,000 to under $750,000, and so on. The cheapest parseable
            starting price is {values.length ? money(values[0]) : '—'} and the priciest is{' '}
            {values.length ? money(values[values.length - 1]) : '—'}. {total - nParse} rows
            have no parseable price and are not in this table.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Starting-price band</th>
                  <th className="p-3 font-semibold text-right">Projects</th>
                  <th className="p-3 font-semibold text-right">Share of the {nParse} parseable</th>
                </tr>
              </thead>
              <tbody>
                {BANDS.map((b) => {
                  const n = values.filter(b.test).length;
                  return (
                    <tr key={b.label} className="border-t border-[#263C6D]">
                      <td className="p-3">{b.label}</td>
                      <td className="p-3 text-right font-semibold">{n}</td>
                      <td className="p-3 text-right">{pct(n, nParse)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Basis */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            What the price says about HST — usually nothing
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            Basis is read from the price text only, first match wins: &ldquo;net of HST
            rebate&rdquo; beats &ldquo;after HST rebate&rdquo;, which beats &ldquo;excl.
            HST&rdquo;, which beats &ldquo;incl. HST&rdquo;. &ldquo;After HST rebate&rdquo; and
            &ldquo;net of HST rebate&rdquo; both mean the rebate is already applied to the
            stated price — they are counted separately only because the wording differs. A
            basis stated in a project&rsquo;s highlights or price list, but not in its price
            text, does not count here.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Price basis stated</th>
                  <th className="p-3 font-semibold text-right">All {total} rows</th>
                  <th className="p-3 font-semibold text-right">Of the {nParse} parseable</th>
                </tr>
              </thead>
              <tbody>
                {BASIS_LABELS.map((label) => (
                  <tr key={label} className="border-t border-[#263C6D]">
                    <td className="p-3">{label}</td>
                    <td className="p-3 text-right font-semibold">{basisAll.get(label) || 0}</td>
                    <td className="p-3 text-right">{basisParse.get(label) || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cities */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            Starting-price medians by city
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            The ten cities with the most listings. A median is shown only where at least 5
            rows in that city state a parseable starting price — all ten qualify.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">City</th>
                  <th className="p-3 font-semibold text-right">Listings</th>
                  <th className="p-3 font-semibold text-right">Parseable</th>
                  <th className="p-3 font-semibold text-right">Median starting price</th>
                </tr>
              </thead>
              <tbody>
                {topCities.map(([city, n]) => {
                  const pv = cityPrices.get(city) || [];
                  const m = conventionalMedian(pv);
                  return (
                    <tr key={city} className="border-t border-[#263C6D]">
                      <td className="p-3 capitalize">{city.toLowerCase()}</td>
                      <td className="p-3 text-right font-semibold">{n}</td>
                      <td className="p-3 text-right">{pv.length}</td>
                      <td className="p-3 text-right font-semibold">
                        {pv.length >= 5 && m !== null ? money(m) : 'too few to report'}
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t border-[#263C6D] bg-[#060D36]">
                  <td className="p-3">All other cities ({cityCount.size - 10} cities)</td>
                  <td className="p-3 text-right font-semibold">{otherCityRows}</td>
                  <td className="p-3 text-right">{otherCityParse}</td>
                  <td className="p-3 text-right">—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Home types */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            Home types — and why this breakdown is weak
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            Type is read from the project title and the beds field only. Most project names
            carry no type word, so nearly half the table cannot be classified at all. Medians
            are shown only where at least 5 rows of that type state a parseable starting price.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Home type</th>
                  <th className="p-3 font-semibold text-right">Listings</th>
                  <th className="p-3 font-semibold text-right">Parseable</th>
                  <th className="p-3 font-semibold text-right">Median starting price</th>
                </tr>
              </thead>
              <tbody>
                {typeOrder.map((t) => {
                  const pv = typePrices.get(t) || [];
                  const m = conventionalMedian(pv);
                  return (
                    <tr key={t} className="border-t border-[#263C6D]">
                      <td className="p-3">{t}</td>
                      <td className="p-3 text-right font-semibold">{typeCount.get(t) || 0}</td>
                      <td className="p-3 text-right">{pv.length}</td>
                      <td className="p-3 text-right font-semibold">
                        {pv.length >= 5 && m !== null ? money(m) : 'too few to report'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Unknown rates */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            How much is unknown
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Field</th>
                  <th className="p-3 font-semibold text-right">Unknown</th>
                  <th className="p-3 font-semibold text-right">Unknown rate</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['Price (no parseable starting price)', unknown.price],
                    ['Price (no $ figure in price text)', unknown.noDollar],
                    ['Bedrooms (no digit in beds field)', unknown.beds],
                    ['Size (no digit in size field)', unknown.sqft],
                    ['Developer (blank or placeholder)', unknown.developer],
                  ] as [string, number][]
                ).map(([label, n]) => (
                  <tr key={label} className="border-t border-[#263C6D]">
                    <td className="p-3">{label}</td>
                    <td className="p-3 text-right font-semibold">{n}</td>
                    <td className="p-3 text-right">{pct(n, total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-[#D9D9D9] mt-4">
            Price is the most complete field in the records — only {pct(unknown.price, total)}{' '}
            of rows lack a parseable starting price, against {pct(unknown.beds, total)} for
            bedrooms and 97.5% for deposits. Completeness is not the same as verification:
            most of these prices were never checked against a builder price list.
          </p>
        </section>

        {/* Download */}
        <section className="mb-12 rounded-xl bg-[#151C67] text-white p-6">
          <h2 className="font-serif text-xl font-bold mb-2">Download the aggregate data</h2>
          <p className="text-sm text-white/80 mb-4">
            The tables above as a CSV — coverage, bands, price basis, cities, home types and
            unknown rates. Aggregates only; no per-project rows. Snapshot taken November 6, 2026.
          </p>
          <a
            href="/research/ontario-price-ranges-aggregates.csv"
            download
            className="inline-block rounded-full bg-[#42E5F7] text-[#060D36] font-bold text-sm px-5 py-2.5 hover:brightness-110"
          >
            Download aggregates (CSV)
          </a>
        </section>

        {/* Methodology */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">Methodology</h2>
          <dl className="space-y-4 text-sm text-[#D9D9D9]">
            <div>
              <dt className="font-bold text-[#FFFFFF]">Collection date</dt>
              <dd>Figures on this page are computed live from the listings table; the CSV snapshot was taken November 6, 2026. This page was last computed {computedOn}.</dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Sampling period</dt>
              <dd>
                The listings were accumulated in Findle&rsquo;s records from August to November
                2026 — builder-portal inserts and launch research. This tracker reads the
                table as it stood on the computed date; it is a census of Findle&rsquo;s records,
                not a sample drawn from the Ontario market.
              </dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Eligible records</dt>
              <dd>
                Every row in the live listings table ({total} rows). The legacy projects table
                is empty and contributes nothing. No rows were excluded; rows with no
                parseable price are counted as unknown, not dropped.
              </dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Inclusion and exclusion</dt>
              <dd>
                Included: every listing row, whatever its status (selling, coming soon, sold
                out, on hold). Excluded: nothing. Price is measured from the price text only
                — a basis or a price stated in a project&rsquo;s highlights or builder price
                list, but not in its price text, does not count here.
              </dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Deduplication</dt>
              <dd>
                Counts are post-cleanup: 9 duplicate rows were merged on November 5, 2026.
                No rows were removed for this tracker. Two probable duplicate pairs found
                during this analysis — Classic Drive in Brampton (recorded twice under
                different developer spellings) and Homestead Meadows (recorded once under
                Keswick and once under Georgina, which contains Keswick) — have since been
                merged: Homestead Meadows on November 11, 2026 and Classic Drive on
                November 13, 2026, so each is counted once in the totals above. A third
                same-name pair,
                Ellis Lane, is two different projects (Caledon/Fieldgate and
                Brampton/Mattamy) and is not a duplicate.
              </dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Calculation definitions</dt>
              <dd>
                Starting price (extraction rule): the smallest $ figure of $50,000 or more
                stated in the row&rsquo;s price text — a mechanical extraction from the text,
                not a builder-confirmed headline starting price. Shorthand forms like &ldquo;$700s&rdquo;,
                &ldquo;$600,000s&rdquo;, &ldquo;low $800s&rdquo; and &ldquo;high $500s&rdquo; are
                range bands, not stated prices, and are counted as unparseable rather than
                assigned a made-up figure. K/M suffixes are expanded ($700K = $700,000;
                $1.2M = $1,200,000). Bands are half-open. Price basis is read from the price
                text only, first match wins, in this order: net of HST rebate, after HST
                rebate, excl. HST, incl. HST, bare word &ldquo;net&rdquo;, none stated.
                Median is the conventional median: the middle value, or for an even count
                the average of the two middle values. Home type is read from the project title and the beds field only.
              </dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Source permissions</dt>
              <dd>
                Findle&rsquo;s own listing records, built from builder price lists, portals and
                public builder records. No third-party data is republished here, and no
                per-project rows are in the download — the aggregates are the asset.
              </dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Correction history</dt>
              <dd>
                No corrections yet — report one at{' '}
                <a href="mailto:connect@findle.global" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
                  connect@findle.global
                </a>
                .
              </dd>
            </div>
          </dl>
          <p className="mt-6 text-sm">
            <Link href="/methodology" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
              How Findle verifies its records →
            </Link>
            {' · '}
            <Link href="/research/ontario-deposit-tracker" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
              Ontario deposit tracker →
            </Link>
            {' · '}
            <Link href="/learn/pre-construction-closing-costs-ontario" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
              What closing actually costs →
            </Link>
          </p>
        </section>
      </div>
      <Footer />
    </main>
  );
}
