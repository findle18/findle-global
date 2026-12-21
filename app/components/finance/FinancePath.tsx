// The one clear Finance path (Dec 12, 2026): project/affordability ->
// 60-second readiness -> talk to Nidhi. Shown above the fold on the
// Finance hub and the mortgages page so the next step is obvious on a
// phone without hiding the deeper tools below.
import Link from 'next/link';

const STEPS = [
  {
    step: '1',
    title: 'Pick a project or price',
    desc: 'Start from a project you like, or any price you are planning around.',
    href: '/directory',
    cta: 'Browse projects →',
  },
  {
    step: '2',
    title: '60-second readiness check',
    desc: 'Income, down payment, debts and timeline → an indicative range. Not a pre-approval.',
    href: '/finance/readiness?source=finance-path',
    cta: 'Can I afford this? →',
  },
  {
    step: '3',
    title: 'Talk to Nidhi',
    desc: 'Book a call, WhatsApp, or request an introduction. Nidhi advises you directly.',
    href: '/finance#mortgage-help',
    cta: 'Request introduction →',
  },
];

export default function FinancePath({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <section aria-label="How Findle Finance works" className="mt-5">
        <ol className="flex flex-wrap items-stretch gap-2">
          {STEPS.map((s, i) => (
            <li key={s.step} className="flex items-stretch gap-2">
              <Link
                href={s.href}
                className="flex items-center gap-2.5 rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-3.5 py-2.5 hover:border-[#42E5F7] transition-colors"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#42E5F7] text-[13px] font-bold text-[#060D36]">
                  {s.step}
                </span>
                <span className="text-[13px] font-bold leading-tight text-[#101828]">{s.title}</span>
              </Link>
              {i < STEPS.length - 1 && (
                <span className="self-center text-[#98A2B3]" aria-hidden="true">→</span>
              )}
            </li>
          ))}
        </ol>
      </section>
    );
  }
  return (
    <section aria-label="How Findle Finance works" className="mt-5">
      <ol className="grid gap-3 sm:grid-cols-3">
        {STEPS.map((s) => (
          <li
            key={s.step}
            className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-5"
          >
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-[#42E5F7] text-[15px] font-bold text-[#060D36]">
              {s.step}
            </div>
            <h2 className="mb-1.5 text-[16px] font-bold text-[#101828]">{s.title}</h2>
            <p className="mb-3 text-[13px] leading-relaxed text-[#475467]">{s.desc}</p>
            <Link href={s.href} className="text-[13px] font-bold text-[#0E7490] hover:underline">
              {s.cta}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
