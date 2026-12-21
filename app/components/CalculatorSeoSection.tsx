// app/components/CalculatorSeoSection.tsx — visible methodology, FAQ
// and sibling-calculator links for the finance calculators (Principal
// SEO Batch 2, Dec 21, 2026). The FAQPage/WebApplication JSON-LD is
// built from the exact strings rendered below — schema never claims
// content the page does not show. Planning estimates only, never an
// offer, approval, or financial/tax/legal advice.
import Link from 'next/link';
import {
  breadcrumbNode,
  faqNode,
  graph,
  jsonLdScript,
  organizationNode,
  webApplicationNode,
  type FaqItem,
} from '../../lib/seo-schema';

export const CALCULATORS: { label: string; href: string }[] = [
  { label: 'Monthly payment calculator', href: '/finance/monthly-payment' },
  { label: 'Affordability calculator', href: '/finance/affordability' },
  { label: 'Minimum down payment calculator', href: '/finance/minimum-down-payment' },
  { label: 'CMHC insurance calculator', href: '/finance/cmhc-insurance' },
  { label: 'Land transfer tax calculator', href: '/finance/land-transfer-tax' },
  { label: 'Investment snapshot', href: '/finance/investment-snapshot' },
];

export const SHARED_ASSUMPTIONS_NOTE =
  'Shared assumptions: every figure comes from the numbers you enter. Any example rate shown is an editable planning assumption, not a live rate or lender quote. Builder deposits are separate from the mortgage down payment. Results are planning estimates only — never an offer, approval, or financial, tax or legal advice. Confirm with the builder, your lawyer and a licensed mortgage professional.';

export default function CalculatorSeoSection(input: {
  name: string;
  description: string;
  path: string;
  methodology: string;
  sources: string;
  reviewed: string;
  faqs: FaqItem[];
}) {
  const siblings = CALCULATORS.filter((c) => c.href !== input.path);
  const jsonLd = graph(
    organizationNode(),
    webApplicationNode(input),
    faqNode(input.faqs),
    breadcrumbNode([
      { name: 'Findle', path: '/' },
      { name: 'Finance', path: '/finance' },
      { name: input.name, path: input.path },
    ]),
  );
  return (
    <section className="mt-12 border-t border-[#E5E7EB] pt-8" aria-label="Methodology and questions">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      <h2 className="text-[20px] font-bold text-[#101828] mb-3">How this calculator works</h2>
      <p className="text-[14px] leading-relaxed text-[#475467] mb-3">{input.methodology}</p>
      <p className="text-[14px] leading-relaxed text-[#475467] mb-3">{SHARED_ASSUMPTIONS_NOTE}</p>
      <p className="text-[13px] leading-relaxed text-[#667085] mb-8">
        Sources: {input.sources} Last reviewed: {input.reviewed}.
      </p>

      <h2 className="text-[20px] font-bold text-[#101828] mb-3">Questions buyers ask</h2>
      {input.faqs.map((f) => (
        <div key={f.q} className="mb-5">
          <h3 className="text-[15px] font-bold text-[#101828] mb-1">{f.q}</h3>
          <p className="text-[14px] leading-relaxed text-[#475467]">{f.a}</p>
        </div>
      ))}

      <h2 className="text-[20px] font-bold text-[#101828] mt-8 mb-3">More Findle calculators and guides</h2>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[14px]">
        {siblings.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="font-semibold text-[#0E7490] hover:underline">
              {c.label} →
            </Link>
          </li>
        ))}
        <li>
          <Link href="/guides" className="font-semibold text-[#0E7490] hover:underline">
            Pre-construction buyer guides →
          </Link>
        </li>
        <li>
          <Link href="/cities" className="font-semibold text-[#0E7490] hover:underline">
            City guides →
          </Link>
        </li>
      </ul>
    </section>
  );
}
