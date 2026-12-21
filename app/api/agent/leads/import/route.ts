// Findle Experts — /api/agent/leads/import, CRM item 5 (2026-11-26).
// CSV import: an agent brings in their own list of leads.
//
// ONE endpoint, two steps — preview first, never a silent import:
//   * dry_run (default): POST { csv, filename? } or
//     { csv, dryRun: true } -> a VALIDATION PREVIEW only. Nothing
//     is imported, nothing is logged.
//   * confirm: POST { csv, filename?, confirm: true } -> the file
//     is validated AGAIN against live data (a stale preview can
//     never import a bad row), only the valid rows are imported, and
//     one agent_lead_imports log row is written. Duplicates and
//     no-consent rows are skipped with per-row reasons in the
//     response, never double-created.
//   * { confirm: true, dryRun: true } is rejected as ambiguous.
//
// The agent's profile is resolved server-side from their JWT —
// agent_id is NEVER trusted from the request body — and RLS enforces
// the tenancy a second time (agent_insert_leads on leads,
// agent_insert_own_lead_imports on the log).
//
// CONSENT (hard rule, server-enforced): a row is imported ONLY when
// its service_consent cell is explicitly true. A missing, false, or
// unclear value rejects the row. Marketing consent is a separate
// optional cell with its own timestamp (marketing_consent_at).
//
// DUPLICATES: a row whose normalised phone or email matches an
// existing lead of ANY agent — or an earlier row in the same file —
// is skipped, never double-created. The cross-agent check runs
// through public.existing_lead_contacts (SECURITY DEFINER, returns
// only keys the caller already supplied), because an agent's JWT
// cannot read other agents' leads.
//
// Cap: 500 rows per file (larger files are rejected whole), 2 MB.
//
// API-FIRST contract — the future app consumes this same API:
//   POST { csv, filename?, dryRun?: true } (default)
//        -> { dryRun: true, filename, summary:
//             { rowsTotal, rowsValid, rowsInvalid, rowsDuplicate,
//               rowsMissingConsent },
//             rows: [{ rowNumber, fullName, phone, email,
//               targetProperty, valid, errors: string[] }] }.
//        400 on an unusable file (empty, bad header, over the cap).
//   POST { csv, filename?, confirm: true }
//        -> { dryRun: false, filename, summary:
//             { rowsTotal, rowsValid, rowsInvalid, rowsImported,
//               rowsSkipped, skipped: [{ rowNumber, reasons }] },
//             import: { id, filename, rows_total, rows_valid,
//               rows_imported, rows_skipped, created_at } | null,
//             logWarning?: string }.
//        400 when nothing is valid to import (with the preview, so
//        the agent can fix the rows). 401 without auth; 403 when the
//        caller is not an active agent.
//   Imported leads: agent_id = the importing agent,
//     source = 'agent_import', stage New, consent fields from the
//     row. They appear in the agent's pipeline / reporting at once.
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveAppCaller } from '../../../../../lib/app-shell';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import {
  importLeadInsert,
  MAX_CSV_BYTES,
  normalizeEmail,
  normalizePhoneForMatch,
  parseCsv,
  validateImportCsv,
  type ImportValidation,
} from '../../../../../lib/agent-lead-import';

export const dynamic = 'force-dynamic';

type AuthedSb = SupabaseClient<any>;

type ExistingContactRow = { phone_digits: string | null; email: string | null };

/** The cross-agent dedupe lookup, via the SECURITY DEFINER function. */
async function existingContacts(
  sb: AuthedSb,
  csvText: string,
): Promise<{ phones: Set<string>; emails: Set<string> }> {
  const phones = new Set<string>();
  const emails = new Set<string>();
  for (const row of parseCsv(csvText).slice(1)) {
    // Phone / email sit in the template's columns 1 and 2; the
    // header is resolved by validateImportCsv, so here we scan every
    // cell for anything shaped like a contact key — the function
    // only confirms keys that exist, so extra candidates are harmless.
    for (const cell of row) {
      const phoneKey = normalizePhoneForMatch(cell);
      if (phoneKey !== null && phoneKey.length >= 10) phones.add(phoneKey);
      const email = normalizeEmail(cell);
      if (email !== null && email.includes('@')) emails.add(email);
    }
  }
  if (phones.size === 0 && emails.size === 0) return { phones, emails };
  const { data, error } = await sb.rpc('existing_lead_contacts', {
    phones: [...phones],
    emails: [...emails],
  });
  if (error) throw new Error(`Could not check for duplicates (${error.message}). Nothing was imported.`);
  // Only keys the function confirmed are "existing". The candidate
  // sets above are never treated as matches themselves.
  const confirmedPhones = new Set<string>();
  const confirmedEmails = new Set<string>();
  for (const row of (data || []) as ExistingContactRow[]) {
    if (row.phone_digits) confirmedPhones.add(row.phone_digits);
    if (row.email) confirmedEmails.add(row.email);
  }
  return { phones: confirmedPhones, emails: confirmedEmails };
}

function previewRows(validation: ImportValidation) {
  return validation.rows.map((r) => ({
    rowNumber: r.rowNumber,
    fullName: r.row.fullName,
    phone: r.row.phone,
    email: r.row.email,
    targetProperty: r.row.targetProperty,
    valid: r.valid,
    errors: r.errors,
  }));
}

function previewSummary(validation: ImportValidation) {
  return {
    rowsTotal: validation.rowsTotal,
    rowsValid: validation.rowsValid,
    rowsInvalid: validation.rowsInvalid,
    rowsDuplicate: validation.rowsDuplicate,
    rowsMissingConsent: validation.rowsMissingConsent,
  };
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agent/leads/import:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  if (caller.scope !== 'agent' || !caller.profileId) {
    return NextResponse.json(
      { error: 'This endpoint is for agents importing their own leads.' },
      { status: 403 },
    );
  }
  const profileId = caller.profileId;
  const sb: AuthedSb = caller.sb;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const csv = typeof body.csv === 'string' ? body.csv : '';
  const filename =
    typeof body.filename === 'string' && body.filename.trim() !== ''
      ? body.filename.trim().slice(0, 200)
      : 'upload.csv';
  const dryRun = body.dryRun === true;
  const confirm = body.confirm === true;
  if (dryRun && confirm) {
    return NextResponse.json(
      { error: 'Pick one step: dryRun for a preview, or confirm to import. Not both.' },
      { status: 400 },
    );
  }
  if (csv === '') return NextResponse.json({ error: 'No CSV content was sent.' }, { status: 400 });
  if (new TextEncoder().encode(csv).length > MAX_CSV_BYTES) {
    return NextResponse.json({ error: 'This file is too large (over 2 MB). Split it and try again.' }, { status: 400 });
  }

  try {
    const existing = await existingContacts(sb, csv);
    const { validation, fileError } = validateImportCsv(csv, existing);
    if (fileError || !validation) {
      return NextResponse.json({ error: fileError?.message ?? 'Could not read this file.' }, { status: 400 });
    }

    if (!confirm) {
      return NextResponse.json({
        dryRun: true,
        filename,
        summary: previewSummary(validation),
        rows: previewRows(validation),
      });
    }

    // --- Confirm: only the valid rows are imported. -----------------
    const valid = validation.rows.filter((r) => r.valid);
    if (valid.length === 0) {
      return NextResponse.json(
        {
          error: 'Nothing to import — every row failed validation. Fix the rows and try again.',
          dryRun: false,
          filename,
          summary: previewSummary(validation),
          rows: previewRows(validation),
        },
        { status: 400 },
      );
    }
    const now = new Date();
    const inserts = valid.map((r) => importLeadInsert(r, profileId, now));
    const { error: insertError } = await sb.from('leads').insert(inserts);
    if (insertError) throw new Error(insertError.message);

    const skipped = validation.rows
      .filter((r) => !r.valid)
      .map((r) => ({ rowNumber: r.rowNumber, reasons: r.errors }));
    const logRow = {
      agent_profile_id: profileId,
      filename,
      rows_total: validation.rowsTotal,
      rows_valid: validation.rowsValid,
      rows_imported: valid.length,
      rows_skipped: skipped.length,
    };
    const { data: logged, error: logError } = await sb
      .from('agent_lead_imports')
      .insert(logRow)
      .select('id, filename, rows_total, rows_valid, rows_imported, rows_skipped, created_at')
      .single();
    return NextResponse.json({
      dryRun: false,
      filename,
      summary: {
        ...previewSummary(validation),
        rowsImported: valid.length,
        rowsSkipped: skipped.length,
        skipped,
      },
      import: logged ?? null,
      ...(logError
        ? {
            logWarning:
              'The leads were imported, but the import log could not be saved — tell HQ so the record can be checked.',
          }
        : {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not import the file.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
