// Unified CRM integration (Dec 14, 2026): dedupe, source labels,
// routing dry-run, pipeline + gated automation eligibility. Pure logic —
// no sends ever happen here; automation drafts stay disabled until Sam go.
export const PIPELINE_STAGES = ['New','Contacted','Qualified','Showing','Offer','Firm','Closed','Nurture','Lost'] as const;
export type PipelineStage = typeof PIPELINE_STAGES[number];

export function normEmail(v?: string | null): string { return (v || '').trim().toLowerCase(); }
export function normPhone(v?: string | null): string {
  const d = (v || '').replace(/\D/g, '');
  return d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
}
export function dedupeKey(email?: string | null, phone?: string | null, name?: string | null): string {
  const e = normEmail(email); if (e) return `e:${e}`;
  const p = normPhone(phone); if (p.length >= 10) return `p:${p}`;
  return `n:${(name || 'unknown').trim().toLowerCase()}`;
}

const SOURCE_LABELS: Record<string,string> = {
  showing_request: 'Showing request', home_evaluation: 'Home evaluation',
  talk_to_sam: 'Talk to Sam', vip_modal: 'VIP modal', website: 'Website',
  mobile_signup: 'Mobile signup', 'Meta Ads': 'Meta Ads', Facebook: 'Facebook',
};
export function sourceLabel(s?: string | null): string {
  if (!s) return 'Unknown source';
  return SOURCE_LABELS[s] || s.replace(/_/g, ' ');
}

// Conservative spam signal for automation gating only (never deletes,
// never notifies): gibberish name, dotted-gmail stuffing, throwaway domains.
export function spamLike(name?: string | null, email?: string | null): boolean {
  const e = normEmail(email); const n = (name || '').trim();
  if (/@(yosan\.edu|bellsouth\.net|benex\.de|whitham\.co\.nz)$/.test(e)) return true;
  const local = e.split('@')[0] || '';
  if ((local.match(/\./g) || []).length >= 4) return true;
  if (n.length >= 12 && !/[aeiou]/i.test(n.replace(/\s/g, ''))) return true;
  if (/^[a-z]{18,}$/i.test(n.replace(/\s/g, ''))) return true;
  return false;
}

export type RouteCandidate = { id: string; email: string | null; role: string; vertical: string; openLeads: number };
export type RouteInput = { vertical: string; areas?: string[] | null };
// Dry-run only: suggests an assignee, never assigns. Finance -> broker
// (Nidhi), realty -> least-loaded agent, fallback owner (Sam).
export function suggestAssignee(input: RouteInput, team: RouteCandidate[]): { member: RouteCandidate | null; reason: string } {
  const finance = input.vertical === 'finance';
  const pool = team.filter((m) => finance ? (m.vertical === 'finance' || m.vertical === 'both') && m.role !== 'owner'
    : m.role === 'agent' && (m.vertical === 'realty' || m.vertical === 'both'));
  const sorted = [...pool].sort((a, b) => a.openLeads - b.openLeads);
  if (sorted[0]) return { member: sorted[0], reason: finance ? 'Finance vertical to mortgage broker' : 'Least-loaded realty agent (dry-run)' };
  const owner = team.find((m) => m.role === 'owner') || null;
  return { member: owner, reason: owner ? 'No eligible agent yet — stays with Sam (dry-run)' : 'No team member available' };
}

export function automationEligible(c: { contactConsent?: boolean | null; marketingConsent?: boolean | null; doNotContact?: boolean; spam?: boolean }): { ok: boolean; reason: string } {
  if (c.doNotContact) return { ok: false, reason: 'Do not contact' };
  if (c.spam) return { ok: false, reason: 'Likely spam — silent, no send' };
  if (!c.contactConsent && !c.marketingConsent) return { ok: false, reason: 'No consent on file' };
  return { ok: true, reason: 'Consent on file — draft only until Sam enables sending' };
}

export function stageOf(raw?: string | null): PipelineStage {
  const s = (raw || '').trim().toLowerCase();
  const hit = PIPELINE_STAGES.find((p) => p.toLowerCase() === s);
  if (hit) return hit;
  if (['new lead','lead',''].includes(s)) return 'New';
  // A3 legacy vocabularies (audit Dec 15) map onto the one stage list.
  const legacy: Record<string, PipelineStage> = {
    'contact requested': 'New', 'actively searching': 'Qualified',
    'consultation scheduled': 'Showing', 'presentation': 'Showing',
    'offer preparation': 'Offer', 'worksheet': 'Offer',
    'signed (aps)': 'Firm', 'under contract': 'Firm',
  };
  if (legacy[s]) return legacy[s];
  if (s.includes('showing') || s.includes('appointment')) return 'Showing';
  if (s.includes('offer')) return 'Offer';
  if (s.includes('firm') || s.includes('conditional')) return 'Firm';
  if (s.includes('clos') || s.includes('won') || s.includes('funded')) return 'Closed';
  if (s.includes('nurture')) return 'Nurture';
  if (s.includes('lost') || s.includes('dead')) return 'Lost';
  if (s.includes('qualif')) return 'Qualified';
  if (s.includes('contact') || s.includes('working') || s.includes('follow')) return 'Contacted';
  return 'New';
}

// A2 (Dec 15 audit): unified POST ownership. Owner any; broker finance
// leads only and never stage; agent own leads only.
export type MutateMember = { role: string; email?: string | null; user_id?: string | null };
export type MutateLead = { agent_id?: string | null; assigned_agent?: string | null; source?: string | null; intent?: string | null; requested_action?: string | null };
export function isFinanceLead(l: MutateLead): boolean {
  return /finance|mortgage/i.test(`${l.source || ''} ${l.intent || ''} ${l.requested_action || ''}`);
}
export function canMutateLeads(member: MutateMember, leads: MutateLead[], action: string): { ok: boolean; error?: string } {
  if (member.role === 'owner') return { ok: true };
  if (member.role === 'broker') {
    if (action === 'stage') return { ok: false, error: 'Finance broker cannot move realty pipeline stages.' };
    return leads.every(isFinanceLead) ? { ok: true } : { ok: false, error: 'Broker can only act on finance leads.' };
  }
  if (member.role === 'agent') {
    const own = (l: MutateLead) => l.agent_id === member.user_id || normEmail(l.assigned_agent) === normEmail(member.email);
    return leads.every(own) ? { ok: true } : { ok: false, error: 'Agents can only act on their own leads.' };
  }
  return { ok: false, error: 'Unknown team role.' };
}
