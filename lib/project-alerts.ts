// lib/project-alerts.ts — Signup Phase 2 project alert emails (pure).
// Price/deposit/launch alerts for saved projects + welcome + weekly
// city launch list + HST reminder. Sending is gated exactly like MLS
// alerts PLUS PROJECT_ALERTS_ENABLED; any gate off = dry-run, nothing
// sent. Every email carries sender details + unsubscribe (CASL).

export interface ProjectAlertGateStatus { sendingEnabled: boolean; blockers: string[] }
export function projectAlertGateStatus(env: Record<string, string | undefined>): ProjectAlertGateStatus {
  const blockers: string[] = [];
  if (env.PROJECT_ALERTS_ENABLED !== 'true') blockers.push('PROJECT_ALERTS_ENABLED is off (default) — Sam has not switched project alerts ON');
  if (env.ALERTS_SENDING_ENABLED !== 'true') blockers.push('ALERTS_SENDING_ENABLED is off (default)');
  if (env.MKT_AUTOMATION_ENABLED !== 'true') blockers.push('MKT_AUTOMATION_ENABLED is off (default)');
  if (env.MKT_EMAIL_ENABLED !== 'true') blockers.push('MKT_EMAIL_ENABLED is off (default)');
  if (!env.MKT_CASL_MAILING_ADDRESS?.trim()) blockers.push('MKT_CASL_MAILING_ADDRESS not set (CASL footer incomplete)');
  if (!env.RESEND_API_KEY) blockers.push('RESEND_API_KEY not configured');
  return { sendingEnabled: blockers.length === 0, blockers };
}

export type AlertKind = 'project' | 'weekly_city' | 'hst_reminder' | 'calculator_result' | 'comparison';
export interface ProjectSnapshot { slug: string; title: string; city: string | null; priceText: string | null; depositText: string | null; status: string | null }
export interface ProjectChange { slug: string; title: string; field: 'price' | 'deposit' | 'launch'; from: string | null; to: string | null }

const norm = (v: string | null | undefined) => (v || '').trim().replace(/\s+/g, ' ').toLowerCase();
export function detectProjectChanges(prev: ProjectSnapshot | null, cur: ProjectSnapshot): ProjectChange[] {
  if (!prev) return []; // first sighting seeds silently, never floods
  const out: ProjectChange[] = [];
  if (norm(prev.priceText) !== norm(cur.priceText) && cur.priceText)
    out.push({ slug: cur.slug, title: cur.title, field: 'price', from: prev.priceText, to: cur.priceText });
  if (norm(prev.depositText) !== norm(cur.depositText) && cur.depositText)
    out.push({ slug: cur.slug, title: cur.title, field: 'deposit', from: prev.depositText, to: cur.depositText });
  if (norm(prev.status) !== norm(cur.status) && /now selling|launched|selling/i.test(cur.status || ''))
    out.push({ slug: cur.slug, title: cur.title, field: 'launch', from: prev.status, to: cur.status });
  return out;
}

const SITE = 'https://www.findle.global';
function footer(caslAddress: string, unsubscribeUrl: string): string {
  return `\n\n—\nFindle Global · Sam Sharma Realty, Century 21 Property Zone Realty Inc., Brokerage\n${caslAddress}\nYou asked for this alert on findle.global. Unsubscribe: ${unsubscribeUrl}`;
}
export interface ComposedEmail { subject: string; text: string; headers: Record<string, string> }
function compose(subject: string, body: string, caslAddress: string, unsubscribeUrl: string): ComposedEmail {
  return { subject, text: body + footer(caslAddress, unsubscribeUrl),
    headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` } };
}

export function composeWelcomeEmail(opts: { savedProjectTitle?: string | null; caslAddress: string; unsubscribeUrl: string }): ComposedEmail {
  const saved = opts.savedProjectTitle
    ? `\n\nYou saved ${opts.savedProjectTitle} — it is in your account, and we will email you if its price or deposit changes (only while your alert is on).`
    : '\n\nSave any project and we will email you if its price or deposit changes (only while your alert is on).';
  return compose('Welcome to Findle — your free account is ready',
    `Welcome to Findle.${saved}\n\nBrowse projects: ${SITE}/directory\nYour saved homes: ${SITE}/my-move`,
    opts.caslAddress, opts.unsubscribeUrl);
}

export function composeProjectChangeEmail(opts: { changes: ProjectChange[]; caslAddress: string; unsubscribeUrl: string }): ComposedEmail {
  const lines = opts.changes.map((c) =>
    c.field === 'launch'
      ? `• ${c.title} has launched (${c.to}). ${SITE}/projects/${c.slug}`
      : `• ${c.title}: ${c.field} changed${c.from ? ` from ${c.from}` : ''} to ${c.to}. ${SITE}/projects/${c.slug}`);
  const first = opts.changes[0];
  return compose(
    opts.changes.length === 1 ? `${first.title}: ${first.field} update` : `${opts.changes.length} updates on projects you follow`,
    `Updates on projects you asked to follow:\n\n${lines.join('\n')}\n\nPrices and deposits can change — confirm current details with Sales before deciding.`,
    opts.caslAddress, opts.unsubscribeUrl);
}

export function composeWeeklyCityEmail(opts: { city: string; projects: { title: string; slug: string; priceText: string | null }[]; caslAddress: string; unsubscribeUrl: string }): ComposedEmail {
  const lines = opts.projects.slice(0, 10).map((p) =>
    `• ${p.title}${p.priceText ? ` — ${p.priceText}` : ''} ${SITE}/projects/${p.slug}`);
  return compose(`New launches in ${opts.city} this week`,
    `New and updated projects in ${opts.city}:\n\n${lines.length ? lines.join('\n') : 'No new launches this week.'}`,
    opts.caslAddress, opts.unsubscribeUrl);
}

export function composeHstReminderEmail(opts: { caslAddress: string; unsubscribeUrl: string }): ComposedEmail {
  return compose('Reminder: Ontario HST rebate deadline — March 31, 2027',
    `You asked us to remind you before March 31, 2027 about the Ontario new-home HST rebate deadline.\n\nCheck what it means for your purchase: ${SITE}/learn/new-home-hst-rebates-ontario\n\nRules and eligibility can change — confirm with Sales and your lawyer.`,
    opts.caslAddress, opts.unsubscribeUrl);
}
