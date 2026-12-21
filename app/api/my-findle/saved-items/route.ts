// Saved items (My Findle account store for rentals + finance scenarios).
//
// Buy (pre-con project) saves stay on the canonical store: saved_homes
// via /api/save-home. This table holds the other two kinds — rental saves
// and finance scenarios (incl. rent-vs-buy) — under the same account, so
// one My Findle home can show all three. Upsert key user+kind+ref.
import { authedUser, json, err } from '../_helpers';

export async function GET(req: Request) {
  const { client, user } = await authedUser(req);
  if (!client || !user) return err('Sign in to see your saved items', 401);
  const { data, error } = await client
    .from('my_findle_saved_items')
    .select('id, kind, ref_id, title, payload, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) return err('Could not load saved items', 500);
  return json({ items: data ?? [] });
}

export async function POST(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to save', 401);
    const body = await req.json();
    const kind = typeof body?.kind === 'string' ? body.kind : '';
    const refId = typeof body?.refId === 'string' ? body.refId : '';
    if (!['rental', 'finance_scenario', 'rent_vs_buy', 'rental_listing_draft'].includes(kind)) {
      return err('Unknown save kind', 400);
    }
    if (!refId || refId.length > 200) return err('Reference required', 400);
    const title = typeof body?.title === 'string' ? body.title.slice(0, 200) : null;
    const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {};
    const { data, error } = await client
      .from('my_findle_saved_items')
      .upsert(
        { user_id: user.id, kind, ref_id: refId, title, payload },
        { onConflict: 'user_id,kind,ref_id' },
      )
      .select('id, kind, ref_id, title, created_at')
      .single();
    if (error || !data) return err('Could not save', 500);
    return json({ ok: true, item: data });
  } catch {
    return err('Bad request', 400);
  }
}

export async function DELETE(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to remove a saved item', 401);
    const url = new URL(req.url);
    const kind = url.searchParams.get('kind') || '';
    const refId = url.searchParams.get('refId') || '';
    if (!kind || !refId) return err('Kind and reference required', 400);
    const { error } = await client
      .from('my_findle_saved_items')
      .delete()
      .eq('user_id', user.id)
      .eq('kind', kind)
      .eq('ref_id', refId);
    if (error) return err('Could not remove', 500);
    return json({ ok: true });
  } catch {
    return err('Bad request', 400);
  }
}
