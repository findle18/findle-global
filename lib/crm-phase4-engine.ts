// lib/crm-phase4-engine.ts — Findle CRM Phase 4 server engine (Dec 3, 2026).
// DRAFT/LOG ONLY: there is deliberately no code path here that calls
// Twilio, WhatsApp/Meta, Instagram or any send API. Calls are placed by
// the agent via tel: on their own phone; this engine only logs the
// outcome. WhatsApp compose saves a labelled draft. Video drafts live in
// a private bucket behind signed URLs. DNC/withdrawn exclusions are
// enforced server-side; is_test synthetics may log labelled proof rows
// (nothing can send in this phase).
import { serviceRoleClient } from './supabase';
import { isDoNotContact, phoneDigits, type CrmContact } from './crm-phase2';
import { consentVerdict } from './crm-phase3';
import {
  APPROVED_WA_TEMPLATES, VIDEO_BUCKET, isDisposition, waMessagesForContact, whatsappWindow,
  type WaMessage,
} from './crm-phase4';

type Svc = NonNullable<ReturnType<typeof serviceRoleClient>>;
type Err = { error: string; status: number };

async function loadContact(svc: Svc, contactId: string) {
  const { data: contact } = await svc.from('crm_contacts').select('*').eq('id', contactId).maybeSingle();
  if (!contact) return null;
  const { data: consents } = await svc.from('crm_consents').select('*').eq('contact_id', contactId);
  let leadConsent = null;
  if (contact.lead_id) {
    const { data: lead } = await svc.from('leads')
      .select('contact_consent, marketing_consent').eq('id', contact.lead_id).maybeSingle();
    if (lead) leadConsent = lead;
  }
  return { contact: contact as CrmContact, verdict: consentVerdict(contact as CrmContact, consents || [], leadConsent) };
}

/** DNC/withdrawn always blocked. is_test allowed as labelled proof only. */
function gate(verdict: { excluded: boolean; reason: string }, contact: CrmContact): Err | null {
  if (isDoNotContact(contact)) return { error: 'Blocked: do-not-contact.', status: 403 };
  if (verdict.excluded && !contact.is_test) return { error: `Blocked: ${verdict.reason}`, status: 403 };
  return null;
}

export async function logCall(input: {
  contactId: string; disposition: unknown; notes?: string;
  durationSeconds?: number; nextAction?: string; taskDueDate?: string;
}) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 } as Err;
  if (!isDisposition(input.disposition)) return { error: 'Valid disposition required.', status: 400 } as Err;
  const ctx = await loadContact(svc, input.contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 } as Err;
  const blocked = gate(ctx.verdict, ctx.contact);
  if (blocked) return blocked;
  const now = new Date().toISOString();
  const notes = (input.notes || '').slice(0, 4000);
  const { data: activity, error } = await svc.from('crm_activities').insert({
    team_id: ctx.contact.team_id, contact_id: ctx.contact.id, kind: 'call',
    direction: 'outbound', outcome: input.disposition,
    body: notes || null,
    duration_seconds: Number.isFinite(input.durationSeconds) ? Math.max(0, Math.round(input.durationSeconds!)) : null,
    occurred_at: now,
  }).select('id').single();
  if (error) return { error: error.message, status: 500 } as Err;
  // Last-contact derives from crm_activities; touch the contact row too.
  await svc.from('crm_contacts').update({ updated_at: now }).eq('id', ctx.contact.id);
  let taskId: string | null = null;
  const nextAction = (input.nextAction || '').trim().slice(0, 300);
  if (nextAction) {
    const due = /^\d{4}-\d{2}-\d{2}$/.test(input.taskDueDate || '') ? input.taskDueDate! : null;
    const { data: task } = await svc.from('crm_tasks').insert({
      team_id: ctx.contact.team_id, contact_id: ctx.contact.id, lead_id: ctx.contact.lead_id,
      title: nextAction, due_date: due,
      due_at: due ? new Date(`${due}T09:00:00`).toISOString() : null,
      priority: 'Normal', done: false, auto_created: true,
    }).select('id').single();
    taskId = task?.id ?? null;
  }
  return {
    ok: true as const, activity_id: activity.id, disposition: input.disposition,
    task_id: taskId, last_contact_at: now, test_proof: Boolean(ctx.contact.is_test),
    recording: 'gated_twilio_last' as const,
  };
}

export async function whatsappDraft(input: {
  contactId: string; body?: string; templateName?: string; templateHook?: string;
}) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 } as Err;
  const ctx = await loadContact(svc, input.contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 } as Err;
  const blocked = gate(ctx.verdict, ctx.contact);
  if (blocked) return blocked;
  // Window state from the real thread (lead_id or phone match).
  const phones = (ctx.contact.phones || []).map((p) => phoneDigits(p)).filter(Boolean);
  let query = svc.from('whatsapp_messages')
    .select('id, direction, wa_id, contact_name, lead_id, body, message_type, status, wa_timestamp, created_at')
    .order('created_at', { ascending: false }).limit(500);
  if (ctx.contact.lead_id && phones.length) query = query.or(`lead_id.eq.${ctx.contact.lead_id},wa_id.in.(${phones.join(',')})`);
  else if (ctx.contact.lead_id) query = query.eq('lead_id', ctx.contact.lead_id);
  else if (phones.length) query = query.in('wa_id', phones);
  const { data: rows } = await query;
  const thread = waMessagesForContact(ctx.contact, (rows || []) as WaMessage[]);
  const win = whatsappWindow(thread);

  let text = (input.body || '').trim().slice(0, 2000);
  let kind: 'free_form' | 'template' = 'free_form';
  if (input.templateName) {
    const tpl = APPROVED_WA_TEMPLATES.find((t) => t.name === input.templateName);
    if (!tpl) return { error: 'Unknown template — only verifiable approved templates can be drafted.', status: 400 } as Err;
    kind = 'template';
    text = tpl.render((ctx.contact.name || '').split(' ')[0], (input.templateHook || '').slice(0, 120));
  }
  if (!text) return { error: 'Draft body or approved template required.', status: 400 } as Err;
  const sendable = kind === 'template' || win.state === 'open';
  const { data: activity, error } = await svc.from('crm_activities').insert({
    team_id: ctx.contact.team_id, contact_id: ctx.contact.id, kind: 'whatsapp',
    direction: 'outbound', outcome: 'draft_not_sent',
    body: `[DRAFT, not sent · ${kind} · window ${win.state}${sendable ? '' : ' · NOT sendable free-form outside window'}] ${text}`,
    occurred_at: new Date().toISOString(),
  }).select('id').single();
  if (error) return { error: error.message, status: 500 } as Err;
  return {
    ok: true as const, activity_id: activity.id, state: 'draft_saved_not_sent' as const,
    draft_kind: kind, window: win, sendable_when_unlocked: sendable,
    test_proof: Boolean(ctx.contact.is_test),
  };
}

/** AI summary of the agent's own manual call notes via the existing
 *  provider (lib/ai.ts: Groq primary, Gemini fallback; env names
 *  GROQ_API_KEY / GEMINI_API_KEY). Grounded in the notes only — never
 *  invents facts, prices or deposits. Provider failure = honest error. */
export async function aiNoteSummary(input: { contactId: string; notes: string }) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 } as Err;
  const notes = (input.notes || '').trim().slice(0, 4000);
  if (!notes) return { error: 'Manual notes required before an AI summary.', status: 400 } as Err;
  if (!process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY) {
    return { error: 'AI summary gated: no existing AI provider configured (GROQ_API_KEY / GEMINI_API_KEY).', status: 503 } as Err;
  }
  const ctx = await loadContact(svc, input.contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 } as Err;
  try {
    const { chatCompletion } = await import('./ai');
    const r = await chatCompletion([
      { role: 'system', content: 'Summarize the agent\'s manual call notes in 2-3 short bullet lines: outcome, what the lead said, agreed next step. Use ONLY facts in the notes. Never invent prices, deposits, dates or commitments. If a detail is absent, omit it.' },
      { role: 'user', content: notes },
    ], { max_tokens: 300, temperature: 0.2 });
    return { ok: true as const, summary: r.content.trim(), provider: r.provider, model: r.model, source: 'ai_summary_of_manual_notes' as const };
  } catch {
    return { error: 'AI provider unavailable right now — manual notes are unchanged.', status: 502 } as Err;
  }
}

// --- Video drafts (private bucket, signed access, draft-only) ------------------
export async function uploadVideoDraft(input: {
  contactId: string; bytes: ArrayBuffer; contentType: string; title?: string;
}) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 } as Err;
  if (!/^video\/(webm|mp4|quicktime)$/.test(input.contentType)) {
    return { error: 'Video must be webm, mp4 or mov.', status: 400 } as Err;
  }
  if (input.bytes.byteLength === 0 || input.bytes.byteLength > 50 * 1024 * 1024) {
    return { error: 'Video must be between 1 byte and 50 MB.', status: 400 } as Err;
  }
  const ctx = await loadContact(svc, input.contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 } as Err;
  const blocked = gate(ctx.verdict, ctx.contact);
  if (blocked) return blocked;
  const ext = input.contentType === 'video/mp4' ? 'mp4' : input.contentType === 'video/quicktime' ? 'mov' : 'webm';
  const path = `${ctx.contact.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await svc.storage.from(VIDEO_BUCKET)
    .upload(path, input.bytes, { contentType: input.contentType, upsert: false });
  if (upErr) return { error: `Upload failed: ${upErr.message}`, status: 502 } as Err;
  const title = (input.title || 'Video message').slice(0, 120);
  const { data: activity, error } = await svc.from('crm_activities').insert({
    team_id: ctx.contact.team_id, contact_id: ctx.contact.id, kind: 'video_message',
    direction: 'outbound', outcome: 'draft_not_sent',
    body: `[VIDEO DRAFT, not sent] ${title} · path ${path}`,
    occurred_at: new Date().toISOString(),
  }).select('id').single();
  if (error) {
    await svc.storage.from(VIDEO_BUCKET).remove([path]);
    return { error: error.message, status: 500 } as Err;
  }
  return { ok: true as const, activity_id: activity.id, video_path: path, state: 'draft_attached_not_sent' as const };
}

export async function signedVideoUrl(videoPath: string) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 } as Err;
  if (!/^[0-9a-f-]{36}\/[\w.-]+$/.test(videoPath)) return { error: 'Invalid video path.', status: 400 } as Err;
  const { data, error } = await svc.storage.from(VIDEO_BUCKET).createSignedUrl(videoPath, 3600);
  if (error || !data?.signedUrl) return { error: 'Could not sign video URL.', status: 502 } as Err;
  return { ok: true as const, signed_url: data.signedUrl, expires_in_seconds: 3600 };
}

/** Watch tracking via crm_site_events. Phase 4 logs team preview watches
 *  honestly labelled; lead watch tracking starts when a send path exists. */
export async function logVideoWatch(input: {
  contactId: string; videoPath: string; event: 'video_play' | 'video_progress'; percent?: number;
}) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 } as Err;
  const ctx = await loadContact(svc, input.contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 } as Err;
  const percent = Math.max(0, Math.min(100, Math.round(input.percent ?? 0)));
  const { error } = await svc.from('crm_site_events').insert({
    team_id: ctx.contact.team_id, contact_id: ctx.contact.id, event: input.event,
    page: '/crm/inbox', metadata: { video_path: input.videoPath.slice(0, 200), percent, source: 'crm_video_draft_preview' },
    occurred_at: new Date().toISOString(),
  });
  if (error) return { error: error.message, status: 500 } as Err;
  return { ok: true as const, event: input.event, percent };
}

export async function deleteVideoDraft(input: { contactId: string; videoPath: string }) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 } as Err;
  if (!input.videoPath.startsWith(`${input.contactId}/`)) {
    return { error: 'Video path does not belong to this contact.', status: 400 } as Err;
  }
  const { error } = await svc.storage.from(VIDEO_BUCKET).remove([input.videoPath]);
  if (error) return { error: error.message, status: 502 } as Err;
  return { ok: true as const, deleted: input.videoPath };
}
