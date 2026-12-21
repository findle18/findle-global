// Site-tracking ingest (CRM Phase 2). Batched, validated, rate-limited.
// Writes crm_site_events via service role (anon has no table access —
// RLS verified). Visitor -> contact linking only from a server-verified
// session email; a client-supplied contact_id/email is never trusted.
// Back-fills earlier anonymous events for that visitor, then recalculates
// the contact score. Never stores passwords/payment data (sanitizer).
import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import {
  SITE_EVENT_TYPES, sanitizeEventMetadata, scoreContact, isDoNotContact,
  type CrmContact, type CrmSiteEvent, type CrmActivity, type CrmConsent,
} from '../../../../lib/crm-phase2';
import {
  LIVE_VISITOR_ALERT_KIND, buildLiveVisitorAlertBody,
  sanitizeSearchMetadata, shouldQueueLiveVisitorAlert,
} from '../../../../lib/search-tracking';
import {
  FINANCE_FUNNEL_EVENTS,
  sanitizeFinanceFunnelMetadata,
} from '../../../../lib/finance-conversion';

const ALLOWED = new Set<string>(SITE_EVENT_TYPES as readonly string[]);

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/crm/site-events' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Tracking not configured.' }, { status: 503 });

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const visitorId = typeof (body as { visitor_id?: unknown })?.visitor_id === 'string'
    ? String((body as { visitor_id: string }).visitor_id).slice(0, 80) : '';
  const rawEvents = (body as { events?: unknown })?.events;
  if (!visitorId || !Array.isArray(rawEvents) || rawEvents.length === 0 || rawEvents.length > 50) {
    return NextResponse.json({ error: 'visitor_id and 1–50 events required.' }, { status: 400 });
  }

  // Resolve contact from verified session only.
  let contactId: string | null = null;
  let teamId: string | null = null;
  if (req.headers.get('authorization')) {
    try {
      const { data } = await authedClient(req).auth.getUser();
      const email = data?.user?.email?.toLowerCase();
      if (email) {
        const { data: rows } = await svc.from('crm_contacts')
          .select('id, team_id, emails').contains('emails', [email]).limit(1);
        const row = (rows || [])[0] as { id: string; team_id: string | null } | undefined;
        if (row) { contactId = row.id; teamId = row.team_id; }
      }
    } catch { /* anonymous tracking continues */ }
  }
  if (!teamId) {
    const { data: teams } = await svc.from('crm_teams').select('id').limit(1);
    teamId = (teams || [])[0]?.id ?? null;
  }

  const rows = [];
  for (const raw of rawEvents) {
    const e = raw as Record<string, unknown>;
    const event = typeof e?.event === 'string' ? e.event : '';
    if (!ALLOWED.has(event)) continue;
    rows.push({
      team_id: teamId,
      visitor_id: visitorId,
      contact_id: contactId,
      event,
      project_slug: typeof e.project_slug === 'string' ? e.project_slug.slice(0, 160) : null,
      page: typeof e.page === 'string' ? e.page.slice(0, 300) : null,
      metadata: event === 'search'
        ? sanitizeSearchMetadata(e.metadata)
        : (FINANCE_FUNNEL_EVENTS as readonly string[]).includes(event)
          ? sanitizeFinanceFunnelMetadata(e.metadata)
          : sanitizeEventMetadata(e.metadata),
      occurred_at: new Date().toISOString(),
    });
  }
  if (rows.length === 0) return NextResponse.json({ error: 'No valid events.' }, { status: 400 });

  const { error } = await svc.from('crm_site_events').insert(rows);
  if (error) return NextResponse.json({ error: 'Could not record events.' }, { status: 500 });

  // Back-fill + score recalc for a known contact.
  if (contactId) {
    await svc.from('crm_site_events').update({ contact_id: contactId })
      .eq('visitor_id', visitorId).is('contact_id', null);
    const [{ data: contact }, { data: evts }, { data: acts }, { data: cons }] = await Promise.all([
      svc.from('crm_contacts').select('*').eq('id', contactId).maybeSingle(),
      svc.from('crm_site_events').select('*').eq('contact_id', contactId).limit(1000),
      svc.from('crm_activities').select('*').eq('contact_id', contactId).limit(1000),
      svc.from('crm_consents').select('*').eq('contact_id', contactId).limit(100),
    ]);
    if (contact) {
      const result = scoreContact(
        contact as CrmContact, (evts || []) as CrmSiteEvent[],
        (acts || []) as CrmActivity[], (cons || []) as CrmConsent[],
      );
      await svc.from('crm_contacts')
        .update({ score: result.score, updated_at: new Date().toISOString() })
        .eq('id', contactId);

      // Live-visitor alert (Sam, Dec 3, 2026): queue ONE email alert
      // per known lead per cooldown window. The row lands in
      // crm_activities as pending_email; live_visitor_alerts.py on the
      // VM delivers it to Sam via the Gmail CLI (Vercel holds no mail
      // transport). Preview builds queue rows only — the sender is not
      // scheduled until Sam approves production.
      const { data: lastAlerts } = await svc.from('crm_activities')
        .select('occurred_at, created_at')
        .eq('contact_id', contactId)
        .eq('kind', LIVE_VISITOR_ALERT_KIND)
        .order('created_at', { ascending: false })
        .limit(1);
      const decision = shouldQueueLiveVisitorAlert({
        contact: contact as CrmContact,
        doNotContact: isDoNotContact(contact as CrmContact),
        lastAlertAt: (lastAlerts || [])[0]?.occurred_at || (lastAlerts || [])[0]?.created_at || null,
        events: rows,
      });
      if (decision.queue && decision.event) {
        const atIso = new Date().toISOString();
        await svc.from('crm_activities').insert({
          team_id: teamId,
          contact_id: contactId,
          kind: LIVE_VISITOR_ALERT_KIND,
          direction: 'internal',
          body: buildLiveVisitorAlertBody({
            contactName: (contact as CrmContact).name,
            contactId,
            event: decision.event,
            atIso,
          }),
          outcome: 'pending_email',
          occurred_at: atIso,
        });
      }
    }
  }

  return NextResponse.json({ ok: true, recorded: rows.length, linked: Boolean(contactId) });
}
