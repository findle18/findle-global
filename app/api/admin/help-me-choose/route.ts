import { NextResponse } from 'next/server';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import {
  documentBelongsToProject,
  normaliseUploadProjectId,
  sessionCoversProject,
} from '../../../../lib/help-me-choose';

// GET /api/admin/help-me-choose — admin workflow for "Help me choose".
// Auth: Authorization: Bearer <supabase access token> for a user whose
// app_metadata.role === 'admin' (lib/supabase requireAdminUser; never
// user_metadata). Follows the /api/admin/geo client-page +
// service-role-route pattern.
//
// GET returns: open Help-me-choose requests (service_requests with
// request_type help_me_choose, newest first), builder answers, and the
// aggregate recurring-question counts per builder (counts only — NO
// buyer identities, contact details, individual budgets, or raw
// conversations; the view builder_question_counts enforces this).
// POST { action: 'answer', projectId, question, answer, category,
//   sessionId?, suppliedBy } records who supplied the update, when, and
//   which project/unit it applies to (builder_answers), and marks the
//   session answered. POST { action: 'replace-sheet', projectId,
//   storagePath, fileName, sheetDate?, replacesId? } records a replacement
//   sheet version (project_documents, replaces_id chain preserved — the
//   source behind an earlier comparison is never overwritten).
// Builder-direct answering is NOT enabled: no builder accounts exist;
// admin answers first.

export const dynamic = 'force-dynamic';

const CATEGORIES = ['deposit_flexibility', 'parking_costs', 'occupancy_timing', 'pricing', 'assignment', 'other'] as const;

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb = serviceRoleClient() ?? auth.sb;
  const [requests, answers, counts] = await Promise.all([
    sb.from('service_requests')
      .select('id, name, email, phone, listing_ids, listing_titles, message, status, created_at, map_context')
      .eq('request_type', 'help_me_choose')
      .order('created_at', { ascending: false })
      .limit(50),
    sb.from('builder_answers')
      .select('id, session_id, project_id, question, answer, supplied_by, supplied_by_role, category, answered_at, created_at')
      .order('created_at', { ascending: false })
      .limit(100),
    sb.from('builder_question_counts').select('builder, category, question_count, last_asked_at').limit(100),
  ]);
  if (requests.error) return NextResponse.json({ error: requests.error.message }, { status: 500 });
  return NextResponse.json({
    requests: requests.data ?? [],
    answers: answers.data ?? [],
    questionCounts: counts.data ?? [],
    answersError: answers.error?.message ?? null,
    countsError: counts.error?.message ?? null,
  });
}

export async function POST(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb = serviceRoleClient() ?? auth.sb;
  try {
    const body = await req.json();
    const action = body?.action;
    if (action === 'answer') {
      const rawProjectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
      const question = typeof body?.question === 'string' ? body.question.trim() : '';
      const answer = typeof body?.answer === 'string' ? body.answer.trim() : '';
      const category = typeof body?.category === 'string' ? body.category : 'other';
      if (!rawProjectId || !question || !answer) {
        return NextResponse.json({ error: 'Project, question and answer are required.' }, { status: 400 });
      }
      const { projectId, error: pidError } = normaliseUploadProjectId(rawProjectId);
      if (pidError || !projectId) {
        return NextResponse.json({ error: pidError ?? 'Project id is not recognised.' }, { status: 400 });
      }
      if (!CATEGORIES.includes(category as (typeof CATEGORIES)[number])) {
        return NextResponse.json({ error: 'Unknown question category.' }, { status: 400 });
      }
      const sessionId = typeof body?.sessionId === 'string' && body.sessionId ? body.sessionId : null;
      const unitId = typeof body?.unitId === 'string' && body.unitId ? body.unitId : null;
      // Ownership: the session being answered must belong to this
      // project, and a named unit must belong to this project too —
      // an admin typo must not attach an answer to the wrong project.
      if (sessionId) {
        const { data: session, error: sessionError } = await sb
          .from('comparison_sessions')
          .select('id, listing_ids')
          .eq('id', sessionId)
          .single();
        if (sessionError || !session) {
          return NextResponse.json({ error: 'That comparison session was not found.' }, { status: 400 });
        }
        if (!sessionCoversProject((session as { listing_ids?: string[] }).listing_ids ?? [], projectId)) {
          return NextResponse.json({ error: 'That comparison does not belong to this project.' }, { status: 400 });
        }
      }
      if (unitId) {
        const { data: unit, error: unitError } = await sb
          .from('project_units')
          .select('id, project_id')
          .eq('id', unitId)
          .single();
        if (unitError || !unit) {
          return NextResponse.json({ error: 'That unit was not found.' }, { status: 400 });
        }
        if (!documentBelongsToProject((unit as { project_id?: string }).project_id ?? null, projectId)) {
          return NextResponse.json({ error: 'That unit does not belong to this project.' }, { status: 400 });
        }
      }
      const { data, error } = await sb.from('builder_answers').insert({
        session_id: typeof body?.sessionId === 'string' && body.sessionId ? body.sessionId : null,
        project_id: projectId,
        unit_id: typeof body?.unitId === 'string' && body.unitId ? body.unitId : null,
        question,
        answer,
        supplied_by: auth.user.email ?? 'admin',
        supplied_by_role: 'admin',
        category,
        answered_at: new Date().toISOString(),
      }).select('id').single();
      if (error) throw error;
      if (typeof body?.sessionId === 'string' && body.sessionId) {
        await sb.from('comparison_sessions').update({ status: 'answered' }).eq('id', body.sessionId);
      }
      return NextResponse.json({ saved: true, id: (data as { id?: string })?.id ?? null });
    }
    if (action === 'replace-sheet') {
      const rawProjectId = typeof body?.projectId === 'string' ? body.projectId.trim() : null;
      const storagePath = typeof body?.storagePath === 'string' ? body.storagePath.trim() : '';
      const fileName = typeof body?.fileName === 'string' ? body.fileName.trim() : '';
      if (!storagePath || !fileName) {
        return NextResponse.json({ error: 'Storage path and file name are required.' }, { status: 400 });
      }
      const { projectId, error: pidError } = normaliseUploadProjectId(rawProjectId);
      if (pidError) {
        return NextResponse.json({ error: pidError }, { status: 400 });
      }
      const replacesId = typeof body?.replacesId === 'string' && body.replacesId ? body.replacesId : null;
      // Ownership: the sheet being replaced must belong to this
      // project — an admin typo must not supersede another project's
      // sheet. A replace without a project cannot be checked, so it
      // is rejected.
      if (replacesId) {
        if (!projectId) {
          return NextResponse.json({ error: 'Project is required when replacing a sheet.' }, { status: 400 });
        }
        const { data: replaced, error: replacedError } = await sb
          .from('project_documents')
          .select('id, project_id')
          .eq('id', replacesId)
          .single();
        if (replacedError || !replaced) {
          return NextResponse.json({ error: 'The sheet being replaced was not found.' }, { status: 400 });
        }
        if (!documentBelongsToProject((replaced as { project_id?: string }).project_id ?? null, projectId)) {
          return NextResponse.json({ error: 'The sheet being replaced does not belong to this project.' }, { status: 400 });
        }
      }
      const { data, error } = await sb.from('project_documents').insert({
        project_id: projectId,
        kind: 'price_sheet',
        storage_path: storagePath,
        file_name: fileName,
        sheet_date: typeof body?.sheetDate === 'string' && body.sheetDate ? body.sheetDate : null,
        replaces_id: replacesId,
        uploaded_by: auth.user.email ?? 'admin',
        uploaded_by_role: 'admin',
        verification_state: 'builder-confirmed',
      }).select('id, version').single();
      if (error) throw error;
      if (replacesId) {
        await sb.from('project_documents').update({ verification_state: 'superseded' }).eq('id', replacesId);
      }
      return NextResponse.json({ saved: true, id: (data as { id?: string })?.id ?? null });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e: unknown) {
    console.error('Admin help-me-choose error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not save that update' }, { status: 500 });
  }
}
