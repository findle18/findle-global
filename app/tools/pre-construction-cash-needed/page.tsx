import Link from 'next/link';
import Footer from '../../components/Footer';
import type { Metadata } from 'next';
import { supabase } from '../../../lib/supabase';
import {
  ontarioLandTransferTaxCents,
  firstTimeBuyerRebateCents,
  hstRebate,
  dollarsToCents,
  formatCentsCAD,
  parsePriceCents,
  parsePriceBasis,
  type PriceBasis,
} from '../../../lib/finance';
import CashNeededCalculator, { type ProjectPrefill } from './CashNeededCalculator';

// Indexable tool page (crawlable explanatory text + worked example in the
// initial HTML). NOT added to app/sitemap.ts — the sitemap is reconciled
// separately in review.
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Pre-Construction Cash Needed Calculator | Findle',
    description:
      'Work out the full cash a pre-construction purchase needs before closing: deposit, land transfer tax, legal, development charges and a reserve. Try it now.',
    alternates: {
      canonical: 'https://www.findle.global/tools/pre-construction-cash-needed',
    },
    // D4: twitter block carried explicitly — a child twitter object replaces
    // the root's wholesale, so the dynamic OG image is the twitter:image too
    // (otherwise it stays og-share.jpg). Static image, so the bare path.
    twitter: {
      card: 'summary_large_image',
      title: 'Pre-Construction Cash Needed Calculator | Findle',
      description:
        'Work out the full cash a pre-construction purchase needs before closing: deposit, land transfer tax, legal, development charges and a reserve. Try it now.',
      images: ['/tools/pre-construction-cash-needed/opengraph-image'],
    },
  };
}

function fmt(cents: number): string {
  return formatCentsCAD(cents);
}

// ---------------------------------------------------------------------------
// Deposit prefill parsing (server-side, from the listing row's deposit_list).
// The list is free text, so parsing is deliberately conservative: a total is
// only claimed when the line literally says "$X total" or "($XK)"; a range
// ("$80,000–$110,000 total") is reported as a range, never collapsed to a
// single number; "greater of $X or 10%" lines are minimums, not totals.
// ---------------------------------------------------------------------------
interface DepositPrefill {
  options: { label: string; totalCents: number }[];
  range: { lowCents: number; highCents: number; label: string } | null;
  hasData: boolean;
}

function parseDepositPrefill(lines: string[] | null): DepositPrefill {
  const out: DepositPrefill = { options: [], range: null, hasData: false };
  if (!lines || lines.length === 0) return out;
  out.hasData = true;
  const seen = new Set<number>();
  for (const raw of lines) {
    const line = (raw || '').trim();
    if (!line || /greater of/i.test(line)) continue; // minimum, not a total
    const range = line.match(/\$([\d,]+(?:\.\d+)?)\s*[–—-]\s*\$([\d,]+(?:\.\d+)?)\s*total/i);
    if (range) {
      out.range = {
        lowCents: Math.round(parseFloat(range[1].replace(/,/g, '')) * 100),
        highCents: Math.round(parseFloat(range[2].replace(/,/g, '')) * 100),
        label: line,
      };
      continue;
    }
    const single = line.match(/\$([\d,]+(?:\.\d+)?)\s*total/i);
    if (single) {
      const totalCents = Math.round(parseFloat(single[1].replace(/,/g, '')) * 100);
      if (totalCents > 0 && !seen.has(totalCents)) {
        seen.add(totalCents);
        out.options.push({ label: line, totalCents });
      }
      continue;
    }
    const kTotal = line.match(/\$([\d.]+)\s*K\s*total/i);
    if (kTotal) {
      const totalCents = Math.round(parseFloat(kTotal[1]) * 1000 * 100);
      if (totalCents > 0 && !seen.has(totalCents)) {
        seen.add(totalCents);
        out.options.push({ label: line, totalCents });
      }
      continue;
    }
    const parenK = line.match(/\(\s*\$([\d.]+)\s*K\s*\)/i);
    if (parenK) {
      const totalCents = Math.round(parseFloat(parenK[1]) * 1000 * 100);
      if (totalCents > 0 && !seen.has(totalCents)) {
        seen.add(totalCents);
        out.options.push({ label: line, totalCents });
      }
    }
  }
  return out;
}

async function loadPrefill(projectParam: string | undefined): Promise<ProjectPrefill | null> {
  if (!projectParam) return null;
  const id = projectParam.replace(/^c21-/, '').trim();
  if (!id) return null;
  const { data, error } = await supabase
    .from('c21_portal_listings')
    .select('id, slug, title, price_text, deposit_list, city, developer')
    .eq('id', id)
    .single();
  if (error || !data) return null;
  const priceCents = parsePriceCents(data.price_text);
  const basis: PriceBasis = parsePriceBasis(data.price_text);
  const dep = parseDepositPrefill(data.deposit_list as string[] | null);
  return {
    id: data.id as string,
    slug: (data.slug as string) || null,
    title: (data.title as string) || 'Project',
    city: (data.city as string) || null,
    developer: (data.developer as string) || null,
    priceText: (data.price_text as string) || null,
    priceCents,
    basis,
    depositOptions: dep.options,
    depositRange: dep.range,
    hasDepositData: dep.hasData,
  };
}

// ---------------------------------------------------------------------------
// Worked example — North Gate Trails 30' detached (verified, F02 log Nov 2026):
// $799,990 net of HST rebate; 20% down $159,998; $100,000 deposit staged
// to 150 days, payee Estates of Northgate Inc.; closing costs capped
// $8,500 + HST; tentative closings from Oct 2027. Computed here with
// lib/finance (same functions the calculator uses) and independently
// hand-checked:
//   LTT $12,474.80 − FTB $4,000 = $8,474.80; legal $2,000;
//   dev cap $8,500 × 1.13 = $9,605.00; closing cash $20,079.80;
//   planned down $159,998.00; deposits credited $100,000.00 (inside the
//   down payment, never added on top); remaining down $59,998.00;
//   closing-day cash $80,077.80; total purchase cash $180,077.80;
//   total cash to plan for $185,077.80 (reserve included).
// ---------------------------------------------------------------------------
const EXAMPLE_PRICE_CENTS = dollarsToCents(799990);
const EXAMPLE_LTT_CENTS = ontarioLandTransferTaxCents(EXAMPLE_PRICE_CENTS);
const EXAMPLE_FTB_CENTS = firstTimeBuyerRebateCents(EXAMPLE_LTT_CENTS);
const EXAMPLE_LTT_NET_CENTS = EXAMPLE_LTT_CENTS - EXAMPLE_FTB_CENTS;
const EXAMPLE_LEGAL_CENTS = 200000; // $2,000 estimate, same as /api/cost-estimate
const EXAMPLE_DEV_CENTS = Math.round(850000 * 1.13); // $8,500 + HST
const EXAMPLE_HST = hstRebate(EXAMPLE_PRICE_CENTS, 'net'); // $0 additional
const EXAMPLE_CLOSING_CENTS =
  EXAMPLE_LTT_NET_CENTS + EXAMPLE_LEGAL_CENTS + EXAMPLE_DEV_CENTS;
const EXAMPLE_DEPOSIT_CENTS = 10000000; // $100,000
const EXAMPLE_PLANNED_DOWN_CENTS = dollarsToCents(159998); // 20% of $799,990
const EXAMPLE_REMAINING_DOWN_CENTS = EXAMPLE_PLANNED_DOWN_CENTS - EXAMPLE_DEPOSIT_CENTS;
const EXAMPLE_CLOSING_DAY_CENTS = EXAMPLE_REMAINING_DOWN_CENTS + EXAMPLE_CLOSING_CENTS;
const EXAMPLE_PURCHASE_CASH_CENTS = EXAMPLE_PLANNED_DOWN_CENTS + EXAMPLE_CLOSING_CENTS;
const EXAMPLE_RESERVE_CENTS = 500000; // $5,000 example buffer
const EXAMPLE_TOTAL_CENTS = EXAMPLE_PURCHASE_CASH_CENTS + EXAMPLE_RESERVE_CENTS;

function Cite({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] underline-offset-2 hover:text-[#42E5F7]"
    >
      Source: {label}
    </a>
  );
}

export default async function CashNeededPage({
  searchParams,
}: {
  searchParams?: Promise<{ project?: string | string[] }>;
}) {
  const sp = (await searchParams) || {};
  const projectParam = Array.isArray(sp.project) ? sp.project[0] : sp.project;
  const prefill = await loadPrefill(projectParam);

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
      <div className="max-w-4xl mx-auto px-6 py-12">
        <nav className="text-[13px] text-[#9A9CA8] mb-6">
          <Link href="/" className="hover:text-[#FFFFFF]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/tools/deposit-schedule" className="hover:text-[#FFFFFF]">Tools</Link>
          <span className="mx-2">/</span>
          <span className="text-[#FFFFFF] font-semibold">Cash needed</span>
        </nav>

        <div className="text-[11px] font-bold tracking-[0.24em] uppercase text-[#FFFFFF] mb-3">
          Free tool
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl text-[#FFFFFF] mb-4">
          How much cash do you actually need before closing?
        </h1>
        <p className="text-[15px] text-[#D9D9D9] mb-6 max-w-2xl leading-relaxed">
          The deposit is only the first part. Before you get the keys you also
          need closing cash — land transfer tax, legal fees, development
          charges — plus a reserve for the things nobody can price in advance.
          This tool adds all three buckets together, so the number you plan
          around is the full cash needed, not just the deposit.
        </p>

        <div className="rounded-2xl border-2 border-[#42E5F7] bg-[#42E5F7]/10 p-5 mb-10">
          <p className="text-[15px] font-bold text-[#FFFFFF]">
            Deposits are not the full cash needed.
          </p>
          <p className="mt-1 text-sm text-[#D9D9D9] leading-relaxed">
            On a typical pre-construction purchase the cash due at closing is
            thousands — often tens of thousands — on top of the deposit. In the
            worked example below, the planned down payment is $159,998 (20%),
            the $100,000 deposit is credited inside it, and the cash to plan
            for is $185,077.80: $85,077.80 more than the deposit alone.
          </p>
        </div>

        <CashNeededCalculator prefill={prefill} />

        {/* Worked example — server-rendered, in the initial HTML */}
        <h2 className="font-serif text-2xl text-[#FFFFFF] mt-14 mb-3">
          Worked example: North Gate Trails, 30&prime; detached
        </h2>
        <p className="text-[15px] text-[#D9D9D9] mb-6 max-w-2xl leading-relaxed">
          A real, verified project — not a hypothetical. North Gate Trails by
          Lakeview Homes, North Ajax. 30&prime; detached from{' '}
          <strong>$799,990 net of the HST rebate</strong> (builder price list,
          Nov 3, 2026). Deposit $100,000 staged to 150 days, cheques to
          Estates of Northgate Inc. Closing costs capped at $8,500 + HST.
          Tentative closings from October 2027. First-time buyer, so the
          $4,000 land transfer tax refund applies.{' '}
          <Link
            href="/projects/north-gate-trails-ajax"
            className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2"
          >
            See the North Gate Trails listing
          </Link>
          .
        </p>
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-3xl overflow-hidden mb-4">
          <table className="w-full text-[14px]">
            <tbody>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4 font-semibold">Planned total down payment (20%)</td>
                <td className="p-4 text-right font-bold">{fmt(EXAMPLE_PLANNED_DOWN_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">Deposit — staged to 150 days (credited inside the down payment)</td>
                <td className="p-4 text-right font-bold">{fmt(EXAMPLE_DEPOSIT_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4 font-semibold">Remaining down payment at closing</td>
                <td className="p-4 text-right font-bold">{fmt(EXAMPLE_REMAINING_DOWN_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">Land transfer tax (Ontario, on $799,990)</td>
                <td className="p-4 text-right">{fmt(EXAMPLE_LTT_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">First-time buyer LTT refund</td>
                <td className="p-4 text-right text-[#FFFFFF]">−{fmt(EXAMPLE_FTB_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4 font-semibold">Land transfer tax, net</td>
                <td className="p-4 text-right font-bold">{fmt(EXAMPLE_LTT_NET_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">Legal + disbursements (estimate)</td>
                <td className="p-4 text-right">{fmt(EXAMPLE_LEGAL_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">Development charges / levies (builder cap $8,500 + HST)</td>
                <td className="p-4 text-right">{fmt(EXAMPLE_DEV_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">Interim occupancy</td>
                <td className="p-4 text-right">$0.00 — freehold detached, no interim occupancy</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">HST — additional rebate</td>
                <td className="p-4 text-right">{fmt(EXAMPLE_HST.rebateCents)} — price already net of the rebate</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4 font-semibold">Closing costs</td>
                <td className="p-4 text-right font-bold">{fmt(EXAMPLE_CLOSING_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4 font-semibold">Projected closing-day cash</td>
                <td className="p-4 text-right font-bold">{fmt(EXAMPLE_CLOSING_DAY_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4 font-semibold">Total planned purchase cash (excludes reserve)</td>
                <td className="p-4 text-right font-bold">{fmt(EXAMPLE_PURCHASE_CASH_CENTS)}</td>
              </tr>
              <tr className="border-b border-[#263C6D]">
                <td className="p-4">Reserve (example buffer — your choice, not a rule)</td>
                <td className="p-4 text-right">{fmt(EXAMPLE_RESERVE_CENTS)}</td>
              </tr>
              <tr className="bg-[#151C67] text-white">
                <td className="p-4 font-bold">Total cash to plan for, reserve included</td>
                <td className="p-4 text-right font-bold text-[#42E5F7]">{fmt(EXAMPLE_TOTAL_CENTS)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-[13px] text-[#9A9CA8] leading-relaxed mb-10">
          HST check: the price is already net of the HST rebate, so no further
          rebate applies (rebate $0.00 — never calculate a rebate from a price
          already net of it). The $5,000 reserve is an example buffer, not a
          rule — set your own in the calculator above. Figures checked
          November 6, 2026; the builder&apos;s terms can change — confirm
          against the agreement before signing.
        </p>

        <h2 className="font-serif text-2xl text-[#FFFFFF] mb-3">What counts as cash needed</h2>
        <div className="space-y-4 text-[15px] text-[#D9D9D9] leading-relaxed mb-10 max-w-2xl">
          <p>
            <strong className="text-[#FFFFFF]">1. The down payment — deposits included.</strong>{' '}
            Enter the total down payment you plan. The deposit, paid in
            instalments during construction and held in trust, is credited
            toward it — it is the largest single cash item, and the only one
            most buyers plan for. What is left of the down payment after the
            deposits is still due at closing.
          </p>
          <p>
            <strong className="text-[#FFFFFF]">2. Closing cash.</strong> Due at
            final closing, on top of the deposit: Ontario land transfer tax
            (less the first-time buyer refund of up to $4,000, where eligible),
            legal fees and disbursements, development charges and levies
            (capped by some builders, uncapped by others), and HST where the
            price is not already net of the rebate. Interim-occupancy fees
            apply to condos between occupancy and final closing; freehold
            homes have no interim occupancy.
          </p>
          <p>
            <strong className="text-[#FFFFFF]">3. A reserve.</strong> Appraisal
            shortfalls, moving costs, and the first months of ownership do not
            fit in a formula. Hold a buffer you choose — the tool defaults to
            $5,000 as an example only.
          </p>
          <p>
            <strong className="text-[#FFFFFF]">The HST basis matters.</strong>{' '}
            Ontario&apos;s enhanced HST relief is three separate streams, and
            their maxima do not add together: the all-buyer enhanced relief
            (up to $130,000 combined, agreements April 1, 2026 – March 31,
            2027), the federal first-time buyer GST rebate (up to $50,000),
            and the Ontario first-time buyer provincial rebate (up to $80,000).
            A price already net of the rebate has no further rebate to claim.
            A price with HST on top can carry a large HST bill at closing,
            partly offset by the rebate. Confirm the basis with the builder —
            the calculator warns you when it is not stated.
          </p>
        </div>

        <h2 className="font-serif text-2xl text-[#FFFFFF] mb-3">Assumptions and limits</h2>
        <ul className="list-disc pl-6 space-y-2 text-[14px] text-[#D9D9D9] leading-relaxed mb-10 max-w-2xl">
          <li>Land transfer tax at the 2026 Ontario marginal rates (0.5% to $55,000; 1% to $250,000; 1.5% to $400,000; 2% to $2,000,000; 2.5% above). First-time buyer refund up to $4,000.</li>
          <li>Legal + disbursements default $2,000 — an estimate, not a quote. Your lawyer&apos;s fee may differ.</li>
          <li>Development charges and levies are builder- and project-specific. Where the builder has not published a figure, this tool shows &ldquo;not published&rdquo; and excludes it from the total rather than guessing zero.</li>
          <li>Where the price basis is not stated, the tool assumes HST is charged on top of the price and says so — confirm with the builder.</li>
          <li>CMHC mortgage insurance (where the down payment is under 20%) is usually added to the mortgage, not paid in cash at closing, so it is not in this total.</li>
          <li>This is an educational estimate, not mortgage qualification and not legal or tax advice. Confirm every figure with your lawyer and mortgage professional before you sign. <Cite href="https://www.ontario.ca/document/land-transfer-tax/calculating-land-transfer-tax" label="Ontario — calculating land transfer tax" /> <Cite href="https://www.ontario.ca/document/land-transfer-tax/land-transfer-tax-refunds-first-time-homebuyers" label="Ontario — LTT refunds for first-time homebuyers" /></li>
        </ul>

        <h2 className="font-serif text-2xl text-[#FFFFFF] mb-4">Keep reading</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-12">
          <Link href="/learn/pre-construction-deposit-schedules" className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors">
            <div className="font-bold text-[#FFFFFF] mb-1">Deposit schedules, explained</div>
            <p className="text-[13px] text-[#9A9CA8]">How staged deposits work, standard vs accelerated, and how to plan the cash.</p>
          </Link>
          <Link href="/learn/pre-construction-closing-costs-ontario" className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors">
            <div className="font-bold text-[#FFFFFF] mb-1">Closing costs in Ontario</div>
            <p className="text-[13px] text-[#9A9CA8]">The full closing-cost checklist, with real builder caps and worked examples.</p>
          </Link>
          <Link href="/learn/interim-occupancy-vs-final-closing" className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors">
            <div className="font-bold text-[#FFFFFF] mb-1">Interim occupancy vs final closing</div>
            <p className="text-[13px] text-[#9A9CA8]">What you pay between occupancy and title transfer, and what changes at closing.</p>
          </Link>
          <Link href="/tools/deposit-schedule" className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors">
            <div className="font-bold text-[#FFFFFF] mb-1">Deposit schedule builder</div>
            <p className="text-[13px] text-[#9A9CA8]">Build a dated, dollar-by-dollar deposit calendar from the builder&apos;s milestones.</p>
          </Link>
        </div>

        <p className="text-[12px] text-[#9A9CA8] leading-relaxed">
          Figures checked November 6, 2026. Author: Findle Global Editorial
          Team. Prices, incentives and closing dates change — verify against
          the builder&apos;s price list before an offer.
        </p>
      </div>
      <Footer />
    </main>
  );
}
