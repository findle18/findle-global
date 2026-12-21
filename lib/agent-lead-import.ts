// Findle Experts — Agent lead import + manual add, CRM item 5 (2026-11-26).
//
// PURE functions only: no DB calls, no I/O. Unit-testable with
// synthetic data. The API routes feed these functions real rows; the
// engine never sees a live table itself.
//
// CONSENT (hard rule — the same standard as /api/agents/leads and the
// chat / VIP lead paths, and the release-checks skill):
//   * Service-contact consent is REQUIRED and server-enforced. A
//     manual add without serviceConsent === true creates NO lead.
//     A CSV row without an explicit service-consent value of true is
//     rejected, never imported as consented.
//   * Marketing consent is a SEPARATE optional choice with its OWN
//     timestamp (marketing_consent_at). It is never implied by
//     service consent, and a lead with marketing consent false
//     carries marketing_consent_at = null.
//   * Both timestamps are taken at insert time (the moment the agent
//     confirms), never backdated, never guessed.
//
// VALIDATION (CSV import):
//   * A row needs a name AND (phone OR email). Anything less is
//     invalid, with a plain-English reason per row.
//   * Phones are normalised with the same phoneDigits pattern as
//     lib/app-shell (strip non-digits; a bare 10-digit North
//     American number gets the +1 country code). Emails are trimmed
//     and lowercased. Duplicates are matched on the NORMALISED
//     values, so "(905) 555-0142" and "9055550142" are the same
//     contact.
//   * Duplicates — twice in the file, or against an existing lead
//     of ANY agent — are reported and skipped, never double-created.
//     The existing-contacts lookup lives in the route (a SECURITY
//     DEFINER function that only confirms keys the caller already
//     supplied); the engine takes the existing sets as input.
//   * Cap: 500 rows per file. Larger files are rejected whole, with
//     a plain message — never partially imported.
//
// Tenancy: every function takes already-scoped rows. Agent isolation
// is enforced by the routes (profile resolved from the JWT + RLS)
// AND by the engine's visibility filter — a row for agent B can
// never land in agent A's import log, and the tests prove it.

import { phoneDigits } from './app-shell';

/** Maximum rows in one CSV file. Larger files are rejected whole. */
export const MAX_IMPORT_ROWS = 500;

/** Maximum CSV upload size (bytes) — a 500-row file is far smaller. */
export const MAX_CSV_BYTES = 2 * 1024 * 1024;

/** CSV template headers, in order. The public template file must match. */
export const IMPORT_CSV_HEADERS = [
  'full_name',
  'phone',
  'email',
  'target_property',
  'buyer_type',
  'notes',
  'service_consent',
  'marketing_consent',
] as const;

/** Buyer types offered in the manual-add form (stored as free text). */
export const IMPORT_BUYER_TYPES = [
  'Buyer',
  'First-time buyer',
  'Investor',
  'Seller',
  'Other',
] as const;

/** A contact's consent as the agent confirms it. */
export type LeadConsentInput = {
  /** Service-contact consent — REQUIRED. Must be exactly true. */
  serviceConsent: boolean;
  /** Marketing consent — optional, separate, own timestamp. */
  marketingConsent?: boolean;
};

/** One lead, as the manual-add form submits it. */
export type ManualLeadInput = {
  fullName: string;
  phone?: string | null;
  email?: string | null;
  targetProperty?: string | null;
  buyerType?: string | null;
  notes?: string | null;
} & LeadConsentInput;

/** One CSV row after normalisation (the engine's working shape). */
export type NormalizedImportRow = {
  fullName: string;
  /** Raw trimmed phone as typed (normalised only for matching). */
  phone: string | null;
  /** Lowercased email. */
  email: string | null;
  targetProperty: string | null;
  buyerType: string | null;
  notes: string | null;
  serviceConsent: boolean;
  marketingConsent: boolean;
};

/** One CSV row after validation — the preview the agent confirms. */
export type ValidatedImportRow = {
  /** 1-based row number in the file, excluding the header. */
  rowNumber: number;
  row: NormalizedImportRow;
  valid: boolean;
  /** Plain-English reasons, empty when valid. */
  errors: string[];
};

/** The whole-file validation result (preview + confirm share it). */
export type ImportValidation = {
  rowsTotal: number;
  rowsValid: number;
  rowsInvalid: number;
  /** Rows rejected only because the contact already exists. */
  rowsDuplicate: number;
  /** Rows rejected only because service consent was not given. */
  rowsMissingConsent: number;
  rows: ValidatedImportRow[];
};

/** File-level problems (bad header, empty file, over the cap). */
export type CsvFileError = { message: string };

/** An import-log row as the API returns it. */
export type ImportLogRow = {
  id: string;
  agent_profile_id: string;
  filename: string;
  rows_total: number;
  rows_valid: number;
  rows_imported: number;
  rows_skipped: number;
  created_at: string;
  agent_name?: string | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TRUE_TOKENS = new Set(['true', '1', 'yes', 'y']);
const FALSE_TOKENS = new Set(['false', '0', 'no', 'n', '']);

/**
 * Parse one consent cell. Returns true only for an explicit true
 * token; false for an explicit false token or blank; null when the
 * value is unrecognised (e.g. "maybe") so the caller can reject it
 * with a reason instead of guessing.
 */
export function parseConsentCell(value: string | null | undefined): boolean | null {
  const v = (value ?? '').trim().toLowerCase();
  if (TRUE_TOKENS.has(v)) return true;
  if (FALSE_TOKENS.has(v)) return false;
  return null;
}

/** Normalise an email for storage and matching: trim + lowercase. */
export function normalizeEmail(email: string | null | undefined): string | null {
  const v = (email ?? '').trim().toLowerCase();
  return v === '' ? null : v;
}

/**
 * Normalise a phone for MATCHING only (stored phones keep the
 * agent's typed form). Same rule as lib/app-shell phoneDigits.
 */
export function normalizePhoneForMatch(phone: string | null | undefined): string | null {
  const d = phoneDigits(phone);
  return d === '' ? null : d;
}

/**
 * Minimal CSV parser: quoted fields, escaped quotes (""), commas,
 * CRLF / LF line endings. Returns raw cell grids, header first.
 * A malformed quote is treated as literal text, never a crash.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const pushField = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted && field === '') {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }
    if (ch === ',') {
      pushField();
      continue;
    }
    if (ch === '\r') continue;
    if (ch === '\n') {
      pushRow();
      continue;
    }
    field += ch;
    fieldStarted = true;
  }
  // Trailing content without a newline still forms a row.
  if (field !== '' || fieldStarted || row.length > 0) pushRow();
  // Drop a wholly empty trailing row from a final newline.
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c.trim() === '')) rows.pop();
  return rows;
}

/** File-level checks: header present, required columns, row cap. */
export function checkCsvFile(grid: string[][]): CsvFileError | null {
  if (grid.length === 0) return { message: 'This file is empty. Download the template and add your leads.' };
  const header = grid[0].map((h) => h.trim().toLowerCase());
  if (!header.includes('full_name')) {
    return { message: 'The header row is missing the full_name column. Download the template and try again.' };
  }
  if (!header.includes('service_consent')) {
    return { message: 'The header row is missing the service_consent column. Every row must say whether the contact agreed to be contacted.' };
  }
  if (!header.includes('phone') && !header.includes('email')) {
    return { message: 'The header row needs a phone column, an email column, or both — every lead needs a way to reach them.' };
  }
  if (grid.length - 1 > MAX_IMPORT_ROWS) {
    return {
      message: `This file has ${grid.length - 1} leads — the limit is ${MAX_IMPORT_ROWS} per file. Split it into smaller files and try again.`,
    };
  }
  if (grid.length - 1 === 0) {
    return { message: 'This file has a header but no leads. Add at least one row.' };
  }
  return null;
}

function cell(row: string[], indexByHeader: Map<string, number>, name: string): string {
  const idx = indexByHeader.get(name);
  if (idx === undefined || idx >= row.length) return '';
  return row[idx] ?? '';
}

function truncate(value: string | null, max: number): string | null {
  if (value === null) return null;
  const v = value.trim();
  return v === '' ? null : v.slice(0, max);
}

/** Validate one parsed row against the rules + the existing contacts. */
export function validateImportRow(
  raw: string[],
  indexByHeader: Map<string, number>,
  rowNumber: number,
  seenPhones: Set<string>,
  seenEmails: Set<string>,
  existingPhones: Set<string>,
  existingEmails: Set<string>,
): ValidatedImportRow {
  const errors: string[] = [];
  const fullName = cell(raw, indexByHeader, 'full_name').trim();
  const phoneRaw = cell(raw, indexByHeader, 'phone').trim();
  const email = normalizeEmail(cell(raw, indexByHeader, 'email'));
  const phone = phoneRaw === '' ? null : phoneRaw;
  const phoneKey = normalizePhoneForMatch(phone);
  const consentRaw = cell(raw, indexByHeader, 'service_consent');
  const consent = parseConsentCell(consentRaw);
  const marketingRaw = cell(raw, indexByHeader, 'marketing_consent');
  const marketing = parseConsentCell(marketingRaw);

  if (fullName === '') errors.push('Missing name.');
  if (fullName.length > 200) errors.push('Name must be 200 characters or fewer.');
  if (!phone && !email) errors.push('Needs a phone number or an email address.');
  if (email !== null && !EMAIL_RE.test(email)) errors.push('Email address does not look valid.');
  if (phone !== null && phoneKey !== null && phoneKey.length < 10) {
    errors.push('Phone number looks too short (needs at least 10 digits).');
  }
  if (consent !== true) {
    errors.push(
      consent === null
        ? 'Service consent is unclear — write true or false.'
        : 'No service-contact consent — this contact did not agree to be contacted.',
    );
  }
  if (marketing === null) errors.push('Marketing consent is unclear — write true or false, or leave it blank.');
  if (phoneKey !== null && (seenPhones.has(phoneKey) || existingPhones.has(phoneKey))) {
    errors.push('Already in the system — same phone number.');
  }
  if (email !== null && (seenEmails.has(email) || existingEmails.has(email))) {
    errors.push('Already in the system — same email address.');
  }

  const row: NormalizedImportRow = {
    fullName,
    phone,
    email,
    targetProperty: truncate(cell(raw, indexByHeader, 'target_property'), 300),
    buyerType: truncate(cell(raw, indexByHeader, 'buyer_type'), 120),
    notes: truncate(cell(raw, indexByHeader, 'notes'), 2000),
    serviceConsent: consent === true,
    marketingConsent: marketing === true,
  };
  const valid = errors.length === 0;
  if (valid) {
    if (phoneKey !== null) seenPhones.add(phoneKey);
    if (email !== null) seenEmails.add(email);
  }
  return { rowNumber, row, valid, errors };
}

/**
 * Validate a whole CSV file. Returns null when the FILE itself is
 * unusable (bad header, empty, over the cap); otherwise a per-row
 * preview. A row is only marked valid when it passes every rule —
 * the confirm step re-runs this same validation against live data
 * before importing, so a stale preview can never import a bad row.
 */
export function validateImportCsv(
  csvText: string,
  existing: { phones: Set<string>; emails: Set<string> },
): { validation: ImportValidation; fileError: null } | { validation: null; fileError: CsvFileError } {
  const grid = parseCsv(csvText);
  const fileError = checkCsvFile(grid);
  if (fileError) return { validation: null, fileError };
  const header = grid[0].map((h) => h.trim().toLowerCase());
  const indexByHeader = new Map(header.map((h, i) => [h, i] as [string, number]));
  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();
  const rows = grid.slice(1).map((raw, i) =>
    validateImportRow(raw, indexByHeader, i + 1, seenPhones, seenEmails, existing.phones, existing.emails),
  );
  const rowsValid = rows.filter((r) => r.valid).length;
  return {
    validation: {
      rowsTotal: rows.length,
      rowsValid,
      rowsInvalid: rows.length - rowsValid,
      rowsDuplicate: rows.filter((r) => !r.valid && r.errors.some((e) => e.startsWith('Already in the system'))).length,
      rowsMissingConsent: rows.filter((r) =>
        r.errors.some((e) => e.includes('No service-contact consent') || e.includes('Service consent is unclear')),
      ).length,
      rows,
    },
    fileError: null,
  };
}

/** Only the valid rows of a validation — what a confirm imports. */
export function importableRows(validation: ImportValidation): ValidatedImportRow[] {
  return validation.rows.filter((r) => r.valid);
}

/** Validate a manual-add submission. Empty = valid. */
export function validateManualAdd(input: ManualLeadInput): string[] {
  const errors: string[] = [];
  const fullName = (input.fullName ?? '').trim();
  const phone = (input.phone ?? '').trim();
  const email = normalizeEmail(input.email);
  if (fullName === '') errors.push('Full name is required.');
  if (fullName.length > 200) errors.push('Full name must be 200 characters or fewer.');
  if (phone === '' && email === null) {
    errors.push('Add a phone number or an email address — every lead needs a way to reach them.');
  }
  if (email !== null && !EMAIL_RE.test(email)) errors.push('Email address does not look valid.');
  const phoneKey = normalizePhoneForMatch(phone || null);
  if (phone !== '' && phoneKey !== null && phoneKey.length < 10) {
    errors.push('Phone number looks too short (needs at least 10 digits).');
  }
  if ((input.targetProperty ?? '').length > 300) errors.push('Project must be 300 characters or fewer.');
  if ((input.buyerType ?? '').length > 120) errors.push('Buyer type must be 120 characters or fewer.');
  if ((input.notes ?? '').length > 2000) errors.push('Notes must be 2000 characters or fewer.');
  if (input.serviceConsent !== true) {
    errors.push('Service-contact consent is required — the contact must have agreed to be contacted. No consent, no lead.');
  }
  return errors;
}

/**
 * The leads-table insert for a manual add. Server-enforced consent:
 * contact_consent is ALWAYS true here because validateManualAdd
 * rejects anything else — and this builder THROWS when
 * serviceConsent is not exactly true, so a caller that skips
 * validation still cannot build a consented row from it.
 * marketing_consent_at is set ONLY when marketing consent was
 * given; otherwise null.
 */
export function manualLeadInsert(
  input: ManualLeadInput,
  agentProfileId: string,
  now: Date,
): Record<string, unknown> {
  if (input.serviceConsent !== true) {
    throw new Error('Service-contact consent is required — no consent, no lead.');
  }
  const at = now.toISOString();
  return {
    full_name: input.fullName.trim(),
    phone: (input.phone ?? '').trim() || null,
    email: normalizeEmail(input.email),
    target_property: truncate(input.targetProperty ?? null, 300),
    buyer_type: truncate(input.buyerType ?? null, 120),
    notes: truncate(input.notes ?? null, 2000),
    stage: 'New',
    status: 'new',
    source: 'agent-manual',
    agent_id: agentProfileId,
    contact_consent: true,
    marketing_consent: input.marketingConsent === true,
    consent_at: at,
    marketing_consent_at: input.marketingConsent === true ? at : null,
  };
}

/** The leads-table insert for one validated CSV row. Throws when
 *  the row is not valid or not consented — the confirm step only
 *  passes validated rows, and this is the second lock on the door. */
export function importLeadInsert(
  validated: ValidatedImportRow,
  agentProfileId: string,
  now: Date,
): Record<string, unknown> {
  if (!validated.valid || validated.row.serviceConsent !== true) {
    throw new Error('Only a valid, consented row can be imported.');
  }
  const at = now.toISOString();
  const r = validated.row;
  return {
    full_name: r.fullName,
    phone: r.phone,
    email: r.email,
    target_property: r.targetProperty,
    buyer_type: r.buyerType,
    notes: r.notes,
    stage: 'New',
    status: 'new',
    source: 'agent_import',
    agent_id: agentProfileId,
    contact_consent: true,
    marketing_consent: r.marketingConsent,
    consent_at: at,
    marketing_consent_at: r.marketingConsent ? at : null,
  };
}

/**
 * The downloadable CSV template (headers + one synthetic example
 * row). The public template file must match this exactly — the test
 * checks the file against this constant. The example contact is
 * fictional: a 555 number and an @example.invalid address, which
 * can never receive mail.
 */
export function importTemplateCsv(): string {
  const header = [...IMPORT_CSV_HEADERS].join(',');
  const example = [
    'Alex Morgan',
    '9055550142',
    'alex.morgan@example.invalid',
    'Rolling Woods — Brampton',
    'Buyer',
    'Met at the open house — asked for townhouse options.',
    'true',
    'false',
  ].join(',');
  return `${header}\n${example}\n`;
}

/**
 * Only this agent's import-log rows are visible to them. Admins see
 * all. Rows whose agent does not match are dropped — a row for agent
 * B can never land in agent A's log.
 */
export function visibleImports(
  rows: ImportLogRow[],
  profileId: string,
  isAdmin = false,
): ImportLogRow[] {
  if (isAdmin) return rows;
  return rows.filter((r) => r.agent_profile_id === profileId);
}
