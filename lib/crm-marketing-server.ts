// lib/crm-marketing-server.ts — server-only automation worker.
// The ONLY place a marketing provider is called. Every send re-checks
// gates + approval + suppression + consent at send time. With env gates
// off (default) the worker processes queue/enrolments as dry-run and
// never touches Resend/WhatsApp/Twilio.
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { signToken, verifyToken, recordOptOut, unsubscribeUrlFor } from './unsubscribe';
export { signToken, verifyToken };
import {
  resolveConfig, channelBlockers, sendTimeCheck, retryDecision,
  rateAllowance, composeEmail, listUnsubscribeHeaders, advanceEnrolment,
  matchTrigger, whatsappGate, isStopMessage, idempotencyKey,
  exitReasonFor, isQuietHours, nextAllowedSendAt,
  type AutomationConfig, type TriggerEvent,
} from './crm-marketing-automation';
import { leadFormOf } from './crm-lead-form';

// ------------------------------------------------------------ signed tokens
// Phase 3: token mint/verify lives in lib/unsubscribe (one format for
// every surface; links already in inboxes keep working). The public
// unsubscribe door is /unsubscribe; the old /api/crm/marketing/
// unsubscribe route stays as a working alias.
export const unsubscribeUrl = (cfg: AutomationConfig, env: any, email: string) =>
  unsubscribeUrlFor(env, email, cfg.siteUrl);
export const preferencesUrl = (cfg: AutomationConfig, env: any, email: string) =>
  `${cfg.siteUrl}/email-preferences?token=${signToken(env, { kind: 'prefs', email: email.toLowerCase() })}`;
export const optInUrl = (cfg: AutomationConfig, env: any, email: string) =>
  `${cfg.siteUrl}/api/crm/marketing/opt-in?token=${signToken(env, { kind: 'optin', email: email.toLowerCase(), exp: Date.now() + 7 * 86_400_000 })}`;
export const trackingPixelUrl = (cfg: AutomationConfig, env: any, queueId: string, email: string) =>
  `${cfg.siteUrl}/api/crm/marketing/track?token=${signToken(env, { kind: 'open', q: queueId, email: email.toLowerCase() })}`;
export const trackedClickUrl = (cfg: AutomationConfig, env: any, queueId: string, email: string, dest: string) =>
  `${cfg.siteUrl}/api/crm/marketing/track?token=${signToken(env, { kind: 'click', q: queueId, email: email.toLowerCase(), dest })}`;

// ------------------------------------------------------- Resend (Svix) hook
/** Verify a Resend webhook (Svix signing scheme). Secret format whsec_… */
export function verifyResendWebhook(
  env: Record<string, string | undefined>,
  headers: { id?: string | null; timestamp?: string | null; signature?: string | null },
  rawBody: string,
): boolean {
  const whsec = env.RESEND_WEBHOOK_SECRET || '';
  if (!whsec || !headers.id || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) return false; // replay window
  const key = Buffer.from(whsec.replace(/^whsec_/, ''), 'base64');
  const expect = createHmac('sha256', key).update(`${headers.id}.${headers.timestamp}.${rawBody}`).digest('base64');
  return headers.signature.split(' ').some((part) => {
    const sig = part.split(',')[1] || '';
    const a = Buffer.from(sig), b = Buffer.from(expect);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

// --------------------------------------------------------------- providers
export type SendResult = { providerId?: string };
export async function sendViaResend(
  env: Record<string, string | undefined>, cfg: AutomationConfig,
  msg: { to: string; subject: string; text: string; html: string; headers: Record<string, string>; idempotencyKey: string },
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY not configured');
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': msg.idempotencyKey.slice(0, 256),
    },
    body: JSON.stringify({
      from: `${cfg.senderName} <${cfg.senderEmail}>`,
      reply_to: cfg.replyTo, to: [msg.to], subject: msg.subject,
      text: msg.text, html: msg.html, headers: msg.headers,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Resend responded ${res.status}`);
  const data: any = await res.json().catch(() => ({}));
  return { providerId: data.id };
}

// ------------------------------------------------------------------- worker
type Db = any; // Supabase service-role client (server only)

async function loadSettings(db: Db): Promise<Partial<AutomationConfig> | null> {
  const { data } = await db.from('crm_mkt_settings').select('payload')
    .eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data?.payload || null;
}
async function audit(db: Db, action: string, detail: string) {
  await db.from('crm_mkt_audit_log').insert({
    name: action, status: 'recorded',
    payload: { action, detail, at: new Date().toISOString(), source: 'automation-worker' },
  }).then(() => {}, () => {});
}
async function deliveryEvent(db: Db, kind: string, p: Record<string, any>) {
  await db.from('crm_mkt_delivery_events').insert({
    name: kind, status: kind, vertical: p.vertical || 'realty',
    payload: { kind, ...p, at: new Date().toISOString() },
  }).then(() => {}, () => {});
}

/** One worker tick: advance due enrolments, then claim + process queue.
 *  Atomic claim = conditional UPDATE … WHERE status='queued'; two ticks
 *  racing can never claim the same row. Idempotency key is unique in DB.
 *  Safe to run from cron every minute; with gates off it is dry-run only
 *  and still never sends. */
export async function runAutomationTick(
  db: Db, env: Record<string, string | undefined> = process.env,
  deps: { fetchImpl?: typeof fetch; now?: number } = {},
) {
  const now = deps.now ?? Date.now();
  const cfg = resolveConfig(env, await loadSettings(db).catch(() => null));
  const summary = { enrolmentsAdvanced: 0, queued: 0, sent: 0, dryRun: 0, skipped: 0, failed: 0, deferred: 0, exited: 0, blockers: channelBlockers(cfg, 'email') };

  // 1) Journey runner — advance due enrolments one step each.
  const { data: enrolments } = await db.from('crm_mkt_journey_enrolments')
    .select('*').in('status', ['active', 'waiting'])
    .lte('payload->>nextRunAt', new Date(now).toISOString()).limit(100);
  for (const row of enrolments || []) {
    const p = row.payload || {};
    const { data: journey } = await db.from('crm_mkt_journeys').select('*').eq('id', p.journeyId).maybeSingle();
    if (!journey) continue;
    const facts = await contactFacts(db, p.contactId, p.email);
    const { enrolment, action } = advanceEnrolment(
      journey.payload?.steps || [],
      { id: row.id, journeyId: p.journeyId, contactId: p.contactId, stepIndex: p.stepIndex || 0,
        status: row.status, nextRunAt: p.nextRunAt, mode: p.mode || 'dry_run' },
      facts,
      { killSwitch: cfg.killSwitch, journeyApproved: ['approved', 'live'].includes(journey.status), now,
        exitRules: journey.payload?.exitRules || null,
        quietHours: journey.payload?.quietHours || null },
    );
    if (action.type === 'defer') summary.deferred += 1;
    if (action.type === 'exit') summary.exited += 1;
    await db.from('crm_mkt_journey_enrolments').update({
      status: enrolment.status, updated_at: new Date(now).toISOString(),
      payload: { ...p, stepIndex: enrolment.stepIndex, nextRunAt: enrolment.nextRunAt, exitReason: enrolment.exitReason || null },
    }).eq('id', row.id);
    summary.enrolmentsAdvanced += 1;
    if (action.type === 'queue') {
      const key = idempotencyKey(['journey', p.journeyId, p.contactId, String(p.stepIndex), action.channel]);
      const { error } = await db.from('crm_mkt_queue').insert({
        name: action.step.label, status: 'queued', vertical: journey.vertical || 'realty',
        owner_id: journey.owner_id ?? null,
        payload: {
          channel: action.channel, mode: action.mode, idempotencyKey: key,
          contactId: p.contactId, email: p.email || null, phone: p.phone || null,
          name: p.name || facts.name || null,
          // Merge vars mapped from the lead/contact at queue time;
          // send-time facts refresh them again before composing.
          area: p.area || facts.area || null, timeline: p.timeline || facts.timeline || null,
          preferred_time: p.preferred_time || facts.preferredTime || null,
          city: p.city || facts.area || null, lead_form: p.lead_form || facts.leadForm || null,
          quietHours: journey.payload?.quietHours || null,
          exitRules: journey.payload?.exitRules || null,
          subject: action.step.subject || action.step.label, body: action.step.body || '',
          templateId: action.step.templateId || null, journeyId: p.journeyId,
          approved: ['approved', 'live'].includes(journey.status),
          attempts: 0, nextAttemptAt: new Date(now).toISOString(),
        },
      });
      if (!error) summary.queued += 1; // unique-violation = already queued (idempotent)
    }
  }

  // 2) Queue worker — claim due items atomically, rate-limited.
  const sinceMinute = new Date(now - 60_000).toISOString();
  const sinceDay = new Date(now - 86_400_000).toISOString();
  const [{ count: sentMinute }, { count: sentDay }] = await Promise.all([
    db.from('crm_mkt_delivery_events').select('id', { count: 'exact', head: true })
      .eq('status', 'sent').gte('created_at', sinceMinute),
    db.from('crm_mkt_delivery_events').select('id', { count: 'exact', head: true })
      .eq('status', 'sent').gte('created_at', sinceDay),
  ]);
  const allowance = Math.max(1, rateAllowance(sentMinute || 0, sentDay || 0, cfg));
  const { data: due } = await db.from('crm_mkt_queue').select('*')
    .eq('status', 'queued').lte('payload->>nextAttemptAt', new Date(now).toISOString())
    .order('created_at', { ascending: true }).limit(Math.min(allowance, 100));

  for (const row of due || []) {
    // Atomic claim: only the tick that flips queued→claimed owns the row.
    const { data: claimed } = await db.from('crm_mkt_queue')
      .update({ status: 'claimed', updated_at: new Date(now).toISOString() })
      .eq('id', row.id).eq('status', 'queued').select('id').maybeSingle();
    if (!claimed) continue;
    const p = row.payload || {};
    const finish = async (status: string, patch: Record<string, any> = {}) => {
      await db.from('crm_mkt_queue').update({
        status, updated_at: new Date().toISOString(), payload: { ...p, ...patch },
      }).eq('id', row.id);
    };

    const facts = await contactFacts(db, p.contactId, p.email);
    const check = sendTimeCheck({
      channel: p.channel || 'email', email: p.email, phone: p.phone, name: p.name,
      consents: facts.consentRows, suppressions: facts.suppressions,
      approved: p.approved === true, isTest: facts.isTest, transactional: p.kind === 'double_optin',
    });
    if (!check.ok) {
      await finish('skipped', { skipReason: check.reason });
      await deliveryEvent(db, 'skipped', { email: p.email, queueId: row.id, reason: check.reason, campaignId: p.campaignId || null });
      summary.skipped += 1; continue;
    }
    // Journey exits re-checked at send time: a reply/booking/unsubscribe/
    // suppression/stage move/has-realtor since queueing stops this send.
    const exit = p.journeyId ? exitReasonFor(facts, p.exitRules || null) : null;
    if (exit) {
      await finish('skipped', { skipReason: `journey exit — ${exit}` });
      await deliveryEvent(db, 'skipped', { email: p.email, queueId: row.id, reason: `journey exit — ${exit}`, campaignId: p.campaignId || null });
      summary.skipped += 1; summary.exited += 1; continue;
    }
    // Quiet hours defer (requeue for window end) — never drop.
    if (p.quietHours && isQuietHours(now, p.quietHours)) {
      const until = new Date(nextAllowedSendAt(now, p.quietHours)).toISOString();
      await finish('queued', { nextAttemptAt: until, deferredReason: `quiet hours ${p.quietHours.start}–${p.quietHours.end} ${p.quietHours.timezone}` });
      summary.deferred += 1; continue;
    }

    const live = p.mode === 'live' && channelBlockers(cfg, p.channel || 'email').length === 0;
    if (!live) {
      await finish('dry_run', { dryRunAt: new Date(now).toISOString(), blockers: channelBlockers(cfg, p.channel || 'email') });
      await deliveryEvent(db, 'queued', { email: p.email, queueId: row.id, mode: 'dry_run', campaignId: p.campaignId || null });
      summary.dryRun += 1; continue;
    }

    try {
      if (p.channel === 'email') {
        const unsub = unsubscribeUrl(cfg, env, p.email);
        const prefs = preferencesUrl(cfg, env, p.email);
        // Single CASL footer: composeEmail strips any footer baked into
        // the template body, wires signed unsubscribe/preferences URLs,
        // maps first_name/area/timeline/preferred_time (fallbacks render
        // when the lead has none), appends exactly one footer.
        const composed = composeEmail({
          subject: p.subject || '', body: p.body || '', cfg,
          unsubscribeUrl: unsub, preferencesUrl: prefs,
          vars: {
            name: p.name || facts.name, area: p.area || facts.area, city: p.city || facts.area,
            timeline: p.timeline || facts.timeline,
            preferred_time: p.preferred_time || facts.preferredTime,
            project: p.project, agent: p.agent,
          },
        });
        let text = composed.text;
        let htmlBody = composed.htmlBody;
        if (p.kind === 'double_optin') {
          const confirm = optInUrl(cfg, env, p.email);
          text = text.replace(composed.footerText, `Confirm: ${confirm}\n\n${composed.footerText}`);
          htmlBody += `<p>Confirm: ${confirm}</p>`;
        }
        const pixel = `<img src="${trackingPixelUrl(cfg, env, row.id, p.email)}" width="1" height="1" alt="" style="display:none">`;
        // HTML bodies that already carry the signed unsubscribe link
        // (placeholder rendered by composeEmail) get no second footer.
        const footerHtml = htmlBody.includes(unsub) ? '' : composed.footerHtml;
        const html = `<div style="font-family:Calibri,Arial,sans-serif;color:#060d36;line-height:1.6">${htmlBody}${footerHtml}${pixel}</div>`;
        const r = await sendViaResend(env, cfg, {
          to: p.email, subject: composed.subject, text, html,
          headers: listUnsubscribeHeaders(unsub), idempotencyKey: p.idempotencyKey || row.id,
        }, deps.fetchImpl);
        await finish('sent', { providerId: r.providerId || null, sentAt: new Date(now).toISOString() });
        await deliveryEvent(db, 'sent', { email: p.email, queueId: row.id, providerId: r.providerId, campaignId: p.campaignId || null });
        summary.sent += 1;
      } else if (p.channel === 'whatsapp') {
        // Gated path: gate re-checked here; provider call only when every
        // blocker clears (quality/consent/payment + env). Stays OFF today.
        const gate = whatsappGate({ cfg, lastInboundAt: p.lastInboundAt, templateApproved: p.templateApproved === true, now });
        if (!gate.allowed) {
          await finish('skipped', { skipReason: gate.reason });
          summary.skipped += 1; continue;
        }
        await finish('skipped', { skipReason: 'WhatsApp provider send not wired until Sam approves go-live' });
        summary.skipped += 1;
      } else {
        await finish('skipped', { skipReason: `${p.channel} gated (Twilio last / task handled in CRM)` });
        summary.skipped += 1;
      }
    } catch (e: any) {
      const attempts = (p.attempts || 0) + 1;
      const d = retryDecision(attempts, now);
      await finish(d.status, { attempts, nextAttemptAt: d.nextAttemptAt, lastError: String(e?.message || e).slice(0, 300) });
      await deliveryEvent(db, 'failed', { email: p.email, queueId: row.id, attempts, error: String(e?.message || e).slice(0, 200) });
      summary.failed += 1;
    }
  }

  await audit(db, 'automation_tick', JSON.stringify(summary));
  return summary;
}

async function contactFacts(db: Db, contactId?: string | null, email?: string | null) {
  const [{ data: supRows }, contactRes] = await Promise.all([
    db.from('crm_mkt_suppressions').select('name,payload').eq('status', 'active').limit(1000),
    contactId
      ? db.from('crm_contacts').select('*').eq('id', contactId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const suppressions = (supRows || []).map((r: any) => ({ email: r.payload?.email, phone: r.payload?.phone, name: r.name }));
  // Phase 4: unified email_suppressions (global only) also gate the worker.
  try {
    const { data: uniRows } = await db.from('email_suppressions')
      .select('email,phone,channel,scope').eq('scope', 'global').limit(1000);
    for (const r of uniRows || []) suppressions.push({ email: r.email, phone: r.phone, name: null });
  } catch { /* pre-migration: mirror table above still gates */ }
  const contact = contactRes?.data || null;
  let consentRows: any[] = [];
  if (contactId) {
    const { data } = await db.from('crm_consents').select('*').eq('contact_id', contactId);
    consentRows = data || [];
  }
  // Ledger consent (form captures) counts as express marketing consent.
  if (email) {
    const { data } = await db.from('crm_mkt_consent_ledger').select('status,payload')
      .contains('payload', { email: email.toLowerCase() }).limit(20);
    for (const r of data || []) {
      consentRows.push({
        channel: 'marketing email', method: r.payload?.basis || 'express',
        granted_at: r.status === 'pending_optin' ? null : (r.payload?.grantedAt || null),
        withdrawn_at: r.status === 'withdrawn' ? (r.payload?.withdrawnAt || new Date().toISOString()) : null,
      });
    }
  }
  const suppressed = suppressions.some((s: any) =>
    (s.email && email && s.email.toLowerCase() === email.toLowerCase()));
  // Exit facts from real records (never hardcoded): inbound activity =
  // replied; a scheduled/completed appointment or a 'booked' call
  // outcome = booked; has-realtor tag / explicit lead note; withdrawn
  // ledger consent = unsubscribed. Every lookup is best-effort — a
  // missing table/row reads as false, suppression/consent still gate.
  const safe = async (q: any) => { try { return (await q)?.data || null; } catch { return null; } };
  let lead: any = null;
  if (contact?.lead_id) {
    lead = await safe(db.from('leads')
      .select('id,lead_form,source_sheet,source,areas,timeline,stage,notes,full_name')
      .eq('id', contact.lead_id).maybeSingle());
  }
  let replied = false, booked = false, engaged = false;
  if (contactId) {
    const acts = await safe(db.from('crm_activities')
      .select('kind,direction,outcome').eq('contact_id', contactId).limit(200)) || [];
    replied = acts.some((a: any) => a.direction === 'inbound' &&
      /email|whatsapp|sms|message|reply/i.test(a.kind || ''));
    booked = acts.some((a: any) => String(a.outcome || '').toLowerCase() === 'booked');
    engaged = acts.length > 0;
  }
  if (!booked && contact?.lead_id) {
    const appts = await safe(db.from('appointments').select('id,status')
      .eq('lead_id', contact.lead_id).in('status', ['scheduled', 'completed']).limit(1)) || [];
    booked = appts.length > 0;
  }
  const tags: string[] = contact?.tags || [];
  const hasRealtor = tags.some((t) => /has[- ]?(realtor|agent)/i.test(t)) ||
    /already working with (an? )?(agent|realtor)|has (an? )?(agent|realtor)\b/i.test(lead?.notes || '');
  const unsubscribed = consentRows.some((c) => !!c.withdrawn_at) &&
    !consentRows.some((c) => !c.withdrawn_at && c.granted_at);
  let preferredTime: string | null = null;
  if (email) {
    const sr = await safe(db.from('service_requests').select('preferred_time,created_at')
      .eq('email', email.toLowerCase()).not('preferred_time', 'is', null)
      .order('created_at', { ascending: false }).limit(1)) || [];
    preferredTime = sr[0]?.preferred_time || null;
  }
  const leadAreas: string[] = Array.isArray(lead?.areas) ? lead.areas
    : lead?.areas ? [lead.areas] : (contact?.areas || []);
  return {
    consentRows, suppressions, isTest: !!contact?.is_test,
    consented: consentRows.some((c) => !c.withdrawn_at && c.granted_at),
    suppressed, stage: contact?.stage || lead?.stage || null,
    engaged, replied, unsubscribed, booked, hasRealtor,
    name: contact?.name || lead?.full_name || null,
    area: leadAreas[0] || null,
    timeline: lead?.timeline || contact?.timeframe || null,
    preferredTime,
    leadForm: leadFormOf(contact?.source, lead),
  };
}

/** Trigger ingestion: record the event, enrol matching journeys.
 *  Idempotent per (trigger, contact, source-ref) via trigger log check. */
export async function ingestTrigger(db: Db, ev: TriggerEvent) {
  const ref = ev.payload?.ref || '';
  const { data: seen } = await db.from('crm_mkt_trigger_log').select('id')
    .contains('payload', { trigger: ev.trigger, contactId: ev.contactId, ref }).limit(1);
  if (seen?.length) return { enrolled: 0, duplicate: true };
  await db.from('crm_mkt_trigger_log').insert({
    name: ev.trigger, status: 'received',
    payload: { trigger: ev.trigger, contactId: ev.contactId || null, email: ev.email || null, source: ev.source, ref, at: ev.at || new Date().toISOString(), data: ev.payload || {} },
  });
  // Resolve the lead form (and merge fields) from the contact's linked
  // lead when the event payload doesn't carry them, so the lead_form
  // filter in matchTrigger judges real data — unknown form enrols into
  // no filtered journey (fail closed).
  const facts = ev.contactId ? await contactFacts(db, ev.contactId, ev.email).catch(() => null) : null;
  const enriched: TriggerEvent = {
    ...ev,
    payload: {
      ...(ev.payload || {}),
      lead_form: ev.payload?.lead_form || ev.payload?.leadForm || facts?.leadForm || null,
      area: ev.payload?.area || facts?.area || null,
      timeline: ev.payload?.timeline || facts?.timeline || null,
      preferred_time: ev.payload?.preferred_time || ev.payload?.preferredTime || facts?.preferredTime || null,
      name: ev.payload?.name || facts?.name || null,
    },
  };
  const [{ data: journeys }, { data: enrolments }] = await Promise.all([
    db.from('crm_mkt_journeys').select('id,status,payload').limit(200),
    db.from('crm_mkt_journey_enrolments').select('status,payload').limit(1000),
  ]);
  const matches = matchTrigger(enriched,
    (journeys || []).map((j: any) => ({
      id: j.id, trigger: j.payload?.trigger, status: j.status, mode: j.payload?.mode,
      allowReenrol: j.payload?.allowReenrol,
      filter: j.payload?.filter || null, leadForm: j.payload?.leadForm || null,
    })),
    (enrolments || []).map((e: any) => ({ journeyId: e.payload?.journeyId, contactId: e.payload?.contactId, status: e.status })));
  let enrolled = 0;
  for (const m of matches) {
    const { error } = await db.from('crm_mkt_journey_enrolments').insert({
      name: ev.trigger, status: 'active',
      payload: {
        journeyId: m.journeyId, contactId: ev.contactId, email: ev.email || null,
        phone: ev.payload?.phone || null, name: enriched.payload?.name || null,
        lead_form: enriched.payload?.lead_form || null,
        area: enriched.payload?.area || null, timeline: enriched.payload?.timeline || null,
        preferred_time: enriched.payload?.preferred_time || null,
        stepIndex: 0, mode: m.mode, nextRunAt: new Date().toISOString(), trigger: ev.trigger,
      },
    });
    if (!error) enrolled += 1;
  }
  return { enrolled, duplicate: false, leadForm: enriched.payload?.lead_form || null };
}

/** Unsubscribe / STOP / complaint: suppress + withdraw + audit, always.
 *  Phase 3: delegates to the unified recorder (email_suppressions when
 *  the migration is applied, crm_mkt_suppressions mirror + marketing
 *  consent false + log either way). */
export async function suppressEmail(db: Db, email: string, reason: string, source: string) {
  await recordOptOut(db, { email, channel: 'email', reason, source });
}
export { isStopMessage, randomBytes };
