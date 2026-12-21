import Link from 'next/link';
import Footer from '../components/Footer';
import type { Metadata } from 'next';
import { DraftNotice, headingClass, panelClass } from '../../lib/guides';

// Draft hub: the guides it links to are pending qualified review, so the
// hub itself is also unindexed until the first guides are approved.
export const metadata: Metadata = {
  title: 'Learn — Pre-Construction Buying Guides | Findle',
  description:
    'Find the right pre-construction buying question by stage — research, reservation, agreement, deposits, construction, and closing — with sourced Ontario guides.',
  robots: { index: false, follow: true },
};

const STAGES = [
  {
    stage: '1 · Research',
    question: 'Should I buy pre-construction at all — and where?',
    links: [
      { href: '/blogs/is-pre-construction-worth-it-2026', label: 'Is pre-construction worth it in 2026?' },
      { href: '/blogs/best-cities-in-ontario-for-real-estate-investment-2026', label: 'Best Ontario cities for real estate investment' },
      { href: '/learn/builder-due-diligence', label: 'Builder due diligence — checking a builder before you sign' },
      { href: '/tools/pre-construction-comparison', label: 'Compare projects side by side' },
      { href: '/case-studies', label: 'Case studies — worked comparisons from real project sheets' },
      { href: '/directory', label: 'Browse all pre-construction projects' },
    ],
  },
  {
    stage: '2 · Reservation',
    question: 'How do I reserve a unit, and what does a worksheet mean?',
    links: [
      { href: '/learn/pre-construction-buying-process-ontario', label: 'The pre-construction buying process in Ontario' },
      { href: '/learn/reading-floor-plans', label: 'Reading floor plans — what the plan tells you (and what it doesn’t)' },
      { href: '/directory', label: 'See current releases and VIP access' },
    ],
  },
  {
    stage: '3 · Agreement',
    question: 'What am I signing — and what can I still change?',
    links: [
      { href: '/learn/pre-construction-buying-process-ontario', label: 'Buying process: agreement & lawyer review' },
      { href: '/learn/freehold-vs-condo-townhouse', label: 'Freehold vs. condo townhouse — cooling-off rules' },
      { href: '/learn/assignment-sales-ontario', label: 'Assignment sales — selling your contract before closing' },
    ],
  },
  {
    stage: '4 · Deposits & construction',
    question: 'When is the money due, and what happens while it is built?',
    links: [
      { href: '/tools/deposit-schedule', label: 'Deposit schedule builder' },
      { href: '/tools/pre-construction-cash-needed', label: 'Cash needed before closing — deposit, closing cash & reserve' },
      { href: '/research/ontario-deposit-tracker', label: 'Ontario deposit tracker — what deposits builders actually publish' },
      { href: '/learn/pre-construction-delays-checklist', label: 'Pre-construction delays — what to do when closing slips' },
      { href: '/learn/pre-construction-buying-process-ontario', label: 'Buying process: deposits & construction' },
    ],
  },
  {
    stage: '5 · Closing',
    question: 'What do I pay at occupancy and at final closing — and what if I no longer qualify?',
    links: [
      { href: '/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026', label: 'How to qualify for a preconstruction loan' },
      { href: '/learn/new-home-hst-rebates-ontario', label: 'New-home HST rebates in Ontario — the three streams' },
      { href: '/learn/pre-construction-buying-process-ontario', label: 'Buying process: occupancy vs. final closing' },
    ],
  },
  {
    stage: '6 · Ownership',
    question: 'Freehold or condo — what do I actually own, and what do I pay every month?',
    links: [
      { href: '/learn/freehold-vs-condo-townhouse', label: 'Freehold vs. condo townhouse' },
    ],
  },
];

export default function LearnHubPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice note="Some guides linked from this page are drafts pending qualified review (real-estate lawyer, licensed mortgage professional, or tax adviser). They are published for review only and are not indexed by search engines. Do not rely on a draft guide for a purchase decision." />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            Learn to buy pre-construction, in order
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            Start with the question you are actually asking. Each stage below points to the
            guide, tool, or project list that answers it — with sources beside the facts,
            and the limits stated where the answer is still unverified.
          </p>
        </header>

        <div className="space-y-6">
          {STAGES.map((s) => (
            <section key={s.stage} className={panelClass}>
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">{s.stage}</p>
              <h2 className="text-xl font-bold text-[#FFFFFF] mb-4">{s.question}</h2>
              <ul className="space-y-2 text-sm">
                {s.links.map((l) => (
                  <li key={l.href + l.label}>
                    <Link
                      href={l.href}
                      className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2 hover:text-[#42E5F7]"
                    >
                      {l.label} →
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section className="mt-12">
          <h2 className={headingClass}>Guides in this series</h2>
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <Link
              href="/learn/pre-construction-buying-process-ontario"
              className={`${panelClass} hover:border-[#42E5F7] transition-colors`}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Draft</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">The pre-construction buying process in Ontario</p>
              <p className="text-[#D9D9D9]">A sourced milestone checklist: research, worksheet, agreement, deposits, construction, occupancy, and final closing.</p>
            </Link>
            <Link
              href="/learn/freehold-vs-condo-townhouse"
              className={`${panelClass} hover:border-[#42E5F7] transition-colors`}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Draft</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">Freehold vs. condo townhouse</p>
              <p className="text-[#D9D9D9]">Ownership, monthly fees, who maintains what — and why the cooling-off rule is condo-only.</p>
            </Link>
            <Link
              href="/learn/new-home-hst-rebates-ontario"
              className={`${panelClass} hover:border-[#42E5F7] transition-colors`}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Draft</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">New-home HST rebates in Ontario</p>
              <p className="text-[#D9D9D9]">Three separate rebate streams, the price tiers, the window to March 31, 2027 — and never add a rebate to a net price.</p>
            </Link>
            <Link
              href="/learn/assignment-sales-ontario"
              className={`${panelClass} hover:border-[#42E5F7] transition-colors`}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Draft</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">Assignment sales in Ontario</p>
              <p className="text-[#D9D9D9]">Selling your contract before closing: builder consent, fees, deposits — and the tax treatment left for the reviewer.</p>
            </Link>
            <Link
              href="/learn/builder-due-diligence"
              className={`${panelClass} hover:border-[#42E5F7] transition-colors`}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Draft</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">Builder due diligence</p>
              <p className="text-[#D9D9D9]">Licence, Tarion enrolment, warranty coverage, track record, documents, and red flags — before you sign.</p>
            </Link>
            <Link
              href="/learn/pre-construction-delays-checklist"
              className={`${panelClass} hover:border-[#42E5F7] transition-colors`}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Draft</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">Pre-construction delays — what to do when closing slips</p>
              <p className="text-[#D9D9D9]">The Tarion framework, a milestone checklist, interim occupancy, and the documents to keep from day one.</p>
            </Link>
            <Link
              href="/learn/reading-floor-plans"
              className={`${panelClass} hover:border-[#42E5F7] transition-colors`}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Draft</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">Reading floor plans</p>
              <p className="text-[#D9D9D9]">Dimensions and &ldquo;approx.&rdquo;, included vs upgrade, and what the rendering does not show.</p>
            </Link>
            <Link href="/guide" className={`${panelClass} hover:border-[#42E5F7] transition-colors`}>
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Guide · Live</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">Pre-Construction Buyer Guide (2026)</p>
              <p className="text-[#D9D9D9]">The short starter guide: questionnaire, HST rebate tiers, and key vocabulary.</p>
            </Link>
            <Link href="/blogs" className={`${panelClass} hover:border-[#42E5F7] transition-colors`}>
              <p className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-2">Journal</p>
              <p className="font-bold text-[#FFFFFF] text-base mb-1">The Findle Journal</p>
              <p className="text-[#D9D9D9]">Longer reads on whether pre-construction is worth it, the best Ontario cities, and qualifying for a loan.</p>
            </Link>
          </div>
        </section>

        <section className="mt-12 rounded-2xl border border-[#466BA4]/20 bg-[#151C67] p-6 sm:p-8 text-white">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#42E5F7] mb-3">Not sure where to start?</h2>
          <p className="leading-relaxed text-white/90">
            Ask Findle about any project, or{' '}
            <Link href="/talk-to-sam" className="font-semibold text-white underline decoration-[#42E5F7] decoration-2 underline-offset-2">
              talk to a Findle Expert
            </Link>{' '}
            — a real person who can point you at the right guide for your budget and timeline.
          </p>
        </section>

        <p className="mt-10 text-xs text-[#9A9CA8] leading-relaxed">
          Findle Learn is educational. It is not mortgage, tax, or legal advice. Speak with a
          licensed mortgage professional and a real-estate lawyer before making decisions.
        </p>
      </div>
      <Footer />
    </main>
  );
}
