// Findle Experts — /api/admin/appointments, CRM item 4 (2026-11-26).
// HQ view of every agent's appointments, plus admin booking for an
// agent. Admin-only (requireAdminUser: app_metadata.role === 'admin').
//
// In-workspace scheduling only: no external calendar sync in this
// item (Google Calendar sync is a possible later step).
//
// API-FIRST contract — the future app consumes this same API:
//   GET ?agent=<agent_profile_id> (optional filter)
//     -> { scope: 'admin', appointments: AppointmentView[],
//          agents: [{ agent_profile_id, display_name, upcoming,
//                     completed, total, completionPct }],
//          generatedAt }
//     AppointmentView carries lead_name and agent_name; no notes,
//     phone numbers, or email addresses leave the server.
//   POST { leadId, agentProfileId, scheduledAt, durationMinutes?,
//          type?, locationText?, notes? }
//     -> { appointment, task, overlapWarning } — the same create
//        contract as POST /api/agent/appointments, booked on the
//        named agent's behalf. The agent must exist and be active;
//        the lead may belong to any agent (or be unassigned — HQ
//        books for the named agent, whose ownership is recorded on
//        the appointment row).
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireAdminUser } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  appointmentCompletion,
  findOverlaps,
  reminderTaskFor,
  validateCreate,
  type AppointmentRow,
  type AppointmentView,
} from '../../../../lib/appointments';

export const dynamic = 'force-dynamic';

type AuthedSb = SupabaseClient<any>;

export type AdminAppointmentAgent = {
  agent_profile_id: string;
  display_name: string;
  upcoming: number;
  completed: number;
  total: number;
  completionPct: number;
};

export type AdminAppointmentsResponse = {
  scope: 'admin';
  appointments: AppointmentView[];
  agents: AdminAppointmentAgent[];
  generatedAt: string;
};

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/admin/appointments:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb = auth.sb;

  try {
    const agentFilter = new URL(req.url).searchParams.get('agent') || null;
    let q = sb
      .from('appointments')
      .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
      .order('scheduled_at', { ascending: true })
      .limit(1000);
    if (agentFilter) q = q.eq('agent_profile_id', agentFilter);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data || []) as AppointmentRow[];

    const { data: leadRows } = await sb.from('leads').select('id, full_name');
    const leadNames = new Map<string, string | null>(
      ((leadRows || []) as Array<{ id: string; full_name: string | null }>).map((l) => [l.id, l.full_name]),
    );
    const { data: agentRows, error: agentError } = await sb
      .from('agent_profiles')
      .select('id, display_name')
      .order('display_name', { ascending: true });
    if (agentError) throw new Error(agentError.message);
    const agentNames = new Map<string, string>(
      ((agentRows || []) as Array<{ id: string; display_name: string }>).map((a) => [a.id, a.display_name]),
    );

    const now = new Date();
    const appointments: AppointmentView[] = rows.map((r) => ({
      ...r,
      lead_name: leadNames.get(r.lead_id) ?? null,
      agent_name: agentNames.get(r.agent_profile_id) ?? null,
    }));
    const agents: AdminAppointmentAgent[] = [...agentNames.entries()].map(([id, display_name]) => {
      const mine = rows.filter((r) => r.agent_profile_id === id);
      const completion = appointmentCompletion(mine);
      return {
        agent_profile_id: id,
        display_name,
        upcoming: mine.filter((r) => r.status === 'scheduled' && new Date(r.scheduled_at).getTime() >= now.getTime()).length,
        completed: completion.completed,
        total: completion.total,
        completionPct: completion.completionPct,
      };
    });

    return NextResponse.json({
      scope: 'admin',
      appointments,
      agents,
      generatedAt: now.toISOString(),
    } satisfies AdminAppointmentsResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load appointments.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/admin/appointments:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb: AuthedSb = auth.sb;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const now = new Date();
  try {
    const agentProfileId = typeof body.agentProfileId === 'string' ? body.agentProfileId : '';
    const input = {
      leadId: typeof body.leadId === 'string' ? body.leadId : '',
      scheduledAt: typeof body.scheduledAt === 'string' ? body.scheduledAt : '',
      durationMinutes: typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined,
      type: typeof body.type === 'string' ? body.type : undefined,
      locationText: typeof body.locationText === 'string' ? body.locationText : null,
      notes: typeof body.notes === 'string' ? body.notes : null,
    };
    const errors = validateCreate(input, now);
    if (!agentProfileId) errors.push('Choose the agent this appointment is for.');
    if (errors.length > 0) return NextResponse.json({ error: errors.join(' ') }, { status: 400 });

    const { data: profile, error: profileError } = await sb
      .from('agent_profiles')
      .select('id, status')
      .eq('id', agentProfileId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    if (!profile || (profile as { status: string }).status !== 'active') {
      return NextResponse.json({ error: 'That agent profile is not active.' }, { status: 400 });
    }
    const { data: leadRow, error: leadError } = await sb
      .from('leads')
      .select('id, full_name')
      .eq('id', input.leadId)
      .maybeSingle();
    if (leadError) throw new Error(leadError.message);
    if (!leadRow) return NextResponse.json({ error: 'No lead matches that id.' }, { status: 404 });

    const { data: existing, error: existingError } = await sb
      .from('appointments')
      .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
      .eq('agent_profile_id', agentProfileId)
      .eq('status', 'scheduled');
    if (existingError) throw new Error(existingError.message);
    const overlaps = findOverlaps(
      { scheduled_at: input.scheduledAt, duration_minutes: input.durationMinutes ?? 30 },
      (existing || []) as AppointmentRow[],
      agentProfileId,
    );

    const { data: created, error: createError } = await sb
      .from('appointments')
      .insert({
        lead_id: input.leadId,
        agent_profile_id: agentProfileId,
        scheduled_at: input.scheduledAt,
        duration_minutes: input.durationMinutes ?? 30,
        type: input.type ?? 'call',
        location_text: input.locationText || null,
        notes: input.notes || null,
        status: 'scheduled',
      })
      .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
      .single();
    if (createError) throw new Error(createError.message);
    const appointment = created as AppointmentRow;

    const reminder = reminderTaskFor(
      { scheduled_at: appointment.scheduled_at, type: appointment.type },
      (leadRow as { full_name: string | null }).full_name,
    );
    const { data: task, error: taskError } = await sb
      .from('crm_tasks')
      .insert({
        title: reminder.title,
        lead_id: appointment.lead_id,
        agent_id: agentProfileId,
        due_date: reminder.due_date,
        priority: reminder.priority,
        appointment_id: appointment.id,
      })
      .select('id, title, lead_id, due_date, done')
      .single();
    if (taskError) {
      await sb.from('appointments').delete().eq('id', appointment.id);
      throw new Error(`Appointment created but its reminder could not be saved (${taskError.message}). Nothing was booked.`);
    }

    return NextResponse.json({
      appointment: {
        ...appointment,
        lead_name: (leadRow as { full_name: string | null }).full_name,
      },
      task,
      overlapWarning:
        overlaps.length > 0
          ? {
              message: 'This overlaps another appointment for that agent at that time. It was still booked — check their day.',
              appointments: overlaps,
            }
          : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not save the appointment.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
