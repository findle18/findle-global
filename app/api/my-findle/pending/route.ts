// POST /api/my-findle/pending — create a server-side pending action.
//
// Written BEFORE the auth redirect so a guest's exact property + action +
// inputs survive sign-in and land on the account. The token is the only
// thing that ever travels in a URL (in ?resume=<token>); the snapshot
// itself stays server-side. Payloads must never contain card details.
// Expires in 24h; consumed exactly once via /pending/consume.
import { randomUUID } from 'node:crypto';
import { anonClient, json, err } from '../_helpers';

const ALLOWED_ACTIONS = new Set([
  'request_viewing',
  'apply_rental',
  'save_home',
  'save_rental',
  'save_finance_scenario',
  'save_rent_vs_buy',
  'start_lease',
]);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action : '';
    const destination = typeof body?.destination === 'string' ? body.destination : '';
    const payload = body?.payload && typeof body.payload === 'object' ? body.payload : null;
    if (!ALLOWED_ACTIONS.has(action)) return err('Unknown action', 400);
    // Homepage = My Findle (2026-11-27): the guest save-resume flow lands
    // on / now (destination '/'), with /my-findle accepted too so any
    // resume token minted before the redirect still validates.
    // Phase 3 (item 12): the destination may carry the search query
    // (/?city=brampton&max=900000) so sign-in returns to the same search —
    // still a same-site homepage path, never an off-site redirect.
    if ((destination !== '/' && !destination.startsWith('/?') && !destination.startsWith('/my-findle')) || destination.startsWith('//')) {
      return err('Bad destination', 400);
    }
    if (!payload) return err('Snapshot required', 400);
    const token = `${randomUUID()}-${randomUUID()}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { error } = await anonClient()
      .from('my_findle_pending_actions')
      .insert({ token, user_id: null, action, destination, payload, expires_at: expiresAt });
    if (error) return err('Could not save your place', 500);
    return json({ ok: true, token, expiresAt });
  } catch {
    return err('Bad request', 400);
  }
}
