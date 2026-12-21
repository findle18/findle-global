// app/finance/page.tsx — Findle Finance canonical hub (server).
// Grand landing page (Sam, Nov 27): hero with the monthly payment
// calculator usable immediately (lead magnet), dashboard number cards,
// residential + commercial mortgage service buttons, journey explainer,
// tool cards, saved plans, educational answers and the professional
// introduction section (provider configured —
// lib/finance-provider.ts: Nidhi Sharma, Mortgage Alliance, FSRA
// Brokerage Licence #10530). One H1. Public and indexable;
// individual result states live client-side on /finance/test-my-purchase.

import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import Footer from '../components/Footer';
import SavedPlans from '../components/finance/SavedPlans';
import FinanceDashboard from '../components/finance/FinanceDashboard';
import IntroductionRequestForm from '../components/finance/IntroductionRequestForm';
import FinanceHubViewTracker from '../components/finance/FinanceHubViewTracker';
import FinancePath from '../components/finance/FinancePath';
import FinanceCtaRow from '../components/finance/FinanceCtaRow';
import FinanceViewTracker from '../components/finance/FinanceViewTracker';
import MonthlyPaymentCalculator from './monthly-payment/MonthlyPaymentCalculator';
import FinanceSearch from '../components/finance/FinanceSearch';
import FinanceBot from '../components/finance/FinanceBot';
import LiveRatesStrip from '../components/finance/LiveRatesStrip';
import RatehubRatesWidget from '../components/finance/RatehubRatesWidget';
import {
  FINANCE_TOOLS,
  RESIDENTIAL_SERVICES,
  SERVICE_SUBS,
  serviceHref,
} from '../components/finance/finance-search-data';
import {
  FINANCE_PROVIDER,
  MORTGAGE_SERVICE_OPTIONS,
  NIDHI_WHATSAPP_URL,
  RELATIONSHIP_DISCLOSURE,
} from '../../lib/finance-provider';
import { EXAMPLE_RATE_PCT, EXAMPLE_AMORT_YEARS } from '../../lib/finance-assumptions';

export const metadata: Metadata = {
  title: 'Findle Finance — Know Your Numbers | Findle',
  description:
    'Deposits, closing cash and monthly ownership estimates for Ontario pre-construction homes, plus mortgage introductions to Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Planning estimates only — never an offer.',
  alternates: { canonical: 'https://www.findle.global/finance' },
  openGraph: {
    title: 'Findle Finance — Know Your Numbers | Findle',
    description:
      'Deposits, closing cash and monthly ownership estimates for Ontario pre-construction homes, plus mortgage introductions to Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Planning estimates only — never an offer.',
    url: 'https://www.findle.global/finance',
    type: 'website',
    siteName: 'Findle',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Findle Finance — Know Your Numbers | Findle',
    description:
      'Deposits, closing cash and monthly ownership estimates for Ontario pre-construction homes, plus mortgage introductions to Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Planning estimates only — never an offer.',
  },
};

const TOOLS = [
  {
    title: '60-second readiness check',
    desc: 'Income, down payment, debts and timeline → an indicative range and, with consent, an introduction to Nidhi.',
    href: '/finance/readiness?source=finance-hub',
    cta: 'Can I afford this? →',
    primary: true,
  },
  {
    title: 'Test My Purchase',
    desc: 'Deposits, down payment, closing cash and monthly ownership for one project.',
    href: '/finance/test-my-purchase',
    cta: 'Test my purchase →',
    primary: true,
  },
  {
    title: "Start from your home's value",
    desc: 'Own a home? See an asking-price range from comparable active listings before any contact — only with 8+ comparables, otherwise no number.',
    href: '/home-evaluation',
    cta: 'Open my Home Report →',
    primary: false,
  },
  {
    title: 'Investment snapshot',
    desc: 'Monthly cash-flow scenario from your own rent, cost and rate assumptions — never a forecast or promised return.',
    href: '/finance/investment-snapshot',
    cta: 'Run my snapshot →',
    primary: false,
  },
  {
    title: 'Monthly Payment calculator',
    desc: 'Price, down payment, your rate, amortization — your monthly mortgage payment, plus the full amortization table.',
    href: '/finance/monthly-payment',
    cta: 'Calculate my payment →',
    primary: false,
  },
  {
    title: 'Affordability calculator',
    desc: 'Your income and costs → the price range to shop in. A planning estimate, never an approval.',
    href: '/finance/affordability',
    cta: 'Check what I can plan for →',
    primary: false,
  },
  {
    title: 'Land Transfer Tax calculator',
    desc: 'Ontario LTT, first-time buyer rebate and Toronto municipal tax on any price.',
    href: '/finance/land-transfer-tax',
    cta: 'Calculate land transfer tax →',
    primary: false,
  },
  {
    title: 'Minimum Down Payment calculator',
    desc: 'The minimum down payment on any Ontario price — same rule for first‑time and repeat buyers.',
    href: '/finance/minimum-down-payment',
    cta: 'Find my minimum →',
    primary: false,
  },
  {
    title: 'CMHC Insurance calculator',
    desc: 'The mortgage default insurance premium on your price and down payment, total mortgage included.',
    href: '/finance/cmhc-insurance',
    cta: 'Calculate my premium →',
    primary: false,
  },
  {
    title: 'Deposit schedule builder',
    desc: 'Turn a builder’s deposit milestones into a dated payment calendar.',
    href: '/tools/deposit-schedule',
    cta: 'Build a schedule →',
    primary: false,
  },
  {
    title: 'Closing cash needed',
    desc: 'Down payment balance, land transfer tax, legal fees and levies at closing.',
    href: '/tools/pre-construction-cash-needed',
    cta: 'Estimate closing cash →',
    primary: false,
  },
  {
    title: 'Compare projects',
    desc: 'Line up two or three projects on the same finance rows.',
    href: '/tools/pre-construction-comparison',
    cta: 'Compare projects →',
    primary: false,
  },
  {
    title: 'Get mortgage help',
    desc: 'Purchase, renewal, refinance or commercial — talk to Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance (FSRA Brokerage Licence #10530).',
    href: '#mortgage-help',
    cta: 'Get mortgage help →',
    primary: false,
  },
];

const JOURNEY = [
  { step: '1', title: 'Choose a project', desc: 'Prices and deposits come from what the builder published — nothing is invented.' },
  { step: '2', title: 'Build a plan', desc: 'Your funds, down payment, rate and monthly costs — no login needed.' },
  { step: '3', title: 'Review next steps', desc: 'Your next milestone, cash to close and monthly estimate — then save or compare.' },
];

const ANSWERS: { q: string; a: string }[] = [
  {
    q: 'Deposits vs down payments — what’s the difference?',
    a: 'Deposits are the staged payments you make to the builder before closing (at signing, 30 days, 120 days, and so on). They are part of your down payment, not extra on top of it: at closing you pay the balance of the planned down payment, minus the deposits already credited.',
  },
  {
    q: 'What is occupancy vs final closing?',
    a: 'Occupancy (interim occupancy, for condos) is when you can move in and start paying occupancy fees; final closing is when title transfers and your mortgage starts. For freehold homes there is usually a single closing date. Both dates matter because deposits fall due before either one.',
  },
  {
    q: 'What is an appraisal gap?',
    a: 'If the home appraises below the price you agreed to pay, a lender may fund less than you planned — the difference is cash you would need to cover at closing. The Closing Shield shows this as an illustrative scenario (appraisal −5% / −10% with an explicitly illustrative 80% funding cap). It is not a lender commitment.',
  },
  {
    q: 'What if rates change before closing?',
    a: 'A higher rate raises the monthly mortgage payment on the same mortgage amount. The Closing Shield recomputes your monthly estimate at +1 and +2 percentage points so you can see the effect before you commit. Rate assumptions here are illustrative planning figures, never a live offer.',
  },
  {
    q: 'Should I get a financing review?',
    a: 'Yes — before you sign, and again before closing. A planning estimate is not a pre-approval. A financing review checks the real numbers against a lender’s current requirements, and a lawyer reviews the agreement. Findle Finance plans are built for that conversation, not instead of it.',
  },
  {
    q: 'How much down payment do I need in Ontario?',
    a: 'For an eligible owner-occupied home: $500,000 or less — 5%; above $500,000 and below $1.5 million — 5% of the first $500,000, plus 10% of the remaining amount; $1.5 million or more — 20%. These rules apply to both first-time and repeat buyers, subject to lender and mortgage-insurance eligibility. The full breakdown, including where a down payment can come from and the CMHC premium, is in “Down payments, plainly” below.',
  },
  {
    q: 'What is CMHC mortgage default insurance?',
    a: 'Mortgage default insurance is required on every mortgage with less than 20% down. The premium is a percentage of the mortgage amount — 4.00% at 5–9.99% down, 3.10% at 10–14.99%, 2.80% at 15–19.99% — and is typically added to the mortgage, not paid upfront. At 20% or more down, no insurance is required. (Ratehub.ca, checked November 27, 2026.)',
  },
];

export default async function FinanceHubPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const serviceParam = typeof sp.service === 'string' ? sp.service : undefined;
  // Preselect the intro form's service from ?service= — validated against
  // the same options list the form and the API enforce; anything else is
  // ignored (the form falls back to 'Purchase').
  const initialService =
    serviceParam && (MORTGAGE_SERVICE_OPTIONS as readonly string[]).includes(serviceParam)
      ? serviceParam
      : undefined;
  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <FinanceHubViewTracker />
      <FinanceViewTracker surface="finance-hub" />
      {/* Structured data (SEO/AIO, Nov 27): FAQPage built from the exact
          visible FAQ questions + answers below, plus the WebPage. Schema
          matches visible verified content only — nothing invented. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'WebPage',
                '@id': 'https://www.findle.global/finance',
                url: 'https://www.findle.global/finance',
                name: 'Findle Finance — Know Your Numbers | Findle',
                description:
                  'Deposits, closing cash and monthly ownership estimates for Ontario pre-construction homes, plus mortgage introductions to Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Planning estimates only — never an offer.',
                inLanguage: 'en-CA',
              },
              {
                '@type': 'FAQPage',
                mainEntity: ANSWERS.map((a) => ({
                  '@type': 'Question',
                  name: a.q,
                  acceptedAnswer: { '@type': 'Answer', text: a.a },
                })),
              },
            ],
          }),
        }}
      />
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
        <nav className="type-spec text-[13px] text-[#667085] mb-2" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <span className="text-[#101828] font-semibold">Finance</span>
        </nav>

        {/* Live mortgage rates strip — always visible at the top of the
            page (Sam, Nov 27). Links out to Ratehub's live daily rates;
            no rates are shown here, never invented or scraped. */}
        <LiveRatesStrip />

        {/* Hero — the monthly payment calculator is usable immediately
            (lead magnet, Sam Nov 27): the visitor gets a real answer
            before any pitch. The calculator is prefilled with a clearly
            labelled verified example — $720,000 mortgage at 4.79% for 25
            years = $4,101.90/mo (verified against lib/finance.ts) — and
            every number is changeable. The 4.79% is an example input, not
            a current market rate; no rate is ever presented as live. */}
        <section className="grid lg:grid-cols-2 gap-6 items-start">
          <div>
            <div className="flex items-center gap-3 mb-3">
              {/* Official Findle mark (white background variant) on a white chip.
               *  Supplied by Sam, used as-is. */}
              <span className="block rounded-xl bg-white border border-[#E5E7EB] shadow-sm p-1">
                <Image src="/images/findle-logo-light.jpg" alt="Findle" width={48} height={48} className="h-12 w-12 rounded-lg object-cover" />
              </span>
              <span className="type-caption text-[#101828]">Findle Finance</span>
            </div>
            <h1 className="type-page-title mb-4">
              Know your numbers before you choose your home.
            </h1>
            <p className="type-body text-[16px] text-[#475467] mb-4 leading-relaxed">
              Findle Finance, from Findle Global, Ontario&apos;s pre-construction marketplace:
              explore deposits, estimated ownership costs and the cash you may need at closing.
              Planning estimates from your own assumptions — never an offer, approval or promise.
            </p>
            <FinancePath compact />
            <p className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-4 text-[14px] text-[#475467] leading-relaxed mb-4 mt-4">
              <strong className="text-[#101828]">Example:</strong> a $720,000 mortgage at {EXAMPLE_RATE_PCT}%
              for {EXAMPLE_AMORT_YEARS} years costs <strong className="text-[#101828]"><span className="whitespace-nowrap">$4,101.90 a month</span></strong>.
              The {EXAMPLE_RATE_PCT}% is an example rate, not a current market rate — change any number on the
              right to see your payment.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/finance/readiness?source=finance-hub"
                className="rounded-full bg-[#42E5F7] px-7 py-3.5 text-[#060D36] text-[14px] font-bold hover:bg-[#7DEEF9] transition-colors"
              >
                Can I afford this? 60 seconds →
              </Link>
              <Link
                href="/finance/test-my-purchase"
                className="rounded-full px-7 py-3.5 text-[14px] font-bold transition-colors" style={{ color: '#FFFFFF', backgroundColor: '#0B1533' }}
              >
                Test My Purchase →
              </Link>
              <a
                href="#tools"
                className="rounded-full bg-white border border-[#E5E7EB] px-7 py-3.5 text-[14px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors"
              >
                Explore finance tools
              </a>
            </div>
            <p className="type-spec text-[12px] text-[#667085] mt-3 leading-relaxed">
              No login, name, phone or income needed for a basic estimate. Your plan stays on your
              device unless you choose to save it.
            </p>
            <p className="text-[15px] mt-3">
              <Link href="/home-evaluation" className="font-bold text-[#076B7A] underline underline-offset-4">
                Start from your home&apos;s value — free Home Report →
              </Link>
            </p>
          </div>
          <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-4 sm:p-5">
            <h2 className="font-bold text-[18px] text-[#101828] mb-1">Monthly Payment — try it now</h2>
            <p className="type-spec text-[13px] text-[#667085] mb-3 leading-relaxed">
              Prefilled with the example — change any number. No sign-in needed.
            </p>
            <MonthlyPaymentCalculator
              initialPrice="900,000"
              initialDown="180,000"
              initialRate={String(EXAMPLE_RATE_PCT)}
              initialAmort={String(EXAMPLE_AMORT_YEARS)}
              hideSchedule
              compact
              rateNote="Example rate — replace it with the rate your lender quoted."
            />
          </div>
        </section>

        {/* Find it fast — on-page search + hero-level tool buttons (Sam,
            Nov 27: "how will people search"). The tools are visible the
            moment the page opens, not after scrolling past text. */}
        <section className="mt-4" aria-label="Find a finance tool or service">
          <FinanceSearch />
          <div className="flex flex-wrap gap-3 mt-5">
            {FINANCE_TOOLS.map((t) => (
              <Link
                key={t.title}
                href={t.href}
                className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-5 py-3.5 text-left hover:border-[#42E5F7] transition-colors"
              >
                <span className="block text-[14px] font-bold text-[#101828]">{t.title} →</span>
                <span className="block text-[12px] text-[#667085] mt-0.5">{t.sub}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Nidhi Sharma — licensed provider, her own branding (cream +
            ink + gold) and her real photo (Sam-supplied creative, Nov 27,
            2026). Section sits right after the search strip (moved Nov 27
            evening, Sam: photo must be at the top) — not at the bottom of
            the page. Portrait is a straight crop from her "Hi, I'm Nidhi"
            creative (public/images/nidhi/nidhi-portrait-2026-11-27.jpg) — face
            unaltered, never redrawn. Performance figures from her creative
            were pulled Dec 17, 2026 until a dated source and Mortgage
            Alliance approval are filed. FSRA Brokerage Licence #10530
            stays shown.
            The services line is her creative's wording, visual only —
            the intro form's service list is unchanged. */}
        <section id="mortgage-help" className="mt-14">
          <div className="bg-[#FBF6EC] border border-[#E7DCC3] rounded-3xl shadow-sm p-6 sm:p-8">
            <div className="grid md:grid-cols-[260px_1fr] gap-8">
              <div>
                <Image
                  src="/images/nidhi/nidhi-portrait-2026-11-27.jpg"
                  alt="Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance"
                  width={480}
                  height={600}
                  priority
                  className="rounded-2xl object-cover w-full"
                />
                <p className="font-bold text-[18px] text-[#1C1917] mt-4">Nidhi Sharma</p>
                <p className="text-[13px] text-[#57534E] leading-relaxed">
                  Mortgage Agent, Level 2 · Mortgage Alliance Company of Canada Inc.
                  <br />
                  FSRA Brokerage Licence #10530
                </p>
                <p className="text-[13px] text-[#57534E] mt-5 leading-relaxed">
                  First homes, renewals, refinances and investment mortgages — advice
                  directly from a licensed mortgage agent, introduced through Findle
                  Finance with your consent.
                </p>
              </div>
              <div>
                <h2 className="type-h2 text-2xl sm:text-[28px] text-[#1C1917] mb-3">
                  Hi, I&apos;m Nidhi.
                </h2>
                <p className="type-spec text-[14px] text-[#57534E] leading-relaxed mb-2">
                  For your first home, your renewal, a refinance or your next investment —
                  Nidhi advises you directly. Request an introduction to Nidhi Sharma,{' '}
                  {FINANCE_PROVIDER.representativeRole}, at {FINANCE_PROVIDER.brokerageLegalName}{' '}
                  (trading as {FINANCE_PROVIDER.brokerageTradingName}), FSRA Mortgage Brokerage
                  Licence #{FINANCE_PROVIDER.brokerageLicence}. No purchase plan needed — pick
                  the mortgage service you need below. Mortgage services also live on the{' '}
                  <Link href="/finance/mortgages" className="font-bold text-[#1C1917] underline underline-offset-2">
                    Findle Finance mortgage-services page
                  </Link>
                  .
                </p>
                <p className="type-spec text-[14px] text-[#57534E] leading-relaxed mb-5">
                  {FINANCE_PROVIDER.services.join(' · ')} · {FINANCE_PROVIDER.phone} ·{' '}
                  {FINANCE_PROVIDER.email} · {FINANCE_PROVIDER.address}
                </p>
                {/* Direct WhatsApp with Nidhi (2026-11-26, Sam: visitors should
                    be able to connect with her directly). Her only number is
                    437-580-0999 — see NIDHI_WHATSAPP_URL in lib/finance-provider. */}
                <div className="flex flex-wrap items-center gap-3 mb-6">
                  <a
                    href={NIDHI_WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-[#C9A227] px-6 py-3 text-[14px] font-bold text-[#1C1917] hover:bg-[#D9B64A] transition-colors"
                  >
                    Chat with Nidhi on WhatsApp
                  </a>
                  <span className="type-spec text-[13px] text-[#57534E]">
                    Prefer to chat first? Message Nidhi directly — {FINANCE_PROVIDER.phone}.
                  </span>
                </div>
                <p className="rounded-2xl border border-[#E7DCC3] bg-white p-4 text-[13px] text-[#57534E] leading-relaxed mb-5">
                  {RELATIONSHIP_DISCLOSURE}
                </p>
                <div className="mb-6">
                  <FinanceCtaRow surface="finance-hub-nidhi" introHref="#mortgage-help" compact />
                </div>
                <IntroductionRequestForm surface="hub" initialService={initialService} />
              </div>
            </div>
            <p className="text-[11px] text-[#57534E] mt-6 leading-relaxed">
              Renewal · Refinance · Investment · Commercial · Private
            </p>
          </div>
        </section>

        {/* Live mortgage rates — Ratehub partner widget (Sam, Nov 27).
            Real rates inline, updated daily by Ratehub.ca (Ontario),
            from the snippet Sam copied from the Partners Portal
            (aff_id 1115). Placed after the hero + search so the lead-
            magnet calculator and the search strip stay first on the
            page; the strip at the top anchors here. Findle's own
            calculators are untouched. */}
        <section id="live-rates" aria-label="Live mortgage rates" className="mt-4">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline gap-x-3 mb-3">
              <h2 className="type-h2 text-[20px] text-[#101828]">Live mortgage rates</h2>
              <span className="text-[13px] text-[#475467]">Top banks, updated daily by Ratehub.ca — Ontario.</span>
            </div>
            <RatehubRatesWidget />
            <p className="text-[12px] text-[#667085] mt-3">
              Published market rates, not an offer. Rates change daily — check with Nidhi before you decide.
            </p>
          </div>
        </section>

        {/* Dashboard — your numbers (from your own saved plan) + one-tap calculators */}
        <FinanceDashboard />

        {/* Mortgage services — one big button per service (Sam, Nov 27).
            Residential and commercial are separate paths, so a visitor
            instantly sees which side they are on. Purchase goes to the
            full purchase flow; every other button opens the introduction
            form below with that service preselected. */}
        <section className="mt-14" aria-label="Mortgage services">
          <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-2">Residential mortgages</h2>
          <p className="type-spec text-[14px] text-[#475467] mb-6 leading-relaxed">
            Tap the service you need — the introduction form below fills it in for you.
          </p>
          <div className="flex flex-wrap gap-3">
            {RESIDENTIAL_SERVICES.map((s) => (
              <Link
                key={s}
                href={serviceHref(s)}
                className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-5 py-3.5 text-left hover:border-[#42E5F7] transition-colors"
              >
                <span className="block text-[14px] font-bold text-[#101828]">{s} →</span>
                <span className="block text-[12px] text-[#667085] mt-0.5">{SERVICE_SUBS[s]}</span>
              </Link>
            ))}
          </div>
          <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mt-10 mb-2">Commercial mortgages</h2>
          <p className="type-spec text-[14px] text-[#475467] mb-6 leading-relaxed">
            Commercial is intent and contact only — the residential estimates on this site do not
            apply. Nidhi advises you directly.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={serviceHref('Commercial')}
              className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-5 py-3.5 text-left hover:border-[#42E5F7] transition-colors"
            >
              <span className="block text-[14px] font-bold text-[#101828]">Commercial →</span>
              <span className="block text-[12px] text-[#667085] mt-0.5">{SERVICE_SUBS.Commercial}</span>
            </Link>
          </div>
        </section>

        {/* Finance bot — plain-word mortgage answers, grounded in the
            verified engine (Sam, Nov 27). */}
        <FinanceBot />

        {/* Journey */}
        <section className="mt-14">
          <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-6">How it works</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            {JOURNEY.map((j) => (
              <div key={j.step} className="bg-white border border-[#E5E7EB] rounded-3xl shadow-sm p-6">
                <div className="w-9 h-9 rounded-full bg-[#42E5F7] text-[#060D36] flex items-center justify-center font-bold text-[15px] mb-4">
                  {j.step}
                </div>
                <h3 className="font-bold text-[16px] text-[#101828] mb-2">{j.title}</h3>
                <p className="type-spec text-[14px] text-[#475467] leading-relaxed">{j.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Tool cards */}
        <section id="tools" className="mt-14">
          <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-6">Finance tools</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {TOOLS.map((t) => (
              <Link
                key={t.title}
                href={t.href}
                // "Get mortgage help" is a deliberate full-width feature card
                // (2+2+1 rhythm) — it spans both columns at the 2-col breakpoint.
                className={`flex flex-col rounded-3xl p-6 sm:p-7 border border-[#E5E7EB] bg-white shadow-sm transition-colors hover:border-[#42E5F7] ${
                  t.title === 'Get mortgage help' ? 'sm:col-span-2' : ''
                }`}
              >
                <h3 className="font-bold text-[18px] mb-2 text-[#101828]">{t.title}</h3>
                <p className="type-spec text-[14px] leading-relaxed mb-4 flex-1 text-[#475467]">{t.desc}</p>
                <span className="text-[13px] font-bold text-[#0E7490] mt-auto">{t.cta}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Saved plans */}
        <section className="mt-14">
          <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-6">Your saved plans</h2>
          <SavedPlans />
        </section>

        {/* Educational answers — tap to open */}
        <section className="mt-14">
          <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-6">Good questions, plain answers</h2>
          <div className="space-y-3">
            {ANSWERS.map((a) => (
              <details key={a.q} className="bg-white border border-[#E5E7EB] rounded-3xl shadow-sm p-6 group">
                <summary className="font-bold text-[16px] text-[#101828] cursor-pointer list-none flex items-center justify-between gap-3">
                  {a.q}
                  <span className="shrink-0 w-7 h-7 rounded-full bg-[#42E5F7] text-[#060D36] flex items-center justify-center text-[16px] font-bold group-open:rotate-45 transition-transform" aria-hidden="true">+</span>
                </summary>
                <p className="type-spec text-[14px] text-[#475467] leading-relaxed mt-3">{a.a}</p>
              </details>
            ))}
          </div>
          <p className="type-spec text-[13px] text-[#667085] mt-6 leading-relaxed">
            Figures in these answers are general explanations, not quotes. Checked November 6,
            2026. Ontario land transfer tax brackets and the $4,000 first-time buyer rebate:
            Ontario Land Transfer Tax Act / ontario.ca. Enhanced new-housing HST rebate tiers to
            $130,000 combined cap, window April 1, 2026 – March 31, 2027: Ontario Budget 2026 /
            Bill 114; Ontario ONHAP.
          </p>
        </section>

        {/* Down payments, plainly — Ratehub gap-fill (Sam, Nov 27: "take
            whatever is missing and add to the page"). Source: Ratehub.ca
            mortgage down payment guide, checked November 27, 2026. Sam's
            tier rule is the authority wherever they agree. */}
        <section className="mt-14" aria-label="Down payments, plainly">
          <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-2">Down payments, plainly</h2>
          <p className="type-spec text-[14px] text-[#475467] mb-6 leading-relaxed">
            The minimum down payment, the insurance premium it triggers, where the money can come
            from — and what it is not. Planning information, not a quote or approval.
          </p>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 flex flex-col">
              <h3 className="font-bold text-[16px] text-[#101828] mb-3">Minimum down payment — the tiers</h3>
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="text-left text-[12px] text-[#667085] border-b border-[#E5E7EB]">
                    <th className="py-2 pr-2 font-bold">Purchase price</th>
                    <th className="py-2 font-bold text-right">Minimum down payment</th>
                  </tr>
                </thead>
                <tbody className="text-[#475467]">
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">$500,000 or less</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">5%</td>
                  </tr>
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">Above $500,000 and below <span className="whitespace-nowrap">$1.5 million</span></td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">5% of the first $500,000, plus 10% <span className="whitespace-nowrap">of the rest</span></td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-2">$1.5 million or more</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">20%</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-[13px] text-[#475467] mt-4 leading-relaxed">
                For an eligible owner-occupied home. These rules apply to both first-time and
                repeat buyers, subject to lender and mortgage-insurance eligibility. Higher
                amounts may be required. Buying pre-construction? Check the builder&apos;s deposit
                schedule in your purchase agreement — builder deposits and mortgage down-payment
                requirements are separate considerations.
              </p>
              <p className="mt-auto pt-4">
                <Link href="/finance/minimum-down-payment" className="text-[13px] font-bold text-[#0E7490] hover:underline">
                  Calculate my minimum →
                </Link>
              </p>
            </div>

            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 flex flex-col">
              <h3 className="font-bold text-[16px] text-[#101828] mb-3">Mortgage default insurance (CMHC)</h3>
              <p className="text-[14px] text-[#475467] leading-relaxed mb-4">
                Required on all mortgages with less than 20% down. Under 20% is a high-ratio
                mortgage and needs insurance; 20% or more is conventional and needs none. The
                premium is a percentage of the mortgage amount and is typically added to the
                mortgage, not paid upfront.
              </p>
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="text-left text-[12px] text-[#667085] border-b border-[#E5E7EB]">
                    <th className="py-2 pr-2 font-bold">Down payment</th>
                    <th className="py-2 font-bold text-right">Premium</th>
                  </tr>
                </thead>
                <tbody className="text-[#475467]">
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">5% – 9.99%</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">4.00%</td>
                  </tr>
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">10% – 14.99%</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">3.10%</td>
                  </tr>
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">15% – 19.99%</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">2.80%</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-2">20% or more</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">Not required</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-[13px] text-[#475467] mt-4 leading-relaxed">
                Eligible first-time buyers and purchasers of newly built homes on a 30-year
                amortization pay an additional 0.20% premium.
              </p>
              <p className="mt-auto pt-4">
                <Link href="/finance/cmhc-insurance" className="text-[13px] font-bold text-[#0E7490] hover:underline">
                  Calculate my premium →
                </Link>
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4 mt-4">
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <h3 className="font-bold text-[16px] text-[#101828] mb-3">Worked example — a $700,000 home</h3>
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="text-left text-[12px] text-[#667085] border-b border-[#E5E7EB]">
                    <th className="py-2 pr-2 font-bold">Down payment</th>
                    <th className="py-2 font-bold text-right">CMHC premium</th>
                    <th className="py-2 font-bold text-right">Total mortgage</th>
                  </tr>
                </thead>
                <tbody className="text-[#475467]">
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">6.43% — $45,000</td>
                    <td className="py-2.5 text-right">$26,200</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">$681,200</td>
                  </tr>
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">10% — $70,000</td>
                    <td className="py-2.5 text-right">$19,530</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">$649,530</td>
                  </tr>
                  <tr className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-2">15% — $105,000</td>
                    <td className="py-2.5 text-right">$16,660</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">$611,660</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-2">20% — $140,000</td>
                    <td className="py-2.5 text-right">None</td>
                    <td className="py-2.5 text-right font-semibold text-[#101828]">$560,000</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-[13px] text-[#667085] mt-4 leading-relaxed">
                Example only, from Ratehub.ca&apos;s guide. The premium is added to the mortgage —
                a bigger down payment means a smaller premium.
              </p>
            </div>

            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <h3 className="font-bold text-[16px] text-[#101828] mb-3">Where a down payment can come from</h3>
              <ul className="space-y-2 text-[14px] text-[#475467] leading-relaxed">
                <li>• <strong className="text-[#101828]">Savings</strong> — lenders typically want proof the funds sat in the account 90+ days.</li>
                <li>• <strong className="text-[#101828]">Investments</strong> — stocks, bonds, mutual funds, ETFs, GICs.</li>
                <li>• <strong className="text-[#101828]">Selling another property</strong> — proceeds from the sale.</li>
                <li>• <strong className="text-[#101828]">Gifted down payment</strong> — from an immediate family member, with a signed gift letter; not repayable.</li>
                <li>• <strong className="text-[#101828]">First Home Savings Account (FHSA)</strong> — for eligible first-time buyers.</li>
                <li>• <strong className="text-[#101828]">Home Buyers&apos; Plan</strong> — eligible first-time buyers, up to $60,000 per person from an RRSP, repayable over time.</li>
              </ul>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4 mt-4">
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <h3 className="font-bold text-[16px] text-[#101828] mb-3">Down payment vs closing costs</h3>
              <p className="text-[14px] text-[#475467] leading-relaxed">
                Closing costs are not part of the down payment. The down payment goes toward the
                purchase price; closing costs cover legal and administrative expenses — legal fees,
                land transfer tax, title insurance, inspection and appraisal. Budget for both:
                the down payment and the closing costs on top of it.
              </p>
            </div>
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <h3 className="font-bold text-[16px] text-[#101828] mb-3">30-year amortization — where first‑time status actually matters</h3>
              <p className="text-[14px] text-[#475467] leading-relaxed">
                A 30-year amortization is typically available with 20% or more down, or for
                eligible first-time buyers / purchasers of a new build — with the additional 0.20%
                premium above. This is where first-time status matters: it changes the amortization
                options, never the minimum down payment.
              </p>
            </div>
          </div>

          <p className="type-spec text-[13px] text-[#667085] mt-6 leading-relaxed">
            Sources: the tier rule is Sam Sharma&apos;s wording for Findle Finance; the premium
            bands, down-payment sources, worked example and 30-year note are from Ratehub.ca&apos;s
            mortgage down payment guide, checked November 27, 2026. For a personalized mortgage
            quote or help with an approval application, contact Nidhi Sharma, Mortgage Agent.
          </p>
        </section>



        <p className="type-spec text-[12px] text-[#667085] mt-10 max-w-3xl leading-relaxed">
          Findle Finance planning tools are educational, not financial, tax or legal advice. Estimates
          depend on the assumptions you enter and on builder-published facts that change without
          notice. Always verify with the builder, your lawyer and a licensed mortgage professional.
          Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage.
        </p>
      </div>
      <Footer />
    </main>
  );
}
