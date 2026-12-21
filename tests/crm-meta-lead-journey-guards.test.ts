// Meta lead journey guards (Dec 11, 2026): lead_form filter, exit rules,
// quiet-hours deferral, single CASL footer, merge-var mapping.
// Pure logic + fake-DB ingest — no real DB, no provider, nothing sent.
import { describe, it, expect } from 'vitest';
import {
  matchTrigger, advanceEnrolment, exitReasonFor, isQuietHours,
  nextAllowedSendAt, composeEmail, stripBakedCaslFooter, buildMergeVars,
  resolveConfig, DEFAULT_QUIET_HOURS, type RunnerStep, type Enrolment,
} from '../lib/crm-marketing-automation';
import { simulateJourney, renderMerge } from '../lib/crm-marketing';
import { ingestTrigger } from '../lib/crm-marketing-server';

const BC = 'Brampton & Caledon Leads';
const GTA = 'GTA Resale Homes Leads';
const journeys = [
  { id: 'j-bc', trigger: 'new_lead', status: 'dry_run', mode: 'dry_run' as const,
    filter: { lead_form: BC }, leadForm: BC },
  { id: 'j-gta', trigger: 'new_lead', status: 'dry_run', mode: 'dry_run' as const,
    filter: { lead_form: GTA }, leadForm: GTA },
];
const ev = (lead_form?: string) => ({
  trigger: 'new_lead', contactId: 'c1', source: 'meta',
  payload: lead_form ? { lead_form } : {},
});

describe('1. matchTrigger enforces lead_form filter', () => {
  it('each journey enrols only its own form', () => {
    expect(matchTrigger(ev(BC), journeys, [])).toEqual([{ journeyId: 'j-bc', mode: 'dry_run' }]);
    expect(matchTrigger(ev(GTA), journeys, [])).toEqual([{ journeyId: 'j-gta', mode: 'dry_run' }]);
  });
  it('wrong form = 0 enrolments for that journey; unknown form = 0 total', () => {
    expect(matchTrigger(ev(GTA), [journeys[0]], [])).toEqual([]);
    expect(matchTrigger(ev(BC), [journeys[1]], [])).toEqual([]);
    expect(matchTrigger(ev(), journeys, [])).toEqual([]);
    expect(matchTrigger(ev('Some Other Form'), journeys, [])).toEqual([]);
  });
  it('filter via leadForm spelling only also enforced; unfiltered journey unchanged', () => {
    const j = [{ id: 'a', trigger: 'new_lead', status: 'approved', leadForm: BC },
               { id: 'b', trigger: 'new_lead', status: 'approved' }];
    expect(matchTrigger(ev(GTA), j, []).map((m) => m.journeyId)).toEqual(['b']);
    expect(matchTrigger(ev(BC), j, []).map((m) => m.journeyId)).toEqual(['a', 'b']);
  });
  it('draft journeys still never enrol (draft-safe)', () => {
    const draft = journeys.map((j) => ({ ...j, status: 'draft' }));
    expect(matchTrigger(ev(BC), draft, [])).toEqual([]);
  });
});

const steps: RunnerStep[] = [
  { kind: 'email', label: 'Step 0 — Welcome' },
  { kind: 'wait', label: 'Wait 2 days', waitDays: 2 },
  { kind: 'email', label: 'Step 1 — Day 2' },
  { kind: 'wait', label: 'Wait 3 days', waitDays: 3 },
  { kind: 'email', label: 'Step 2 — Day 5' },
  { kind: 'wait', label: 'Wait 5 days', waitDays: 5 },
  { kind: 'email', label: 'Step 3 — Day 10' },
];
const EXIT_RULES = ['reply', 'booking', 'unsubscribe', 'suppression',
  'stage = contacted', 'stage = qualified', 'stage = closed', 'has-realtor'];
const baseFacts = { consented: true, suppressed: false, stage: 'New' };
const enr = (stepIndex = 0): Enrolment => ({
  id: 'e1', journeyId: 'j-bc', contactId: 'c1', stepIndex,
  status: 'active', nextRunAt: '', mode: 'dry_run',
});
const noonToronto = Date.parse('2026-12-11T17:00:00Z'); // 12:00 EST

describe('2. runner enforces exits', () => {
  it.each([
    ['reply', { replied: true }],
    ['booking', { booked: true }],
    ['unsubscribe', { unsubscribed: true }],
    ['suppression', { suppressed: true }],
    ['stage contacted', { stage: 'Contacted' }],
    ['stage qualified', { stage: 'Qualified' }],
    ['stage closed', { stage: 'Closed' }],
    ['has-realtor', { hasRealtor: true }],
  ])('%s exits before queueing', (_label, patch) => {
    const r = advanceEnrolment(steps, enr(), { ...baseFacts, ...patch },
      { now: noonToronto, exitRules: EXIT_RULES, quietHours: DEFAULT_QUIET_HOURS });
    expect(r.action.type).toBe('exit');
    expect(r.enrolment.status).toBe('exited');
  });
  it('legacy stage labels: Actively searching exits as qualified; Nurture does not exit as contacted', () => {
    expect(exitReasonFor({ ...baseFacts, stage: 'Actively searching' }, EXIT_RULES)).toBe('stage = qualified');
    expect(exitReasonFor({ ...baseFacts, stage: 'Nurture' }, EXIT_RULES)).toBeNull();
    expect(exitReasonFor({ ...baseFacts, stage: 'New' }, EXIT_RULES)).toBeNull();
  });
  it('exit mid-journey stops remaining steps (reply after Step 0)', () => {
    let e = enr(); let queued = 0; let now = noonToronto;
    const factsSeq = [baseFacts, baseFacts, { ...baseFacts, replied: true }];
    for (let i = 0; i < 10 && e.status !== 'exited' && e.status !== 'completed'; i++) {
      const r = advanceEnrolment(steps, e, factsSeq[Math.min(i, 2)],
        { now, exitRules: EXIT_RULES, quietHours: DEFAULT_QUIET_HOURS });
      if (r.action.type === 'queue') queued += 1;
      if (r.action.type === 'wait') now = Date.parse(r.action.until);
      e = { ...r.enrolment, status: r.enrolment.status === 'waiting' ? 'active' : r.enrolment.status };
      if (r.action.type === 'exit') break;
    }
    expect(queued).toBe(1); // Step 0 only; Day 2/5/10 never queue
    expect(e.status).toBe('exited');
  });
});

describe('2b. quiet hours 21:00–08:00 America/Toronto defer, not drop', () => {
  it('window boundaries (EST, Dec)', () => {
    expect(isQuietHours(Date.parse('2026-12-12T01:59:00Z'))).toBe(false); // 20:59 EST
    expect(isQuietHours(Date.parse('2026-12-12T02:00:00Z'))).toBe(true);  // 21:00 EST
    expect(isQuietHours(Date.parse('2026-12-12T12:59:00Z'))).toBe(true);  // 07:59 EST
    expect(isQuietHours(Date.parse('2026-12-12T13:00:00Z'))).toBe(false); // 08:00 EST
    expect(isQuietHours(noonToronto)).toBe(false);
  });
  it('next allowed = 08:00 Toronto next morning (evening) / same morning', () => {
    expect(new Date(nextAllowedSendAt(Date.parse('2026-12-12T03:30:00Z'))).toISOString())
      .toBe('2026-12-12T13:00:00.000Z'); // 22:30 EST → 08:00 EST
    expect(new Date(nextAllowedSendAt(Date.parse('2026-12-12T08:00:00Z'))).toISOString())
      .toBe('2026-12-12T13:00:00.000Z'); // 03:00 EST → 08:00 EST
    expect(nextAllowedSendAt(noonToronto)).toBe(noonToronto);
  });
  it('DST (EDT, Jul): 21:30 Toronto defers to 08:00 EDT = 12:00Z', () => {
    const t = Date.parse('2026-07-12T01:30:00Z'); // 21:30 EDT Jul 11
    expect(isQuietHours(t)).toBe(true);
    expect(new Date(nextAllowedSendAt(t)).toISOString()).toBe('2026-07-12T12:00:00.000Z');
  });
  it('runner defers the send step without consuming it', () => {
    const night = Date.parse('2026-12-12T03:30:00Z'); // 22:30 EST
    const r = advanceEnrolment(steps, enr(2), baseFacts,
      { now: night, exitRules: EXIT_RULES, quietHours: DEFAULT_QUIET_HOURS });
    expect(r.action).toMatchObject({ type: 'defer', until: '2026-12-12T13:00:00.000Z' });
    expect(r.enrolment.stepIndex).toBe(2); // same step re-runs at 08:00
    expect(r.enrolment.status).toBe('waiting');
    // …and at 08:00 it queues.
    const morning = advanceEnrolment(steps, { ...enr(2), status: 'waiting' }, baseFacts,
      { now: Date.parse('2026-12-12T13:00:00Z'), exitRules: EXIT_RULES, quietHours: DEFAULT_QUIET_HOURS });
    expect(morning.action.type).toBe('queue');
  });
});

describe('3. single CASL footer + merge vars', () => {
  const cfg = resolveConfig(
    { MKT_CASL_MAILING_ADDRESS: '5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4' }, null);
  const bakedBody = [
    'Hi {{first_name|there}},',
    '',
    "You're looking in {{area|Brampton & Caledon}} on {{timeline|your timeline}} — call at {{preferred_time|your preferred time}}.",
    '',
    '— Sam, Findle',
    '',
    '—',
    "You're receiving this because you asked Findle for home-search updates.",
    'Findle · 5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4',
    'Unsubscribe: {{unsubscribe_url}}',
    'Email preferences: {{preferences_url}}',
  ].join('\n');
  it('strips baked footer, appends exactly one signed footer', () => {
    const c = composeEmail({
      subject: 'Welcome, {{first_name|there}} — {{area|the GTA}}', body: bakedBody, cfg,
      unsubscribeUrl: 'https://www.findle.global/api/crm/marketing/unsubscribe?token=U',
      preferencesUrl: 'https://www.findle.global/email-preferences?token=P',
      vars: { name: 'Priya Sharma', area: 'Caledon', timeline: '3–6 months', preferred_time: 'Saturday morning' },
    });
    expect(c.subject).toBe('Welcome, Priya — Caledon');
    expect(c.text).toContain('Hi Priya,');
    expect(c.text).toContain('looking in Caledon on 3–6 months — call at Saturday morning');
    expect(c.text.match(/Unsubscribe:/g)).toHaveLength(1);
    expect(c.text.match(/receiving this because/g)).toHaveLength(1);
    expect(c.text).toContain('Unsubscribe: https://www.findle.global/api/crm/marketing/unsubscribe?token=U');
    expect(c.text).not.toContain('{{');
    expect(c.footerHtml.match(/Unsubscribe/g)).toHaveLength(1);
    expect(c.htmlBody).not.toContain('Unsubscribe');
  });
  it('fallbacks render when lead fields are empty — never blank', () => {
    const c = composeEmail({
      subject: 'Hi {{first_name|there}}', body: bakedBody, cfg,
      unsubscribeUrl: 'https://x/u', preferencesUrl: 'https://x/p', vars: {},
    });
    expect(c.text).toContain('Hi there,');
    expect(c.text).toContain('looking in Brampton & Caledon on your timeline — call at your preferred time');
    expect(renderMerge('{{area}} {{timeline}} {{preferred_time}}', buildMergeVars({})))
      .toBe('your area your timeline your preferred time');
  });
  it('buildMergeVars maps areas/timeframe/preferredTime spellings', () => {
    expect(buildMergeVars({ name: 'A B', areas: ['Milton'], timeframe: 'ASAP', preferredTime: 'Evenings' }))
      .toMatchObject({ first_name: 'A', area: 'Milton', city: 'Milton', timeline: 'ASAP', preferred_time: 'Evenings' });
    expect(stripBakedCaslFooter('Hello\n\nUnsubscribe: {{unsubscribe_url}}')).toBe('Hello');
  });
  it('HTML table body passes through intact — no <p><table> mangling (Dec 12 empty-body bug)', () => {
    const htmlBody = [
      '<div style="display:none">preheader</div>',
      '<table role="presentation" width="100%"><tr><td align="center">',
      '<table role="presentation" width="640"><tr><td><h1>Hi {{first_name|there}}</h1>',
      '<a href="https://www.findle.global/">Explore Findle</a></td></tr>',
      '<tr><td><a href="{{unsubscribe_url}}">Unsubscribe</a></td></tr>',
      '</table></td></tr></table>',
    ].join('\n');
    const c = composeEmail({
      subject: 'Hi {{first_name|there}}', body: htmlBody, cfg,
      unsubscribeUrl: 'https://x/u?token=abc', preferencesUrl: 'https://x/p',
      vars: { name: 'Nidhi Vohra' },
    });
    expect(c.htmlBody).toContain('<table role="presentation" width="100%"><tr><td align="center">');
    expect(c.htmlBody).not.toContain('<p><table');
    expect(c.htmlBody).not.toContain('<p><tr');
    expect(c.htmlBody).toContain('<h1>Hi Nidhi</h1>');
    expect(c.htmlBody).toContain('href="https://x/u?token=abc"');
    expect(c.htmlBody).not.toContain('{{');
    // Text alternative is derived, not raw markup.
    expect(c.text).toContain('Hi Nidhi');
    expect(c.text).toContain('Explore Findle (https://www.findle.global/)');
    expect(c.text).not.toContain('<table');
  });
  it('full HTML document body is unwrapped to its inner markup', () => {
    const c = composeEmail({
      subject: 'x', cfg, unsubscribeUrl: 'https://x/u', preferencesUrl: 'https://x/p',
      body: '<!doctype html><html><head><title>t</title></head><body style="margin:0"><table><tr><td>Hello</td></tr></table></body></html>',
    });
    expect(c.htmlBody).toBe('<table><tr><td>Hello</td></tr></table>');
  });
  it('plain-text body is escaped before paragraph wrapping', () => {
    const c = composeEmail({
      subject: 'x', cfg, unsubscribeUrl: 'https://x/u', preferencesUrl: 'https://x/p',
      body: 'Price < $900K & rising',
    });
    expect(c.htmlBody).toBe('<p>Price &lt; $900K &amp; rising</p>');
  });
});

describe('simulator proof — both journeys (synthetic steps)', () => {
  for (const label of [BC, GTA]) {
    it(`${label}: consented=4, unconsented=0, suppressed=0, exit mid-journey stops rest`, () => {
      expect(simulateJourney(steps, { consented: true, suppressed: false }).queued).toBe(4);
      expect(simulateJourney(steps, { consented: false, suppressed: false }).queued).toBe(0);
      expect(simulateJourney(steps, { consented: true, suppressed: true }).queued).toBe(0);
      const exited = simulateJourney(steps,
        { consented: true, suppressed: false, exitAfterEmails: 1, exitReason: 'replied — human takes over' });
      expect(exited.queued).toBe(1);
      expect(exited.log.at(-1)?.outcome).toMatch(/Exited mid-journey/);
      expect(simulateJourney(steps, { consented: true, suppressed: false, booked: true }).queued).toBe(0);
      expect(simulateJourney(steps, { consented: true, suppressed: false, stage: 'Contacted' }).queued).toBe(0);
    });
  }
});

// --- ingestTrigger against a fake DB: wrong form enrols nowhere -------
function fakeDb(tables: Record<string, any[]>) {
  const inserted: Record<string, any[]> = {};
  const builder = (table: string) => {
    let rows = [...(tables[table] || [])];
    const b: any = {
      select: () => b, order: () => b,
      eq: (col: string, val: any) => { rows = rows.filter((r) => r[col] === val); return b; },
      in: (col: string, vals: any[]) => { rows = rows.filter((r) => vals.includes(r[col])); return b; },
      not: () => b,
      contains: (_col: string, obj: any) => {
        rows = rows.filter((r) => Object.entries(obj).every(([k, v]) => r.payload?.[k] === v));
        return b;
      },
      limit: (n: number) => { rows = rows.slice(0, n); return b; },
      maybeSingle: async () => ({ data: rows[0] || null }),
      insert: async (row: any) => { (inserted[table] ||= []).push(row); return { error: null }; },
      then: (res: any) => Promise.resolve({ data: rows }).then(res),
    };
    return b;
  };
  return { from: builder, inserted };
}
const journeyRows = journeys.map((j) => ({
  id: j.id, status: j.status,
  payload: { trigger: 'new_lead', mode: 'dry_run', filter: j.filter, leadForm: j.leadForm },
}));
describe('ingestTrigger (fake DB)', () => {
  it('wrong-form event enrols 0; right-form enrols exactly its journey', async () => {
    const db1 = fakeDb({ crm_mkt_journeys: journeyRows, crm_mkt_journey_enrolments: [] });
    const wrong = await ingestTrigger(db1 as any,
      { trigger: 'new_lead', contactId: 'c1', source: 'meta', payload: { lead_form: 'Other Form', ref: 'r1' } });
    expect(wrong.enrolled).toBe(0);
    const db2 = fakeDb({ crm_mkt_journeys: journeyRows, crm_mkt_journey_enrolments: [] });
    const right = await ingestTrigger(db2 as any,
      { trigger: 'new_lead', contactId: 'c1', source: 'meta', payload: { lead_form: BC, ref: 'r2' } });
    expect(right.enrolled).toBe(1);
    expect(db2.inserted.crm_mkt_journey_enrolments[0].payload.journeyId).toBe('j-bc');
    expect(db2.inserted.crm_mkt_journey_enrolments[0].payload.mode).toBe('dry_run');
  });
});
