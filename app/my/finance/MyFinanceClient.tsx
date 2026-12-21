// Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2).
// /my/finance — My Finance Plan: the existing Findle Finance plan
// surfaced in-app (MyFinancePlan, same component as /my-move — one
// plan, one source of truth). Assumptions are always shown beside
// results by that component. The mortgage introduction is the existing
// regulated IntroductionRequestForm, unchanged: contact details +
// project reference only, consent-gated, to the named provider with
// licence number displayed.
'use client';

import React from 'react';
import Link from 'next/link';
import MyFinancePlan from '../../components/finance/MyFinancePlan';
import IntroductionRequestForm from '../../components/finance/IntroductionRequestForm';
import { FINANCE_PROVIDER, NIDHI_WHATSAPP_URL, PROVIDER_DISCLOSURE } from '../../../lib/finance-provider';

export default function MyFinanceClient() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">My Finance Plan</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Your Findle Finance plan — the same plan as{' '}
        <Link href="/my-move" className="text-[#42E5F7] underline">My Move</Link>. Every result shows the
        assumptions behind it; nothing is calculated from invented figures.
      </p>

      <section className="mt-6">
        <MyFinancePlan />
      </section>

      <section className="mt-8 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Talk to a mortgage professional</h2>
        <p className="mt-2 text-[14px] text-white/85">
          {FINANCE_PROVIDER.representativeName}, {FINANCE_PROVIDER.representativeRole},{' '}
          {FINANCE_PROVIDER.brokerageLegalName} (trading as {FINANCE_PROVIDER.brokerageTradingName}), FSRA
          Mortgage Brokerage Licence #{FINANCE_PROVIDER.brokerageLicence}. Verified {FINANCE_PROVIDER.verifiedOn}.
        </p>
        <p className="mt-2 text-[14px] text-white/70">{PROVIDER_DISCLOSURE}</p>
        {/* Direct WhatsApp with Nidhi (2026-11-26, Sam: visitors should
            be able to connect with her directly) — her only number is
            437-580-0999; see NIDHI_WHATSAPP_URL. */}
        <div className="mt-4">
          <a
            href={NIDHI_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-full bg-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors"
          >
            Chat with Nidhi on WhatsApp
          </a>
        </div>
        <div className="mt-4">
          <IntroductionRequestForm surface="my-finance" />
        </div>
        <p className="mt-3 text-[13px] text-white/60">
          Only your name, email, phone and project reference are shared — no financial details, scenarios or chat
          history. Full calculators live on{' '}
          <Link href="/finance" className="text-[#42E5F7] underline">Findle Finance</Link>.
        </p>
      </section>
    </main>
  );
}
