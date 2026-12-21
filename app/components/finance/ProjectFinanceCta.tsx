'use client';

import Link from 'next/link';
import { trackSiteEvent } from '../trackSiteEvent';

export default function ProjectFinanceCta({
  projectId,
  slug,
  title,
  priceLabel,
  priceBasisLabel,
  depositFact,
  hasDeposit,
}: {
  projectId: string;
  slug: string;
  title: string;
  priceLabel: string;
  priceBasisLabel?: string | null;
  depositFact?: string | null;
  hasDeposit: boolean;
}) {
  const readinessHref = `/finance/readiness?project=${encodeURIComponent(slug)}&source=project-page`;
  const testHref = `/finance/test-my-purchase?project=${encodeURIComponent(projectId)}`;
  const track = (surface: string) =>
    trackSiteEvent({
      event: 'finance_cta_click',
      project_slug: slug,
      metadata: { source: 'project-page', surface, project_slug: slug },
    });
  return (
    <section
      aria-label={`Finance check for ${title}`}
      className="mt-5 rounded-3xl border border-[#BDEFF7] bg-[#F0FDFF] p-5 text-[#101828] shadow-sm"
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#076B7A]">
        Findle Finance · 60 seconds
      </p>
      <h2 className="mt-1 text-[20px] font-bold leading-tight">Can I afford this?</h2>
      <p className="mt-2 text-[14px] leading-relaxed text-[#475467]">
        Starting price <strong className="text-[#101828]">{priceLabel}</strong>
        {priceBasisLabel ? <> · {priceBasisLabel}</> : <> · price basis not published — confirm HST treatment with the builder</>}.
        {' '}Deposit structure:{' '}
        <strong className="text-[#101828]">
          {hasDeposit ? depositFact || 'published below' : 'not published — never guessed'}
        </strong>.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={readinessHref}
          onClick={() => track('hero-readiness')}
          className="rounded-full bg-[#060D36] px-5 py-2.5 text-[14px] font-bold hover:opacity-90" style={{ color: '#FFFFFF' }}
        >
          Check my readiness →
        </Link>
        <Link
          href={testHref}
          onClick={() => track('hero-test-my-purchase')}
          className="rounded-full border border-[#42E5F7] bg-white px-5 py-2.5 text-[14px] font-bold text-[#076B7A] hover:bg-[#ECFEFF]"
        >
          Test My Purchase
        </Link>
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-[#667085]">
        Indicative range only, using your entered rate if you provide one. Not a pre-approval.
      </p>
    </section>
  );
}
