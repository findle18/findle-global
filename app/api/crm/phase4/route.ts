// CRM Phase 4 calling/messaging actions. Authenticated team members only.
// DRAFT/LOG ONLY server-side: no Twilio, WhatsApp/Meta, Instagram or any
// send call exists in this route or its engine. Any client request to
// send live is ignored. Twilio setup is last (Sam, Dec 3 2026);
// Instagram automation stays stopped (Sep 22, 2026).
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { PHASE4_MARKER, channelStatus } from '../../../../lib/crm-phase4';
import {
  aiNoteSummary, deleteVideoDraft, logCall, logVideoWatch, signedVideoUrl,
  uploadVideoDraft, whatsappDraft,
} from '../../../../lib/crm-phase4-engine';

async function requireTeamMember(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('user_id, role, vertical').eq('user_id', data.user.id).maybeSingle();
  return member ? { user: data.user, member } : null;
}

export async function GET(req: Request) {
  const auth = await requireTeamMember(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  return NextResponse.json({
    marker: PHASE4_MARKER, draft_only: true, live_sends: false,
    twilio: 'setup_last', instagram: 'stopped_gated_off',
    channels: channelStatus(),
  });
}

export async function POST(req: Request) {
  const auth = await requireTeamMember(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });

  // Video upload arrives as multipart form data.
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    const file = form?.get('video');
    const contactId = String(form?.get('contact_id') || '');
    if (!contactId || !(file instanceof File)) {
      return NextResponse.json({ error: 'contact_id and video file required.' }, { status: 400 });
    }
    const r = await uploadVideoDraft({
      contactId, bytes: await file.arrayBuffer(),
      contentType: file.type || 'video/webm',
      title: String(form?.get('title') || ''),
    });
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const action = String(body.action || '');
  const contactId = String(body.contact_id || '');
  // body.live / body.send are deliberately ignored — always draft/log only.
  if (action === 'log_call') {
    if (!contactId) return NextResponse.json({ error: 'contact_id required.' }, { status: 400 });
    const r = await logCall({
      contactId, disposition: body.disposition,
      notes: String(body.notes || ''),
      durationSeconds: typeof body.duration_seconds === 'number' ? body.duration_seconds : undefined,
      nextAction: String(body.next_action || ''),
      taskDueDate: String(body.task_due_date || ''),
    });
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'whatsapp_draft') {
    if (!contactId) return NextResponse.json({ error: 'contact_id required.' }, { status: 400 });
    const r = await whatsappDraft({
      contactId, body: String(body.body || ''),
      templateName: body.template_name ? String(body.template_name) : undefined,
      templateHook: String(body.template_hook || ''),
    });
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'ai_note_summary') {
    if (!contactId) return NextResponse.json({ error: 'contact_id required.' }, { status: 400 });
    const r = await aiNoteSummary({ contactId, notes: String(body.notes || '') });
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'video_signed_url') {
    const r = await signedVideoUrl(String(body.video_path || ''));
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'video_watch') {
    if (!contactId) return NextResponse.json({ error: 'contact_id required.' }, { status: 400 });
    const r = await logVideoWatch({
      contactId, videoPath: String(body.video_path || ''),
      event: body.event === 'video_progress' ? 'video_progress' : 'video_play',
      percent: typeof body.percent === 'number' ? body.percent : undefined,
    });
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'video_delete') {
    if (!contactId) return NextResponse.json({ error: 'contact_id required.' }, { status: 400 });
    const r = await deleteVideoDraft({ contactId, videoPath: String(body.video_path || '') });
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
