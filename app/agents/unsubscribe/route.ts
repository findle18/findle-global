// Findle Experts — Weekly digest unsubscribe (2026-11-25).
// GET /agents/unsubscribe?token=<signed token>
//
// The token binds one follower to one agent (see lib/digest.ts). A valid
// token records the opt-out in public.agent_digest_unsubscribes via the
// service-role client; the weekly digest sender skips every pair listed
// there. The link is one-click and idempotent — opening it twice shows
// the same confirmation, and an invalid token changes nothing.

import { serviceRoleClient } from '../../../lib/supabase';
import { verifyDigestUnsubscribeToken } from '../../../lib/digest';
import { recordOptOut } from '../../../lib/unsubscribe';

export const dynamic = 'force-dynamic';

function page(title: string, heading: string, body: string, status = 200): Response {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title} — Findle</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #060D36; color: #fff; }
  .wrap { max-width: 560px; margin: 0 auto; padding: 48px 20px; }
  .brand { color: #42E5F7; font-weight: 800; font-size: 22px; letter-spacing: 0.04em; }
  .card { margin-top: 28px; background: #fff; color: #0B1233; border-radius: 16px; padding: 28px 24px; }
  .card h1 { margin: 0 0 12px; font-size: 22px; }
  .card p { margin: 0 0 12px; line-height: 1.55; color: #33415C; }
  .card a { color: #0B63CE; }
  .foot { margin-top: 24px; font-size: 13px; color: #8A94B8; }
</style>
</head>
<body>
<div class="wrap">
<div class="brand">Findle</div>
<div class="card">
<h1>${heading}</h1>
${body}
</div>
<p class="foot">Findle · Discover Tomorrow&rsquo;s Real Estate Today · <a style="color:#42E5F7" href="https://www.findle.global">findle.global</a></p>
</div>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export async function GET(req: Request): Promise<Response> {
  const token = new URL(req.url).searchParams.get('token') || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!token || !serviceKey) {
    return page(
      'Unsubscribe',
      'This unsubscribe link is incomplete.',
      '<p>The link is missing its sign-in token, or the server is not configured to verify it. If you reached this page from a digest email, please use the unsubscribe link in the most recent email, or write to <a href="mailto:connect@findle.global">connect@findle.global</a>.</p><p><a href="https://www.findle.global/agents">Back to Findle Agents</a></p>',
      400,
    );
  }

  const pair = verifyDigestUnsubscribeToken(serviceKey, token);
  if (!pair) {
    return page(
      'Unsubscribe',
      'This unsubscribe link is not valid.',
      '<p>The link may have been copied incompletely or altered. Nothing has been changed. Please use the unsubscribe link in the most recent digest email, or write to <a href="mailto:connect@findle.global">connect@findle.global</a>.</p><p><a href="https://www.findle.global/agents">Back to Findle Agents</a></p>',
      400,
    );
  }

  const sb = serviceRoleClient();
  if (!sb) {
    return page(
      'Unsubscribe',
      'Unsubscribe is not available right now.',
      '<p>The server is not configured to record opt-outs at the moment. Nothing has been changed — please try the link again later, or write to <a href="mailto:connect@findle.global">connect@findle.global</a>.</p>',
    );
  }

  const { data: profile } = await sb
    .from('agent_profiles')
    .select('display_name')
    .eq('id', pair.agentId)
    .maybeSingle();
  const agentName =
    (profile as { display_name?: string } | null)?.display_name || 'this agent';

  const { data: existing } = await sb
    .from('agent_digest_unsubscribes')
    .select('id')
    .eq('follower_user_id', pair.followerUserId)
    .eq('agent_id', pair.agentId)
    .maybeSingle();

  if (!existing) {
    const { error } = await sb.from('agent_digest_unsubscribes').insert({
      follower_user_id: pair.followerUserId,
      agent_id: pair.agentId,
    });
    if (error) {
      return page(
        'Unsubscribe',
        'We could not record the unsubscribe.',
        '<p>Something went wrong on our side. Nothing has been changed — please try the link again, or write to <a href="mailto:connect@findle.global">connect@findle.global</a> and we will remove you.</p>',
      );
    }
  }

  // Phase 3 unified record: scoped to this agent only — a digest
  // opt-out must not globally suppress the follower's email.
  await recordOptOut(sb, {
    channel: 'agent_digest', scope: `agent:${pair.agentId}`,
    reason: 'Agent digest unsubscribe', source: 'agents_unsubscribe',
    followerUserId: pair.followerUserId, agentId: pair.agentId,
  }).catch(() => {});

  return page(
    'Unsubscribed',
    `You are unsubscribed from ${agentName}’s weekly emails.`,
    `<p>You will no longer receive the weekly digest from ${agentName} on Findle. You can still follow ${agentName} and see their posts at any time on <a href="https://www.findle.global/agents">Findle Agents</a>.</p><p>If you unsubscribed by mistake, just let us know at <a href="mailto:connect@findle.global">connect@findle.global</a> and we will add you back.</p>`,
  );
}
