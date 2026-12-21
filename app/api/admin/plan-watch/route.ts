import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../lib/supabase';
import { isDuplicateSheetUpload } from '../../../../lib/qr-assistant';

// Admin-only plan-watch checker (2026-11-26).
//
// POST /api/admin/plan-watch/check { watchId, fingerprint, priceCents?,
// status?, parking?, builderConfirmationDate? } — evaluates one watch
// against a (re-)uploaded builder sheet. Same fingerprint + same watched
// values = duplicate: a 'suppressed_duplicate' row is recorded for audit
// and NO alert fires. A real change queues ONE alert per changed field
// (status 'queued' — outbound delivery stays DISABLED in preview; the
// checker never sends anything). A buyer-uploaded change is never a
// trigger: builderConfirmationDate must be set (dated builder sheet).
//
// GET /api/admin/plan-watch — lists watches + queued alerts (admin only).

export async function POST(req: Request) {
  const gate = await requireAdminUser(req);
  if ('error' in gate) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const { sb } = gate;
  try {
    const body = await req.json();
    const watchId = typeof body?.watchId === 'string' ? body.watchId.trim() : '';
    const fingerprint = typeof body?.fingerprint === 'string' ? body.fingerprint.trim() : null;
    const builderConfirmationDate =
      typeof body?.builderConfirmationDate === 'string' ? body.builderConfirmationDate.trim() : null;
    if (!watchId) return NextResponse.json({ error: 'watchId is required.' }, { status: 400 });
    if (!builderConfirmationDate) {
      return NextResponse.json(
        { error: 'A builder confirmation date is required — a buyer-uploaded change never triggers an alert.' },
        { status: 400 },
      );
    }
    const { data: watch, error: watchError } = await sb
      .from('plan_watches')
      .select('id, project_id, unit_id, floor_plan_name, scope, watch_types, last_known_price_cents, last_known_status, last_known_parking, last_sheet_fingerprint, email_alerts')
      .eq('id', watchId)
      .single();
    if (watchError || !watch) return NextResponse.json({ error: 'Watch not found.' }, { status: 404 });
    if (watch.email_alerts === false) {
      return NextResponse.json({ received: true, alerts: [], note: 'Watch is unsubscribed — no alerts.' });
    }

    const newValues: Record<string, unknown> = {
      price: typeof body?.priceCents === 'number' ? body.priceCents : null,
      status: typeof body?.status === 'string' ? body.status : null,
      parking: typeof body?.parking === 'string' ? body.parking : null,
    };
    const prevValues: Record<string, unknown> = {
      price: watch.last_known_price_cents ?? null,
      status: watch.last_known_status ?? null,
      parking: watch.last_known_parking ?? null,
    };
    if (isDuplicateSheetUpload(watch.last_sheet_fingerprint, fingerprint, prevValues, newValues)) {
      await sb.from('plan_watch_alerts').insert({
        watch_id: watch.id,
        change_type: 'price_change',
        old_value: null,
        new_value: null,
        affected_unit: null,
        affected_layout: watch.floor_plan_name,
        builder_confirmation_date: builderConfirmationDate,
        sheet_fingerprint: fingerprint,
        status: 'suppressed_duplicate',
      });
      return NextResponse.json({ received: true, alerts: [], duplicate: true, note: 'Same sheet version — no duplicate alert.' });
    }

    const alerts: { changeType: string; oldValue: string | null; newValue: string | null }[] = [];
    const watchTypes: string[] = watch.watch_types || [];
    if (watchTypes.includes('price_change') && newValues.price !== prevValues.price && newValues.price !== null) {
      const prevCents = typeof prevValues.price === 'number' ? prevValues.price : null;
      alerts.push({
        changeType: 'price_change',
        oldValue: prevCents !== null ? `$${Number(prevCents / 100).toLocaleString('en-CA')}` : null,
        newValue: `$${Number((newValues.price as number) / 100).toLocaleString('en-CA')}`,
      });
    }
    if (
      watchTypes.includes('back_in_inventory') &&
      prevValues.status !== null &&
      newValues.status === 'available' &&
      prevValues.status !== 'available'
    ) {
      alerts.push({ changeType: 'back_in_inventory', oldValue: String(prevValues.status), newValue: 'available' });
    }
    if (
      watchTypes.includes('parking_included') &&
      newValues.parking === 'included' &&
      prevValues.parking !== 'included'
    ) {
      alerts.push({ changeType: 'parking_included', oldValue: prevValues.parking ? String(prevValues.parking) : null, newValue: 'included' });
    }

    for (const a of alerts) {
      await sb.from('plan_watch_alerts').insert({
        watch_id: watch.id,
        change_type: a.changeType,
        old_value: a.oldValue,
        new_value: a.newValue,
        affected_unit: null,
        affected_layout: watch.floor_plan_name,
        builder_confirmation_date: builderConfirmationDate,
        sheet_fingerprint: fingerprint,
        status: 'queued',
      });
    }
    // Record the new known state (and fingerprint) either way — the next
    // check compares against what was just evaluated.
    await sb
      .from('plan_watches')
      .update({
        last_known_price_cents: newValues.price,
        last_known_status: newValues.status,
        last_known_parking: newValues.parking,
        last_sheet_fingerprint: fingerprint,
      })
      .eq('id', watch.id);
    return NextResponse.json({ received: true, alerts, queuedOnly: true, note: 'Alerts queued only — outbound delivery is disabled in preview.' });
  } catch (e: unknown) {
    console.error('Plan-watch check error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not check the watch' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const gate = await requireAdminUser(req);
  if ('error' in gate) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const { sb } = gate;
  const { data: watches } = await sb
    .from('plan_watches')
    .select('id, email, project_id, unit_id, floor_plan_name, scope, watch_types, email_alerts, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  const { data: alerts } = await sb
    .from('plan_watch_alerts')
    .select('id, watch_id, change_type, old_value, new_value, affected_layout, builder_confirmation_date, status, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  return NextResponse.json({ watches: watches ?? [], alerts: alerts ?? [] });
}
