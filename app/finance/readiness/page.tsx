import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import Footer from '../../components/Footer';
import ReadinessForm, { type ReadinessProject } from './ReadinessForm';
import FinanceViewTracker from '../../components/finance/FinanceViewTracker';
import { parseDepositLines } from '../../../lib/deposits';
import { priceBasisLabel } from '../../../lib/talk-helpers';
import { parsePriceBasis } from '../../../lib/finance';

export const metadata: Metadata = {
  title: '60-Second Mortgage Readiness — Findle Finance',
  description:
    'Check an indicative mortgage readiness range in 60 seconds and request an introduction to Nidhi Sharma, Mortgage Alliance. Planning estimate only, not a pre-approval.',
  alternates: { canonical: 'https://www.findle.global/finance/readiness' },
};

export default async function ReadinessPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[]; source?: string | string[]; price?: string; property?: string; listing?: string }>;
}) {
  const sp = await searchParams;
  const slugRaw = Array.isArray(sp.project) ? sp.project[0] : sp.project;
  const sourceRaw = Array.isArray(sp.source) ? sp.source[0] : sp.source;
  const source = (sourceRaw || 'finance-readiness').slice(0, 80);
  let project: ReadinessProject | null = null;
  if (slugRaw && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugRaw)) {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
      );
      const { data } = await supabase
        .from('c21_portal_listings')
        .select('slug, title, city, price_text, price_basis, deposit_list')
        .eq('slug', slugRaw)
        .maybeSingle();
      if (data) {
        const plans = parseDepositLines(data.deposit_list || []).plans;
        const basis =
          data.price_basis && data.price_basis !== 'unknown'
            ? data.price_basis
            : parsePriceBasis(data.price_text || '');
        project = {
          slug: data.slug,
          title: data.title,
          city: data.city,
          priceText: data.price_text,
          priceBasisLabel: priceBasisLabel(basis),
          depositPublished: plans.length > 0,
          depositFact:
            plans.length === 0
              ? null
              : plans[0].summary ||
                plans[0].note ||
                plans[0].totalText ||
                `${plans.length} deposit plan${plans.length === 1 ? '' : 's'} on file — see project page`,
        };
      }
    } catch {
      project = null;
    }
  }

  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <FinanceViewTracker
        surface="finance-readiness"
        source={source}
        projectSlug={project?.slug}
        city={project?.city || undefined}
      />
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <nav className="mb-6 text-[13px] text-[#667085]" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="font-semibold text-[#101828]">Readiness check</span>
        </nav>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0E7490]">
          Findle Finance · Nidhi Sharma, Mortgage Alliance · FSRA Brokerage Licence #10530
        </p>
        <h1 className="mt-2 max-w-3xl text-[36px] font-bold leading-tight sm:text-[46px]">
          Can I afford this? Check in 60 seconds.
        </h1>
        <p className="mb-8 mt-3 max-w-3xl text-[16px] leading-relaxed text-[#475467]">
          Income, down payment, debts and timeline — get an indicative range and, with your
          consent, an introduction to Nidhi. No rate is assumed and this is not a pre-approval.
        </p>
        {sp.property&&<p className="mb-4 rounded-xl bg-[#ECFEFF] p-4 text-[15px]"><b>Selected property:</b> {String(sp.property).slice(0,120)}{sp.price&&Number(sp.price)>0?` · $${Number(sp.price).toLocaleString('en-CA')}`:''} — carried from the listing you opened.</p>}<ReadinessForm project={project} source={source} />
      </div>
      <Footer />
    </main>
  );
}
