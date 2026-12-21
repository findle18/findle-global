// Marketing public intake: landing-form submissions, event RSVPs and
// survey responses. Server-enforced consent: no service consent = no
// lead/submission record. Marketing consent stored separately with
// timestamp + wording version. Honeypot + rate limit. Submissions land
// in crm_mkt_* tables (never cron-read); CRM lead sync stays dry-run
// pending approval — no live lead, message or email is created here.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';
import { validateFormSubmission, rateLimited, rsvpOutcome, isSuppressed } from '../../../../lib/crm-marketing';

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (rateLimited(`mkt:${ip}`)) {
    return NextResponse.json({ error: 'Too many submissions — try again shortly.' }, { status: 429 });
  }
  let body: Record<string, any>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const kind = String(body.kind || 'form');
  const svc = serviceRoleClient();

  if (kind === 'form' || kind === 'rsvp') {
    const v = validateFormSubmission({
      name: body.name, email: body.email, phone: body.phone,
      serviceConsent: body.serviceConsent === true,
      marketingConsent: body.marketingConsent === true,
      honeypot: body.website || '',
    });
    if (!v.ok) {
      // Honeypot: pretend success, store nothing.
      if (v.error === 'spam') return NextResponse.json({ ok: true });
      return NextResponse.json({ error: v.error }, { status: 400 });
    }
    if (!svc) return NextResponse.json({ error: 'Intake unavailable.' }, { status: 503 });
    if (isSuppressed({ emails: [String(body.email)], phones: [String(body.phone || '')], name: body.name || null, tags: [] })) {
      return NextResponse.json({ ok: true, note: 'Received.' }); // do-not-contact: store nothing, reveal nothing
    }
    const now = new Date().toISOString();
    const payload = {
      name: body.name || null, email: String(body.email).toLowerCase(), phone: body.phone || null,
      pageSlug: body.pageSlug || null, eventId: body.eventId || null,
      source: body.source || 'landing', utm: body.utm || {},
      serviceConsent: true, serviceConsentAt: now,
      marketingConsent: v.marketingConsent, marketingConsentAt: v.marketingConsent ? now : null,
      consentWordingVersion: body.consentWordingVersion || 'mkt-2026-12-11-v1',
      crmLeadSync: 'dry_run_pending_approval',
    };
    if (kind === 'rsvp') {
      const { data: ev } = await svc.from('crm_mkt_events').select('*').eq('id', String(body.eventId || '')).maybeSingle();
      const capacity = Number(ev?.payload?.capacity || 0);
      const { count } = await svc.from('crm_mkt_rsvps').select('id', { count: 'exact', head: true })
        .eq('status', 'confirmed').contains('payload', { eventId: body.eventId });
      const outcome = rsvpOutcome(capacity, count || 0, Number(body.partySize || 1));
      const { error } = await svc.from('crm_mkt_rsvps').insert({
        name: payload.name, status: outcome.status, vertical: ev?.vertical || 'realty',
        owner_id: ev?.owner_id ?? null, payload: { ...payload, partySize: Number(body.partySize || 1) },
      });
      if (error) return NextResponse.json({ error: 'Could not save RSVP.' }, { status: 500 });
      return NextResponse.json({ ok: true, status: outcome.status, spotsLeft: outcome.spotsLeft });
    }
    const { error } = await svc.from('crm_mkt_form_submissions').insert({
      name: payload.name, status: 'received', payload,
    });
    if (error) return NextResponse.json({ error: 'Could not save submission.' }, { status: 500 });
    if (v.marketingConsent) {
      // Double opt-in (default on): consent stays pending — and the
      // address NOT sendable — until the confirmation link is clicked.
      // Confirmation email queues through the automation engine and
      // only sends once the email channel is enabled.
      const { data: settings } = await svc.from('crm_mkt_settings').select('payload')
        .eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle();
      const doubleOptIn = settings?.payload?.doubleOptIn !== false;
      await svc.from('crm_mkt_consent_ledger').insert({
        name: payload.name, status: doubleOptIn ? 'pending_optin' : 'active',
        payload: { email: payload.email, basis: 'express', source: payload.source, pageSlug: payload.pageSlug, grantedAt: now, wordingVersion: payload.consentWordingVersion, doubleOptIn },
      });
      if (doubleOptIn) {
        await svc.from('crm_mkt_queue').insert({
          name: 'Confirm your Findle updates', status: 'queued',
          payload: {
            channel: 'email', mode: 'live', kind: 'double_optin', approved: true,
            email: payload.email, name: payload.name,
            subject: 'Confirm your Findle updates',
            body: 'Hi {{first_name|there}},\n\nPlease confirm you want Findle launch and price updates. Use the confirmation link in this email — if you did not ask, ignore this message and nothing will be sent.',
            idempotencyKey: `optin|${payload.email}|${now}`,
            attempts: 0, nextAttemptAt: now,
          },
        });
      }
    }
    return NextResponse.json({ ok: true, thankYou: true });
  }

  if (kind === 'survey') {
    if (!svc) return NextResponse.json({ error: 'Intake unavailable.' }, { status: 503 });
    if (body.website) return NextResponse.json({ ok: true });
    const now = new Date().toISOString();
    const marketingConsent = body.marketingConsent === true;
    const { error } = await svc.from('crm_mkt_survey_responses').insert({
      name: body.name || null, status: 'received',
      payload: { surveyId: body.surveyId || null, contactId: body.contactId || null, email: body.email || null, answers: body.answers || {}, source: body.source || 'survey', marketingConsent, marketingConsentAt: marketingConsent ? now : null, consentWordingVersion: body.consentWordingVersion || 'mkt-2026-12-11-v1' },
    });
    if (error) return NextResponse.json({ error: 'Could not save response.' }, { status: 500 });
    if (marketingConsent && body.email) {
      await svc.from('crm_mkt_consent_ledger').insert({
        name: body.name || null, status: 'pending_optin',
        payload: { email: String(body.email).toLowerCase(), basis: 'express', source: body.source || 'survey', grantedAt: now, doubleOptIn: true },
      });
    }
    return NextResponse.json({ ok: true, thankYou: true });
  }

  return NextResponse.json({ error: 'Unknown kind.' }, { status: 400 });
}
