// Team WhatsApp Inbox — REAL data + supervised sends (Sam's go Dec 15,
// 2026: "Enable real sends — supervised, I approve each message").
// Team-only, role-scoped server-side: owner (Sam) all + manual assign,
// broker (Nidhi) finance only, agent own assigned only. Every send is
// one human-approved message; gates (STOP/spam/window/consent) are
// enforced here, not just in the UI. No auto-send, no broadcast.
// The instant auto-reply engine (WA_INSTANT_*) is separate, untouched.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { canSeeConversation, type WaActor, type WaConversation } from '../../../../lib/team-whatsapp';
import { validateSend, sendConfigured, WA_SEND_ENV } from '../../../../lib/team-whatsapp-send';
import { isActiveTeamRole } from '../../../../lib/crm-workspace';

export const dynamic = 'force-dynamic';

async function requireTeam(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('id,user_id,email,role,vertical').eq('user_id', data.user.id).maybeSingle();
  return member && isActiveTeamRole(member.role) ? { user: data.user, member, svc } : null;
}

const actorOf = (m: any): WaActor => ({ userId: m.user_id, role: m.role });

/** Merge conversation rows with message threads (threads without a row
 *  yet appear unassigned for Sam's triage; STOP in last inbound blocks). */
async function loadAll(svc: any) {
  const [convQ, msgQ, noteQ, teamQ] = await Promise.all([
    svc.from('whatsapp_conversations').select('*').order('last_inbound_at', { ascending: false, nullsFirst: false }).limit(300), // was unbounded
    svc.from('whatsapp_messages')
      .select('id,wa_message_id,direction,wa_id,contact_name,body,message_type,status,created_at')
      .order('created_at', { ascending: false }).limit(1000),
    svc.from('whatsapp_notes').select('id,conversation_id,author_id,body,created_at')
      .order('created_at', { ascending: true }).limit(500),
    svc.from('crm_team_members').select('user_id,email,role,vertical'),
  ]);
  const rows = new Map<string, any>((convQ.data || []).map((c: any) => [c.wa_id, c]));
  const notesByConv = new Map<string, string[]>();
  for (const n of noteQ.data || []) {
    const a = notesByConv.get(n.conversation_id) || []; a.push(n.body); notesByConv.set(n.conversation_id, a);
  }
  const threads = new Map<string, any[]>();
  for (const m of [...(msgQ.data || [])].reverse()) {
    const a = threads.get(m.wa_id) || []; a.push(m); threads.set(m.wa_id, a);
  }
  const waIds = new Set([...rows.keys(), ...threads.keys()]);
  const conversations = [...waIds].map((waId) => {
    const r = rows.get(waId); const msgs = threads.get(waId) || [];
    const lastIn = [...msgs].reverse().find((m) => m.direction === 'in');
    const last = msgs[msgs.length - 1];
    const conv: WaConversation & Record<string, any> = {
      id: r?.id || `wa:${waId}`, waId, hasRow: !!r,
      assignedAgentId: r?.assigned_agent_id || null,
      status: r?.status || 'unassigned',
      vertical: r?.vertical || 'realty',
      intakeStage: r?.intake_stage || 'greeting',
      consent: !!r?.consent,
      optedOut: !!r?.opted_out || /^\s*stop\s*$/i.test(lastIn?.body || ''),
      isSpam: !!r?.is_spam,
      lastInboundAt: r?.last_inbound_at || lastIn?.created_at || null,
      name: r?.contact_name || lastIn?.contact_name || last?.contact_name || `+${waId}`,
      preview: last?.body || '',
      firstResponseMins: null,
      messages: msgs.slice(-50).map((m) => ({
        from: m.direction === 'in' ? 'client' : 'team',
        body: m.body || `[${m.message_type || 'message'}]`,
        at: m.created_at, status: m.status || null,
      })),
      notes: r ? (notesByConv.get(r.id) || []) : [],
    };
    return conv;
  }).sort((a, b) => String(b.lastInboundAt || '').localeCompare(String(a.lastInboundAt || '')));
  return { conversations, team: teamQ.data || [], meta: { messagesLoaded: (msgQ.data||[]).length, messagesTruncated: (msgQ.data||[]).length >= 1000, threads: conversations.length } };
}

export async function GET(req: Request) {
  const auth = await requireTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc } = auth;
  const { conversations, team, meta } = await loadAll(svc);
  const actor = actorOf(member);
  return NextResponse.json({ meta,
    me: { userId: member.user_id, email: member.email, role: member.role },
    team: team.map((t: any) => ({ id: t.user_id, email: t.email, role: t.role })),
    conversations: conversations.filter((c) => canSeeConversation(actor, c)),
    sendConfigured: sendConfigured(process.env),
    missingEnv: WA_SEND_ENV.filter((k) => !process.env[k]),
  });
}

async function ensureRow(svc: any, c: any) {
  if (!String(c.id).startsWith('wa:')) return c;
  const { data, error } = await svc.from('whatsapp_conversations').insert({
    wa_id: c.waId, contact_name: c.name, last_inbound_at: c.lastInboundAt,
    opted_out: c.optedOut,
  }).select('*').single();
  if (error) throw new Error(error.message);
  return { ...c, id: data.id };
}

export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc } = auth;
  const actor = actorOf(member);
  const body = await req.json().catch(() => ({}));
  const { conversations } = await loadAll(svc);
  let conv: any = conversations.find((c) => c.waId === body.waId);
  if (!conv) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
  if (!canSeeConversation(actor, conv)) {
    return NextResponse.json({ error: 'No access to this conversation.' }, { status: 403 });
  }
  try {
    if (body.action === 'assign') {
      if (member.role !== 'owner') return NextResponse.json({ error: 'Only Sam assigns chats.' }, { status: 403 });
      conv = await ensureRow(svc, conv);
      const { error } = await svc.from('whatsapp_conversations')
        .update({ assigned_agent_id: body.agentId || null, status: body.agentId ? 'open' : 'unassigned', updated_at: new Date().toISOString() })
        .eq('id', conv.id);
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'note') {
      const text = String(body.body || '').trim();
      if (!text) return NextResponse.json({ error: 'Note is empty.' }, { status: 400 });
      conv = await ensureRow(svc, conv);
      const { error } = await svc.from('whatsapp_notes')
        .insert({ conversation_id: conv.id, author_id: member.user_id, body: text });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'send') {
      // Explicit per-message human approval is required by construction:
      // the UI confirm step sets approved=true; anything else is refused.
      if (body.approved !== true) {
        return NextResponse.json({ error: 'Per-message approval required.' }, { status: 400 });
      }
      const decision = validateSend(actor, conv, body.payload || {});
      if (!decision.ok) return NextResponse.json({ error: decision.error }, { status: decision.status });
      if (!sendConfigured(process.env)) {
        return NextResponse.json({
          error: 'WhatsApp send not configured: add WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Vercel Production env, then redeploy. Nothing was sent.',
          code: 'not_configured',
        }, { status: 503 });
      }
      const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      const payload = decision.kind === 'text'
        ? { messaging_product: 'whatsapp', recipient_type: 'individual', to: conv.waId, type: 'text', text: { body: decision.body } }
        : {
            messaging_product: 'whatsapp', recipient_type: 'individual', to: conv.waId, type: 'template',
            template: {
              name: decision.template, language: { code: 'en_US' },
              components: [{ type: 'body', parameters: decision.variables.map((v) => ({ type: 'text', text: v })) }],
            },
          };
      const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` },
        body: JSON.stringify(payload),
      });
      const j: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        return NextResponse.json({ error: j?.error?.message || 'Meta rejected the send. Nothing was sent.' }, { status: 502 });
      }
      const waMessageId = j?.messages?.[0]?.id || null;
      await svc.from('whatsapp_messages').insert({
        wa_message_id: waMessageId, direction: 'out', wa_id: conv.waId,
        contact_name: conv.name, body: decision.body,
        message_type: decision.kind === 'text' ? 'text' : 'template',
        status: j?.messages?.[0]?.message_status || 'accepted',
      });
      conv = await ensureRow(svc, conv);
      await svc.from('whatsapp_conversations')
        .update({ last_outbound_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', conv.id);
      return NextResponse.json({ ok: true, waMessageId, status: 'accepted' });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Request failed.' }, { status: 500 });
  }
}
