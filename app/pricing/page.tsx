import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../components/Footer';
import { PLANS, canAccess } from '../../lib/subscription-plans';
import WaitlistForm from './WaitlistForm';

export const metadata: Metadata = {
  title: 'Findle Plans — Project data, alerts & CRM for agents',
  description: 'Free search across 858+ Ontario pre-construction projects. Agent Pro unlocks builder-published deposit schedules, sourced and dated, plus incentives, floor plans, cash-to-close, launch alerts and CRM. Pricing to be announced.',
  alternates: { canonical: 'https://www.findle.global/pricing' },
  robots: { index: false, follow: false }, // noindex until pricing is final
};

const GATED = [
  ['Deposit schedule', 'deposits'], ['Incentives', 'incentives'],
  ['Floor plans', 'floorplans'], ['Cash to close', 'cash-to-close'],
  ['Launch alerts', 'launch-alerts'], ['CRM follow-up', 'crm'],
] as const;

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-[#F6F9FF] text-[#0B1B3A]">
      <section className="mx-auto max-w-6xl px-4 py-12">
        <p className="text-sm font-bold tracking-wide text-[#0E7490]">FINDLE PLANS</p>
        <h1 className="mt-2 text-4xl font-extrabold">Project details are the product.</h1>
        <p className="mt-3 max-w-2xl text-lg text-slate-600">
          Search 858+ Ontario pre-construction projects free. Agents unlock the
          builder-published numbers behind every project — deposit schedules sourced
          and dated, incentives, floor plans and cash to close — plus launch alerts
          and the CRM to work them.
        </p>
        <p className="mt-2 text-sm font-semibold text-amber-700">
          Pricing to be announced — no charge, no card, nothing to buy yet.
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {PLANS.map((p) => (
            <article key={p.id} className={`rounded-3xl border bg-white p-6 shadow-sm ${p.highlighted ? 'border-cyan-500 ring-2 ring-cyan-200' : 'border-slate-200'}`}>
              {p.highlighted && <p className="mb-2 inline-block rounded-full bg-cyan-100 px-3 py-1 text-xs font-bold text-cyan-800">MOST POPULAR</p>}
              <h2 className="text-2xl font-extrabold">{p.name}</h2>
              <p className="text-sm text-slate-500">{p.audience}</p>
              <p className="mt-4 text-xl font-extrabold text-[#0B1B3A]">{p.pricePlaceholder}</p>
              <ul className="mt-4 space-y-2 text-[15px]">
                {p.includes.map((f) => <li key={f}>✓ {f}</li>)}
              </ul>
              {p.id === 'free'
                ? <Link href="/directory" className="mt-6 block rounded-full bg-[#0B1B3A] px-5 py-3 text-center font-bold text-white">{p.cta}</Link>
                : <WaitlistForm plan={p.id} />}
            </article>
          ))}
        </div>

        <section className="mt-10 rounded-3xl border border-slate-200 bg-white p-6">
          <h2 className="text-2xl font-extrabold">What stays gated</h2>
          <p className="mt-1 text-slate-600">Premium project data unlocks by plan — free search never shows invented numbers.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full table-fixed text-left text-sm sm:text-[15px]" style={{ display: 'table' }}>
              <thead><tr className="border-b"><th className="w-[34%] min-w-0 py-2 pr-2">Feature</th><th className="w-[20%] min-w-0 pr-2">Free</th><th className="w-[23%] min-w-0 pr-2">Agent Pro</th><th className="w-[23%] min-w-0">Team / Builder</th></tr></thead>
              <tbody>
                {GATED.map(([label, f]) => (
                  <tr key={f} className="border-b last:border-0">
                    <td className="min-w-0 py-2 pr-2 font-semibold">{label}</td>
                    <td className="min-w-0 pr-1">{canAccess('free', f) ? '✓' : <span className="text-xs font-semibold text-slate-400">Locked</span>}</td>
                    <td className="min-w-0 pr-1">{canAccess('agent-pro', f) ? '✓' : <span className="text-xs font-semibold text-slate-400">Locked</span>}</td>
                    <td className="min-w-0 pr-1">{canAccess('team-builder', f) ? '✓' : <span className="text-xs font-semibold text-slate-400">Locked</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm text-slate-500">Prices and incentives subject to change. Confirm with the builder.</p>
        </section>
      </section>
      <Footer />
    </main>
  );
}
