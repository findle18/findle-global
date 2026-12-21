// app/finance/test-my-purchase/page.tsx — Test My Purchase (server
// wrapper: metadata + project param). The flow itself is client-side and
// all result states stay on the device. The bare route is index,follow
// with a self-canonical (Sam, Dec 21, 2026); ?project= variants
// canonicalise to it.
//
// The ?project= prefill is resolved SERVER-side (anon read of the public
// listings table) and passed in as initialPrefill, so the project is
// selected on first paint — no "Loading the project…" flash, no window
// where a stale localStorage draft shows another project's price. The
// client fetch in TestMyPurchaseFlow remains only as the fallback when
// the server row cannot be read.

import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import Footer from '../../components/Footer';
import TestMyPurchaseFlow from '../../components/finance/TestMyPurchaseFlow';
import { buildPrefillFromRow } from '../../components/finance/finance-ui';
import { resolveProjectRow, asLookupClient } from '../../../lib/project-resolver';

export const metadata: Metadata = {
  title: 'Test My Purchase — Findle Finance | Findle',
  description:
    'Build a purchase plan for an Ontario pre-construction home: deposits, down payment, closing cash and monthly ownership, from your own assumptions. Planning estimate only.',
  alternates: { canonical: 'https://www.findle.global/finance/test-my-purchase' },
};

export default async function TestMyPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[]; unit?: string | string[] }>;
}) {
  const sp = await searchParams;
  const raw = sp?.project;
  const project = Array.isArray(raw) ? raw[0] : raw ?? null;
  const rawUnit = sp?.unit;
  const unit = Array.isArray(rawUnit) ? rawUnit[0] : rawUnit ?? null;

  // Server prefill: same pure builder the client fallback uses, so both
  // paths produce identical prefills. Failures fall through to the client
  // fetch (which shows the "could not load" message) — never a 500.
  let initialPrefill = null;
  if (project) {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
      );
      // Phase A (§4): ?project= resolves through the shared resolver —
      // c21-<uuid>, bare UUID, or slug — against c21_portal_listings.
      const resolved = await resolveProjectRow(project, asLookupClient(supabase));
      if (resolved.ok) {
        initialPrefill = buildPrefillFromRow(resolved.row);
        // Phase 3 (item 12): ?unit= names one verified unit of THIS
        // project — its price replaces the starting price in the draft.
        // A unit id of another project (or a missing row) is ignored;
        // the project prefill stands.
        if (unit) {
          try {
            const { data } = await supabase
              .from('project_units')
              .select('id,unit_label,price_cents,price_basis')
              .eq('id', unit)
              .eq('project_id', resolved.row.id)
              .single();
            if (data) {
              const basis =
                data.price_basis === 'net' ||
                data.price_basis === 'inclusive' ||
                data.price_basis === 'exclusive' ||
                data.price_basis === 'unknown'
                  ? data.price_basis
                  : 'unknown';
              initialPrefill.unit = {
                id: String(data.id),
                label: typeof data.unit_label === 'string' ? data.unit_label : '',
                priceCents: typeof data.price_cents === 'number' ? data.price_cents : null,
                priceBasis: basis,
              };
            }
          } catch {
            // No unit — project prefill stands.
          }
        }
      }
    } catch {
      initialPrefill = null;
    }
  }

  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#667085] mb-6" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="text-[#101828] font-semibold">Test My Purchase</span>
        </nav>

        <h1 className="type-page-title mb-3">
          Test My Purchase
        </h1>
        <p className="type-body text-[15px] text-[#475467] mb-8 max-w-2xl leading-relaxed">
          Three steps, no login needed. Your numbers are calculated on this device from the
          assumptions you enter — nothing is an offer, approval or affordability verdict.
        </p>

        <TestMyPurchaseFlow projectParam={project} unitParam={unit} initialPrefill={initialPrefill} />
      </div>
      <Footer />
    </main>
  );
}
