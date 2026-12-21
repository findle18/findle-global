// Findle Experts — Social layer, Phase 1 (2026-11-25).
// "Agents posting about this project" — server component for project
// pages. Reads public agent_posts tagged to this project's slug, with
// the posting agent's profile. Renders nothing when no agent has posted
// about the project yet.
import Link from 'next/link';
import { supabase } from '../../lib/supabase';

export default async function AgentsOnProject({ slug }: { slug: string }) {
  const { data: posts } = await supabase
    .from('agent_posts')
    .select('id, body, media_url, media_kind, created_at, agent:agent_profiles(id, handle, display_name, avatar_url)')
    .eq('project_slug', slug)
    .order('created_at', { ascending: false })
    .limit(3);
  const raw = ((posts || []) as unknown) as {
    id: string;
    body: string;
    media_url: string | null;
    media_kind: string;
    created_at: string;
    agent:
      | { id: string; handle: string; display_name: string; avatar_url: string | null }
      | { id: string; handle: string; display_name: string; avatar_url: string | null }[]
      | null;
  }[];
  const rows = raw
    .map((r) => ({
      ...r,
      agent: Array.isArray(r.agent) ? r.agent[0] ?? null : r.agent,
    }))
    .filter((r) => r.agent);
  if (rows.length === 0) return null;

  return (
    <section className="mb-12" aria-label="Agents posting about this project">
      <div className="flex items-end justify-between mb-6">
        <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828]">
          Agents posting about this project
        </h2>
        <Link href="/agents" className="text-[13px] font-bold text-[#0E7490] hover:underline shrink-0">
          All agents →
        </Link>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {rows.map((p) => (
          <article
            key={p.id}
            className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-sm p-5 space-y-3"
          >
            <Link href={`/agents/${p.agent?.handle || ''}`} className="flex items-center gap-3">
              {p.agent?.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img decoding="async"
                  src={p.agent.avatar_url}
                  alt={p.agent.display_name}
                  width={40}
                  height={40}
                  className="rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="w-10 h-10 rounded-full bg-[#42E5F7] text-[#060D36] font-bold flex items-center justify-center shrink-0">
                  {(p.agent?.display_name || '?').trim().charAt(0).toUpperCase()}
                </span>
              )}
              <span>
                <span className="block font-bold text-[14px] text-[#101828]">
                  {p.agent?.display_name || 'Findle agent'}
                </span>
                <span className="block text-[12px] text-[#667085]">
                  @{p.agent?.handle || 'agent'} ·{' '}
                  {new Date(p.created_at).toLocaleDateString('en-CA')}
                </span>
              </span>
            </Link>
            <p className="text-[14px] leading-relaxed text-[#475467] line-clamp-4">{p.body}</p>
            <Link
              href={`/agents/${p.agent?.handle || ''}`}
              className="inline-block text-[13px] font-bold text-[#0E7490] hover:underline"
            >
              See their work →
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
