import type { Metadata } from 'next';
import { serviceRoleClient } from '../../../lib/supabase';
import LandingForm from './LandingForm';

// Marketing landing pages: draft/preview only in this build — always
// noindex until Sam approves publishing a specific page.
export const metadata: Metadata = { title: 'Findle', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function LandingPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let page: { name: string | null; status: string; payload: Record<string, any> } | null = null;
  const svc = serviceRoleClient();
  if (svc) {
    const { data } = await svc.from('crm_mkt_landing_pages').select('name,status,payload')
      .contains('payload', { slug }).neq('status', 'archived').maybeSingle();
    page = data;
  }
  const p = page?.payload || {};
  return (
    <main className="min-h-screen bg-gradient-to-b from-white to-[#E6F7FA] px-4 py-10">
      <div className="mx-auto max-w-xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#0e7490]">
          Findle{p.city ? ` · ${p.city}` : ''}{p.project ? ` · ${p.project}` : ''}
          {page && page.status !== 'published' ? ' · preview (noindex)' : ''}
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-[#060d36]">{p.headline || page?.name || 'Get the details'}</h1>
        <p className="mt-2 text-[#5B6B8C]">{p.subhead || 'Verified pricing, plans and deposit details — straight answers, no hype.'}</p>
        {!page && <p className="mt-3 rounded-2xl border border-[#F0DFAC] bg-[#FBF3DC] px-4 py-3 text-sm text-[#7A5B12]">This page is a draft preview and is not published yet. The form below still records consent correctly for testing.</p>}
        <LandingForm slug={slug} cta={p.cta || 'Get details'} />
        <p className="mt-6 text-xs text-[#5B6B8C]">Findle · Century 21 Property Zone Realty Inc. brokerage disclosure applies to real-estate services. You can unsubscribe from marketing at any time.</p>
      </div>
    </main>
  );
}
