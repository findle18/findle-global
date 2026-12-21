// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /agents/workspace/billing — subscription management screen.
//
// PLACEHOLDERS ONLY: every tier, founding offer and prepay term is
// '[PRICE — TO DECIDE]' per Sam (Nov 24: design first, pricing
// later). No payment flow, no card fields, no charges, no Stripe.
// The honest state: no subscription is recorded for this agent yet.
import React from 'react';
import Link from 'next/link';
import {
  BILLING_FOUNDING_OFFER,
  BILLING_PREPAY_TERMS,
  BILLING_TIERS,
} from '../../../../lib/agent-side';

export const metadata = {
  title: 'Billing — Agent workspace — Findle',
  description: 'Manage your Findle Experts agent subscription.',
  robots: { index: false, follow: false },
};

export default function AgentBillingPage() {
  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Billing</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Your Findle Experts subscription. Nothing is charged here — pricing is still to be decided.
      </p>

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Current plan</h2>
        <p className="mt-2 text-[15px] text-white/85">
          No active subscription on file. Your workspace, CRM tenancy and client seats stay
          available while pricing is decided — no payment method is on file and nothing has
          been charged.
        </p>
      </section>

      <section className="mt-4">
        <h2 className="text-[18px] font-bold">Plans</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {BILLING_TIERS.map((tier) => (
            <article key={tier.name} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <h3 className="text-[16px] font-bold">{tier.name}</h3>
              <p className="mt-2 text-[20px] font-bold text-[#42E5F7]">{tier.price}</p>
              <p className="text-[13px] text-white/60">{tier.period}</p>
              <ul className="mt-3 space-y-1.5 text-[14px] text-white/85">
                {tier.features.map((f) => (
                  <li key={f}>· {f}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">{BILLING_FOUNDING_OFFER.title}</h2>
        <p className="mt-2 text-[20px] font-bold text-[#42E5F7]">{BILLING_FOUNDING_OFFER.price}</p>
        <p className="mt-1 text-[14px] text-white/70">{BILLING_FOUNDING_OFFER.detail}</p>
      </section>

      <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">{BILLING_PREPAY_TERMS.title}</h2>
        <p className="mt-2 text-[15px] text-white/85">
          Monthly: <span className="font-bold text-[#42E5F7]">{BILLING_PREPAY_TERMS.monthly}</span>
          {' · '}Annual: <span className="font-bold text-[#42E5F7]">{BILLING_PREPAY_TERMS.annual}</span>
        </p>
        <p className="mt-1 text-[14px] text-white/70">{BILLING_PREPAY_TERMS.detail}</p>
      </section>

      <p className="mt-4 text-[13px] text-white/60">
        Questions about billing? <Link href="/talk-to-sam" className="text-[#42E5F7] underline">Talk to a Findle Expert</Link>.
      </p>
    </div>
  );
}
