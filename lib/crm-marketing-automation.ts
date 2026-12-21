// lib/crm-marketing-automation.ts — Findle CRM marketing AUTOMATION engine
// (Dec 11, 2026, Sam: "Make marketing fully automated").
//
// Design: approve-once, then auto-run — but every live path is behind
// layered gates that default OFF:
//   1. Env gate      MKT_AUTOMATION_ENABLED=true   (master, default off)
//   2. Channel gates MKT_EMAIL_ENABLED / MKT_WHATSAPP_ENABLED /
//                    MKT_SMS_ENABLED               (each default off)
//   3. DB kill switch (crm_mkt_settings payload.killSwitch) + per-journey
//      / per-campaign approval recorded once by a human.
//   4. Send-time re-checks: suppression (absolute, incl. do-not-contact),
//      marketing consent still active, CASL footer config complete,
//      synthetic/test addresses never sent to.
// With gates off the engine still runs end-to-end in dry-run: queue,
// journey enrolments, trigger ingestion, analytics — it just never calls
// a provider. Nothing in this file sends; the server worker
// (lib/crm-marketing-server.ts) is the only caller of Resend/WhatsApp.
// No commission/co-op content anywhere. Twilio SMS stays LAST (gated).
import { isSuppressed, hasMarketingConsent, renderMerge, type Suppression } from './crm-marketing';
import { crmStageOf, type CrmConsent } from './crm-phase2';

export const AUTOMATION_MARKER = 'crm-marketing-automation-2026-12-11-meta-journey-guards';

// ---------------------------------------------------------------- config
export type AutomationConfig = {
  automationEnabled: boolean;      // env master gate
  emailEnabled: boolean;           // env channel gate
  whatsappEnabled: boolean;        // env channel gate (stays OFF: quality RED, consent unproven, payment unconfirmed)
  smsEnabled: boolean;             // env channel gate (Twilio last)
  killSwitch: boolean;             // DB settings kill switch
  senderName: string;              // CASL sender identity (config, Sam confirms)
  senderEmail: string;             // default connect@findle.global (Resend-verified domain)
  replyTo: string;
  caslMailingAddress: string;      // '' until Sam confirms legal address — blocks live email
  siteUrl: string;
  ratePerMinute: number;           // provider-safe send rate
  dailyCap: number;                // hard daily ceiling (warm-up friendly)
  doubleOptIn: boolean;            // require confirmation click for new marketing consent
};

export const DEFAULT_CONFIG: AutomationConfig = {
  automationEnabled: false,
  emailEnabled: false,
  whatsappEnabled: false,
  smsEnabled: false,
  killSwitch: false,
  senderName: 'Findle',
  senderEmail: 'connect@findle.global',
  replyTo: 'connect@findle.global',
  caslMailingAddress: '', // PLACEHOLDER — Sam must confirm; office on file is NOT hardcoded as approved
  siteUrl: 'https://www.findle.global',
  ratePerMinute: 30,
  dailyCap: 500,
  doubleOptIn: true,
};

/** Merge env gates + DB settings payload over defaults. Env always wins
 *  for the master/channel gates so a DB row can never enable sending. */
export function resolveConfig(
  env: Record<string, string | undefined> = {},
  settings: Partial<AutomationConfig> | null | undefined = null,
): AutomationConfig {
  const cfg: AutomationConfig = { ...DEFAULT_CONFIG, ...(settings || {}) };
  cfg.automationEnabled = env.MKT_AUTOMATION_ENABLED === 'true';
  cfg.emailEnabled = env.MKT_EMAIL_ENABLED === 'true';
  cfg.whatsappEnabled = env.MKT_WHATSAPP_ENABLED === 'true';
  cfg.smsEnabled = env.MKT_SMS_ENABLED === 'true';
  if (env.MKT_CASL_MAILING_ADDRESS) cfg.caslMailingAddress = env.MKT_CASL_MAILING_ADDRESS;
  if (env.MKT_SENDER_NAME) cfg.senderName = env.MKT_SENDER_NAME;
  if (env.MKT_SENDER_EMAIL) cfg.senderEmail = env.MKT_SENDER_EMAIL;
  return cfg;
}

export type Channel = 'email' | 'whatsapp' | 'sms' | 'task';

/** Every reason a channel cannot send live right now. Empty = may send
 *  (subject to per-item approval + send-time consent/suppression). */
export function channelBlockers(cfg: AutomationConfig, channel: Channel): string[] {
  const b: string[] = [];
  if (cfg.killSwitch) b.push('Kill switch is ON');
  if (!cfg.automationEnabled) b.push('Env gate MKT_AUTOMATION_ENABLED is off (default)');
  if (channel === 'email') {
    if (!cfg.emailEnabled) b.push('Env gate MKT_EMAIL_ENABLED is off (default)');
    if (!cfg.caslMailingAddress.trim()) b.push('CASL mailing address not confirmed by Sam');
    if (!/.+@.+\..+/.test(cfg.senderEmail)) b.push('Sender email invalid');
    if (!cfg.senderName.trim()) b.push('Sender name missing');
  }
  if (channel === 'whatsapp') {
    if (!cfg.whatsappEnabled) b.push('WhatsApp automation OFF — quality RED, consent unproven, payment unconfirmed, supervised only');
  }
  if (channel === 'sms') {
    if (!cfg.smsEnabled) b.push('SMS gated — Twilio last (setup deferred)');
  }
  return b;
}
export const channelLive = (cfg: AutomationConfig, ch: Channel) =>
  ch === 'task' ? !cfg.killSwitch && cfg.automationEnabled : channelBlockers(cfg, ch).length === 0;

// ------------------------------------------------------------ send queue
export type QueueItem = {
  id: string;
  channel: Channel;
  status: 'queued' | 'claimed' | 'sent' | 'failed' | 'skipped' | 'dry_run' | 'dead';
  idempotencyKey: string;
  attempts: number;
  nextAttemptAt: string; // ISO
  payload: Record<string, any>;
};

export const MAX_ATTEMPTS = 5;
/** Exponential backoff with cap: 1m, 5m, 25m, 2h, 6h. */
export function backoffMs(attempt: number): number {
  return Math.min(6 * 3600_000, 60_000 * Math.pow(5, Math.max(0, attempt - 1)));
}
export function retryDecision(attempts: number, now = Date.now()) {
  if (attempts >= MAX_ATTEMPTS) return { status: 'dead' as const, nextAttemptAt: null as string | null };
  return { status: 'queued' as const, nextAttemptAt: new Date(now + backoffMs(attempts)).toISOString() };
}

/** Deterministic idempotency key: same campaign/journey step + contact +
 *  channel can only ever queue once. */
export function idempotencyKey(parts: (string | null | undefined)[]): string {
  return parts.map((p) => String(p ?? '').trim().toLowerCase()).join('|');
}

const SYNTHETIC = /@(example\.(com|invalid|net|org)|test\.invalid|localhost)$/i;
export const isSyntheticEmail = (email?: string | null) => !!email && SYNTHETIC.test(email.trim());

/** Send-time re-check — run by the worker immediately before any provider
 *  call, never trusted from queue time. */
export function sendTimeCheck(input: {
  channel: Channel;
  email?: string | null; phone?: string | null; name?: string | null;
  consents: CrmConsent[];
  suppressions: Suppression[];
  approved: boolean;          // campaign/journey approved once by a human
  isTest?: boolean;
  transactional?: boolean;    // double opt-in confirmation only — still suppression-checked
}): { ok: boolean; reason: string } {
  if (input.isTest) return { ok: false, reason: 'test contact — never sent' };
  if (!input.approved) return { ok: false, reason: 'not approved — approval-once required before auto-run' };
  if (isSuppressed(
    { emails: input.email ? [input.email] : [], phones: input.phone ? [input.phone] : [], name: input.name ?? null, tags: [] },
    input.suppressions,
  )) return { ok: false, reason: 'suppressed / do-not-contact (absolute)' };
  if (input.channel === 'email') {
    if (!input.email || !/.+@.+\..+/.test(input.email)) return { ok: false, reason: 'no valid email' };
    if (isSyntheticEmail(input.email)) return { ok: false, reason: 'synthetic address — never sent' };
    if (!input.transactional && !hasMarketingConsent(input.consents)) return { ok: false, reason: 'no active marketing consent at send time (CASL)' };
  }
  if ((input.channel === 'whatsapp' || input.channel === 'sms') && !input.phone) {
    return { ok: false, reason: 'no phone on file' };
  }
  return { ok: true, reason: 'ok' };
}

/** Rate-limit window: how many of the claimed batch may go this tick. */
export function rateAllowance(sentLastMinute: number, sentToday: number, cfg: AutomationConfig): number {
  return Math.max(0, Math.min(cfg.ratePerMinute - sentLastMinute, cfg.dailyCap - sentToday));
}

// ------------------------------------------------------------- CASL mail
export function caslFooter(cfg: AutomationConfig, unsubscribeUrl: string, preferencesUrl: string) {
  const addr = cfg.caslMailingAddress.trim() || '[CASL mailing address — to be confirmed by Sam]';
  const text = [
    '—',
    `You are receiving this because you asked Findle for updates.`,
    `${cfg.senderName} · ${addr}`,
    `Unsubscribe: ${unsubscribeUrl}`,
    `Email preferences: ${preferencesUrl}`,
  ].join('\n');
  const html = `<hr style="border:none;border-top:1px solid #dbe4ee;margin:24px 0 12px">
<p style="font-size:12px;color:#5B6B8C;line-height:1.6">You are receiving this because you asked Findle for updates.<br>
${cfg.senderName} · ${addr}<br>
<a href="${unsubscribeUrl}">Unsubscribe</a> · <a href="${preferencesUrl}">Email preferences</a></p>`;
  return { text, html, complete: !!cfg.caslMailingAddress.trim() };
}

/** Strip a CASL footer already baked into a template body (the Meta lead
 *  templates carry one with {{unsubscribe_url}} placeholders). The worker
 *  appends exactly one signed footer at send — never both. */
export function stripBakedCaslFooter(body: string): string {
  let text = body || '';
  const marker = text.search(/\n\s*—\s*\n\s*You(?:'re| are) receiving this because/i);
  if (marker >= 0) text = text.slice(0, marker);
  // Any remaining placeholder footer lines (no marker variant).
  text = text.split('\n').filter((l) =>
    !/\{\{\s*(unsubscribe_url|preferences_url)\s*\}\}/.test(l) &&
    !/^\s*(Unsubscribe|Email preferences)\s*:/i.test(l)).join('\n');
  return text.replace(/\n{3,}/g, '\n\n').trimEnd();
}

export type MergeSource = {
  name?: string | null; first_name?: string | null; firstName?: string | null;
  area?: string | null; areas?: string[] | string | null; city?: string | null;
  timeline?: string | null; timeframe?: string | null;
  preferred_time?: string | null; preferredTime?: string | null;
  project?: string | null; agent?: string | null;
  unsubscribe_url?: string | null; preferences_url?: string | null;
};

/** Map lead/contact fields onto template merge vars. Empty values stay
 *  empty so renderMerge/template fallbacks ({{area|…}}) render instead
 *  of blanks. area ← area/areas[0]/city; timeline ← timeline/timeframe. */
export function buildMergeVars(src: MergeSource = {}): Record<string, string> {
  const areas = Array.isArray(src.areas) ? src.areas : src.areas ? [src.areas] : [];
  const clean = (v?: string | null) => (v && String(v).trim() ? String(v).trim() : '');
  return {
    first_name: clean(src.first_name) || clean(src.firstName) || clean(src.name).split(' ')[0] || '',
    name: clean(src.name),
    area: clean(src.area) || clean(areas[0]) || clean(src.city),
    city: clean(src.city) || clean(src.area) || clean(areas[0]),
    timeline: clean(src.timeline) || clean(src.timeframe),
    preferred_time: clean(src.preferred_time) || clean(src.preferredTime),
    project: clean(src.project),
    agent: clean(src.agent),
    unsubscribe_url: clean(src.unsubscribe_url),
    preferences_url: clean(src.preferences_url),
  };
}

/** True when a template/queue body is authored HTML (table layout etc.)
 *  rather than plain text. HTML bodies must pass through intact: wrapping
 *  each line in <p> produces invalid <p><table><tr> nesting that Gmail's
 *  sanitizer drops, leaving an empty body with only the appended footer
 *  (Dec 12, 2026 Nidhi intro send). */
export function isHtmlEmailBody(body: string): boolean {
  return /<\s*(?:!doctype|html|body|table|div|p|a|img|h[1-6])\b/i.test(body || '');
}

const escapeHtml = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Inner HTML of a full document body; fragment bodies pass through. */
export function extractHtmlBody(body: string): string {
  const m = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(body || '');
  const inner = m ? m[1] : (body || '');
  return inner
    .replace(/<!doctype[^>]*>/gi, '')
    .replace(/<\/?(?:html|head|body)[^>]*>/gi, '')
    .replace(/<title[\s\S]*?<\/title>/gi, '')
    .trim();
}

/** Plain-text alternative derived from an HTML body. */
export function htmlToText(html: string): string {
  return extractHtmlBody(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
      (_m, href, label) => {
        const text = label.replace(/<[^>]+>/g, '').trim();
        return text && !/^https?:/i.test(text) ? `${text} (${href})` : href;
      })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|tr|h[1-6]|table)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean).join('\n');
}

/** Compose a send-ready email: merge vars rendered (incl. signed
 *  unsubscribe/preferences URLs), baked template footer stripped, and
 *  exactly ONE CASL footer appended. HTML bodies keep their markup
 *  (placeholders rendered in place); plain-text bodies are escaped and
 *  paragraph-wrapped. */
export function composeEmail(input: {
  subject: string; body: string; cfg: AutomationConfig;
  unsubscribeUrl: string; preferencesUrl: string; vars?: MergeSource;
}): { subject: string; text: string; htmlBody: string; footerText: string; footerHtml: string } {
  const vars = buildMergeVars({ ...(input.vars || {}),
    unsubscribe_url: input.unsubscribeUrl, preferences_url: input.preferencesUrl });
  const footer = caslFooter(input.cfg, input.unsubscribeUrl, input.preferencesUrl);
  if (isHtmlEmailBody(input.body || '')) {
    const htmlBody = renderMerge(extractHtmlBody(input.body || ''), vars);
    return {
      subject: renderMerge(input.subject || '', vars),
      text: `${htmlToText(htmlBody)}\n\n${footer.text}`,
      htmlBody,
      footerText: footer.text, footerHtml: footer.html,
    };
  }
  const bodyText = renderMerge(stripBakedCaslFooter(input.body || ''), vars);
  return {
    subject: renderMerge(input.subject || '', vars),
    text: `${bodyText}\n\n${footer.text}`,
    htmlBody: bodyText.split('\n').map((l) => `<p>${escapeHtml(l)}</p>`).join(''),
    footerText: footer.text, footerHtml: footer.html,
  };
}

// ------------------------------------------------------------ quiet hours
export type QuietHours = { start: string; end: string; timezone: string };
export const DEFAULT_QUIET_HOURS: QuietHours = { start: '21:00', end: '08:00', timezone: 'America/Toronto' };

const parseHm = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((s || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
function zonedParts(now: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(now));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  return { year: get('year'), month: get('month'), day: get('day'),
    hour: get('hour') % 24, minute: get('minute'), second: get('second') };
}
/** UTC instant for a wall-clock time in a zone (offset iterated twice —
 *  exact outside the repeated/skipped DST hour itself). */
function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, timeZone: string): number {
  let utc = Date.UTC(y, mo - 1, d, h, mi, 0);
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(utc, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    utc += Date.UTC(y, mo - 1, d, h, mi, 0) - asUtc;
  }
  return utc;
}
/** In quiet hours? Window may wrap midnight (21:00–08:00). Start is
 *  inclusive, end exclusive: 21:00 defers, 08:00 may send. */
export function isQuietHours(now: number, q: QuietHours = DEFAULT_QUIET_HOURS): boolean {
  const start = parseHm(q.start), end = parseHm(q.end);
  if (start == null || end == null || start === end) return false;
  const p = zonedParts(now, q.timezone || DEFAULT_QUIET_HOURS.timezone);
  const mins = p.hour * 60 + p.minute;
  return start < end ? mins >= start && mins < end : mins >= start || mins < end;
}
/** Next instant sends may resume (the quiet-hours end, local). Returns
 *  `now` unchanged when not in quiet hours. Defer — never drop. */
export function nextAllowedSendAt(now: number, q: QuietHours = DEFAULT_QUIET_HOURS): number {
  if (!isQuietHours(now, q)) return now;
  const tz = q.timezone || DEFAULT_QUIET_HOURS.timezone;
  const end = parseHm(q.end)!;
  const p = zonedParts(now, tz);
  const mins = p.hour * 60 + p.minute;
  // Evening side of a wrapping window resumes tomorrow; morning side today.
  const addDays = parseHm(q.start)! > end && mins >= parseHm(q.start)! ? 1 : 0;
  const base = new Date(Date.UTC(p.year, p.month - 1, p.day + addDays));
  return zonedToUtc(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(),
    Math.floor(end / 60), end % 60, tz);
}

/** RFC 8058 one-click unsubscribe headers for Resend. */
export function listUnsubscribeHeaders(unsubscribeUrl: string) {
  return {
    'List-Unsubscribe': `<${unsubscribeUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

// ---------------------------------------------------------- journey runner
export type JourneyMode = 'dry_run' | 'live';
export type Enrolment = {
  id: string; journeyId: string; contactId: string;
  stepIndex: number; status: 'active' | 'waiting' | 'exited' | 'completed' | 'halted';
  nextRunAt: string; mode: JourneyMode; exitReason?: string;
};
export type RunnerStep = {
  kind: Channel | 'wait' | 'condition';
  label: string; waitDays?: number; condition?: string;
  templateId?: string; subject?: string; body?: string;
};
export type ContactFacts = {
  consented: boolean; suppressed: boolean; stage?: string | null;
  engaged?: boolean; replied?: boolean; unsubscribed?: boolean;
  booked?: boolean; hasRealtor?: boolean;
};

/** Exit rules a journey may declare in payload.exitRules, e.g.
 *  ['reply','booking','unsubscribe','suppression','stage = contacted',
 *   'stage = qualified','stage = closed','has-realtor'].
 *  Suppression/unsubscribe/reply/closed always exit (legacy floor);
 *  booking, has-realtor and contacted/qualified exit when declared —
 *  and when no rules are declared at all, the full set applies so a
 *  journey can never keep emailing someone who booked or replied. */
export const DEFAULT_EXIT_RULES = [
  'reply', 'booking', 'unsubscribe', 'suppression',
  'stage = contacted', 'stage = qualified', 'stage = closed', 'has-realtor',
];
export function exitReasonFor(facts: ContactFacts, exitRules?: string[] | null): string | null {
  const rules = (exitRules && exitRules.length ? exitRules : DEFAULT_EXIT_RULES)
    .map((r) => String(r).trim().toLowerCase());
  const has = (...names: string[]) => names.some((n) => rules.includes(n));
  if (facts.suppressed) return 'suppressed / do-not-contact';
  if (facts.unsubscribed) return 'unsubscribed';
  if (facts.replied) return 'replied — human takes over'; // floor: always
  if (facts.booked && has('booking', 'booked')) return 'booked — human takes over';
  if (facts.hasRealtor && has('has-realtor', 'has_realtor', 'has realtor', 'has-agent')) {
    return 'has a realtor — respect that relationship';
  }
  const rawStage = (facts.stage || '').trim().toLowerCase();
  // Mapped stage catches legacy labels ('Actively searching' → Qualified)
  // but mapped Contacted is NOT used: 'Nurture' maps to Contacted and a
  // nurture contact must not be exited as if personally contacted.
  const mapped = crmStageOf(facts.stage).toLowerCase();
  for (const stage of ['contacted', 'qualified', 'closed']) {
    if (stage !== 'closed' && !has(`stage = ${stage}`, `stage=${stage}`, stage)) continue; // closed = floor
    if (rawStage === stage) return `stage = ${stage}`;
    if ((stage === 'qualified' || stage === 'closed') && mapped === stage) return `stage = ${stage}`;
  }
  return null;
}

/** Tiny safe condition evaluator: "stage = Qualified", "engaged = true",
 *  "consented = true". Unknown conditions fail closed (exit branch). */
export function evalCondition(condition: string | undefined, facts: ContactFacts): boolean {
  if (!condition?.trim()) return true;
  const m = condition.trim().match(/^(\w+)\s*(=|!=)\s*(.+)$/);
  if (!m) return false;
  const [, key, op, raw] = m;
  const want = raw.trim().toLowerCase();
  const have = String((facts as any)[key] ?? '').toLowerCase();
  return op === '=' ? have === want : have !== want;
}

export type RunnerAction =
  | { type: 'queue'; channel: Channel; step: RunnerStep; mode: JourneyMode }
  | { type: 'defer'; step: RunnerStep; until: string; reason: string }
  | { type: 'wait'; until: string }
  | { type: 'skip'; step: RunnerStep; reason: string }
  | { type: 'exit'; reason: string }
  | { type: 'complete' };

/** Advance one enrolment by one due step. Pure — the worker persists the
 *  result and queues sends. Simulator parity: simulateJourney() in
 *  crm-marketing.ts walks the same steps; this is the stateful version. */
export function advanceEnrolment(
  steps: RunnerStep[], enr: Enrolment, facts: ContactFacts,
  opts: { killSwitch?: boolean; journeyApproved?: boolean; now?: number;
    exitRules?: string[] | null; quietHours?: QuietHours | null } = {},
): { enrolment: Enrolment; action: RunnerAction } {
  const now = opts.now ?? Date.now();
  const done = (status: Enrolment['status'], action: RunnerAction, exitReason?: string) => ({
    enrolment: { ...enr, status, exitReason, nextRunAt: new Date(now).toISOString() }, action,
  });
  if (opts.killSwitch) return done('halted', { type: 'exit', reason: 'kill switch ON' }, 'kill switch');
  const exit = exitReasonFor(facts, opts.exitRules);
  if (exit) return done('exited', { type: 'exit', reason: exit }, exit);
  if (enr.stepIndex >= steps.length) return done('completed', { type: 'complete' });

  const step = steps[enr.stepIndex];
  const next: Enrolment = { ...enr, stepIndex: enr.stepIndex + 1, status: 'active', nextRunAt: new Date(now).toISOString() };
  if (step.kind === 'wait') {
    const until = new Date(now + (step.waitDays || 1) * 86_400_000).toISOString();
    return { enrolment: { ...next, status: 'waiting', nextRunAt: until }, action: { type: 'wait', until } };
  }
  if (step.kind === 'condition') {
    return evalCondition(step.condition, facts)
      ? { enrolment: next, action: { type: 'skip', step, reason: `condition met: ${step.condition}` } }
      : done('exited', { type: 'exit', reason: `condition not met: ${step.condition}` }, 'condition');
  }
  if (step.kind === 'email' && !facts.consented) {
    return { enrolment: next, action: { type: 'skip', step, reason: 'no marketing consent (CASL)' } };
  }
  // Quiet hours defer sends (never drop, step not consumed): the same
  // step re-runs at the end of the window, e.g. 08:00 America/Toronto.
  if (opts.quietHours && step.kind !== 'task' && isQuietHours(now, opts.quietHours)) {
    const until = new Date(nextAllowedSendAt(now, opts.quietHours)).toISOString();
    return {
      enrolment: { ...enr, status: 'waiting', nextRunAt: until },
      action: { type: 'defer', step, until, reason: `quiet hours ${opts.quietHours.start}–${opts.quietHours.end} ${opts.quietHours.timezone}` },
    };
  }
  // Live mode still requires the journey's one-time human approval;
  // without it the step queues as dry-run, never as a live send.
  const mode: JourneyMode = enr.mode === 'live' && opts.journeyApproved ? 'live' : 'dry_run';
  return { enrolment: next, action: { type: 'queue', channel: step.kind, step, mode } };
}

// -------------------------------------------------------- trigger ingestion
export type TriggerEvent = {
  trigger: string; contactId?: string | null; email?: string | null;
  source: string; payload?: Record<string, any>; at?: string;
};
export const TRIGGER_SOURCES: Record<string, string> = {
  new_lead: 'VIP / inquiry / FindleGPT / landing form creates a lead',
  saved_home: 'Signed-in user saves a home',
  price_alert: 'Saved-home price or incentive changes',
  launch_alert: 'New launch matches a saved search / alert',
  stage_change: 'CRM contact stage changes',
  rsvp: 'Event RSVP confirmed',
  survey_response: 'Survey submitted',
  finance_readiness: 'Finance readiness check completed',
  renewal_review: 'Mortgage renewal window / review ask due',
};
export type JourneyTriggerRow = {
  id: string; trigger: string; status: string; mode?: JourneyMode; allowReenrol?: boolean;
  /** payload.filter — e.g. { lead_form: 'Brampton & Caledon Leads' } */
  filter?: { lead_form?: string | null } | null;
  /** payload.leadForm — same filter, alternate spelling on the row */
  leadForm?: string | null;
};
const normForm = (s?: string | null) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();
/** The lead form a trigger event carries (payload spellings + top-level). */
export function triggerLeadForm(ev: TriggerEvent): string {
  return normForm(ev.payload?.lead_form || ev.payload?.leadForm || (ev as any).leadForm || (ev as any).lead_form);
}
/** A journey with a lead_form filter enrols ONLY that form: wrong form
 *  or unknown form = no enrolment (fail closed). No filter = any form. */
export function journeyMatchesLeadForm(j: JourneyTriggerRow, ev: TriggerEvent): boolean {
  const want = normForm(j.filter?.lead_form || j.leadForm);
  if (!want) return true;
  return triggerLeadForm(ev) === want;
}

/** Which live/dry journeys a trigger enrols into. Dedupe: one active
 *  enrolment per journey+contact; re-trigger after completion re-enrols
 *  only if the journey allows it. Lead-form filters are enforced here:
 *  each Meta journey enrols only its own form. */
export function matchTrigger(
  ev: TriggerEvent,
  journeys: JourneyTriggerRow[],
  activeEnrolments: { journeyId: string; contactId: string; status: string }[],
): { journeyId: string; mode: JourneyMode }[] {
  if (!ev.contactId) return [];
  return journeys
    .filter((j) => j.trigger === ev.trigger && ['approved', 'live', 'dry_run'].includes(j.status))
    .filter((j) => journeyMatchesLeadForm(j, ev))
    .filter((j) => {
      const prior = activeEnrolments.filter((e) => e.journeyId === j.id && e.contactId === ev.contactId);
      if (prior.some((e) => e.status === 'active' || e.status === 'waiting')) return false;
      if (prior.length && !j.allowReenrol) return false;
      return true;
    })
    .map((j) => ({ journeyId: j.id, mode: j.mode === 'live' && j.status !== 'dry_run' ? 'live' : 'dry_run' }));
}

// ------------------------------------------------- WhatsApp / SMS gating
/** 24h customer-service window (whatsapp_24h_window skill): free-form only
 *  inside the window; outside it an approved template is required, and
 *  the whole channel stays OFF until quality/consent/payment clear. */
export function whatsappGate(input: {
  cfg: AutomationConfig;
  lastInboundAt?: string | null;
  templateApproved?: boolean;
  now?: number;
}): { allowed: boolean; mode: 'free_form' | 'template' | 'blocked'; reason: string } {
  const blockers = channelBlockers(input.cfg, 'whatsapp');
  if (blockers.length) return { allowed: false, mode: 'blocked', reason: blockers.join('; ') };
  const now = input.now ?? Date.now();
  const last = input.lastInboundAt ? new Date(input.lastInboundAt).getTime() : 0;
  if (last && now - last < 24 * 3600_000) return { allowed: true, mode: 'free_form', reason: 'inside 24h window' };
  if (input.templateApproved) return { allowed: true, mode: 'template', reason: 'outside 24h window — approved template only' };
  return { allowed: false, mode: 'blocked', reason: 'outside 24h window and no approved template' };
}
export const isStopMessage = (text?: string | null) =>
  /^\s*(stop|arret|arrêt|unsubscribe|opt[\s-]?out|end|quit|cancel)\s*\.?\s*$/i.test(text || '');

// ------------------------------------------------------- delivery events
export type DeliveryEventKind =
  | 'queued' | 'sent' | 'delivered' | 'opened' | 'clicked'
  | 'bounced' | 'complained' | 'unsubscribed' | 'converted' | 'failed' | 'skipped';
/** Resend webhook event → our kind + side effects. Hard bounce and
 *  complaint auto-suppress; unsubscribe suppresses + withdraws consent. */
export function mapResendEvent(type: string): { kind: DeliveryEventKind; suppress: boolean; withdraw: boolean } | null {
  switch (type) {
    case 'email.sent': return { kind: 'sent', suppress: false, withdraw: false };
    case 'email.delivered': return { kind: 'delivered', suppress: false, withdraw: false };
    case 'email.opened': return { kind: 'opened', suppress: false, withdraw: false };
    case 'email.clicked': return { kind: 'clicked', suppress: false, withdraw: false };
    case 'email.bounced': return { kind: 'bounced', suppress: true, withdraw: false };
    case 'email.complained': return { kind: 'complained', suppress: true, withdraw: true };
    case 'email.delivery_delayed': return { kind: 'failed', suppress: false, withdraw: false };
    default: return null;
  }
}

/** Honest analytics from delivery-event rows. Opens are labelled
 *  directional (Apple MPP inflates them); unique counts per recipient. */
export function deliveryAnalytics(events: { kind: string; email?: string | null; campaignId?: string | null; providerId?: string | null }[]) {
  const uniq = (kind: string) => new Set(events.filter((e) => e.kind === kind).map((e) => (e.email || '').toLowerCase()).filter(Boolean)).size;
  const count = (kind: string) => events.filter((e) => e.kind === kind).length;
  // Engine + Resend webhook both record 'sent' (and webhook may repeat
  // delivered/bounced) for one message — dedupe by providerId so the
  // CRM never double-counts a send (Dec 12: 3 sends showed as 6).
  const deduped = (kind: string) => {
    const seen = new Set<string>(); let n = 0;
    for (const e of events.filter((x) => x.kind === kind)) {
      const k = e.providerId || ((e.email || '').toLowerCase() ? `email:${(e.email || '').toLowerCase()}` : '');
      if (k && seen.has(k)) continue;
      if (k) seen.add(k);
      n++;
    }
    return n;
  };
  const sent = deduped('sent'), delivered = deduped('delivered');
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return {
    queued: count('queued'), sent, delivered,
    deliveryRate: pct(delivered, sent),
    uniqueOpens: uniq('opened'), openRate: pct(uniq('opened'), delivered),
    uniqueClicks: uniq('clicked'), clickRate: pct(uniq('clicked'), delivered),
    bounced: deduped('bounced'), bounceRate: pct(deduped('bounced'), sent),
    complained: deduped('complained'), unsubscribed: count('unsubscribed'),
    converted: count('converted'), conversionRate: pct(count('converted'), uniq('clicked')),
    labels: {
      opens: 'Directional only — Apple Mail Privacy Protection pre-fetches pixels',
      zeros: 'Zeros are real until live sending is enabled and events arrive',
    },
  };
}

// ------------------------------------------------------------ consent ops
export type PreferenceUpdate = { marketing: boolean; alerts: boolean; events: boolean; finance: boolean };
export function validatePreferences(input: any): { ok: boolean; prefs?: PreferenceUpdate; error?: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'preferences required' };
  const prefs: PreferenceUpdate = {
    marketing: input.marketing === true,
    alerts: input.alerts === true,
    events: input.events === true,
    finance: input.finance === true,
  };
  return { ok: true, prefs };
}
/** Consent capture audit — every public form, service vs marketing. */
export const CONSENT_CAPTURE_AUDIT = [
  { surface: 'VIP modal (/api/vip-lead)', service: 'required, server-enforced', marketing: 'separate unchecked opt-in', stored: 'contact_consent / marketing_consent / consent_at + notes', gap: '' },
  { surface: 'Talk to Sam (/api/service-request)', service: 'required, server-enforced', marketing: 'separate unchecked opt-in', stored: 'consent flags + timestamp + wording', gap: '' },
  { surface: 'Buyer brief (/api/buyer-briefs)', service: 'required, server-enforced', marketing: 'separate opt-in', stored: 'consent flags + consent_at', gap: '' },
  { surface: 'Help me choose / QR (/api/help-me-choose-lead)', service: 'required, server-enforced', marketing: 'separate opt-in', stored: 'consent flags + consent_at', gap: '' },
  { surface: 'Finance intro (/api/finance/intro-requests)', service: 'required, server-enforced', marketing: 'separate opt-in', stored: 'consent flags + version + consent_at', gap: '' },
  { surface: 'Finance readiness (/api/finance/readiness)', service: 'required, server-enforced', marketing: 'separate opt-in', stored: 'contact/marketing consent', gap: '' },
  { surface: 'FindleGPT lead (/api/findlegpt-lead)', service: 'required, server-enforced', marketing: 'NOW accepted when offered (was hardcoded no)', stored: 'consent flags + consent_at + notes', gap: 'Widget must show the optional marketing checkbox (UI follow-up)' },
  { surface: 'Landing / event RSVP (/api/crm/marketing)', service: 'required, server-enforced', marketing: 'separate opt-in + ledger row', stored: 'payload + crm_mkt_consent_ledger', gap: 'Double opt-in confirmation email gated with email channel' },
  { surface: 'Survey (/api/crm/marketing kind=survey)', service: 'n/a — response only', marketing: 'NOW captured when offered', stored: 'payload + ledger row when opted in', gap: '' },
  { surface: 'Save home / alerts (signed-in)', service: 'account-based', marketing: 'not marketing — service alerts only', stored: 'saved_homes / plan watches', gap: 'Alert emails are service messages; marketing needs separate opt-in' },
];
