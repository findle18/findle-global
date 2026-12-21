// POST /api/my-findle/viewings/confirm — SIMULATED demo-lister confirm.
//
// Token-gated (the lister_token issued at creation), not account-gated:
// in the preview the "lister" is a simulated demo panel, so the token is
// what proves the confirmation comes from the demo lister view. The
// SECURITY DEFINER function makes the confirm idempotent — confirming an
// already-confirmed viewing returns the same status, never a second row.
import { anonClient, json, err } from '../../_helpers';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id : '';
    const token = typeof body?.token === 'string' ? body.token : '';
    if (!id || !token) return err('Viewing and lister token required', 400);
    const { data, error } = await anonClient().rpc('my_findle_confirm_viewing', {
      p_id: id,
      p_token: token,
    });
    if (error) return err('Could not confirm the viewing', 500);
    if (!data?.ok) return err(data?.error ?? 'Could not confirm', 403);
    return json({ ok: true, status: data.status, already: !!data.already });
  } catch {
    return err('Bad request', 400);
  }
}
