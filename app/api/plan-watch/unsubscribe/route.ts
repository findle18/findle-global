import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';

// POST /api/plan-watch/unsubscribe { token } — one-click opt-out for a
// floor-plan watch (2026-11-26). Sets email_alerts=false. The watch row
// is kept (audit trail) but never alerts again. Service-role lookup:
// plan_watches has no anon SELECT policy by design.

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    if (!token) {
      return NextResponse.json({ error: 'An unsubscribe token is required.' }, { status: 400 });
    }
    const svc = serviceRoleClient();
    if (!svc) {
      return NextResponse.json({ error: 'Unsubscribe is unavailable right now.' }, { status: 503 });
    }
    const { data, error } = await svc
      .from('plan_watches')
      .select('id, email_alerts')
      .eq('unsubscribe_token', token)
      .single();
    if (error || !data) {
      return NextResponse.json({ error: 'That unsubscribe link is not recognised.' }, { status: 404 });
    }
    if (data.email_alerts === false) {
      return NextResponse.json({ received: true, already: true, note: 'This watch was already unsubscribed.' });
    }
    const { error: updError } = await svc
      .from('plan_watches')
      .update({ email_alerts: false })
      .eq('id', data.id);
    if (updError) throw updError;
    return NextResponse.json({ received: true, note: 'Unsubscribed — this floor-plan watch will not alert again.' });
  } catch (e: unknown) {
    console.error('Plan-watch unsubscribe error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not unsubscribe' }, { status: 500 });
  }
}
