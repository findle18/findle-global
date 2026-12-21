// Findle Experts — Agent lead import + manual add tests, CRM item 5 (2026-11-26).
// Synthetic data only. No DB calls, no live rows, no real leads.
// The engine is pure; the tests prove the consent gate, the CSV
// rules, the cap, dedupe, and agent isolation at that layer. The
// routes add the JWT + RLS enforcement on top of it.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// lib/agent-lead-import pulls in lib/app-shell, which pulls in
// lib/supabase, whose module-level client needs a URL/key at import
// time — so dummy values are set first and the module is loaded
// with a dynamic import (the app-shell.test.ts pattern).
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';

const {
  checkCsvFile,
  importableRows,
  importLeadInsert,
  importTemplateCsv,
  IMPORT_CSV_HEADERS,
  manualLeadInsert,
  MAX_IMPORT_ROWS,
  normalizeEmail,
  normalizePhoneForMatch,
  parseConsentCell,
  parseCsv,
  validateImportCsv,
  validateManualAdd,
  visibleImports,
} = await import('../lib/agent-lead-import');
import type { ImportLogRow, ManualLeadInput } from '../lib/agent-lead-import';

const AGENT_A = '11111111-1111-4111-8111-111111111111';
const AGENT_B = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-11-26T12:00:00-05:00');
const EMPTY_EXISTING = { phones: new Set<string>(), emails: new Set<string>() };

const HEADER = [...IMPORT_CSV_HEADERS].join(',');

function csv(...rows: string[]): string {
  return [HEADER, ...rows].join('\n') + '\n';
}

function manual(over: Partial<ManualLeadInput> = {}): ManualLeadInput {
  return {
    fullName: 'Priya Sharma',
    phone: '9055550142',
    email: 'priya.sharma@example.invalid',
    targetProperty: 'Rolling Woods — Brampton',
    buyerType: 'Buyer',
    notes: 'Met at the open house.',
    serviceConsent: true,
    marketingConsent: false,
    ...over,
  };
}

function importLog(over: Partial<ImportLogRow> = {}): ImportLogRow {
  return {
    id: 'imp-1',
    agent_profile_id: AGENT_A,
    filename: 'leads.csv',
    rows_total: 10,
    rows_valid: 8,
    rows_imported: 8,
    rows_skipped: 2,
    created_at: '2026-11-26T10:00:00-05:00',
    ...over,
  };
}

describe('validateManualAdd — the consent gate', () => {
  it('rejects a submission without service-consent confirmation', () => {
    const errors = validateManualAdd(manual({ serviceConsent: false }));
    expect(errors.join(' ')).toMatch(/consent/i);
  });

  it('rejects a submission where serviceConsent is missing entirely', () => {
    const input = manual();
    delete (input as Partial<ManualLeadInput>).serviceConsent;
    expect(validateManualAdd(input).join(' ')).toMatch(/consent/i);
  });

  it('accepts a consented submission with a phone and no email', () => {
    expect(validateManualAdd(manual({ email: null }))).toEqual([]);
  });

  it('accepts a consented submission with an email and no phone', () => {
    expect(validateManualAdd(manual({ phone: null }))).toEqual([]);
  });

  it('rejects a submission with neither phone nor email', () => {
    const errors = validateManualAdd(manual({ phone: null, email: null }));
    expect(errors.join(' ')).toMatch(/phone number or an email/i);
  });

  it('rejects a bad email and a too-short phone', () => {
    expect(validateManualAdd(manual({ email: 'not-an-email' })).length).toBeGreaterThan(0);
    expect(validateManualAdd(manual({ phone: '123' })).join(' ')).toMatch(/too short/i);
  });

  it('rejects a missing name', () => {
    expect(validateManualAdd(manual({ fullName: '  ' })).join(' ')).toMatch(/name/i);
  });
});

describe('manualLeadInsert — what gets created', () => {
  it('throws without service consent, so no lead can be built from it', () => {
    expect(() => manualLeadInsert(manual({ serviceConsent: false }), AGENT_A, NOW)).toThrow(/consent/i);
  });

  it('creates an owned lead at stage New with consent fields + timestamps', () => {
    const row = manualLeadInsert(manual(), AGENT_A, NOW);
    expect(row.agent_id).toBe(AGENT_A);
    expect(row.stage).toBe('New');
    expect(row.status).toBe('new');
    expect(row.source).toBe('agent-manual');
    expect(row.contact_consent).toBe(true);
    expect(row.consent_at).toBe(NOW.toISOString());
    expect(row.marketing_consent).toBe(false);
    expect(row.marketing_consent_at).toBeNull();
  });

  it('stores marketing consent separately, with its own timestamp', () => {
    const row = manualLeadInsert(manual({ marketingConsent: true }), AGENT_A, NOW);
    expect(row.marketing_consent).toBe(true);
    expect(row.marketing_consent_at).toBe(NOW.toISOString());
    // Service and marketing timestamps agree here (same moment) but
    // live in separate columns — one is never implied by the other.
    expect(row.consent_at).toBe(NOW.toISOString());
  });

  it('lowercases the email and keeps the typed phone', () => {
    const row = manualLeadInsert(manual({ email: 'Priya@Example.INVALID', phone: '(905) 555-0142' }), AGENT_A, NOW);
    expect(row.email).toBe('priya@example.invalid');
    expect(row.phone).toBe('(905) 555-0142');
  });
});

describe('parseCsv + consent cells', () => {
  it('parses quoted fields, embedded commas, and CRLF', () => {
    const grid = parseCsv('a,b\r\n"Smith, John","hello ""world"""\n');
    expect(grid).toEqual([
      ['a', 'b'],
      ['Smith, John', 'hello "world"'],
    ]);
  });

  it('accepts true/1/yes/y and rejects unclear consent values', () => {
    expect(parseConsentCell('TRUE')).toBe(true);
    expect(parseConsentCell('yes')).toBe(true);
    expect(parseConsentCell('1')).toBe(true);
    expect(parseConsentCell('false')).toBe(false);
    expect(parseConsentCell('')).toBe(false);
    expect(parseConsentCell('maybe')).toBeNull();
  });

  it('normalises phones the same way as lib/app-shell phoneDigits', () => {
    expect(normalizePhoneForMatch('(905) 555-0142')).toBe('19055550142');
    expect(normalizePhoneForMatch('9055550142')).toBe('19055550142');
    expect(normalizePhoneForMatch('+1 905-555-0142')).toBe('19055550142');
    expect(normalizePhoneForMatch(null)).toBeNull();
    expect(normalizeEmail('  Priya@Example.INVALID ')).toBe('priya@example.invalid');
  });
});

describe('validateImportCsv — row rules', () => {
  it('accepts a clean file: every row valid', () => {
    const { validation, fileError } = validateImportCsv(
      csv(
        'Priya Sharma,9055550142,priya.sharma@example.invalid,Rolling Woods — Brampton,Buyer,,true,false',
        'Naman Gola,,naman.gola@example.invalid,Maya Towns,B,uyer,,true,true'.replace(',B,uyer,', ',Buyer,'),
      ),
      EMPTY_EXISTING,
    );
    expect(fileError).toBeNull();
    expect(validation?.rowsTotal).toBe(2);
    expect(validation?.rowsValid).toBe(2);
    expect(validation?.rowsInvalid).toBe(0);
  });

  it('rejects a row with no name', () => {
    const { validation } = validateImportCsv(csv(',9055550142,a@example.invalid,,,,true,false'), EMPTY_EXISTING);
    expect(validation?.rows[0].valid).toBe(false);
    expect(validation?.rows[0].errors.join(' ')).toMatch(/name/i);
  });

  it('rejects a row with neither phone nor email', () => {
    const { validation } = validateImportCsv(csv('No Contact,,,,,,true,false'), EMPTY_EXISTING);
    expect(validation?.rows[0].valid).toBe(false);
    expect(validation?.rows[0].errors.join(' ')).toMatch(/phone number or an email/i);
  });

  it('rejects a row with a bad email', () => {
    const { validation } = validateImportCsv(csv('Bad Email,9055550142,not-an-email,,,,true,false'), EMPTY_EXISTING);
    expect(validation?.rows[0].valid).toBe(false);
    expect(validation?.rows[0].errors.join(' ')).toMatch(/email/i);
  });

  it('rejects consent false, consent blank, and unclear consent — never imports as consented', () => {
    const { validation } = validateImportCsv(
      csv(
        'No Consent,9055550142,a@example.invalid,,,,false,false',
        'Blank Consent,9055550143,b@example.invalid,,,,,false',
        'Maybe Consent,9055550144,c@example.invalid,,,,maybe,false',
      ),
      EMPTY_EXISTING,
    );
    expect(validation?.rowsValid).toBe(0);
    expect(validation?.rowsMissingConsent).toBe(3);
    for (const r of validation?.rows ?? []) {
      expect(r.row.serviceConsent).toBe(false);
    }
  });

  it('rejects a duplicate phone inside the file, in either format', () => {
    const { validation } = validateImportCsv(
      csv(
        'First,9055550142,a@example.invalid,,,,true,false',
        'Second,(905) 555-0142,b@example.invalid,,,,true,false',
      ),
      EMPTY_EXISTING,
    );
    expect(validation?.rowsValid).toBe(1);
    expect(validation?.rowsDuplicate).toBe(1);
    expect(validation?.rows[1].errors.join(' ')).toMatch(/already in the system/i);
  });

  it('rejects a duplicate email inside the file, case-insensitively', () => {
    const { validation } = validateImportCsv(
      csv(
        'First,,A@Example.invalid,,,,true,false',
        'Second,,a@example.invalid,,,,true,false',
      ),
      EMPTY_EXISTING,
    );
    expect(validation?.rowsValid).toBe(1);
    expect(validation?.rowsDuplicate).toBe(1);
  });

  it('rejects a row whose phone or email already exists for ANY agent', () => {
    const existing = {
      phones: new Set(['19055550142']),
      emails: new Set(['taken@example.invalid']),
    };
    const { validation } = validateImportCsv(
      csv(
        'Phone Taken,9055550142,new@example.invalid,,,,true,false',
        'Email Taken,9055550143,taken@example.invalid,,,,true,false',
        'Fresh,9055550144,fresh@example.invalid,,,,true,false',
      ),
      existing,
    );
    expect(validation?.rowsValid).toBe(1);
    expect(validation?.rowsDuplicate).toBe(2);
    expect(validation?.rows[2].valid).toBe(true);
  });

  it('rejects a file over 500 rows, whole — never partially', () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) =>
      `Lead ${i},905555${String(1000 + i).slice(-4)},lead${i}@example.invalid,,,,true,false`,
    );
    const grid = parseCsv(csv(...rows));
    expect(checkCsvFile(grid)?.message).toMatch(/limit is 500/i);
    const { validation, fileError } = validateImportCsv(csv(...rows), EMPTY_EXISTING);
    expect(validation).toBeNull();
    expect(fileError?.message).toMatch(/501 leads/i);
  });

  it('accepts exactly 500 rows', () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS }, (_, i) =>
      `Lead ${i},905555${String(1000 + (i % 9000)).padStart(4, '0')},lead${i}@example.invalid,,,,true,false`,
    );
    // Phones repeat every 9000 rows only; with 500 rows they are unique.
    const { validation, fileError } = validateImportCsv(csv(...rows), EMPTY_EXISTING);
    expect(fileError).toBeNull();
    expect(validation?.rowsTotal).toBe(500);
    expect(validation?.rowsValid).toBe(500);
  });

  it('rejects an empty file and a header-only file', () => {
    expect(validateImportCsv('', EMPTY_EXISTING).fileError?.message).toMatch(/empty/i);
    expect(validateImportCsv(HEADER + '\n', EMPTY_EXISTING).fileError?.message).toMatch(/no leads/i);
  });

  it('rejects a file missing the service_consent column', () => {
    const { fileError } = validateImportCsv('full_name,phone,email\nPriya,9055550142,a@example.invalid\n', EMPTY_EXISTING);
    expect(fileError?.message).toMatch(/service_consent/i);
  });

  it('rejects a file missing the full_name column', () => {
    const { fileError } = validateImportCsv('phone,email,service_consent\n9055550142,a@example.invalid,true\n', EMPTY_EXISTING);
    expect(fileError?.message).toMatch(/full_name/i);
  });
});

describe('confirm imports only valid rows', () => {
  it('importableRows returns exactly the valid rows', () => {
    const { validation } = validateImportCsv(
      csv(
        'Good One,9055550142,good@example.invalid,,,,true,false',
        'Bad One,,,,,,false,false',
        'Good Two,,good2@example.invalid,,,,true,true',
      ),
      EMPTY_EXISTING,
    );
    const good = importableRows(validation!);
    expect(good.map((r) => r.row.fullName)).toEqual(['Good One', 'Good Two']);
  });

  it('importLeadInsert builds an agent_import lead with the row consent', () => {
    const { validation } = validateImportCsv(
      csv('Good One,9055550142,good@example.invalid,Rolling Woods,Buyer,,true,true'),
      EMPTY_EXISTING,
    );
    const row = importLeadInsert(importableRows(validation!)[0], AGENT_A, NOW);
    expect(row.agent_id).toBe(AGENT_A);
    expect(row.source).toBe('agent_import');
    expect(row.stage).toBe('New');
    expect(row.contact_consent).toBe(true);
    expect(row.marketing_consent).toBe(true);
    expect(row.marketing_consent_at).toBe(NOW.toISOString());
    expect(row.consent_at).toBe(NOW.toISOString());
  });

  it('importLeadInsert throws for an invalid or unconsented row', () => {
    const { validation } = validateImportCsv(csv('Bad One,,,,,,false,false'), EMPTY_EXISTING);
    expect(() => importLeadInsert(validation!.rows[0], AGENT_A, NOW)).toThrow(/valid, consented/i);
  });
});

describe('agent isolation', () => {
  it('visibleImports hides agent B rows from agent A, shows all to admin', () => {
    const rows = [importLog({ id: 'a1' }), importLog({ id: 'b1', agent_profile_id: AGENT_B })];
    expect(visibleImports(rows, AGENT_A).map((r) => r.id)).toEqual(['a1']);
    expect(visibleImports(rows, AGENT_B).map((r) => r.id)).toEqual(['b1']);
    expect(visibleImports(rows, AGENT_A, true).map((r) => r.id)).toEqual(['a1', 'b1']);
  });
});

describe('CSV template', () => {
  it('the public template file matches the engine constant, headers + one synthetic row', () => {
    const file = fs.readFileSync(
      path.resolve(__dirname, '../public/agent-lead-import-template.csv'),
      'utf8',
    );
    expect(file).toBe(importTemplateCsv());
    const grid = parseCsv(file);
    expect(grid[0]).toEqual([...IMPORT_CSV_HEADERS]);
    expect(grid.length).toBe(2);
    // Synthetic example only: a 555 number and an undeliverable domain.
    expect(grid[1][1]).toMatch(/^905555/);
    expect(grid[1][2]).toContain('@example.invalid');
    expect(grid[1][6]).toBe('true');
  });
});
