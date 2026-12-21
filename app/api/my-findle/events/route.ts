// POST /api/my-findle/events — server-side pilot event pipeline.
//
// Coarse metadata ONLY, mirroring lib/finance-events.ts: event name,
// surface, and a small allowlisted meta object. Never prices, deposits,
// rates, dates, balances, or contact details in events.
import { anonClient, json, err } from '../_helpers';

const ALLOWED_EVENTS = new Set([
  'myfindle_view',
  'search_submitted',
  'buy_project_opened',
  'buy_compare_completed',
  'buy_finance_started',
  'buy_finance_completed',
  'finance_scenario_saved',
  'rental_opened',
  'rental_saved',
  'viewing_requested',
  'viewing_confirmed',
  'application_submitted',
  'rent_vs_buy_started',
  'rent_vs_buy_completed',
  'lease_started',
  'lease_invoice_issued',
  'pending_created',
  'pending_consumed',
  'signin_returned',
  'roadmap_viewed',
]);

const ALLOWED_META_KEYS = new Set([
  'tab',
  'surface',
  'complete',
  'step',
  'kind',
  'count_bucket',
  'has_price',
  'has_deposits',
]);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const event = typeof body?.event === 'string' ? body.event : '';
    if (!ALLOWED_EVENTS.has(event)) return err('Unknown event', 400);
    const rawMeta = body?.meta && typeof body.meta === 'object' ? body.meta : {};
    const meta: Record<string, unknown> = {};
    for (const key of Object.keys(rawMeta)) {
      if (ALLOWED_META_KEYS.has(key)) meta[key] = rawMeta[key];
    }
    const sessionId =
      typeof body?.sessionId === 'string' && body.sessionId.length <= 80
        ? body.sessionId
        : 'anon';
    const { error } = await anonClient()
      .from('my_findle_events')
      .insert({
        user_id: null,
        session_id: sessionId,
        event,
        surface: typeof body?.surface === 'string' ? body.surface.slice(0, 60) : null,
        meta,
      });
    if (error) return err('Could not record event', 500);
    return json({ ok: true });
  } catch {
    return err('Bad request', 400);
  }
}
