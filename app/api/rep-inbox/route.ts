import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';

// GET /api/rep-inbox?token=… — a builder rep's assigned briefs, as
// projections (SECURITY DEFINER get_rep_inbox_by_token). The rep sees
// ONLY briefs assigned to them — never buyer contact details, never
// another rep's briefs, never unassigned briefs.
// GET ?action=projects — Brampton selling-now projects for the reply
// form's project picker (public listing rows only).
// GET ?action=units&projectId=… — available units + their deposit
// schedules + dated sheets for one project, for reply prefill.

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/rep-inbox:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const params = new URL(req.url).searchParams;
  const action = params.get('action') || '';
  try {
    const anon = anonClient();
    if (action === 'projects') {
      const q = (params.get('q') || '').trim().slice(0, 60);
      let query = anon
        .from('c21_portal_listings')
        .select('id, title, city, developer, price_text, selling_status')
        .eq('city', 'Brampton')
        .ilike('selling_status', '%Selling%')
        .order('title', { ascending: true })
        .limit(50);
      if (q) query = query.ilike('title', `%${q}%`);
      const { data, error } = await query;
      if (error) throw error;
      return NextResponse.json({ projects: data ?? [] });
    }
    if (action === 'units') {
      const projectId = params.get('projectId') || '';
      if (!/^[0-9a-f-]{36}$/i.test(projectId)) {
        return NextResponse.json({ error: 'A project id is required.' }, { status: 400 });
      }
      const [units, sheets] = await Promise.all([
        anon
          .from('project_units')
          .select('id, unit_label, floor_plan_name, beds, baths, price_cents, price_basis, verification_state, status')
          .eq('project_id', projectId)
          .eq('status', 'available')
          .order('price_cents', { ascending: true }),
        anon
          .from('project_documents')
          .select('id, file_name, sheet_date, verification_state, created_at')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false })
          .limit(5),
      ]);
      if (units.error) throw units.error;
      const unitIds = (units.data ?? []).map((u: { id: string }) => u.id);
      let deposits: { unit_id: string; label: string; due_days: number | null; amount_cents: number | null; percent_of_price: number | null; sort: number }[] = [];
      if (unitIds.length > 0) {
        const { data, error } = await anon
          .from('unit_deposit_schedules')
          .select('unit_id, label, due_days, amount_cents, percent_of_price, sort')
          .in('unit_id', unitIds)
          .order('sort', { ascending: true });
        if (error) throw error;
        deposits = data ?? [];
      }
      // project_documents has no anon SELECT policy — sheets are admin /
      // service-role reads only. A failed sheets read must not block the
      // unit picker; the rep can still attach a sheet by upload.
      return NextResponse.json({
        units: units.data ?? [],
        deposits,
        sheets: sheets.data ?? [],
        sheetsError: sheets.error?.message ?? null,
      });
    }
    const token = params.get('token') || '';
    if (!token) return NextResponse.json({ error: 'An invite link is required.' }, { status: 400 });
    const { data, error } = await anon.rpc('get_rep_inbox_by_token', { p_token: token });
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'This invite link has expired or does not exist.' }, { status: 404 });
    return NextResponse.json({ inbox: data });
  } catch (e: unknown) {
    console.error('Rep inbox error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not open the rep inbox' }, { status: 500 });
  }
}
