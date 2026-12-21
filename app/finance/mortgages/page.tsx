// app/finance/mortgages/page.tsx — mortgage introductions page.
// Compliance rewrite (Dec 12, 2026 preview, per Dec 7 REMIC audit):
// introduction-only wording in Nidhi Sharma's licensed third-person
// voice. Findle does not shop, compare, negotiate or recommend
// mortgages or lenders; Nidhi / Mortgage Alliance explain options,
// compensation and disclosure documents before the buyer proceeds.
// Futuristic White, phone-first, one clear path above the fold.
import Link from 'next/link';
import Footer from '../../components/Footer';
import FinancePath from '../../components/finance/FinancePath';
import FinanceCtaRow from '../../components/finance/FinanceCtaRow';
import FinanceViewTracker from '../../components/finance/FinanceViewTracker';
import {
  FINANCE_PROVIDER,
  PROVIDER_DISCLOSURE,
} from '../../../lib/finance-provider';

const SERVICE_CARDS = [
  {
    title: 'Purchases — resale and pre-construction',
    body: 'Buying a home, including a pre-construction home with deposits, occupancy and final closing ahead. Nidhi Sharma will explain what she needs from you and the options available through Mortgage Alliance.',
    points: ['First-time and move-up buyers', 'Pre-construction timelines', 'Occupancy vs final closing questions'],
  },
  {
    title: 'Renewals and refinances',
    body: 'Your term is ending, or your plans have changed. Nidhi will review your situation with you directly and explain the choices available through her brokerage.',
    points: ['Renewal timing', 'Refinance questions', 'Debt consolidation'],
  },
  {
    title: 'Investment and self-employed',
    body: 'Rental properties, portfolio plans, self-employed income or new-to-Canada files — bring your questions to Nidhi and she will explain how Mortgage Alliance assesses them.',
    points: ['Investment properties', 'Self-employed income', 'New to Canada'],
  },
  {
    title: 'Commercial mortgages',
    body: 'Commercial introductions go to Nidhi as intent and contact only. The residential estimates on Findle do not apply to commercial purchases, and no commercial rates are shown here.',
    points: ['Commercial purchases', 'Mixed-use questions', 'Intent and contact only'],
  },
];

const STEPS = [
  {
    title: 'Step 1 — Check your numbers (optional)',
    body: 'Use the 60-second readiness check or Test My Purchase to plan deposits, closing cash and monthly costs from your own assumptions. Planning estimates only — never an offer or pre-approval.',
  },
  {
    title: 'Step 2 — Request an introduction or book a call',
    body: 'Findle passes only your name, email, phone, project reference and the service you selected to Nidhi Sharma. No financial details, scenarios or chat history are shared.',
  },
  {
    title: 'Step 3 — Nidhi contacts you',
    body: 'Nidhi Sharma, Mortgage Agent Level 2 at Mortgage Alliance, will contact you, explain your options and how she is compensated, and provide Mortgage Alliance\u2019s own disclosure documents before you proceed.',
  },
  {
    title: 'Step 4 — You decide',
    body: 'Any mortgage application, lender choice and commitment happen between you, Nidhi and Mortgage Alliance — not Findle. Rates and terms are subject to lender approval and change without notice.',
  },
];

const FAQS = [
  {
    q: 'Does Findle shop lenders or negotiate my rate?',
    a: 'No. Findle is an introduction service only. Findle does not shop, compare, negotiate or recommend mortgages or lenders. Nidhi Sharma, Mortgage Agent Level 2 at Mortgage Alliance Company of Canada Inc. (FSRA Mortgage Brokerage Licence #10530), explains your options directly.',
  },
  {
    q: 'Who receives my introduction request?',
    a: 'Only Nidhi Sharma at Mortgage Alliance. Findle is operated by Sam Sharma, Nidhi Sharma\u2019s spouse, and Findle mortgage introductions go exclusively to her.',
  },
  {
    q: 'Is the readiness check a pre-approval?',
    a: 'No. It is a planning estimate from numbers you enter. No rate is assumed, and lenders also check credit, employment, the stress test and the property itself.',
  },
];

export default function MortgagesPage() {
  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <FinanceViewTracker surface="finance-mortgages" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'WebPage',
                '@id': 'https://www.findle.global/finance/mortgages',
                url: 'https://www.findle.global/finance/mortgages',
                name: 'Pre-Construction Mortgages in Ontario | Findle',
                description:
                  'Mortgage introductions for Ontario buyers with Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance (FSRA Brokerage Licence #10530). Request an introduction — no rate quote, no commitment.',
                inLanguage: 'en-CA',
              },
              {
                '@type': 'FAQPage',
                mainEntity: FAQS.map((f) => ({
                  '@type': 'Question',
                  name: f.q,
                  acceptedAnswer: { '@type': 'Answer', text: f.a },
                })),
              },
            ],
          }),
        }}
      />
      <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <nav className="mb-4 text-[13px] text-[#667085]" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="font-semibold text-[#101828]">Mortgage introductions</span>
        </nav>

        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0E7490]">
          Mortgage introductions · Nidhi Sharma, Mortgage Alliance · FSRA Brokerage Licence #10530
        </p>
        <h1 className="mt-2 max-w-3xl text-[34px] font-bold leading-tight sm:text-[46px]">
          Pre-construction mortgages in Ontario — introduced properly.
        </h1>
        <p className="mt-3 max-w-3xl text-[16px] leading-relaxed text-[#475467]">
          Findle introduces you to <strong className="text-[#101828]">Nidhi Sharma, Mortgage Agent
          Level 2, at Mortgage Alliance Company of Canada Inc.</strong> (FSRA Mortgage Brokerage
          Licence #10530). Findle does not shop, compare, negotiate or recommend mortgages or
          lenders — Nidhi explains your options, compensation and Mortgage Alliance&rsquo;s
          disclosure documents before you proceed. No rate quote and no commitment on this page.
        </p>

        <FinancePath />

        <div className="mt-6">
          <FinanceCtaRow surface="finance-mortgages-hero" />
          <p className="mt-3 text-[13px] text-[#667085]">
            Prefer planning first?{' '}
            <Link href="/finance/readiness?source=finance-mortgages" className="font-bold text-[#0E7490] hover:underline">
              60-second readiness check →
            </Link>{' '}
            ·{' '}
            <Link href="/finance/test-my-purchase" className="font-bold text-[#0E7490] hover:underline">
              Test My Purchase →
            </Link>
          </p>
        </div>

        <section
          aria-label="What Findle Finance is"
          className="mt-10 rounded-3xl border border-[#42E5F7]/60 bg-white shadow-sm p-6 sm:p-7"
        >
          <h2 className="mb-3 text-xl font-bold text-[#101828]">What Findle Finance is — and what it isn&rsquo;t</h2>
          <p className="text-[15px] leading-relaxed text-[#475467]">
            Findle Finance is Findle&rsquo;s mortgage-introduction service. It connects you with one
            licensed mortgage agent — Nidhi Sharma, Mortgage Agent Level 2, at Mortgage Alliance
            Company of Canada Inc. (FSRA Mortgage Brokerage Licence #10530) — for purchases,
            renewals, refinances and commercial mortgage questions. Findle Global is not a bank or
            a mortgage brokerage, and this page is not a mortgage commitment or a rate quote.
          </p>
          <p className="mt-3 text-[15px] leading-relaxed text-[#475467]">
            For purchase planning — deposits, closing cash and monthly costs from your own
            assumptions — use the{' '}
            <Link href="/finance" className="font-bold text-[#101828] underline underline-offset-2">
              Findle Finance hub
            </Link>
            . The hub plans your numbers; this page introduces you to the licensed professional.
          </p>
        </section>

        <section className="mt-12" aria-label="Mortgage introductions by need">
          <h2 className="mb-2 text-2xl font-bold text-[#101828] sm:text-[28px]">Introductions by need</h2>
          <p className="mb-6 max-w-3xl text-[14px] leading-relaxed text-[#475467]">
            Tell Nidhi what you need help with. She — not Findle — advises you on products,
            lenders and terms available through Mortgage Alliance.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {SERVICE_CARDS.map((c) => (
              <article key={c.title} className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <h3 className="mb-2 text-[17px] font-bold text-[#101828]">{c.title}</h3>
                <p className="text-[14px] leading-relaxed text-[#475467]">{c.body}</p>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] text-[#475467]">
                  {c.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-12" aria-label="How introductions work">
          <h2 className="mb-6 text-2xl font-bold text-[#101828] sm:text-[28px]">How it works</h2>
          <ol className="grid gap-4 sm:grid-cols-2">
            {STEPS.map((s) => (
              <li key={s.title} className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <h3 className="mb-2 text-[16px] font-bold text-[#101828]">{s.title}</h3>
                <p className="text-[14px] leading-relaxed text-[#475467]">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-12" aria-label="Licensed mortgage provider and disclosure">
          <h2 className="mb-4 text-2xl font-bold text-[#101828] sm:text-[28px]">Licensed mortgage provider</h2>
          <div className="max-w-3xl rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
            <p className="text-[15px] leading-relaxed text-[#475467]">
              Mortgage introductions on Findle go to {FINANCE_PROVIDER.representativeName},{' '}
              {FINANCE_PROVIDER.representativeRole}, at {FINANCE_PROVIDER.brokerageLegalName}{' '}
              (trading as {FINANCE_PROVIDER.brokerageTradingName}), FSRA Mortgage Brokerage
              Licence #{FINANCE_PROVIDER.brokerageLicence}. {FINANCE_PROVIDER.address} ·{' '}
              {FINANCE_PROVIDER.phone} · {FINANCE_PROVIDER.email}
            </p>
            <p className="mt-4 rounded-2xl border border-[#42E5F7]/60 bg-white p-4 text-[13px] leading-relaxed text-[#475467]">
              {PROVIDER_DISCLOSURE}
            </p>
            <div className="mt-5">
              <FinanceCtaRow surface="finance-mortgages-provider" compact />
            </div>
          </div>
        </section>

        <section className="mt-12" aria-label="Common questions">
          <h2 className="mb-6 text-2xl font-bold text-[#101828] sm:text-[28px]">Common questions</h2>
          <div className="space-y-3">
            {FAQS.map((f) => (
              <details key={f.q} className="group rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[16px] font-bold text-[#101828]">
                  {f.q}
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#42E5F7] text-[16px] font-bold text-[#060D36] transition-transform group-open:rotate-45"
                    aria-hidden="true"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[14px] leading-relaxed text-[#475467]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-12 rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 sm:p-8" aria-label="Talk to Nidhi">
          <h2 className="mb-2 text-2xl font-bold text-[#101828]">Talk to Nidhi Sharma</h2>
          <p className="mb-6 max-w-2xl text-[15px] leading-relaxed text-[#475467]">
            Book a call, message her on WhatsApp, call {FINANCE_PROVIDER.phone}, or request an
            introduction and she will contact you. Mortgage products are subject to lender
            approval and qualification criteria; rates and terms change without notice.
          </p>
          <FinanceCtaRow surface="finance-mortgages-final" />
        </section>
      </div>
      <Footer />
    </main>
  );
}
