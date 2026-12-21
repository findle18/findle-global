// POST /api/my-findle/pending/consume — consume a pending action once,
// after sign-in. Requires the caller's JWT; the SECURITY DEFINER function
// verifies the token, expiry, single-use, and account match, then marks
// it consumed and returns the snapshot. A second consume returns
// already_consumed — the action is never applied twice.
import { authedUser, json, err } from '../../_helpers';

export async function POST(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to continue', 401);
    const body = await req.json();
    const token = typeof body?.token === 'string' ? body.token : '';
    if (!token) return err('Token required', 400);
    const { data, error } = await client.rpc('my_findle_consume_pending', {
      p_token: token,
      p_user_id: user.id,
    });
    if (error) return err('Could not resume your action', 500);
    if (!data?.ok) return err(data?.error ?? 'Could not resume', 410);
    return json({ ok: true, action: data.action, destination: data.destination, payload: data.payload });
  } catch {
    return err('Bad request', 400);
  }
}
