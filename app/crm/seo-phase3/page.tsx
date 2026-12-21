// Phase 3 admin (preview): 10 backlink tracker/drafts (UNSENT),
// 11 monthly tracker template, 12 repurposing drafts. CRM-gated by
// app/crm/layout (CrmShell, noindex). Nothing here sends or posts.
import { BACKLINK_DRAFTS, BACKLINK_PLAN, MONTHLY_TRACKER_ROWS, REPURPOSING_DRAFTS } from '../../../lib/seo-phase3';

const card = 'rounded-2xl bg-white p-4 shadow-sm border border-cyan-100';

export default function SeoPhase3AdminPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
      <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]">SEO/AI Phase 3 — backlinks, tracker, repurposing</h1>
      <p className="text-sm text-slate-600">
        Drafts only. Nothing is sent or posted without Sam’s go per batch. Alert emails
        remain parked last (Dec 14) — tools capture consent only, sends gated/dry-run.
        Baseline: Findle 2/25 = 8% share of voice (search-index proxy), city discovery 0/11.
      </p>

      <section className={card}>
        <h2 className="text-lg font-semibold text-[#060d36]">10 · Backlink outreach plan (90 days)</h2>
        <ul className="mt-2 space-y-2 text-sm text-slate-700">
          {BACKLINK_PLAN.map((r) => (
            <li key={r.window}><strong>{r.window}:</strong> {r.focus}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-600">
          Tracker columns: target · contact (verified before sending) · date pitched ·
          reply · link live Y/N · anchor · landing page. Status for every row below: <strong>not sent</strong>.
        </p>
        <div className="mt-3 space-y-3">
          {BACKLINK_DRAFTS.map((d) => (
            <article key={d.name} className="rounded-xl border border-slate-100 p-3">
              <h3 className="text-sm font-semibold text-[#060d36]">{d.name} — draft, unsent</h3>
              <p className="text-sm text-slate-600">Subject: {d.subject}</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{d.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold text-[#060d36]">11 · Monthly tracker template (rerun 1st of month)</h2>
        <p className="mt-1 text-sm text-slate-600">
          Same 75 questions, same tools, same scoring each month. Search-index proxy is
          labelled as proxy, never as live ChatGPT/Perplexity/Gemini/Claude/Copilot.
          Counts re-verified live before reporting; write “not accessed” where tool access
          is missing — no metric invented.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200">
              <th className="py-2 pr-3">Metric</th><th className="py-2 pr-3">Last month</th>
              <th className="py-2 pr-3">This month</th><th className="py-2">Change</th>
            </tr></thead>
            <tbody>
              {MONTHLY_TRACKER_ROWS.map((r) => (
                <tr key={r} className="border-b border-slate-100">
                  <td className="py-2 pr-3">{r}</td><td className="py-2 pr-3">—</td>
                  <td className="py-2 pr-3">—</td><td className="py-2">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Per-question log: # · question · intent · city · Findle Y/N · cited competitors ·
          sentiment · target page · action. Competitor table + top-3 actions with owner and
          due date each month. Live workspace: <a className="underline" href="/crm/ai-visibility">AI Search Visibility</a>.
        </p>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold text-[#060d36]">12 · Repurposing drafts (unsent, unposted)</h2>
        <p className="mt-1 text-sm text-slate-600">
          Every article → 1 silent Reel script (Findle branding only, no headshot), 1 LinkedIn
          post, 1 carousel, 1 newsletter section. Nothing posted/sent without Sam’s go.
        </p>
        <div className="mt-3 space-y-3">
          {REPURPOSING_DRAFTS.map((d) => (
            <article key={d.article} className="rounded-xl border border-slate-100 p-3 text-sm leading-relaxed text-slate-700">
              <h3 className="font-semibold text-[#060d36]">{d.article}</h3>
              <p className="mt-1"><strong>Reel:</strong> {d.reel}</p>
              <p className="mt-1"><strong>LinkedIn:</strong> {d.linkedin}</p>
              <p className="mt-1"><strong>Carousel:</strong> {d.carousel}</p>
              <p className="mt-1"><strong>Newsletter:</strong> {d.newsletter}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
