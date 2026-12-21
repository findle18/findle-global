import Link from 'next/link';
import Footer from '../components/Footer';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Case Studies — Real Pre-Construction Comparisons | Findle',
    description:
      'Worked comparisons from real Ontario builder price lists: how two homes priced $884 apart need different cash by closing, and what an incentive package is actually worth. No clients, no invented outcomes.',
    alternates: {
      canonical: 'https://www.findle.global/case-studies',
    },
  };
}

const STUDIES = [
  {
    href: '/case-studies/same-price-different-cash',
    title: 'Same headline price, different cash needed',
    teaches:
      'Why entry price alone does not determine cash needed — deposits, timing, closing-cost caps and land transfer tax decide whether you can close.',
    detail:
      'North Gate Trails 30\u2019 detached, $799,990, vs Five Oaks towns from $799,106. Worked from Lakeview Homes price lists (Nov 3, 2026) and the Caivan grand-opening price list (Oct 2026).',
  },
  {
    href: '/case-studies/incentive-vs-total-cost',
    title: 'Incentive versus total purchase cost',
    teaches:
      'Why a promotion is not automatically better value — separate what has a published figure from what only has a cap, and compare like for like.',
    detail:
      'OG Urban Towns from $399,990, with the Oct 30, 2026 broker terms, against the same home without them. Worked from the Brightstone preview price list (Jul 17, 2026) and the Brightstone broker email (Oct 30, 2026).',
  },
];

export default function CaseStudiesIndexPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
      <div className="max-w-4xl mx-auto px-6 py-12">
        <header className="mb-10 text-center">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">
            Findle Case Studies
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-bold leading-tight mb-4">
            Case studies
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            Worked comparisons from real Ontario builder price lists — not stories
            about clients. Each one follows the same structure: the situation, the
            dated options, the constraints, the sourced comparison, the current
            status, the limitations, and what another buyer can learn.
          </p>
        </header>

        <div className="mb-10 rounded-xl border-2 border-[#42E5F7] bg-[#42E5F7]/10 p-5">
          <p className="text-sm font-bold text-[#FFFFFF]">
            No client is identified in any study, and no outcome is invented
          </p>
          <p className="mt-1 text-sm text-[#D9D9D9]">
            These are comparisons of documents, not of people. No purchase was made,
            no saving is claimed beyond the figures a builder put in writing, and
            nothing here is a recommendation. Where a figure is unpublished, the page
            says so instead of guessing. How each figure was checked is documented
            on the{' '}
            <Link
              href="/methodology"
              className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2"
            >
              methodology page
            </Link>
            .
          </p>
        </div>

        <div className="space-y-6">
          {STUDIES.map((s) => (
            <article
              key={s.href}
              className="rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8"
            >
              <h2 className="font-serif text-2xl font-bold mb-2">
                <Link
                  href={s.href}
                  className="text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2 hover:text-[#42E5F7]"
                >
                  {s.title}
                </Link>
              </h2>
              <p className="text-base leading-relaxed mb-3">{s.teaches}</p>
              <p className="text-sm text-[#9A9CA8]">{s.detail}</p>
              <p className="mt-4">
                <Link
                  href={s.href}
                  className="inline-block rounded-full bg-[#151C67] px-6 py-3 text-sm font-bold text-white hover:bg-[#151C67]/90"
                >
                  Read the case study →
                </Link>
              </p>
            </article>
          ))}
        </div>

        <section className="mt-12 rounded-2xl border border-[#466BA4]/20 bg-[#151C67] p-6 sm:p-8 text-white">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#42E5F7] mb-3">
            Illustrative scenarios
          </h2>
          <p className="leading-relaxed text-white/90">
            Anything on Findle that is not a documented case study is labelled
            illustrative — a hypothetical worked through with stated assumptions,
            never presented as a real buyer&apos;s outcome. The two studies above are
            the documented ones; there are no illustrative scenarios published yet.
          </p>
        </section>

        <footer className="mt-16 pt-8 border-t border-[#263C6D] text-center">
          <p className="text-[#FFFFFF] font-bold mb-2 text-sm">FINDLE GLOBAL</p>
          <p className="text-[#9A9CA8] text-xs">
            Worked comparisons only — not legal, mortgage or tax advice. Figures
            checked Nov 6, 2026; confirm against your own agreement before you rely
            on them.
          </p>
        </footer>
      </div>
      <Footer />
    </main>
  );
}
