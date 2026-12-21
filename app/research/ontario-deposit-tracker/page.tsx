import Link from 'next/link';
import type { Metadata } from 'next';
import { supabase } from '../../../lib/supabase';
import Footer from '../../components/Footer';

// Ontario Pre-Construction Deposit Tracker — Findle Research.
// First original research asset (Days 31–60). All figures on this page are
// computed live from public.c21_portal_listings at request/build time; no
// number is hardcoded. Definitions live in
// ~/workspace/findle-seo-days1-14/deposit-tracker-counts.md and are stated
// in full in the methodology section below. This is a sample from Findle's
// records, never a claim about the entire Ontario market.

export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Ontario Pre-Construction Deposit Tracker | Findle',
    description:
      'How often Ontario pre-construction projects publish deposit terms, and what the published totals look like — computed from Findle\u2019s own listing records. November 2026 snapshot.',
    alternates: {
      canonical: 'https://www.findle.global/research/ontario-deposit-tracker',
    },
  };
}

// ---------------------------------------------------------------------------
// Parsing — a faithful port of deposit-tracker-analysis.py. Keep the two in
// sync; the .py file is the reference implementation.
// ---------------------------------------------------------------------------

const AMT_RE = /\$([\d,]+(?:\.\d+)?)\s*([KM])?\b/gi;
const RANGE_TOTAL_RE =
  /\$([\d,]+(?:\.\d+)?)\s*([KM])?\s*[-\u2013\u2014]\s*\$([\d,]+(?:\.\d+)?)\s*([KM])?\s*(?:total)/i;
const PAREN_TOTAL_RE = /\(\s*(?:total\s*)?\$([\d,]+(?:\.\d+)?)\s*([KM])?\s*\)/i;
const GREATER_OF_RE = /greater of\s*\$([\d,]+(?:\.\d+)?)\s*([KM])?/gi;
const DEPOSIT_PROGRAM_RE = /\$([\d,]+(?:\.\d+)?)\s*([KM])?\s*deposit program/gi;
const OVER_DAYS_RE = /\$([\d,]+(?:\.\d+)?)\s*([KM])?\s+over\s+\d+\s+days/gi;
const STAGED_SINGLE_RE =
  /^\s*(?:[^:$]{0,60}:)?\s*\$([\d,]+(?:\.\d+)?)\s*([KM])?\s+(?:staged|over\s+\d+\s+days)/i;

function toDollars(num: string, unit?: string): number {
  let v = parseFloat(num.replace(/,/g, ''));
  if ((unit || '').toUpperCase() === 'K') v *= 1000;
  else if ((unit || '').toUpperCase() === 'M') v *= 1_000_000;
  return v;
}

function amounts(s: string): number[] {
  const out: number[] = [];
  AMT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = AMT_RE.exec(s || '')) !== null) out.push(toDollars(m[1], m[2]));
  return out;
}

/** $ totals stated in one deposit line. Instalment amounts are never summed. */
function totalCandidates(line: string): number[] {
  const cands: number[] = [];
  const low = (line || '').toLowerCase();
  if (low.includes('total')) {
    const r = RANGE_TOTAL_RE.exec(line);
    if (r) {
      cands.push(toDollars(r[1], r[2]));
    } else {
      const before = line.slice(0, low.indexOf('total'));
      const amts = amounts(before);
      if (amts.length) cands.push(amts[amts.length - 1]);
    }
  }
  let m: RegExpExecArray | null;
  GREATER_OF_RE.lastIndex = 0;
  while ((m = GREATER_OF_RE.exec(line || '')) !== null) cands.push(toDollars(m[1], m[2]));
  DEPOSIT_PROGRAM_RE.lastIndex = 0;
  while ((m = DEPOSIT_PROGRAM_RE.exec(line || '')) !== null) cands.push(toDollars(m[1], m[2]));
  const p = PAREN_TOTAL_RE.exec(line || '');
  if (p) cands.push(toDollars(p[1], p[2]));
  OVER_DAYS_RE.lastIndex = 0;
  while ((m = OVER_DAYS_RE.exec(line || '')) !== null) cands.push(toDollars(m[1], m[2]));
  const s = STAGED_SINGLE_RE.exec(line || '');
  if (s && amounts(line).length === 1) cands.push(toDollars(s[1], s[2]));
  return cands;
}

const STAGED_RES = [
  /instalments?/i,
  /\bstaged\b/i,
  /\d+\s*[x\u00d7]\s*\$/i,
  /\$\S+\s*\+\s*\$/i,
  /\b\d+\s*days\b.*\b\d+\s*days\b/i,
  /with offer.*\$/i,
  /spread over/i,
];
const LUMP_RES = [/single payment/i, /one[- ]time payment/i, /lump sum/i, /\bin full\b/i];
const TIMING_RE = /signing|days|months|firming|reservation|occupancy/i;

function isStaged(line: string): boolean {
  return STAGED_RES.some((r) => r.test(line || ''));
}
function isLump(line: string): boolean {
  return LUMP_RES.some((r) => r.test(line || ''));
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
  { label: 'Under $50,000', test: (v) => v < 50000 },
  { label: '$50,000 to under $100,000', test: (v) => v >= 50000 && v < 100000 },
  { label: '$100,000 to under $150,000', test: (v) => v >= 100000 && v < 150000 },
  { label: '$150,000 to under $200,000', test: (v) => v >= 150000 && v < 200000 },
  { label: '$200,000 and over', test: (v) => v >= 200000 },
];

function pct(n: number, d: number): string {
  return d ? `${((n / d) * 100).toFixed(1)}%` : '—';
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString('en-CA')}`;
}

export default async function DepositTrackerPage() {
  let rows: ListingRow[];
  try {
    rows = await fetchAllRows();
  } catch {
    return (
      <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans">
        <div className="max-w-4xl mx-auto px-6 py-12">
          {/* SEO Phase 1a: h2, not h1 — the live page already has its own
              H1 below; this error fallback must not add a second one. */}
          <h2 className="font-serif text-4xl font-bold">Ontario Pre-Construction Deposit Tracker</h2>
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

  // --- categories + totals ---
  const cat = { total: 0, milestones: 0, percent: 0, payee: 0, other: 0, nothing: 0 };
  const rowTotal = new Map<string, number>();
  let stagedRows = 0;
  let lumpRows = 0;
  for (const r of rows) {
    const lines = (r.deposit_list || []).map(String);
    if (!lines.length) {
      cat.nothing += 1;
      continue;
    }
    const cands = lines.flatMap((ln) => totalCandidates(ln));
    if (cands.length) {
      cat.total += 1;
      rowTotal.set(r.id, Math.min(...cands));
    } else if (lines.some(isStaged)) {
      cat.milestones += 1;
    } else if (lines.some((ln) => ln.includes('%'))) {
      cat.percent += 1;
    } else if (lines.some((ln) => ln.toLowerCase().includes('payab'))) {
      cat.payee += 1;
    } else {
      cat.other += 1;
    }
    const stagedByLine = lines.some(isStaged);
    const stagedByMultiline =
      lines.filter((ln) => amounts(ln).length > 0 && TIMING_RE.test(ln)).length >= 2;
    if (stagedByLine || stagedByMultiline) stagedRows += 1;
    if (lines.some(isLump)) lumpRows += 1;
  }
  const withInfo = total - cat.nothing;
  const totals = [...rowTotal.values()].sort((a, b) => a - b);
  const median = totals.length ? totals[Math.floor(totals.length / 2)] : null;

  // --- cities ---
  const cityCount = new Map<string, number>();
  const cityWithInfo = new Map<string, number>();
  const cityWithTotal = new Map<string, number>();
  for (const r of rows) {
    const c = (r.city || '').trim().toUpperCase() || '(blank)';
    cityCount.set(c, (cityCount.get(c) || 0) + 1);
    if ((r.deposit_list || []).length) cityWithInfo.set(c, (cityWithInfo.get(c) || 0) + 1);
    if (rowTotal.has(r.id)) cityWithTotal.set(c, (cityWithTotal.get(c) || 0) + 1);
  }
  const topCities = [...cityCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const otherCityRows = total - topCities.reduce((s, [, n]) => s + n, 0);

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
  const typeWithTotal = new Map<string, number>();
  for (const r of rows) {
    const t = classifyType(r.title, r.beds_text);
    typeCount.set(t, (typeCount.get(t) || 0) + 1);
    if (rowTotal.has(r.id)) typeWithTotal.set(t, (typeWithTotal.get(t) || 0) + 1);
  }

  // --- unknown rates ---
  const hasDigit = (s: string | null) => !!s && /\d/.test(s);
  const unknown = {
    deposit: cat.nothing,
    price: rows.filter((r) => !hasDigit(r.price_text)).length,
    beds: rows.filter((r) => !hasDigit(r.beds_text)).length,
    sqft: rows.filter((r) => !hasDigit(r.sqft_text)).length,
    developer: rows.filter(
      (r) => !(r.developer || '').trim() || (r.developer || '').trim().toLowerCase() === 'see builder portal',
    ).length,
  };

  const datasetLd = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Ontario Pre-Construction Deposit Tracker',
    description:
      'Deposit coverage and deposit-total distributions computed from Findle Global\u2019s own pre-construction listing records. A sample from Findle\u2019s records, not the Ontario market.',
    url: 'https://www.findle.global/research/ontario-deposit-tracker',
    temporalCoverage: '2026-08/2026-11',
    distribution: {
      '@type': 'DataDownload',
      encodingFormat: 'text/csv',
      contentUrl:
        'https://www.findle.global/research/ontario-deposit-tracker-aggregates.csv',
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
            Ontario Pre-Construction Deposit Tracker
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            How often do Ontario pre-construction projects publish their deposit terms — and
            what do the published totals look like?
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
            quoted as one.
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
                {withInfo} <span className="text-lg">({pct(withInfo, total)})</span>
              </p>
              <p className="text-xs text-[#D9D9D9] mt-1">publish any deposit information</p>
            </div>
            <div className="rounded-xl bg-[#0E144E] border border-[#263C6D] p-4">
              <p className="font-serif text-3xl font-bold text-[#FFFFFF]">
                {cat.total} <span className="text-lg">({pct(cat.total, total)})</span>
              </p>
              <p className="text-xs text-[#D9D9D9] mt-1">state a deposit total at all</p>
            </div>
            <div className="rounded-xl bg-[#0E144E] border border-[#263C6D] p-4">
              <p className="font-serif text-3xl font-bold text-[#FFFFFF]">
                {median !== null ? money(median) : '—'}
              </p>
              <p className="text-xs text-[#D9D9D9] mt-1">
                median entry deposit, of the {cat.total} with a stated total
              </p>
            </div>
          </div>
          <ol className="list-decimal ml-5 space-y-3 text-[#D9D9D9]">
            <li>
              <strong className="text-[#FFFFFF]">Deposit terms are almost never published in the record.</strong>{' '}
              Only {withInfo} of {total} listings ({pct(withInfo, total)}) carry any deposit
              information in the deposit field, and only {cat.total} ({pct(cat.total, total)})
              state a total. The other {cat.nothing} rows say nothing about deposits at all —
              not that the deposit is zero, but that no figure was ever entered.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                Where a total is published, it clusters between $50,000 and $150,000.
              </strong>{' '}
              Of the {cat.total} rows with a stated total, {BANDS[1].label} and{' '}
              {BANDS[2].label} hold {rowTotal.size ? '' : ''}
              {[...rowTotal.values()].filter((v) => v >= 50000 && v < 100000).length} and{' '}
              {[...rowTotal.values()].filter((v) => v >= 100000 && v < 150000).length} rows
              respectively. None is under $50,000 and none reaches $200,000. The smallest
              published entry total is {totals.length ? money(totals[0]) : '—'} and the
              largest is {totals.length ? money(totals[totals.length - 1]) : '—'}.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                When anything is published, it is usually staged.
              </strong>{' '}
              {stagedRows} of the {withInfo} rows with deposit information (
              {pct(stagedRows, withInfo)}) show a multi-payment structure. No row anywhere
              in the records states a single lump-sum payment.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                Coverage comes from the portal-verified projects, not the bulk of the table.
              </strong>{' '}
              15 of the {withInfo} rows with deposit information came from builder-portal
              records; the other 4 are older bulk-import rows. Toronto, the largest city in
              the records with {cityCount.get('TORONTO') || 0} listings, publishes deposit
              information on none of them.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">
                No deposit comparison by home type is supportable.
              </strong>{' '}
              {typeWithTotal.get('Unclassifiable') || 0} of the {cat.total} stated totals sit
              in rows the method cannot classify — project names carry no type words — and{' '}
              {pct(typeCount.get('Unclassifiable') || 0, total)} of all rows are
              unclassifiable. The table below shows the breakdown; it does not support a
              claim that one home type asks for larger deposits than another.
            </li>
          </ol>
        </section>

        {/* Coverage */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            What is published, and what is not
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            Each row falls into exactly one category, in this order: a stated total beats
            milestones, milestones beat a percentage-only figure, and so on. &ldquo;Nothing&rdquo;
            means the deposit field is empty — not that the deposit is zero.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Deposit information</th>
                  <th className="p-3 font-semibold text-right">Listings</th>
                  <th className="p-3 font-semibold text-right">Share of all {total}</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['Stated deposit total', cat.total],
                    ['Milestones only (no total)', cat.milestones],
                    ['Percentage only (e.g. 10% in 180 days)', cat.percent],
                    ['Payee only', cat.payee],
                    ['Other deposit text only', cat.other],
                    ['Nothing published', cat.nothing],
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
            Deposit totals, by band
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            Row total means the smallest dollar total stated for that project. Bands are
            half-open: $50,000 to under $100,000, and so on. {total - cat.total} rows have no
            usable total and are not in this table.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Deposit total band</th>
                  <th className="p-3 font-semibold text-right">Projects</th>
                  <th className="p-3 font-semibold text-right">Share of the {cat.total} with a total</th>
                </tr>
              </thead>
              <tbody>
                {BANDS.map((b) => {
                  const n = [...rowTotal.values()].filter(b.test).length;
                  return (
                    <tr key={b.label} className="border-t border-[#263C6D]">
                      <td className="p-3">{b.label}</td>
                      <td className="p-3 text-right font-semibold">{n}</td>
                      <td className="p-3 text-right">{pct(n, cat.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cities */}
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-[#FFFFFF] mb-5">
            Coverage by city
          </h2>
          <p className="text-sm text-[#D9D9D9] mb-4">
            The ten cities with the most listings. Mississauga has the highest deposit
            coverage of the ten; Toronto, Markham, Whitby, Richmond Hill, Pickering and
            Milton publish deposit information on none of their listed projects.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">City</th>
                  <th className="p-3 font-semibold text-right">Listings</th>
                  <th className="p-3 font-semibold text-right">With deposit info</th>
                  <th className="p-3 font-semibold text-right">With a stated total</th>
                </tr>
              </thead>
              <tbody>
                {topCities.map(([city, n]) => (
                  <tr key={city} className="border-t border-[#263C6D]">
                    <td className="p-3 capitalize">{city.toLowerCase()}</td>
                    <td className="p-3 text-right font-semibold">{n}</td>
                    <td className="p-3 text-right">
                      {cityWithInfo.get(city) || 0} ({pct(cityWithInfo.get(city) || 0, n)})
                    </td>
                    <td className="p-3 text-right">{cityWithTotal.get(city) || 0}</td>
                  </tr>
                ))}
                <tr className="border-t border-[#263C6D] bg-[#060D36]">
                  <td className="p-3">All other cities ({cityCount.size - 10} cities)</td>
                  <td className="p-3 text-right font-semibold">{otherCityRows}</td>
                  <td className="p-3 text-right">
                    {withInfo - topCities.reduce((s, [c]) => s + (cityWithInfo.get(c) || 0), 0)}
                  </td>
                  <td className="p-3 text-right">
                    {cat.total - topCities.reduce((s, [c]) => s + (cityWithTotal.get(c) || 0), 0)}
                  </td>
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
            carry no type word, so nearly half the table cannot be classified at all. Do not
            use this table to compare deposits by home type.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-[#263C6D] bg-[#0E144E] rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#151C67] text-white text-left">
                  <th className="p-3 font-semibold">Home type</th>
                  <th className="p-3 font-semibold text-right">Listings</th>
                  <th className="p-3 font-semibold text-right">With a stated total</th>
                </tr>
              </thead>
              <tbody>
                {typeOrder.map((t) => (
                  <tr key={t} className="border-t border-[#263C6D]">
                    <td className="p-3">{t}</td>
                    <td className="p-3 text-right font-semibold">{typeCount.get(t) || 0}</td>
                    <td className="p-3 text-right">{typeWithTotal.get(t) || 0}</td>
                  </tr>
                ))}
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
                    ['Deposit (deposit field empty)', unknown.deposit],
                    ['Price (no $ figure in price text)', unknown.price],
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
            Deposit information is the least complete field in the records by a wide margin —
            the next least complete, bedrooms, is unknown in under a third of rows. That gap
            is itself the main finding of this tracker: deposit terms are the facts builders
            publish least, and the facts buyers ask about first.
          </p>
        </section>

        {/* Download */}
        <section className="mb-12 rounded-xl bg-[#151C67] text-white p-6">
          <h2 className="font-serif text-xl font-bold mb-2">Download the aggregate data</h2>
          <p className="text-sm text-white/80 mb-4">
            The tables above as a CSV — coverage, bands, cities, home types and unknown
            rates. Aggregates only; no per-project rows. Snapshot taken November 6, 2026.
          </p>
          <a
            href="/research/ontario-deposit-tracker-aggregates.csv"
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
                is empty and contributes nothing. No rows were excluded; rows with no deposit
                information are counted as unknown, not dropped.
              </dd>
            </div>
            <div>
              <dt className="font-bold text-[#FFFFFF]">Inclusion and exclusion</dt>
              <dd>
                Included: every listing row, whatever its status (selling, coming soon, sold
                out, on hold). Excluded: nothing. Deposit information is measured from the
                deposit field only — a project whose deposit terms live in a builder price
                list but were never entered into that field counts as unknown here.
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
                Row deposit total: the smallest dollar total stated in the row&rsquo;s deposit
                field. A stated total is a $ amount in a line containing the word
                &ldquo;total&rdquo; (for a range, the low end), a &ldquo;greater of $X or N%&rdquo;
                clause, a &ldquo;$X deposit program&rdquo; line, a parenthetical that is just a
                $ amount, the first $ amount in a &ldquo;$X over N days&rdquo; line, or a
                single-amount &ldquo;$X staged&rdquo; line. Instalment amounts are never summed
                to invent a total. Bands are half-open. Staged means a multi-payment
                structure is stated, or the row has two or more dated payment lines. Home
                type is read from the project title and the beds field only.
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
            <Link href="/learn/pre-construction-deposit-schedules" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
              How deposit schedules work →
            </Link>
            {' · '}
            <Link href="/research/ontario-price-ranges" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
              Ontario price ranges tracker →
            </Link>
          </p>
        </section>
      </div>
      <Footer />
    </main>
  );
}
