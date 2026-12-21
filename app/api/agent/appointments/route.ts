// Findle Experts — /api/agent/appointments, CRM item 4 (2026-11-26).
// An agent books, views, and updates ONLY their own appointments, on
// leads that belong to them. Ownership is resolved server-side from
// the caller's JWT (their active agent profile) — the profile id is
// NEVER trusted from the request body — and RLS enforces it a second
// time. Admins use /api/admin/appointments instead.
//
// In-workspace scheduling only: no external calendar sync in this
// item (Google Calendar sync is a possible later step).
//
// ONE reminder per appointment: creating an appointment also creates
// a crm_tasks row (title e.g. "Call with Priya Sharma", due on the
// appointment's Toronto date, linked by crm_tasks.appointment_id).
// Completing the appointment marks that reminder done; cancelling
// deletes it; a no-show leaves it open so the agent still rebooks.
// If the reminder insert fails, the appointment insert is rolled
// back (deleted) so no appointment ever exists without its reminder.
//
// Overlap is a WARNING, never a block: creating over an existing
// scheduled appointment for the same agent still succeeds and the
// response carries overlapWarning with the clashing appointments.
//
// API-FIRST contract — the future app consumes this same API:
//   GET  -> { agent_profile_id, appointments: AppointmentView[],
//            counts: { today, upcoming, needsNewTime, done },
//            generatedAt }
//     AppointmentView: { id, lead_id, lead_name, agent_profile_id,
//       scheduled_at, duration_minutes, type, location_text, status,
//       notes, created_at, updated_at }
//   POST { action: 'create', leadId, scheduledAt, durationMinutes?,
//          type?, locationText?, notes? }
//        -> { appointment, task, overlapWarning: AppointmentView[] | null }.
//           400 on invalid input or a lead that is not the agent's.
//   POST { action: 'complete' | 'cancel' | 'no-show', appointmentId }
//        -> { appointment }. Complete rejects a future appointment;
//           no-show rejects one that has not happened yet; cancel
//           rejects a completed one. All plain-English errors.
//   POST { action: 'update', appointmentId, notes?, locationText?,
//          scheduledAt?, durationMinutes?, type? }
//        -> { appointment }. A completed or cancelled appointment
//           accepts notes only; a scheduled or no-show one can be
//           given a new time (reschedule).
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveAppCaller } from '../../../../lib/app-shell';
import { torontoToday } from '../../../../lib/deals';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  bucketAppointments,
  canCreateForLead,
  findOverlaps,
  reminderTaskFor,
  validateCreate,
  validateTransition,
  validateUpdate,
  type AppointmentLead,
  type AppointmentRow,
  type AppointmentView,
} from '../../../../lib/appointments';

export const dynamic = 'force-dynamic';

type AuthedSb = SupabaseClient<any>;

export type AgentAppointmentsResponse = {
  agent_profile_id: string;
  appointments: AppointmentView[];
  counts: { today: number; upcoming: number; needsNewTime: number; done: number };
  generatedAt: string;
};

type LeadNameRow = { id: string; full_name: string | null };

async function leadNames(sb: AuthedSb, leadIds: string[]): Promise<Map<string, string | null>> {
  const names = new Map<string, string | null>();
  if (leadIds.length === 0) return names;
  const { data, error } = await sb.from('leads').select('id, full_name').in('id', leadIds);
  if (error) throw new Error(error.message);
  for (const row of (data || []) as LeadNameRow[]) names.set(row.id, row.full_name);
  return names;
}

function toView(row: AppointmentRow, names: Map<string, string | null>): AppointmentView {
  return { ...row, lead_name: names.get(row.lead_id) ?? null };
}

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/agent/appointments:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  if (caller.scope !== 'agent' || !caller.profileId) {
    return NextResponse.json(
      { error: 'This list is for agents. HQ uses /api/admin/appointments.' },
      { status: 403 },
    );
  }

  try {
    const { data, error } = await caller.sb
      .from('appointments')
      .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
      .eq('agent_profile_id', caller.profileId)
      .order('scheduled_at', { ascending: true })
      .limit(500);
    if (error) throw new Error(error.message);
    const rows = (data || []) as AppointmentRow[];
    const names = await leadNames(caller.sb, [...new Set(rows.map((r) => r.lead_id))]);
    const appointments = rows.map((r) => toView(r, names));
    const buckets = bucketAppointments(appointments, torontoToday(), new Date());
    return NextResponse.json({
      agent_profile_id: caller.profileId,
      appointments,
      counts: {
        today: buckets.today.length,
        upcoming: buckets.upcoming.length,
        needsNewTime: buckets.needsNewTime.length,
        done: buckets.done.length,
      },
      generatedAt: new Date().toISOString(),
    } satisfies AgentAppointmentsResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load appointments.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/agent/appointments:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  if (caller.scope !== 'agent' || !caller.profileId) {
    return NextResponse.json(
      { error: 'This endpoint is for agents. HQ uses /api/admin/appointments.' },
      { status: 403 },
    );
  }
  const profileId = caller.profileId;
  const sb = caller.sb;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const action = typeof body.action === 'string' ? body.action : '';
  const now = new Date();

  try {
    if (action === 'create') {
      const input = {
        leadId: typeof body.leadId === 'string' ? body.leadId : '',
        scheduledAt: typeof body.scheduledAt === 'string' ? body.scheduledAt : '',
        durationMinutes: typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined,
        type: typeof body.type === 'string' ? body.type : undefined,
        locationText: typeof body.locationText === 'string' ? body.locationText : null,
        notes: typeof body.notes === 'string' ? body.notes : null,
      };
      const errors = validateCreate(input, now);
      if (errors.length > 0) return NextResponse.json({ error: errors.join(' ') }, { status: 400 });

      const { data: leadRow, error: leadError } = await sb
        .from('leads')
        .select('id, agent_id, full_name')
        .eq('id', input.leadId)
        .maybeSingle();
      if (leadError) throw new Error(leadError.message);
      const lead = leadRow as AppointmentLead | null;
      if (!canCreateForLead(lead, profileId)) {
        return NextResponse.json(
          { error: 'That lead is not in your pipeline, so you cannot book an appointment with them.' },
          { status: 403 },
        );
      }

      const { data: existing, error: existingError } = await sb
        .from('appointments')
        .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
        .eq('agent_profile_id', profileId)
        .eq('status', 'scheduled');
      if (existingError) throw new Error(existingError.message);
      const overlaps = findOverlaps(
        { scheduled_at: input.scheduledAt, duration_minutes: input.durationMinutes ?? 30 },
        (existing || []) as AppointmentRow[],
        profileId,
      );

      const { data: created, error: createError } = await sb
        .from('appointments')
        .insert({
          lead_id: input.leadId,
          agent_profile_id: profileId,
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

      // One reminder task, linked to the appointment. If this fails,
      // roll the appointment back so none exists without its reminder.
      const reminder = reminderTaskFor(
        { scheduled_at: appointment.scheduled_at, type: appointment.type },
        lead?.full_name ?? null,
      );
      const { data: task, error: taskError } = await sb
        .from('crm_tasks')
        .insert({
          title: reminder.title,
          lead_id: appointment.lead_id,
          agent_id: profileId,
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

      const names = new Map<string, string | null>([[appointment.lead_id, lead?.full_name ?? null]]);
      const overlapNames = await leadNames(sb, overlaps.map((o) => o.lead_id));
      return NextResponse.json({
        appointment: toView(appointment, names),
        task,
        overlapWarning:
          overlaps.length > 0
            ? {
                message: 'This overlaps another appointment you already have at that time. It was still booked — check your day.',
                appointments: overlaps.map((o) => toView(o, overlapNames)),
              }
            : null,
      });
    }

    // --- All other actions need the agent's own appointment row. -------
    const appointmentId = typeof body.appointmentId === 'string' ? body.appointmentId : '';
    if (!appointmentId) {
      return NextResponse.json({ error: 'appointmentId is required.' }, { status: 400 });
    }
    const { data: row, error: rowError } = await sb
      .from('appointments')
      .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
      .eq('id', appointmentId)
      .eq('agent_profile_id', profileId)
      .maybeSingle();
    if (rowError) throw new Error(rowError.message);
    if (!row) {
      return NextResponse.json({ error: 'No appointment of yours matches that id.' }, { status: 404 });
    }
    const appointment = row as AppointmentRow;

    if (action === 'complete' || action === 'cancel' || action === 'no-show') {
      const err = validateTransition(appointment, action, now);
      if (err) return NextResponse.json({ error: err }, { status: 400 });
      const status = action === 'complete' ? 'completed' : action === 'cancel' ? 'cancelled' : 'no-show';
      const { data: updated, error: updateError } = await sb
        .from('appointments')
        .update({ status })
        .eq('id', appointment.id)
        .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
        .single();
      if (updateError) throw new Error(updateError.message);
      // Reminder-task linkage: completing marks the reminder done;
      // cancelling deletes it; a no-show leaves it open (rebook next).
      if (status === 'completed') {
        await sb
          .from('crm_tasks')
          .update({ done: true, done_at: new Date().toISOString() })
          .eq('appointment_id', appointment.id)
          .eq('done', false);
      } else if (status === 'cancelled') {
        await sb.from('crm_tasks').delete().eq('appointment_id', appointment.id);
      }
      const names = await leadNames(sb, [appointment.lead_id]);
      return NextResponse.json({ appointment: toView(updated as AppointmentRow, names) });
    }

    if (action === 'update') {
      const patch = {
        notes: typeof body.notes === 'string' ? body.notes : undefined,
        locationText: typeof body.locationText === 'string' ? body.locationText : undefined,
        scheduledAt: typeof body.scheduledAt === 'string' ? body.scheduledAt : undefined,
        durationMinutes: typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined,
        type: typeof body.type === 'string' ? body.type : undefined,
      };
      const errors = validateUpdate(appointment, patch, now);
      if (errors.length > 0) return NextResponse.json({ error: errors.join(' ') }, { status: 400 });
      const update: Record<string, unknown> = {};
      if (patch.notes !== undefined) update.notes = patch.notes || null;
      if (patch.locationText !== undefined) update.location_text = patch.locationText || null;
      if (patch.scheduledAt !== undefined) {
        update.scheduled_at = patch.scheduledAt;
        // A no-show given a new time is scheduled again.
        if (appointment.status === 'no-show') update.status = 'scheduled';
      }
      if (patch.durationMinutes !== undefined) update.duration_minutes = patch.durationMinutes;
      if (patch.type !== undefined) update.type = patch.type;
      const { data: updated, error: updateError } = await sb
        .from('appointments')
        .update(update)
        .eq('id', appointment.id)
        .select('id, lead_id, agent_profile_id, scheduled_at, duration_minutes, type, location_text, status, notes, created_at, updated_at')
        .single();
      if (updateError) throw new Error(updateError.message);
      const names = await leadNames(sb, [appointment.lead_id]);
      return NextResponse.json({ appointment: toView(updated as AppointmentRow, names) });
    }

    return NextResponse.json(
      { error: 'Unknown action. Use create, complete, cancel, no-show, or update.' },
      { status: 400 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not save the appointment.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
