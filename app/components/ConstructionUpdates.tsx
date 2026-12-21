import { supabase } from '../../lib/supabase';

// Construction updates for buyers who reserved (2026-11-27, "Let
// builders find me" supporting view).
//
// Rows come ONLY from public.project_updates — dated builder photos /
// milestones Sam records (milestone, date the photo was taken, caption,
// source, next-update date when the builder provides one). Until a
// project has verified updates, this section is hidden entirely
// (2026-12-03 empty-section rule) — never stock construction photos,
// never a milestone inferred from selling_status.

const MILESTONE_LABELS: Record<string, string> = {
  excavation: 'Excavation',
  structure: 'Structure',
  topped_off: 'Topped off',
  occupancy: 'Occupancy',
  completion: 'Completion',
  other: 'Update',
};

interface UpdateRow {
  id: string;
  milestone: string;
  update_date: string;
  caption: string | null;
  source: string;
  next_update_date: string | null;
}

export default async function ConstructionUpdates({ projectId }: { projectId: string; projectTitle: string }) {
  const { data } = await supabase
    .from('project_updates')
    .select('id, milestone, update_date, caption, source, next_update_date')
    .eq('project_id', projectId)
    .order('update_date', { ascending: false });
  const updates = (data ?? []) as UpdateRow[];

  if (updates.length === 0) return null;

  return (
    <section className="mb-10">
      <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-3">Construction updates</h2>
      <ol className="space-y-4">
          {updates.map((u) => (
            <li key={u.id} className="rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] shadow-sm p-5">
              <p className="text-[14px] font-bold text-[#101828]">
                {MILESTONE_LABELS[u.milestone] ?? u.milestone} · {u.update_date}
              </p>
              {u.caption && <p className="text-[14px] text-[#475467] mt-1">{u.caption}</p>}
              <p className="text-[13px] text-[#667085] mt-2">
                Source: {u.source}
                {u.next_update_date ? ` · Next update: ${u.next_update_date}` : ' · Next update date not provided by the builder'}
              </p>
            </li>
          ))}
      </ol>
    </section>
  );
}
