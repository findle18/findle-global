// Server engine for the contact-first intake bot (Sam Dec 15, 2026:
// "Bot answers full intake — qualify too, listings only after consent").
// Kill switch: WA_INSTANT_ENABLED=false stops all bot processing
// instantly; WA_INSTANT_DRY_RUN=true forces audit-only. Live sends
// additionally need WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID.
// Inside the 24h window the bot free-texts the intake prompt; outside
// it never free-texts (draft + alert Sam).
// Every decision is audited in whatsapp_instant_audit (migration
// 20261215_whatsapp_instant.sql); if that table is absent the engine
// degrades to decision-only logging and never sends.
import { decideWaInstant, waInstantGates, isApprovedWaTemplate } from './whatsapp-instant';
import { phoneKey, type WaInboundRow } from './whatsapp-webhook';
import { recordOptOut } from './unsubscribe';

type Sb = any; // service-role client (untyped schema, house convention)

export async function processWaInstant(sb: Sb, row: WaInboundRow, leadId: string | null) {
  const gates = waInstantGates();
  // Kill switch: WA_INSTANT_ENABLED must be 'true' for any processing
  // (dry-run or live). Unset/false = no audit, no draft, no send.
  if (!gates.enabled) return { action: 'skip', reason: 'WA_INSTANT_ENABLED not true — instant engine off, no processing', dryRun: true };
  // Idempotency + audit claim: unique wa_message_id. Conflict = duplicate.
  let auditId: string | null = null;
  let alreadyHandled = false;
  const claim = await sb.from('whatsapp_instant_audit').insert({
    wa_message_id: row.wa_message_id, wa_id: row.wa_id, lead_id: leadId,
    action: 'pending', dry_run: !gates.live,
  }).select('id').maybeSingle();
  if (claim.error) {
    if (/duplicate|unique/i.test(claim.error.message || '')) alreadyHandled = true;
    // Table missing (migration not applied): decision-only, never send.
    else return { action: 'skip', reason: `Audit table unavailable (${claim.error.message}) — no send`, dryRun: true };
  } else auditId = claim.data?.id ?? null;

  let flowExtra: Record<string, unknown> = {};
  const finish = async (action: string, template: string | null, reason: string, extra: Record<string, unknown> = {}) => {
    if (auditId) await sb.from('whatsapp_instant_audit')
      .update({ action, template, reason, ...flowExtra, ...extra }).eq('id', auditId);
    return { action, template, reason, dryRun: !gates.live };
  };

  // Resolve CRM contact + consent + suppressions.
  let contact: any = null;
  if (leadId) {
    const { data } = await sb.from('crm_contacts').select('*').eq('id', leadId).maybeSingle();
    contact = data;
  }
  if (!contact) {
    const key = phoneKey(row.wa_id);
    if (key) {
      const { data } = await sb.from('crm_contacts').select('id,team_id,name,emails,phones,tags,is_test').limit(2000);
      contact = (data || []).find((c: any) => (c.phones || []).some((p: string) => phoneKey(p) === key)) || null;
    }
  }
  const consents = contact
    ? (await sb.from('crm_consents').select('*').eq('contact_id', contact.id)).data || []
    : [];
  const leadConsent = leadId
    ? (await sb.from('leads').select('contact_consent, marketing_consent').eq('id', leadId).maybeSingle()).data
    : null;
  const supRows = (await sb.from('crm_mkt_suppressions').select('name,payload').eq('status', 'active').limit(1000)).data || [];
  const suppressions = supRows.map((s: any) => ({ name: s.name, ...(s.payload || {}) }));
  const { data: lastReply } = await sb.from('whatsapp_instant_audit')
    .select('created_at,stage,captured').eq('wa_id', row.wa_id).in('action', ['reply', 'would_reply', 'draft_alert'])
    .order('created_at', { ascending: false }).limit(1).maybeSingle();

  const decision = decideWaInstant({
    body: row.body, waTimestamp: row.wa_timestamp, contact, consents,
    leadConsent, suppressions, alreadyHandled,
    lastAutoReplyAt: lastReply?.created_at ?? null,
    lastAutoReplyStage: lastReply?.stage ?? null,
    flow: { stage: lastReply?.stage ?? 'greeting', captured: lastReply?.captured ?? {} },
  });

  flowExtra = { stage: decision.nextStage, captured: decision.captured };
  // Keep the team inbox conversation in sync: intake stage/consent/
  // opt-out/spam; unassigned stays in Sam's triage queue.
  const stageMap: Record<string, string> = { greeting: 'greeting', contact_capture: 'capture', qualify: 'qualify', info: 'info' };
  await sb.from('whatsapp_conversations').upsert({
    wa_id: row.wa_id, contact_name: contact?.name || row.contact_name || null,
    lead_id: leadId, intake_stage: decision.action === 'draft_alert' ? 'draft_alert' : (stageMap[decision.nextStage] || 'greeting'),
    consent: !!decision.captured.consent, opted_out: decision.suppress,
    is_spam: decision.action === 'silent',
    last_inbound_at: row.wa_timestamp, updated_at: new Date().toISOString(),
  }, { onConflict: 'wa_id', ignoreDuplicates: false }).then(() => {}, () => {});
  if (decision.suppress) {
    // Phase 3: WhatsApp STOP -> unified suppression (phone + the
    // contact's email when known, so marketing consent flips too).
    await recordOptOut(sb, {
      phone: row.wa_id, email: contact?.emails?.[0] || null,
      channel: 'whatsapp', reason: 'WhatsApp STOP/opt-out', source: 'whatsapp_instant',
    }).catch(() => {});
  }
  if (decision.action !== 'reply') {
    // draft_alert: save a labelled draft activity for Sam; alerting rides
    // the existing inbox/CRM surface — no outbound message is sent here.
    if (decision.action === 'draft_alert' && contact) {
      await sb.from('crm_activities').insert({
        team_id: contact.team_id, contact_id: contact.id, kind: 'whatsapp',
        direction: 'out',
        body: `[DRAFT, not sent · held: ${decision.reason}] Stage ${decision.stage}->${decision.nextStage} infoAllowed=${decision.infoAllowed} Template: ${decision.template}${decision.prompt ? ` Prompt: ${decision.prompt}` : ''}`,
      });
    }
    return finish(decision.action, decision.template, decision.reason);
  }

  if (!decision.template || !isApprovedWaTemplate(decision.template)) {
    return finish('skip', null, 'Template not on approved allowlist — no send');
  }
  if (!gates.live) {
    return finish('would_reply', decision.template,
      `DRY-RUN — would reply: ${decision.prompt || decision.template}. ${decision.reason}`);
  }

  // LIVE path (gated above). Decision guarantees the 24h window is
  // open for 'reply', so the intake prompt goes as free text; the
  // approved template is only a fallback when no prompt exists.
  const token = process.env.WHATSAPP_ACCESS_TOKEN || '';
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
  if (!token || !phoneId) return finish('skip', decision.template, 'Bot armed but blocked: WHATSAPP_ACCESS_TOKEN/WHATSAPP_PHONE_NUMBER_ID missing in Vercel env — no send');
  const first = (contact?.name || row.contact_name || 'there').split(' ')[0];
  const payload = decision.prompt
    ? { messaging_product: 'whatsapp', recipient_type: 'individual', to: row.wa_id, type: 'text', text: { body: decision.prompt } }
    : {
        messaging_product: 'whatsapp', to: row.wa_id, type: 'template',
        template: {
          name: decision.template, language: { code: 'en_US' },
          components: [{ type: 'body', parameters: decision.template === 'findle_reactivation'
            ? [{ type: 'text', text: first }, { type: 'text', text: 'your inquiry' }]
            : [{ type: 'text', text: first }] }],
        },
      };
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) return finish('send_failed', decision.template, `Graph API ${res.status}: ${json?.error?.message || 'unknown'}`);
  const outId = json?.messages?.[0]?.id || null;
  if (outId) await sb.from('whatsapp_messages').insert({
    wa_message_id: outId, direction: 'out', wa_id: row.wa_id, lead_id: leadId,
    body: decision.prompt || `[template:${decision.template}]`, message_type: decision.prompt ? 'text' : 'template', status: 'sent',
    wa_timestamp: new Date().toISOString(),
  });
  return finish('reply', decision.template, decision.reason, { outbound_wa_message_id: outId });
}
