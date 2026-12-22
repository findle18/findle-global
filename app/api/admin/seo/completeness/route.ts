// POST /api/admin/seo/completeness — Phase 4 fact edit (admin only).
// Body: { id, facts: [{ key, value, source, sourceDate }] }.
// Every fact requires a source + source date; nothing is invented.
// Writes land in the same columns/lines the Truth Sheet and project
// page read, so both update immediately. Saving triggers IndexNow
// (dry-run until INDEXNOW_ENABLED=true in production post-merge).
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../../lib/supabase';
import { noStore } from '../../../../../lib/phase1-server';
import { validateFactEdits } from '../../../../../lib/seo-completeness';
import { buildTruthSheet } from '../../../../../lib/truth-sheet';
import { canonicalCitySlug } from '../../../../../lib/city-slugs';
import { notifyContentChange } from '../../../../../lib/indexnow';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });

export async function POST(req: Request) {
  const check = await requireAdminUser(req);
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status, headers: noStore });
  }
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || '').trim();
  if (!id) return NextResponse.json({ error: 'Project id required.' }, { status: 400, headers: noStore });
  const validated = validateFactEdits(body.facts);
  if ('error' in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400, headers: noStore });
  }

  const sb = check.sb;
  const { data: row, error: readErr } = await sb
    .from('c21_portal_listings')
    .select('id,slug,title,city,developer,price_text,price_basis,deposit_list,highlights,incentives_list')
    .eq('id', id)
    .maybeSingle();
  if (readErr || !row) {
    return NextResponse.json({ error: readErr?.message || 'Project not found.' }, { status: 404, headers: noStore });
  }

  const highlights: string[] = Array.isArray(row.highlights) ? [...row.highlights] : [];
  const depositList: string[] = Array.isArray(row.deposit_list) ? [...row.deposit_list] : [];
  const patch: Record<string, unknown> = {};

  for (const edit of validated.edits) {
    switch (edit.key) {
      case 'builder': patch.developer = edit.value; break;
      case 'deposit': depositList.push(edit.value); patch.deposit_list = depositList; break;
      case 'hst': patch.price_basis = edit.value; break;
      case 'levyCap':
        if (!/lev|development charge|closing cost/i.test(edit.value)) {
          return NextResponse.json({ error: 'Levy cap value must mention levies, development charges or closing costs (as published).' }, { status: 400, headers: noStore });
        }
        highlights.push(edit.value); break;
      case 'assignment':
        highlights.push(/assignment/i.test(edit.value) ? edit.value : `Assignment: ${edit.value}`); break;
      case 'occupancy':
        highlights.push(/occupancy|closing|completion|move[-\s]?in/i.test(edit.value) ? edit.value : `Occupancy: ${edit.value}`); break;
      case 'source':
        // Pattern lib/normalized-project.ts extractRecordSourceDate reads.
        highlights.push(`Source: ${edit.value} verified ${dateLabel(edit.sourceDate)}`); break;
    }
  }
  if (highlights.length !== (Array.isArray(row.highlights) ? row.highlights.length : 0)) {
    patch.highlights = highlights;
  }

  const { data: updated, error: updErr } = await sb
    .from('c21_portal_listings').update(patch).eq('id', id)
    .select('id,slug,title,city,developer,price_text,price_basis,deposit_list,highlights,incentives_list')
    .single();
  if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500, headers: noStore });

  // Audit trail (migration 20261221_seo_fact_edits.sql, applied at
  // merge). Best-effort until then — reported honestly, never faked.
  let auditLogged = true;
  const { error: auditErr } = await sb.from('seo_fact_edits').insert(
    validated.edits.map((e) => ({
      project_id: id, slug: row.slug, fact_key: e.key, value: e.value,
      source: e.source, source_date: e.sourceDate,
    })),
  );
  if (auditErr) auditLogged = false;

  const paths = [
    row.slug ? `/projects/${row.slug}` : null,
    row.slug ? `/truth/${row.slug}` : null,
    row.city ? `/cities/${canonicalCitySlug(String(row.city))}` : null,
  ].filter((p): p is string => Boolean(p));
  const indexNow = await notifyContentChange(paths, {
    log: async (r) => {
      await sb.from('seo_indexnow_log').insert({
        url_count: r.count, http_status: r.status, dry_run: r.dryRun,
        sent: r.sent, note: r.reason ?? 'completeness-edit',
      });
    },
  }).catch(() => []);

  const sheet = buildTruthSheet(updated);
  return NextResponse.json({
    ok: true, auditLogged, indexNow,
    factsOnFile: sheet.knownCount, missingFacts: sheet.unknownLabels,
  }, { headers: noStore });
}
