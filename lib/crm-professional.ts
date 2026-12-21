// Professional CRM Phase 1 (Dec 15, 2026): follow-up discipline.
// Pure logic only — no sends, no charges. Every open lead needs an
// owner, a next action, and a due date; the system creates the task.
import { stageOf } from './crm-unified';

export const SLA_HOURS: Record<string, number> = {
  New: 0.083, // 5-minute speed-to-lead
  Contacted: 48, Qualified: 72, Showing: 72, Offer: 48, Firm: 168,
  Nurture: 720, Closed: Infinity, Lost: Infinity,
};
export const LOST_REASONS = ['Has agent', 'Bought elsewhere', 'Budget', 'Timeline pushed', 'No response', 'Not qualified', 'Duplicate', 'Other'] as const;

export type ProLead = {
  id: string; name?: string | null; stage?: string | null; source?: string | null;
  owner?: string | null; nextAction?: string | null; dueAt?: string | null;
  createdAt: string; firstContactAt?: string | null; spam?: boolean; hot?: boolean;
};
const OPEN = (s: string) => !['Closed', 'Lost'].includes(s);

export function autoTaskFor(lead: ProLead, now = new Date()) {
  const stage = stageOf(lead.stage);
  if (!OPEN(stage) || lead.spam) return null; // spam silent, closed done
  const due = new Date(now.getTime() + Math.min(SLA_HOURS[stage] ?? 48, 48) * 3600_000);
  return {
    title: stage === 'New' ? `Call ${lead.name || 'new lead'} — 5-min speed to lead` : `Follow up ${lead.name || 'lead'} (${stage})`,
    dueAt: due.toISOString(), priority: stage === 'New' || lead.hot ? 'High' : 'Normal',
    owner: lead.owner || null, nextAction: stage === 'New' ? 'Call now' : 'Follow up',
  };
}

export function todayQueue(leads: ProLead[], now = new Date()) {
  const endToday = new Date(now); endToday.setHours(23, 59, 59, 999);
  const rows = leads.filter((l) => OPEN(stageOf(l.stage)) && !l.spam).map((l) => {
    const due = l.dueAt ? new Date(l.dueAt) : null;
    const ageH = (now.getTime() - new Date(l.createdAt).getTime()) / 3600_000;
    const slaH = SLA_HOURS[stageOf(l.stage)] ?? 48;
    return { ...l, stage: stageOf(l.stage), ageHours: Math.round(ageH * 10) / 10,
      overdue: !!due && due < now, dueToday: !!due && due >= now && due <= endToday,
      noNextAction: !l.nextAction, unassigned: !l.owner,
      slaBreached: ageH > slaH, speedMinutes: stageOf(l.stage) === 'New' ? Math.round(ageH * 60) : null };
  });
  const rank = (r: any) => (r.overdue ? 0 : r.hot ? 1 : r.dueToday ? 2 : r.noNextAction ? 3 : 4);
  return rows.sort((a, b) => rank(a) - rank(b) || b.ageHours - a.ageHours);
}

export function pipelineSla(leads: ProLead[], now = new Date()) {
  const byStage: Record<string, { count: number; breached: number; avgAgeDays: number }> = {};
  for (const l of leads) {
    const s = stageOf(l.stage); const ageH = (now.getTime() - new Date(l.createdAt).getTime()) / 3600_000;
    byStage[s] = byStage[s] || { count: 0, breached: 0, avgAgeDays: 0 };
    byStage[s].count++; byStage[s].avgAgeDays += ageH / 24;
    if (OPEN(s) && ageH > (SLA_HOURS[s] ?? 48)) byStage[s].breached++;
  }
  for (const v of Object.values(byStage)) v.avgAgeDays = v.count ? Math.round((v.avgAgeDays / v.count) * 10) / 10 : 0;
  return byStage;
}

export function validateStageMove(stage: string, lostReason?: string | null) {
  if (stageOf(stage) === 'Lost' && !(LOST_REASONS as readonly string[]).includes(lostReason || ''))
    return { ok: false, error: `Lost reason required: ${LOST_REASONS.join(', ')}` };
  return { ok: true };
}

export function reports(leads: ProLead[]) {
  const real = leads.filter((l) => !l.spam);
  const bySource: Record<string, { leads: number; qualified: number; closed: number; conversionPct: number }> = {};
  let respSum = 0, respN = 0, within5 = 0;
  for (const l of real) {
    const src = l.source || 'Unknown'; const s = stageOf(l.stage);
    bySource[src] = bySource[src] || { leads: 0, qualified: 0, closed: 0, conversionPct: 0 };
    bySource[src].leads++;
    if (['Qualified', 'Showing', 'Offer', 'Firm', 'Closed'].includes(s)) bySource[src].qualified++;
    if (s === 'Closed') bySource[src].closed++;
    if (l.firstContactAt) {
      const m = (new Date(l.firstContactAt).getTime() - new Date(l.createdAt).getTime()) / 60_000;
      if (m >= 0) { respSum += m; respN++; if (m <= 5) within5++; }
    }
  }
  for (const v of Object.values(bySource)) v.conversionPct = v.leads ? Math.round((v.closed / v.leads) * 1000) / 10 : 0;
  return { bySource, total: real.length,
    closed: real.filter((l) => stageOf(l.stage) === 'Closed').length,
    conversionPct: real.length ? Math.round((real.filter((l) => stageOf(l.stage) === 'Closed').length / real.length) * 1000) / 10 : 0,
    avgResponseMinutes: respN ? Math.round(respSum / respN) : null,
    within5MinPct: respN ? Math.round((within5 / respN) * 100) : null, responseSample: respN };
}
