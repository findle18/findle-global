import type { Metadata } from 'next';
import Link from 'next/link';
import MentoringWaitlistForm from './WaitlistForm';

// Findle Agent Mentoring Programme — landing + waitlist (Dec 25, 2026).
// Sam approved the preview ("Looks good"). Gated: coming soon, waitlist
// only — no enrolment, cohort dates, pricing or charge until Sam decides.
// Education only; no income or sales guarantees.

export const metadata: Metadata = {
  title: 'Agent Mentoring Programme — 90-Day Pre-Con Mentoring | Findle',
  description:
    'A 90-day mentoring programme for real estate agents: weekly live sessions, 1:1 mentor calls, pre-construction mastery, lead conversion scripts and the Findle toolkit. Join the waitlist — coming soon, no charge today.',
  alternates: { canonical: 'https://www.findle.global/agents/mentoring' },
  openGraph: {
    title: 'Findle Agent Mentoring Programme',
    description:
      'Learn pre-construction. Win clients. Grow on Findle — with a mentor every week. Join the waitlist.',
    url: 'https://www.findle.global/agents/mentoring',
    images: [{ url: 'https://www.findle.global/sam-sharma.jpg' }],
  },
};

const PILLARS = [
  {
    icon: '◉',
    title: 'Weekly live sessions',
    body: 'Launches, pricing, deposits & HST, explained plainly.',
  },
  {
    icon: '☎',
    title: '1:1 mentor calls',
    body: 'Your deals, your pipeline, your next move — reviewed together.',
  },
  {
    icon: '✎',
    title: 'Scripts & playbooks',
    body: 'WhatsApp follow-up, qualifying, and booking the call.',
  },
  {
    icon: '↗',
    title: 'Findle toolkit',
    body: 'Profile, stories & reels, CRM and lead follow-up system.',
  },
];

const TRACKS = [
  {
    name: 'New Agent',
    body: 'Build your profile, CRM and first pipeline the right way from day one.',
  },
  {
    name: 'Pre-Con Pro',
    body: 'Deposits, HST relief and builder launches — answer buyer questions with confidence.',
  },
  {
    name: 'Team Leader',
    body: 'Systems, accountability and content that turns a team into the local name.',
  },
];

const PATH = [
  {
    step: 'Weeks 1–2',
    title: 'Foundations',
    body: 'Findle profile that sells, CRM setup, your service areas & specialties.',
  },
  {
    step: 'Weeks 3–4',
    title: 'Pre-Con Mastery',
    body: 'Deposits, HST relief, Truth Sheet — know every number before your client asks.',
  },
  {
    step: 'Weeks 5–8',
    title: 'Lead Conversion',
    body: 'Speed-to-lead, WhatsApp scripts, qualifying, booking calls that show up.',
  },
  {
    step: 'Weeks 9–12',
    title: 'Content & Community',
    body: 'Stories & reels system, open houses, referrals — become the local name.',
  },
  {
    step: 'Graduation',
    title: 'Completion badge',
    body: 'Mentor-reviewed profile, completion badge on Findle, alumni community.',
  },
];

const WEEKLY = [
  ['Live group session + Q&A', '60 min'],
  ['1:1 mentor call', '30 min'],
  ['Scripts, templates & tasks', 'Included'],
  ['Pipeline accountability check', 'Weekly'],
] as const;

export default function MentoringPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 text-[#0b1533]">
      {/* Aurora Glass hero */}
      <section
        className="relative -mx-4 overflow-hidden px-5 pb-7 pt-8 text-white sm:mx-0 sm:rounded-[28px]"
        style={{
          background:
            'radial-gradient(420px 220px at 85% 0, rgba(0,229,255,.45), transparent 60%), radial-gradient(340px 220px at 0 30%, rgba(255,193,7,.20), transparent 60%), linear-gradient(160deg,#071633,#0a2a5e 60%,#0b3b6e)',
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-extrabold uppercase tracking-[3px] text-[#9fd8ff]">
            Findle Agents
          </span>
          <span className="rounded-full border border-white/35 bg-white/10 px-3 py-1.5 text-[11px] font-bold">
            Coming soon
          </span>
        </div>
        <h1 className="mt-4 text-[32px] font-black leading-[1.05] tracking-tight sm:text-[40px]">
          Agent Mentoring Programme
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-[#c8dcff]">
          Learn pre-construction. Win clients. Grow on Findle — with a mentor every week. A
          90-day guided path in a small cohort.
        </p>
        <div className="mt-5 flex items-center gap-4 rounded-[20px] border border-white/25 bg-white/10 p-3.5">
          {/* Sam's real headshot — same asset as his agent profile. */}
          <img
            decoding="async"
            src="/sam-sharma.jpg"
            alt="Sam Sharma"
            width={64}
            height={64}
            className="h-16 w-16 shrink-0 rounded-full border-[3px] border-[#00e5ff] object-cover"
          />
          <div>
            <p className="text-base font-extrabold">
              Sam Sharma{' '}
              <span className="ml-1 rounded-full bg-[#fff4d6] px-2 py-0.5 text-[11px] font-extrabold text-[#8a6500]">
                ★ Mentor
              </span>
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#c8dcff]">
              Founder, Findle · REALTOR®
              <br />
              Century 21 Property Zone Realty Inc., Brokerage
            </p>
          </div>
        </div>
        <a
          href="#waitlist"
          className="mt-5 block rounded-2xl bg-gradient-to-r from-[#e8b400] to-[#ffc107] px-5 py-3.5 text-center font-extrabold text-[#0b1533]"
        >
          Join the waitlist — no charge
        </a>
        <p className="mt-3 text-center text-xs text-[#9fd8ff]">
          Pricing coming soon — no charge today. Education only, no income guarantees.
        </p>
      </section>

      {/* Pillars */}
      <section aria-label="What is included" className="mt-6 grid grid-cols-2 gap-3">
        {PILLARS.map((p) => (
          <div
            key={p.title}
            className="rounded-[18px] border border-[#e3ebf5] bg-white p-4 shadow-[0_8px_24px_rgba(11,21,51,.05)]"
          >
            <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-xl bg-[#e8f7fa] font-black text-[#076b7a]">
              {p.icon}
            </div>
            <h2 className="text-sm font-extrabold leading-snug">{p.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#667085]">{p.body}</p>
          </div>
        ))}
      </section>

      {/* Tracks */}
      <section aria-label="Pick your track" className="mt-6 rounded-[20px] border border-[#e3ebf5] bg-white p-5 shadow-[0_8px_24px_rgba(11,21,51,.06)]">
        <p className="text-[11px] font-extrabold uppercase tracking-[2px] text-[#0a8ea3]">
          Pick your track
        </p>
        <div className="mt-4 space-y-4">
          {TRACKS.map((t) => (
            <div key={t.name}>
              <h2 className="text-base font-extrabold">{t.name}</h2>
              <p className="mt-0.5 text-sm leading-relaxed text-[#667085]">{t.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 90-day path */}
      <section aria-label="Your first 90 days" className="mt-6 rounded-[20px] border border-[#e3ebf5] bg-white p-5 shadow-[0_8px_24px_rgba(11,21,51,.06)]">
        <p className="text-[11px] font-extrabold uppercase tracking-[2px] text-[#0a8ea3]">
          Your first 90 days
        </p>
        <div className="mt-2">
          {PATH.map((s, i) => (
            <div
              key={s.step}
              className={`flex gap-3.5 py-3.5 ${i < PATH.length - 1 ? 'border-b border-[#eef2f7]' : ''}`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-black ${
                  s.step === 'Graduation'
                    ? 'bg-gradient-to-br from-[#e8b400] to-[#ffc107] text-[#0b1533]'
                    : 'bg-[#0b1533] text-white'
                }`}
              >
                {s.step === 'Graduation' ? '★' : i + 1}
              </div>
              <div>
                <h2 className="text-sm font-extrabold">
                  {s.step} · {s.title}
                </h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-[#667085]">{s.body}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] font-extrabold uppercase tracking-[2px] text-[#0a8ea3]">
          Every week includes
        </p>
        <table className="mt-1 w-full text-sm">
          <tbody>
            {WEEKLY.map(([label, value]) => (
              <tr key={label} className="border-b border-[#eef2f7] last:border-0">
                <td className="py-2.5 text-[#344054]">{label}</td>
                <td className="py-2.5 text-right font-extrabold">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Waitlist */}
      <section
        id="waitlist"
        aria-label="Join the waitlist"
        className="mt-6 scroll-mt-24 rounded-[20px] border border-[#e3ebf5] bg-white p-5 shadow-[0_8px_24px_rgba(11,21,51,.06)]"
      >
        <p className="text-[11px] font-extrabold uppercase tracking-[2px] text-[#0a8ea3]">
          Join the waitlist
        </p>
        <h2 className="mt-2 text-xl font-black tracking-tight">
          First cohort opens soon — get in line.
        </h2>
        <p className="mb-4 mt-1.5 text-sm leading-relaxed text-[#667085]">
          No enrolment yet and nothing to pay. Join the waitlist and Sales will email you when
          applications open.
        </p>
        <MentoringWaitlistForm />
      </section>

      <p className="mt-6 text-center text-xs leading-relaxed text-[#98a2b3]">
        Education only — no income, sales or lead guarantees. Mentoring by Sam Sharma, REALTOR®,
        Century 21 Property Zone Realty Inc., Brokerage. Questions?{' '}
        <Link href="/agents/sam-sharma" className="font-bold text-[#076b7a] underline">
          Talk to Sales Team
        </Link>{' '}
        ·{' '}
        <Link href="/agents" className="font-bold text-[#076b7a] underline">
          Findle agents
        </Link>
      </p>
    </main>
  );
}
