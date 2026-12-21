// Phase 1 (Sam Dec 19, 2026 preview): Ask Findle CRM, AI morning
// briefing, pursuit score + stale alerts. Deterministic, read-only,
// runs on rows already loaded in the CRM — no external AI call, no
// charge, and NO MLS data (contacts/tasks/pipeline only).
import { crmStageOf, type CrmContact } from './crm-phase2';

export type Pursuit = { score: number; band: 'Pursue now' | 'Warm' | 'Watch'; why: string[] };
export type Stale = { days: number; sla: number; reason: string };

const DAY = 86_400_000;
export const STAGE_SLA_DAYS: Record<string, number> = {
  New: 1, Contacted: 3, Qualified: 5, Showing: 7, Offer: 3, Firm: 3, Closed: 9999, Nurture: 30, Lost: 9999,
};

export function daysSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null;
}

export function pursuitScore(
  c: CrmContact, baseScore: number, lastTouchIso: string | null,
  replyWaiting: boolean, hasOpenTask: boolean, now: number,
): Pursuit {
  let s = Math.round(baseScore * 0.55);
  const why: string[] = [];
  if (baseScore >= 60) why.push(`Hot score ${baseScore}`);
  const idle = daysSince(lastTouchIso || c.created_at, now) ?? 0;
  if (replyWaiting) { s += 25; why.push('Replied — waiting on Findle'); }
  if (c.pre_approved) { s += 10; why.push('Pre-approved'); }
  if (c.budget_max_cents) { s += 5; why.push('Budget on file'); }
  if ((c.areas || []).length) { s += 5; why.push(`Area: ${(c.areas || []).join(', ')}`); }
  if (!hasOpenTask) { s += 5; why.push('No next action set'); }
  if (idle >= 14) { s += 8; why.push(`Untouched ${idle} days`); }
  else if (idle <= 2) { s += 6; why.push('Active in last 2 days'); }
  const stage = crmStageOf(c.stage);
  if (stage === 'Qualified' || stage === 'Showing' || stage === 'Offer' || stage === 'Firm') {
    s += 10; why.push(`Stage: ${stage}`);
  }
  s = Math.max(0, Math.min(100, s));
  return { score: s, band: s >= 65 ? 'Pursue now' : s >= 40 ? 'Warm' : 'Watch', why: why.slice(0, 3) };
}

export function staleInfo(c: CrmContact, lastTouchIso: string | null, now: number): Stale | null {
  const stage = crmStageOf(c.stage);
  const sla = STAGE_SLA_DAYS[stage] ?? 7;
  if (sla > 9000) return null;
  const days = daysSince(lastTouchIso || c.created_at, now);
  if (days === null || days <= sla) return null;
  return { days, sla, reason: `${stage} · no touch in ${days}d (SLA ${sla}d)` };
}

export type AskResult = { summary: string; contacts: CrmContact[] };

function budgetCap(q: string): number | null {
  const m = q.match(/(?:under|below|max|up to)\s*\$?\s*([\d.]+)\s*(m|million|k)?/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  const mult = /m|million/i.test(m[2] || '') ? 1_000_000 : /k/i.test(m[2] || '') ? 1_000 : n < 10 ? 1_000_000 : 1;
  return n * mult * 100; // cents
}

export function askCrm(
  question: string,
  rows: { contact: CrmContact; baseScore: number; lastTouchIso: string | null; replyWaiting: boolean; hasOpenTask: boolean }[],
  now: number,
): AskResult {
  const q = question.trim().toLowerCase();
  if (!q) return { summary: 'Ask about hot, stale, a city, a budget or a stage.', contacts: [] };
  const cap = budgetCap(q);
  const untouchedM = q.match(/(?:not touched|untouched|no touch|stale).*?(\d+)\s*days?/);
  const untouchedDays = untouchedM ? parseInt(untouchedM[1], 10) : /\bstale\b/.test(q) ? 0 : null;
  const wantHot = /\bhot\b/.test(q);
  const wantPre = /pre.?approved/.test(q);
  const wantReply = /needs? reply|waiting|replied/.test(q);
  const wantNoNext = /no next|no task|no follow/.test(q);
  const stages = Object.keys(STAGE_SLA_DAYS).filter((s) => q.includes(s.toLowerCase()));
  // Area words: match against areas actually on file (never invent a city).
  const areasOnFile = [...new Set(rows.flatMap((r) => r.contact.areas || []))];
  const areaHits = areasOnFile.filter((a) => a && q.includes(a.toLowerCase()));

  const scored = rows.map((r) => ({
    ...r,
    pursuit: pursuitScore(r.contact, r.baseScore, r.lastTouchIso, r.replyWaiting, r.hasOpenTask, now),
    stale: staleInfo(r.contact, r.lastTouchIso, now),
    idle: daysSince(r.lastTouchIso || r.contact.created_at, now) ?? 0,
  }));
  const hits = scored.filter((r) => {
    const c = r.contact;
    if (wantHot && !(r.baseScore >= 60 || r.pursuit.score >= 65)) return false;
    if (wantPre && !c.pre_approved) return false;
    if (wantReply && !r.replyWaiting) return false;
    if (wantNoNext && r.hasOpenTask) return false;
    if (stages.length && !stages.includes(crmStageOf(c.stage))) return false;
    if (areaHits.length && !(c.areas || []).some((a) => areaHits.includes(a))) return false;
    if (cap !== null && !(c.budget_max_cents && c.budget_max_cents <= cap)) return false;
    if (untouchedDays !== null) {
      if (untouchedDays > 0 ? r.idle < untouchedDays : !r.stale) return false;
    }
    // No recognized filter: fall back to name/area/source text match.
    if (!wantHot && !wantPre && !wantReply && !wantNoNext && !stages.length &&
        !areaHits.length && cap === null && untouchedDays === null) {
      const hay = `${c.name || ''} ${(c.areas || []).join(' ')} ${c.source || ''} ${c.stage || ''}`.toLowerCase();
      return q.split(/\s+/).filter((w) => w.length > 2).some((w) => hay.includes(w));
    }
    return true;
  }).sort((a, b) => b.pursuit.score - a.pursuit.score);

  const bits: string[] = [];
  if (wantHot) bits.push('hot');
  if (areaHits.length) bits.push(`in ${areaHits.join(' / ')}`);
  if (cap !== null) bits.push(`budget ≤ $${Math.round(cap / 100).toLocaleString('en-CA')}`);
  if (untouchedDays !== null) bits.push(untouchedDays > 0 ? `untouched ${untouchedDays}+ days` : 'stale past SLA');
  if (wantPre) bits.push('pre-approved');
  if (wantReply) bits.push('waiting for a reply');
  if (wantNoNext) bits.push('no next action');
  if (stages.length) bits.push(`stage ${stages.join(' / ')}`);
  return {
    summary: `${hits.length} lead${hits.length === 1 ? '' : 's'}${bits.length ? ` · ${bits.join(' · ')}` : ''} — read-only, ranked by pursuit score.`,
    contacts: hits.slice(0, 20).map((r) => r.contact),
  };
}
