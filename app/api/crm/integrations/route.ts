// Integrations hub API (Dec 13, 2026): Google Gmail+Calendar + Zoom.
// GET  — gate state + connection status (booleans only, never tokens).
// POST — {action:'connect',provider} returns OAuth URL or gated reason;
//        {action:'disconnect',provider} revokes + deletes stored tokens;
//        {action:'gmail-sync'} / {action:'gmail-send',to,subject,body}
//        {action:'calendar-list'|'calendar-create'|'calendar-busy',...}
//        {action:'zoom-meeting',topic,startIso,durationMin,contactId}
// All actions require a signed-in CRM team member. Without provider env
// credentials every provider action returns 503 gated — no fake connect.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import {
  providerGate, googleAuthUrl, zoomAuthUrl, zoomWebhookGate,
  gmailSendPayload, calendarEventPayload, zoomMeetingPayload, isBusyAt,
  type ProviderId,
} from '../../../../lib/crm-integrations';
import {
  signState, encryptToken, decryptToken, refreshTokens, revokeTokens, GatedError,
  gmailListThreads, gmailSend, calendarListEvents, calendarCreateEvent,
  calendarFreeBusy, zoomCreateMeeting,
} from '../../../../lib/crm-integrations-server';
import { checkSendGate, logGateBlock, transactionalFooter } from '../../../../lib/send-gate';
import { unsubscribeUrlFor } from '../../../../lib/unsubscribe';

async function member(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: m } = await svc.from('crm_team_members').select('user_id').eq('user_id', data.user.id).maybeSingle();
  return m ? { user: data.user, svc } : null;
}

async function accessToken(svc: any, userId: string, provider: ProviderId): Promise<string> {
  const gate = providerGate(process.env, provider);
  if (!gate.configured) throw new GatedError(gate.missing);
  const { data: row } = await svc.from('crm_integration_tokens')
    .select('*').eq('owner_id', userId).eq('provider', provider).maybeSingle();
  if (!row) throw new Error(`${provider} not connected`);
  const p = row.payload || {};
  if (p.expiresAt > Date.now() + 60_000) {
    const t = decryptToken(process.env, p.access || '');
    if (t) return t;
  }
  const refresh = decryptToken(process.env, p.refresh || '');
  if (!refresh) throw new Error(`${provider} reconnect required`);
  const fresh = await refreshTokens(process.env, provider, refresh);
  await svc.from('crm_integration_tokens').update({
    payload: { access: encryptToken(process.env, fresh.accessToken), refresh: encryptToken(process.env, fresh.refreshToken || refresh), expiresAt: fresh.expiresAt },
    updated_at: new Date().toISOString(),
  }).eq('id', row.id);
  return fresh.accessToken;
}

export async function GET(req: Request) {
  const ctx = await member(req);
  if (!ctx) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const connected: Record<string, boolean> = { google: false, zoom: false };
  try {
    const { data } = await ctx.svc.from('crm_integration_tokens')
      .select('provider,status,account_email').eq('owner_id', ctx.user.id);
    for (const r of data || []) if (r.status === 'connected') connected[r.provider] = true;
  } catch { /* table may not exist pre-migration: graceful fallback */ }
  return NextResponse.json({
    google: { ...providerGate(process.env, 'google'), connected: connected.google },
    zoom: { ...providerGate(process.env, 'zoom'), connected: connected.zoom, webhook: zoomWebhookGate(process.env) },
  });
}

export async function POST(req: Request) {
  const ctx = await member(req);
  if (!ctx) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const provider = body.provider as ProviderId;
  try {
    switch (body.action) {
      case 'connect': {
        if (provider !== 'google' && provider !== 'zoom') return NextResponse.json({ error: 'Unknown provider.' }, { status: 400 });
        const gate = providerGate(process.env, provider);
        if (!gate.configured) return NextResponse.json({ gated: true, missing: gate.missing }, { status: 503 });
        const state = signState(process.env, ctx.user.id, provider);
        const url = provider === 'google' ? googleAuthUrl(process.env, state) : zoomAuthUrl(process.env, state);
        return NextResponse.json({ url });
      }
      case 'disconnect': {
        const { data: row } = await ctx.svc.from('crm_integration_tokens')
          .select('*').eq('owner_id', ctx.user.id).eq('provider', provider).maybeSingle();
        const refresh = row ? decryptToken(process.env, row.payload?.refresh || '') : null;
        if (refresh) await revokeTokens(process.env, provider, refresh);
        await ctx.svc.from('crm_integration_tokens').delete().eq('owner_id', ctx.user.id).eq('provider', provider);
        return NextResponse.json({ disconnected: provider });
      }
      case 'gmail-sync': {
        const t = await accessToken(ctx.svc, ctx.user.id, 'google');
        const threads = await gmailListThreads(t, body.query || 'newer_than:30d');
        return NextResponse.json({ threads: threads.threads || [] });
      }
      case 'gmail-send': {
        if (!body.to || !body.subject) return NextResponse.json({ error: 'to + subject required.' }, { status: 400 });
        // Phase 4 send gate: CRM 1:1 mail is transactional — marketing
        // unsubscribe does not block it, hard bounce/complaint/DNC/test do.
        const gate = await checkSendGate(ctx.svc, { email: body.to, contactConsent: true }, 'email', 'transactional');
        if (!gate.ok) {
          await logGateBlock(ctx.svc, gate, { email: body.to }, 'crm-gmail-send');
          return NextResponse.json({ error: `Send blocked by gate: ${gate.reason}` }, { status: 403 });
        }
        const t = await accessToken(ctx.svc, ctx.user.id, 'google');
        const withFooter = `${body.body || ''}\n\n${transactionalFooter(unsubscribeUrlFor(process.env, body.to))}`;
        const sent = await gmailSend(t, gmailSendPayload(body.to, body.subject, withFooter).raw);
        return NextResponse.json({ sent: true, id: sent.id });
      }
      case 'calendar-list': {
        const t = await accessToken(ctx.svc, ctx.user.id, 'google');
        const events = await calendarListEvents(t, body.timeMin || new Date().toISOString(), body.timeMax || new Date(Date.now() + 14 * 864e5).toISOString());
        return NextResponse.json({ events: (events.items || []).slice(0, 50) });
      }
      case 'calendar-busy': {
        const t = await accessToken(ctx.svc, ctx.user.id, 'google');
        const fb = await calendarFreeBusy(t, body.startIso, body.endIso);
        const blocks = fb.calendars?.primary?.busy || [];
        return NextResponse.json({ busy: isBusyAt(blocks, body.startIso, body.endIso), blocks });
      }
      case 'calendar-create': {
        const t = await accessToken(ctx.svc, ctx.user.id, 'google');
        const ev = await calendarCreateEvent(t, calendarEventPayload(body));
        return NextResponse.json({ event: { id: ev.id, htmlLink: ev.htmlLink } });
      }
      case 'zoom-meeting': {
        if (!body.topic || !body.startIso) return NextResponse.json({ error: 'topic + startIso required.' }, { status: 400 });
        const t = await accessToken(ctx.svc, ctx.user.id, 'zoom');
        const meeting = await zoomCreateMeeting(t, zoomMeetingPayload(body));
        await ctx.svc.from('crm_integration_events').upsert({
          owner_id: ctx.user.id, provider: 'zoom', kind: 'zoom_meeting',
          external_id: String(meeting.id), contact_id: body.contactId || null,
          payload: { topic: body.topic, startIso: body.startIso, joinUrl: meeting.join_url },
        }, { onConflict: 'owner_id,provider,external_id' });
        return NextResponse.json({ meeting: { id: meeting.id, joinUrl: meeting.join_url } });
      }
      default:
        return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }
  } catch (e: any) {
    if (e instanceof GatedError) return NextResponse.json({ gated: true, missing: e.missing }, { status: 503 });
    return NextResponse.json({ error: e?.message || 'Integration error.' }, { status: 502 });
  }
}
