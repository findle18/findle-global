// CRM v2 rule 9 helpers (Dec 17, 2026): one DB page at a time.
// Pure parsing/scope logic shared by the paginated CRM APIs + tests.
export const CRM_LIST_PAGE_SIZE = 20;

export function parsePage(raw: string | null): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 100000) : 1;
}
export function pageRange(page: number, size = CRM_LIST_PAGE_SIZE) {
  const from = (page - 1) * size;
  return { from, to: from + size - 1 };
}
export function showingText(page: number, count: number, total: number, size = CRM_LIST_PAGE_SIZE) {
  if (!total || !count) return `Showing 0 of ${total}`;
  const from = (page - 1) * size + 1;
  return `Showing ${from}-${from + count - 1} of ${total}`;
}
/** Strip PostgREST or-filter metacharacters from a search term. */
export function safeSearchTerm(raw: string | null): string {
  return (raw || '').replace(/[,()*%\\"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}
export type TeamMemberLite = { user_id: string; email: string | null; role: string; vertical: string };
/** Contact visibility mirrors RLS: owner all; broker finance/both;
 *  agent own/unassigned realty/both. Applied as DB filters by callers. */
export function contactScope(member: TeamMemberLite):
  | { kind: 'all' }
  | { kind: 'verticals'; verticals: string[] }
  | { kind: 'agent'; userId: string; verticals: string[] } {
  if (member.role === 'owner') return { kind: 'all' };
  if (member.role === 'broker') return { kind: 'verticals', verticals: ['finance', 'both'] };
  return { kind: 'agent', userId: member.user_id, verticals: ['realty', 'both'] };
}
export function canSeeContactScope(member: TeamMemberLite, c: { owner_id?: string | null; vertical?: string | null }): boolean {
  const s = contactScope(member);
  if (s.kind === 'all') return true;
  const v = c.vertical || 'realty';
  if (!s.verticals.includes(v)) return false;
  return s.kind === 'verticals' || !c.owner_id || c.owner_id === s.userId;
}
/** Vertical a caller may create in; null = not allowed. */
export function createVertical(member: TeamMemberLite, requested: unknown): string | null {
  const v = typeof requested === 'string' && requested ? requested : null;
  if (member.role === 'broker') return !v || v === 'finance' ? 'finance' : null;
  if (member.role === 'agent') return !v || v === 'realty' ? 'realty' : null;
  if (member.role === 'owner') return v && ['realty', 'finance', 'both'].includes(v) ? v : 'realty';
  return null;
}
