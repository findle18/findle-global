// CRM Tasks API (Dec 17, 2026, CRM v2 gaps preview): rule 9 server
// pagination — DB range + exact count + exact filter/priority counts.
// Scope mirrors RLS: owner all; agent own/unassigned; broker finance
// contacts' tasks (via contact vertical) — applied as DB filters.
import { NextResponse } from 'next/server';
import { requireCrmTeam } from '../../../../lib/crm-team-auth';
import { CRM_LIST_PAGE_SIZE, pageRange, parsePage, showingText } from '../../../../lib/crm-server-page';

export const dynamic = 'force-dynamic';
const COLS = 'id,title,lead_id,deal_id,contact_id,assignee_id,due_date,due_at,priority,done,done_at,created_at,contact:crm_contacts(id,name,vertical,owner_id,lead_id)';

export async function GET(req: Request) {
  const auth = await requireCrmTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc, user } = auth;
  const p = new URL(req.url).searchParams;
  const page = parsePage(p.get('page'));
  const filter = ['open', 'overdue', 'done', 'all'].includes(p.get('filter') || '')
    ? p.get('filter')! : 'open';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });

  // Broker scope: finance/both contact ids (ids only, DB-filtered).
  let brokerContactIds: string[] | null = null;
  if (member.role === 'broker') {
    brokerContactIds = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await svc.from('crm_contacts').select('id')
        .in('vertical', ['finance', 'both']).range(from, from + 999);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      brokerContactIds.push(...(data || []).map((r: any) => r.id));
      if (!data || data.length < 1000) break;
    }
  }
  const scoped = (q: any) => {
    if (member.role === 'agent') return q.or(`assignee_id.is.null,assignee_id.eq.${user.id}`);
    if (member.role === 'broker') {
      return brokerContactIds!.length
        ? q.in('contact_id', brokerContactIds)
        : q.eq('contact_id', '00000000-0000-0000-0000-000000000000');
    }
    return q;
  };
  const filtered = (q: any, f: string) => {
    if (f === 'open') return q.eq('done', false);
    if (f === 'done') return q.eq('done', true);
    if (f === 'overdue') return q.eq('done', false).lt('due_date', today);
    return q;
  };
  try {
    const countOf = async (f: string, priority?: string) => {
      let q = filtered(scoped(svc.from('crm_tasks').select('id', { count: 'exact', head: true })), f);
      if (priority) q = q.eq('priority', priority);
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    };
    const [open, overdue, done, all, high, normal, low, membersQ] = await Promise.all([
      countOf('open'), countOf('overdue'), countOf('done'), countOf('all'),
      countOf('open', 'High'), countOf('open', 'Normal'), countOf('open', 'Low'),
      svc.from('crm_team_members').select('id,user_id,email,role,vertical'),
    ]);
    const { from, to } = pageRange(page);
    const { data, error, count } = await filtered(
      scoped(svc.from('crm_tasks').select(COLS, { count: 'exact' })), filter)
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }).order('id', { ascending: true })
      .range(from, to);
    if (error) throw error;
    const rows = (data || []).map((t: any) => ({
      ...t,
      contactName: t.contact?.name || null,
      linkedContactId: t.contact_id || t.contact?.id || null,
    }));
    const total = count ?? rows.length;
    return NextResponse.json({
      rows, total, page, pageSize: CRM_LIST_PAGE_SIZE,
      showing: showingText(page, rows.length, total),
      counts: { open, overdue, done, all },
      priorityCounts: { High: high, Normal: normal, Low: low },
      members: membersQ.data || [], today,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Could not load tasks.' }, { status: 500 });
  }
}
