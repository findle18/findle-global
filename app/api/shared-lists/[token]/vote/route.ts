import { NextResponse } from 'next/server';
import { cleanLabel } from '../../../../../lib/phase1';
import { svc, readJsonBody, limited, noStore, sha256, isToken } from '../../../../../lib/phase1-server';

export const dynamic = 'force-dynamic';

// Co-buyer love/veto vote. Voter identity is a random device id generated in
// the browser; only its hash (scoped to the list) is stored.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const over = limited(req, 'api/shared-lists-vote', 60);
  if (over) return over;
  const { token } = await params;
  if (!isToken(token)) return NextResponse.json({ error: 'Invalid list link.' }, { status: 404 });
  const { body, error } = await readJsonBody(req, 4096);
  if (error) return error;
  const vote = body?.vote;
  if (vote !== 'love' && vote !== 'veto' && vote !== 'none') {
    return NextResponse.json({ error: 'Vote must be love, veto or none.' }, { status: 400 });
  }
  const itemId = typeof body?.itemId === 'string' ? body.itemId : '';
  const voterId = typeof body?.voterId === 'string' ? body.voterId : '';
  if (!/^[0-9a-f-]{36}$/i.test(itemId) || voterId.length < 16 || voterId.length > 80) {
    return NextResponse.json({ error: 'Missing home or voter identity.' }, { status: 400 });
  }
  const sb = svc();
  if (!sb) return NextResponse.json({ error: 'Voting is temporarily unavailable.' }, { status: 503 });
  const { data: list } = await sb.from('shared_lists').select('id,expires_at')
    .eq('token_hash', sha256(token)).maybeSingle();
  if (!list || new Date(list.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'This shared list link is invalid or expired.' }, { status: 404 });
  }
  const { data: item } = await sb.from('shared_list_items').select('id')
    .eq('id', itemId).eq('list_id', list.id).maybeSingle();
  if (!item) return NextResponse.json({ error: 'That home is not on this list.' }, { status: 400 });
  const voterKey = sha256(`${list.id}:${voterId}`);
  if (vote === 'none') {
    await sb.from('shared_list_votes').delete().eq('item_id', itemId).eq('voter_key', voterKey);
  } else {
    const { error: upErr } = await sb.from('shared_list_votes').upsert({
      list_id: list.id, item_id: itemId, voter_key: voterKey,
      voter_name: cleanLabel(body?.voterName, 'Co-buyer', 40), vote,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'item_id,voter_key' });
    if (upErr) return NextResponse.json({ error: 'Could not save your vote.' }, { status: 500 });
  }
  const { data: votes } = await sb.from('shared_list_votes')
    .select('voter_name,vote').eq('item_id', itemId);
  return NextResponse.json({
    itemId, vote,
    love: (votes ?? []).filter((v: any) => v.vote === 'love').map((v: any) => v.voter_name),
    veto: (votes ?? []).filter((v: any) => v.vote === 'veto').map((v: any) => v.voter_name),
  }, { headers: noStore });
}
