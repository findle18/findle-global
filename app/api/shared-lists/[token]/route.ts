import { NextResponse } from 'next/server';
import { svc, limited, noStore, sha256, isToken } from '../../../../lib/phase1-server';
import { freshnessCutoff } from '../../../../lib/mls-freshness';
import { MLS_DISCLAIMER } from '../../../../lib/proptx';

export const dynamic = 'force-dynamic';

async function loadList(token: string) {
  if (!isToken(token)) return null;
  const sb = svc();
  if (!sb) return null;
  const { data } = await sb.from('shared_lists')
    .select('id,title,owner_name,created_at,expires_at').eq('token_hash', sha256(token)).maybeSingle();
  if (!data || new Date(data.expires_at).getTime() < Date.now()) return null;
  return { sb, list: data };
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const over = limited(req, 'api/shared-lists-read', 120);
  if (over) return over;
  const { token } = await params;
  const found = await loadList(token);
  if (!found) return NextResponse.json({ error: 'This shared list link is invalid or expired.' }, { status: 404, headers: noStore });
  const { sb, list } = found;
  const [{ data: items }, { data: votes }] = await Promise.all([
    sb.from('shared_list_items').select('id,kind,ref_key,title,subtitle,href,price_text,brokerage')
      .eq('list_id', list.id).order('created_at'),
    sb.from('shared_list_votes').select('item_id,voter_name,vote').eq('list_id', list.id),
  ]);
  // Re-validate MLS items against the live IDX feed: a home that left the
  // active feed shows as unavailable with its price hidden (removal rule).
  const mlsKeys = (items ?? []).filter((i: any) => i.kind !== 'precon').map((i: any) => i.ref_key);
  let activeKeys = new Set<string>();
  if (mlsKeys.length) {
    const cutoff = await freshnessCutoff(sb, ['sale', 'rental']);
    let lq = sb.from('mls_listings').select('listing_key')
      .in('listing_key', mlsKeys).eq('status', 'Active');
    if (cutoff) lq = lq.gte('synced_at', cutoff);
    const { data: live } = await lq;
    activeKeys = new Set((live ?? []).map((r: any) => r.listing_key));
  }
  const outItems = (items ?? []).map((i: any) => {
    const unavailable = i.kind !== 'precon' && !activeKeys.has(i.ref_key);
    const itemVotes = (votes ?? []).filter((v: any) => v.item_id === i.id);
    return {
      id: i.id, kind: i.kind, refKey: i.ref_key, title: i.title, subtitle: i.subtitle,
      href: i.href, priceText: unavailable ? null : i.price_text,
      brokerage: unavailable ? null : i.brokerage, unavailable,
      love: itemVotes.filter((v: any) => v.vote === 'love').map((v: any) => v.voter_name),
      veto: itemVotes.filter((v: any) => v.vote === 'veto').map((v: any) => v.voter_name),
    };
  });
  return NextResponse.json({
    title: list.title, ownerName: list.owner_name, createdAt: list.created_at,
    expiresAt: list.expires_at, items: outItems,
    hasMls: outItems.some((i: any) => i.kind !== 'precon'), disclaimer: MLS_DISCLAIMER,
  }, { headers: noStore });
}

// Possession of the invite token is the capability to delete the list
// (also used to clean up labelled test lists).
export async function DELETE(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const over = limited(req, 'api/shared-lists-delete', 10);
  if (over) return over;
  const { token } = await params;
  const found = await loadList(token);
  if (!found) return NextResponse.json({ error: 'This shared list link is invalid or expired.' }, { status: 404, headers: noStore });
  const { error } = await found.sb.from('shared_lists').delete().eq('id', found.list.id);
  if (error) return NextResponse.json({ error: 'Could not delete this list.' }, { status: 500 });
  return NextResponse.json({ deleted: true }, { headers: noStore });
}
