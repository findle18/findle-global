import { Suspense } from 'react';
import DepositSearchClient from './DepositSearchClient';

// Deposit-schedule search (2026-11-26) — cash as a timeline vs dated
// deposit instalments. Index,follow + self-canonical (Sam, Dec 21,
// 2026 — index everything); query variants canonicalise to the bare
// tool.
export const metadata = {
  title: 'Deposit search — what can I buy with my cash timeline? | Findle',
  description: 'Check deposit schedules against the cash you have now and the cash arriving later, payment by payment.',
  alternates: { canonical: 'https://www.findle.global/tools/deposit-search' },
};

// Server-rendered intro (SEO index-everything, Dec 21): the client tool
// reads search params, so without a fallback the server HTML is an empty
// shell with no H1. The fallback carries the same H1/description as the
// tool and is replaced on hydration — never a duplicate H1.
function DepositSearchIntro() {
  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <h1 className="type-h1 text-[28px] sm:text-[34px] text-[#FFFFFF] mb-3">Deposit search</h1>
        <p className="type-spec text-[14px] text-[#9A9CA8] leading-relaxed mb-8 max-w-2xl">
          Tell Findle what cash you have now and what arrives later. We check it against each
          home&apos;s deposit schedule, payment by payment — so a shortfall in 30 days is caught
          even when the total fits in six months. Deposit fit only: mortgage qualification is
          separate, and homes with unpublished schedules are shown as unconfirmed, never guessed.
        </p>
        <p className="type-spec text-[14px] text-[#9A9CA8]">Loading deposit search…</p>
      </div>
    </main>
  );
}

export default function DepositSearchPage() {
  return (
    <Suspense fallback={<DepositSearchIntro />}>
      <DepositSearchClient />
    </Suspense>
  );
}
