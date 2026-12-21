import { NextResponse } from 'next/server';
import { validateSharedItems, sharedItemHref, cleanLabel } from '../../../lib/phase1';
import { svc, readJsonBody, limited, noStore, newToken, sha256 } from '../../../lib/phase1-server';
import { fmtPrice } from '../../../lib/proptx';
import { syncFresh, FRESH_WINDOW_MS } from '../../../lib/mls-freshness';

export const dynamic = 'force-dynamic';

// Create a DB-backed shared list. Items are re-validated against live IDX
// active listings / pre-con projects and display fields are taken from the
// database, never from the client — so no sold/VOW data and no external
// href can ever enter a shared list.
export async function POST(req: Request) {
  const over = limited(req, 'api/shared-lists-create', 10);
  if (over) return over;
  const { body, error } = await readJsonBody(req);
  if (error) return error;
  const { items, error: itemError } = validateSharedItems(body?.items);
  if (itemError) return NextResponse.json({ error: itemError }, { status: 400 });
  const sb = svc();
  if (!sb) return NextResponse.json({ error: 'Shared lists are temporarily unavailable.' }, { status: 503 });

  const rows: any[] = [];
  for (const item of items) {
    if (item.kind === 'precon') {
      const { data } = await sb.from('c21_portal_listings')
        .select('slug,title,city,price_text,selling_status').eq('slug', item.refKey).maybeSingle();
      if (!data) return NextResponse.json({ error: `Project not found: ${item.refKey}` }, { status: 400 });
      rows.push({ kind: item.kind, ref_key: item.refKey, title: data.title,
        subtitle: [data.city, data.selling_status].filter(Boolean).join(' · '),
        href: sharedItemHref(item.kind, item.refKey), price_text: data.price_text ?? null, brokerage: null });
    } else {
      const { data } = await sb.from('mls_listings')
        .select('listing_key,address,city,postal_code,list_price,listing_kind,list_office_name,status,synced_at')
        .eq('listing_key', item.refKey).maybeSingle();
      const wantKind = item.kind === 'mls_rental' ? 'rental' : 'sale';
      // Freshness via sync state (changed-rows-only sync); row synced_at
      // within 48h remains an acceptable fallback proof.
      const fresh = data && (await syncFresh(sb, [wantKind]) ||
        new Date(data.synced_at).getTime() >= Date.now() - FRESH_WINDOW_MS);
      if (!data || data.status !== 'Active' || data.listing_kind !== wantKind || !fresh) {
        return NextResponse.json({ error: 'One home is no longer an active listing and cannot be shared.' }, { status: 400 });
      }
      rows.push({ kind: item.kind, ref_key: item.refKey, title: data.address ?? 'MLS® listing',
        subtitle: [data.city, data.postal_code].filter(Boolean).join(', '),
        href: sharedItemHref(item.kind, item.refKey),
        price_text: fmtPrice(Number(data.list_price)) + (wantKind === 'rental' ? '/mo' : ''),
        brokerage: data.list_office_name ?? null });
    }
  }

  const token = newToken();
  const { data: list, error: listErr } = await sb.from('shared_lists').insert({
    token_hash: sha256(token),
    title: cleanLabel(body?.title, 'Our shortlist', 80),
    owner_name: cleanLabel(body?.ownerName, '', 40) || null,
  }).select('id,title,created_at,expires_at').single();
  if (listErr || !list) return NextResponse.json({ error: 'Could not create the shared list.' }, { status: 500 });
  const { error: itemsErr } = await sb.from('shared_list_items')
    .insert(rows.map((r) => ({ ...r, list_id: list.id })));
  if (itemsErr) {
    await sb.from('shared_lists').delete().eq('id', list.id);
    return NextResponse.json({ error: 'Could not save the homes on this list.' }, { status: 500 });
  }
  return NextResponse.json(
    { token, url: `/shared/${token}`, title: list.title, items: rows.length, expiresAt: list.expires_at },
    { status: 201, headers: noStore },
  );
}
