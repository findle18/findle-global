// Viewing requests (My Findle rentals).
// GET — the signed-in user's requests (RLS own-rows).
// POST — create one (status starts 'awaiting_confirmation'). Requires JWT.
// The lister_token returned at creation powers the SIMULATED demo-lister
// confirm in the preview; it is never shown as a live lister tool.
import { randomUUID } from 'node:crypto';
import { authedUser, json, err } from '../_helpers';

export async function GET(req: Request) {
  const { client, user } = await authedUser(req);
  if (!client || !user) return err('Sign in to see your viewings', 401);
  const { data, error } = await client
    .from('my_findle_viewings')
    .select('id, rental_id, rental_title, slot_label, slot_date, status, created_at, confirmed_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) return err('Could not load viewings', 500);
  return json({ viewings: data ?? [] });
}

export async function POST(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to request a viewing', 401);
    const body = await req.json();
    const rentalId = typeof body?.rentalId === 'string' ? body.rentalId : '';
    const rentalTitle = typeof body?.rentalTitle === 'string' ? body.rentalTitle : '';
    const slotLabel = typeof body?.slotLabel === 'string' ? body.slotLabel : '';
    const slotDate = typeof body?.slotDate === 'string' ? body.slotDate : null;
    if (!rentalId || !rentalTitle || !slotLabel) return err('Rental and time required', 400);
    const listerToken = randomUUID();
    const { data, error } = await client
      .from('my_findle_viewings')
      .insert({
        user_id: user.id,
        rental_id: rentalId,
        rental_title: rentalTitle,
        slot_label: slotLabel,
        slot_date: slotDate,
        status: 'awaiting_confirmation',
        lister_token: listerToken,
      })
      .select('id, rental_id, rental_title, slot_label, slot_date, status, created_at')
      .single();
    if (error || !data) return err('Could not save the viewing request', 500);
    return json({ ok: true, viewing: data, listerToken });
  } catch {
    return err('Bad request', 400);
  }
}
