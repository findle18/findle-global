import { NextResponse } from 'next/server';
import { normalizeAlertFilters, isValidEmail, ALERT_CONSENT_VERSION, ALERT_CONSENT_TEXT } from '../../../lib/phase1';
import { svc, readJsonBody, limited, noStore, sha256, unsubscribeToken } from '../../../lib/phase1-server';
import { alertGateStatus, isLikelySpamEmail } from '../../../lib/mls-alerts';

export const dynamic = 'force-dynamic';

// MLS saved-search alert signup. Stores explicit email consent (text +
// version + timestamp) and the chosen frequency (instant/daily, inside
// filters jsonb + frequency column when migrated). Sending is NOT done
// here — the gated cron runner (app/api/cron/mls-alerts) sends nothing
// while ALERTS_SENDING_ENABLED and the marketing gates are off, and the
// success message says so honestly until Sam switches sending ON.
export async function POST(req: Request) {
  const over = limited(req, 'api/mls-alerts', 10);
  if (over) return over;
  const { body, error } = await readJsonBody(req, 8192);
  if (error) return error;
  if (body?.website) return NextResponse.json({ ok: true }, { headers: noStore }); // honeypot
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isValidEmail(email)) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  if (body?.consent !== true) {
    return NextResponse.json({ error: 'Please tick the consent box so we can email your alerts.' }, { status: 400 });
  }
  const { filters, error: fErr } = normalizeAlertFilters(body?.filters);
  if (fErr) return NextResponse.json({ error: fErr }, { status: 400 });
  // Spam is silent: generic success, nothing stored, nobody notified.
  if (isLikelySpamEmail(email)) {
    return NextResponse.json({ ok: true, message: 'Alert saved.' }, { status: 201, headers: noStore });
  }
  const sb = svc();
  if (!sb) return NextResponse.json({ error: 'Alerts are temporarily unavailable.' }, { status: 503 });
  const filtersHash = sha256(JSON.stringify(filters));
  const row = {
    email, filters, filters_hash: filtersHash, consent: true,
    consent_at: new Date().toISOString(), consent_version: ALERT_CONSENT_VERSION,
    consent_text: ALERT_CONSENT_TEXT, status: 'active', updated_at: new Date().toISOString(),
  };
  let { data, error: upErr } = await sb.from('mls_saved_search_alerts')
    .upsert({ ...row, frequency: filters.frequency }, { onConflict: 'email,filters_hash' })
    .select('id').single();
  if (upErr) {
    // Pre-migration fallback: frequency column may not exist yet.
    ({ data, error: upErr } = await sb.from('mls_saved_search_alerts')
      .upsert(row, { onConflict: 'email,filters_hash' }).select('id').single());
  }
  if (upErr || !data) return NextResponse.json({ error: 'Could not save your alert.' }, { status: 500 });
  const token = unsubscribeToken(data.id);
  await sb.from('mls_saved_search_alerts')
    .update({ unsubscribe_token_hash: sha256(token) }).eq('id', data.id);
  const sending = alertGateStatus(process.env).sendingEnabled;
  const freqLabel = filters.frequency === 'instant' ? 'instant alerts as we detect changes' : 'a daily digest';
  return NextResponse.json({
    ok: true, id: data.id, unsubscribeToken: token,
    message: sending
      ? `Alert saved. You will get ${freqLabel} for new listings and price drops matching your search. Sold prices are never emailed — sign in for members-only sold history. Unsubscribe any time.`
      : `Alert saved with ${freqLabel} selected. Email sending is being switched on — your consent is recorded and alerts will start once it is live. Unsubscribe any time.`,
  }, { status: 201, headers: noStore });
}

// Unsubscribe / delete with the per-alert token (also cleans up test alerts).
export async function DELETE(req: Request) {
  const over = limited(req, 'api/mls-alerts-delete', 10);
  if (over) return over;
  const { body, error } = await readJsonBody(req, 4096);
  if (error) return error;
  const id = typeof body?.id === 'string' ? body.id : '';
  const token = typeof body?.unsubscribeToken === 'string' ? body.unsubscribeToken : '';
  if (!/^[0-9a-f-]{36}$/i.test(id) || !token) {
    return NextResponse.json({ error: 'Missing alert reference.' }, { status: 400 });
  }
  const sb = svc();
  if (!sb) return NextResponse.json({ error: 'Alerts are temporarily unavailable.' }, { status: 503 });
  const { data } = await sb.from('mls_saved_search_alerts')
    .select('id,unsubscribe_token_hash').eq('id', id).maybeSingle();
  if (!data || data.unsubscribe_token_hash !== sha256(token)) {
    return NextResponse.json({ error: 'Invalid unsubscribe link.' }, { status: 404 });
  }
  await sb.from('mls_saved_search_alerts').delete().eq('id', id);
  return NextResponse.json({ deleted: true }, { headers: noStore });
}
