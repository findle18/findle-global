// Sale-readiness logic (Sam, Dec 19, 2026 — approved preview model).
// Transparent rule-based score /100 from the seller's own answers plus
// asking-price evidence strength: Pricing evidence 30, Condition 25,
// Presentation 25, Timing 20. Estimate only — not an appraisal, not
// market value, no value-uplift or dollar-cost claims (relative $/$$
// only, "get quotes"). Under 8 comps: pricing = insufficient evidence,
// score is partial and capped at 70, matching the no-number estimate rule.

export type Condition = 'updated' | 'mostly-original' | 'needs-work';
export type Presentation = 'photo-ready' | 'lived-in' | 'needs-declutter';
export type Timeline = 'now' | '1-3' | '3-6' | 'exploring';

export type ReadinessAnswers = {
  condition: Condition;
  presentation: Presentation;
  timeline: Timeline;
};

export const DEFAULT_ANSWERS: ReadinessAnswers = {
  condition: 'mostly-original',
  presentation: 'lived-in',
  timeline: '1-3',
};

export type Improvement = {
  id: string;
  title: string;
  why: string;
  effort: 'Low' | 'Medium';
  cost: '$' | '$$';
  impact: 'High' | 'Medium';
  component: 'condition' | 'presentation';
  points: number;
};

const CONDITION_POINTS: Record<Condition, number> = {
  updated: 25,
  'mostly-original': 15,
  'needs-work': 6,
};
const PRESENTATION_POINTS: Record<Presentation, number> = {
  'photo-ready': 25,
  'lived-in': 15,
  'needs-declutter': 6,
};
const TIMING_POINTS: Record<Timeline, number> = {
  now: 20,
  '1-3': 16,
  '3-6': 11,
  exploring: 5,
};

export function pricingPoints(comps: number): number | null {
  if (comps < 8) return null; // insufficient evidence
  if (comps >= 20) return 30;
  if (comps >= 12) return 26;
  return 22;
}

export function rankedImprovements(a: ReadinessAnswers): Improvement[] {
  const list: Improvement[] = [];
  if (a.condition === 'needs-work') {
    list.push({
      id: 'repairs', title: 'Fix known repairs first',
      why: 'Leaks, damage and non-working fixtures are the first thing buyers and inspectors flag.',
      effort: 'Medium', cost: '$$', impact: 'High', component: 'condition', points: 10,
    });
  }
  if (a.presentation !== 'photo-ready') {
    list.push({
      id: 'declutter', title: 'Declutter + deep clean',
      why: 'Clear surfaces and thin closets so rooms read larger in photos and at showings.',
      effort: 'Medium', cost: '$', impact: 'High', component: 'presentation', points: 8,
    });
  }
  if (a.condition !== 'updated') {
    list.push({
      id: 'paint', title: 'Paint touch-ups in a neutral tone',
      why: 'Scuffed or dated paint makes a well-kept home look tired in listing photos.',
      effort: 'Medium', cost: '$$', impact: 'Medium', component: 'condition', points: 6,
    });
  }
  if (a.presentation !== 'photo-ready') {
    list.push({
      id: 'photos', title: 'Lighting + professional photos',
      why: 'The first photo is your listing’s front door online — bright, honest photos of every main room.',
      effort: 'Low', cost: '$', impact: 'High', component: 'presentation', points: 5,
    });
  }
  if (a.presentation !== 'photo-ready' && (a.timeline === 'now' || a.timeline === '1-3')) {
    list.push({
      id: 'staging', title: 'Staging consult',
      why: 'Arrange each room around one clear purpose so buyers can picture their own life there.',
      effort: 'Low', cost: '$$', impact: 'Medium', component: 'presentation', points: 4,
    });
  }
  list.push({
    id: 'curb', title: 'Curb appeal tidy-up',
    why: 'Entry, lawn and walkway set the tone before buyers step inside.',
    effort: 'Low', cost: '$', impact: 'Medium', component: 'presentation', points: 3,
  });
  const impactRank = { High: 0, Medium: 1 } as const;
  return list.sort(
    (x, y) => impactRank[x.impact] - impactRank[y.impact] || y.points - x.points,
  );
}

export type ReadinessBreakdown = {
  pricing: number | null; // null = insufficient evidence
  condition: number;
  presentation: number;
  timing: number;
  total: number;
  partial: boolean;
  cap: number;
};

export function readinessBreakdown(
  a: ReadinessAnswers,
  comps: number,
  done: ReadonlySet<string> = new Set(),
): ReadinessBreakdown {
  const pricing = pricingPoints(comps);
  let condition = CONDITION_POINTS[a.condition];
  let presentation = PRESENTATION_POINTS[a.presentation];
  for (const item of rankedImprovements(a)) {
    if (!done.has(item.id)) continue;
    if (item.component === 'condition') condition = Math.min(25, condition + item.points);
    else presentation = Math.min(25, presentation + item.points);
  }
  const timing = TIMING_POINTS[a.timeline];
  const partial = pricing === null;
  const cap = partial ? 70 : 100;
  const total = Math.min(cap, (pricing ?? 0) + condition + presentation + timing);
  return { pricing, condition, presentation, timing, total, partial, cap };
}

export function readinessSummary(
  a: ReadinessAnswers,
  comps: number,
  done: ReadonlySet<string> = new Set(),
): string {
  const b = readinessBreakdown(a, comps, done);
  const ranked = rankedImprovements(a)
    .filter((i) => !done.has(i.id))
    .map((i) => i.title)
    .join(', ');
  return (
    ` Sale-readiness estimate: ${b.total}/100${b.partial ? ' (partial — pricing evidence insufficient)' : ''}` +
    ` from the seller’s own answers (condition ${a.condition}, presentation ${a.presentation}, timeline ${a.timeline})` +
    (ranked ? `; ranked next steps: ${ranked}.` : '; all ranked improvements marked done.')
  );
}
