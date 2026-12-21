// tests/finance-integration.test.ts — Findle Finance integration verification.
//
// Covers, with real assertions (no placeholders):
//   (a) RLS ownership/privacy at the QUERY level (anon gets 0 rows;
//       service-role filtered reads isolate owners; test rows deleted);
//   (b) General-enquiry payload allowlist (source-level: the form builds
//       its payload inline in IntroductionRequestForm.tsx — no separable
//       helper exists, so the test parses that payload from source) and
//       the idempotency story (code-verified only — see the test names);
//   (c) Guest-draft round-trip + snapshotHash stability + a few date
//       boundaries NOT already covered by tests/finance-engine.test.ts
//       fixture 9 (which covers month-end/leap/DST already);
//   (d) Purchase Planning Report content (sections present, no forbidden
//       language) built from a synthetic fixture using the REAL North
//       Gate Trails live row (read 2026-11-06; see NGT_DEPOSIT_LINES).
//
// Live-DB tests skip (not fail) when the Supabase env vars are absent.
// The service-role tests additionally need SUPABASE_SERVICE_ROLE_KEY,
// which is NOT in .env.local and must be passed in the environment —
// the key is never written to this file or printed.
// Run with: npx vitest run tests/finance-integration.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local' });

import {
  ENGINE_VERSION,
  RULES_VERSION,
  buildDepositMilestones,
  calculatePurchase,
  closingShield,
  snapshotHash,
  addCalendarDays,
  addCalendarMonths,
} from '../lib/finance-engine';
import type { PurchaseInput } from '../lib/finance-engine';
import { parseDepositLines } from '../lib/deposits';

// finance-ui.ts creates a Supabase client at import time, so it is loaded
// dynamically AFTER dotenv has run (static imports hoist above config).
const financeUi = await import('../app/components/finance/finance-ui');
const {
  emptyDraft,
  readDraft,
  writeDraft,
  clearDraft,
  calculateDraft,
  buildPlanReport,
  FINANCE_DRAFT_KEY,
} = financeUi;

const D = (dollars: number) => dollars * 100; // dollars -> cents shorthand

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const hasEnv = Boolean(url && anonKey);
const hasServiceKey = Boolean(hasEnv && serviceKey);

if (!hasEnv) {
  console.log(
    '[finance-integration] SKIPPED live-DB checks: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not set.',
  );
}
if (hasEnv && !serviceKey) {
  console.log(
    '[finance-integration] Service-role checks skipped: SUPABASE_SERVICE_ROLE_KEY not set in the environment.',
  );
}

// ---------------------------------------------------------------------------
// (a) Ownership / privacy at the query level
// ---------------------------------------------------------------------------

describe.skipIf(!hasEnv)('finance RLS — anon gets nothing; owners stay isolated', () => {
  let anon: SupabaseClient;
  let svc: SupabaseClient | null = null;
  const ownerA = randomUUID();
  const ownerB = randomUUID();
  const createdPlanIds: string[] = [];
  const createdIntroIds: string[] = [];

  beforeAll(() => {
    anon = createClient(url, anonKey);
    if (hasServiceKey) svc = createClient(url, serviceKey);
  });

  afterAll(async () => {
    // Belt-and-braces cleanup: delete any test row that survived a failure.
    if (!svc) return;
    for (const id of createdIntroIds) {
      await svc.from('finance_intro_requests').delete().eq('id', id);
    }
    for (const id of createdPlanIds) {
      await svc.from('finance_plans').delete().eq('id', id);
    }
  });

  it('anon SELECT on finance_plans returns 0 rows', async () => {
    const { data, error } = await anon.from('finance_plans').select('id').limit(5);
    expect(error).toBeNull();
    expect(data ?? []).toHaveLength(0);
  });

  it('anon SELECT on finance_intro_requests returns 0 rows', async () => {
    const { data, error } = await anon.from('finance_intro_requests').select('id').limit(5);
    expect(error).toBeNull();
    expect(data ?? []).toHaveLength(0);
  });

  it('anon INSERT into finance_plans is refused by RLS', async () => {
    const { error } = await anon.from('finance_plans').insert({
      owner_id: randomUUID(),
      name: 'anon probe — must fail',
      inputs: {},
      checklist: [],
    });
    expect(error).not.toBeNull();
  });

  describe.skipIf(!hasServiceKey)('service-role owner isolation (test rows deleted after)', () => {
    it(
      'two owners: filtered reads return only each owner’s rows, no cross-contamination',
      async () => {
      const sb = svc as SupabaseClient;
      // Baseline counts, so the test can prove the tables are left as found.
      const beforePlans = await sb.from('finance_plans').select('id', { count: 'exact', head: true });
      const beforeIntros = await sb.from('finance_intro_requests').select('id', { count: 'exact', head: true });
      expect(beforePlans.error).toBeNull();
      expect(beforeIntros.error).toBeNull();
      const baselinePlanCount = beforePlans.count ?? 0;
      const baselineIntroCount = beforeIntros.count ?? 0;

      try {
        // Two test plans under two DIFFERENT owner_ids.
        const planA = await sb
          .from('finance_plans')
          .insert({
            owner_id: ownerA,
            name: 'integration-test plan A',
            project_id: null,
            inputs: { test: true, owner: 'A' },
            checklist: [],
            idempotency_key: `integ-${randomUUID()}`,
          })
          .select('id, owner_id')
          .single();
        expect(planA.error).toBeNull();
        expect(planA.data).not.toBeNull();
        const planAId = (planA.data as { id: string }).id;
        createdPlanIds.push(planAId);

        const planB = await sb
          .from('finance_plans')
          .insert({
            owner_id: ownerB,
            name: 'integration-test plan B',
            project_id: null,
            inputs: { test: true, owner: 'B' },
            checklist: [],
            idempotency_key: `integ-${randomUUID()}`,
          })
          .select('id, owner_id')
          .single();
        expect(planB.error).toBeNull();
        expect(planB.data).not.toBeNull();
        const planBId = (planB.data as { id: string }).id;
        createdPlanIds.push(planBId);

        // One intro-request row per owner (submission_id is UNIQUE).
        const introA = await sb
          .from('finance_intro_requests')
          .insert({
            owner_id: ownerA,
            contact_name: 'Integration Test A',
            contact_email: 'integration-test-a@example.invalid',
            recipient: 'general-enquiry',
            submission_id: `integ-${randomUUID()}`,
          })
          .select('id, owner_id')
          .single();
        expect(introA.error).toBeNull();
        expect(introA.data).not.toBeNull();
        const introAId = (introA.data as { id: string }).id;
        createdIntroIds.push(introAId);

        const introB = await sb
          .from('finance_intro_requests')
          .insert({
            owner_id: ownerB,
            contact_name: 'Integration Test B',
            contact_email: 'integration-test-b@example.invalid',
            recipient: 'general-enquiry',
            submission_id: `integ-${randomUUID()}`,
          })
          .select('id, owner_id')
          .single();
        expect(introB.error).toBeNull();
        expect(introB.data).not.toBeNull();
        const introBId = (introB.data as { id: string }).id;
        createdIntroIds.push(introBId);

        // Filtered reads: each owner sees ONLY their own rows.
        const readA = await sb.from('finance_plans').select('id, owner_id').eq('owner_id', ownerA);
        expect(readA.error).toBeNull();
        expect((readA.data ?? []).map((r) => r.id as string)).toEqual([planAId]);

        const readB = await sb.from('finance_plans').select('id, owner_id').eq('owner_id', ownerB);
        expect(readB.error).toBeNull();
        expect((readB.data ?? []).map((r) => r.id as string)).toEqual([planBId]);

        const introReadA = await sb
          .from('finance_intro_requests')
          .select('id, owner_id')
          .eq('owner_id', ownerA);
        expect(introReadA.error).toBeNull();
        expect((introReadA.data ?? []).map((r) => r.id as string)).toEqual([introAId]);

        const introReadB = await sb
          .from('finance_intro_requests')
          .select('id, owner_id')
          .eq('owner_id', ownerB);
        expect(introReadB.error).toBeNull();
        expect((introReadB.data ?? []).map((r) => r.id as string)).toEqual([introBId]);
      } finally {
        // Delete every test row, then prove the tables are as found.
        for (const id of [...createdIntroIds]) {
          const { error } = await sb.from('finance_intro_requests').delete().eq('id', id);
          expect(error).toBeNull();
        }
        for (const id of [...createdPlanIds]) {
          const { error } = await sb.from('finance_plans').delete().eq('id', id);
          expect(error).toBeNull();
        }
        createdIntroIds.length = 0;
        createdPlanIds.length = 0;

        const afterPlans = await sb.from('finance_plans').select('id', { count: 'exact', head: true });
        const afterIntros = await sb
          .from('finance_intro_requests')
          .select('id', { count: 'exact', head: true });
        expect(afterPlans.count).toBe(baselinePlanCount);
        expect(afterIntros.count).toBe(baselineIntroCount);
        const goneA = await sb.from('finance_plans').select('id').eq('owner_id', ownerA);
        expect(goneA.data ?? []).toHaveLength(0);
        const goneB = await sb.from('finance_plans').select('id').eq('owner_id', ownerB);
        expect(goneB.data ?? []).toHaveLength(0);
      }
    },
    60_000,
  );
  });
});

// ---------------------------------------------------------------------------
// (b) General-enquiry / referral payload — source-level allowlist.
// ---------------------------------------------------------------------------
//
// IntroductionRequestForm.tsx builds its POST body inline (no separable
// payload-builder helper exists). The test below parses the exact object
// passed to JSON.stringify in the /api/service-request fetch call and
// asserts it contains ONLY permitted contact fields. It never submits
// anything: no POST is made, so no real CRM lead is created.

const FORM_PATH = path.resolve(__dirname, '../app/components/finance/IntroductionRequestForm.tsx');
const SERVICE_REQUEST_PATH = path.resolve(__dirname, '../app/api/service-request/route.ts');
const MIGRATION_PATH = path.resolve(
  __dirname,
  '../supabase/migrations/finance/001_finance_tables.sql',
);

/** Extract the object literal passed to JSON.stringify(...) after `marker`. */
function extractJsonPayloadBlock(source: string, marker: string): string {
  const start = source.indexOf(marker);
  expect(start).toBeGreaterThanOrEqual(0);
  const stringifyAt = source.indexOf('JSON.stringify(', start);
  expect(stringifyAt).toBeGreaterThanOrEqual(0);
  const braceAt = source.indexOf('{', stringifyAt);
  expect(braceAt).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = braceAt; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(braceAt, i + 1);
    }
  }
  throw new Error('Unbalanced braces in payload block');
}

/** Top-level keys of an object literal (ignores nested objects). */
function topLevelKeys(block: string): string[] {
  const keys: string[] = [];
  let d = 0;
  let j = 0;
  while (j < block.length) {
    const c = block[j];
    if (c === '{' || c === '[') d++;
    else if (c === '}' || c === ']') d--;
    else if (d === 1) {
      // A member starts after `{` or `,`. Matches `key:` and shorthand
      // `{ key, other }`; bare identifiers in value position (e.g. the
      // `undefined` in `projectTitle || undefined`) are not members.
      const prev = block.slice(0, j).replace(/\s+$/, '').slice(-1);
      if (prev === '{' || prev === ',') {
        const km = /^[A-Za-z_$][A-Za-z0-9_$]*(?=\s*[:,}])/.exec(block.slice(j));
        if (km) {
          keys.push(km[0]);
          j += km[0].length;
          continue;
        }
      }
    }
    j++;
  }
  return keys;
}

/** Remove string literals so forbidden-word checks test identifiers, not copy. */
function stripStringLiterals(code: string): string {
  return code.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
}

describe('introduction payload (IntroductionRequestForm → /api/service-request)', () => {
  const formSource = fs.readFileSync(FORM_PATH, 'utf8');

  it('payload contains ONLY permitted contact fields — no scenario, financial or transcript fields', () => {
    const block = extractJsonPayloadBlock(formSource, "fetch('/api/service-request'");
    const keys = topLevelKeys(block);
    const allowed = new Set([
      'name',
      'email',
      'phone',
      'requestType',
      'contactConsent',
      'marketingConsent',
      'message',
      'details',
      'map_context',
    ]);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(allowed.has(k)).toBe(true);
    for (const required of ['name', 'email', 'requestType', 'contactConsent', 'message']) {
      expect(keys).toContain(required);
    }
    // No scenario / financial / chat-transcript identifiers anywhere in the
    // payload object (string literals stripped so the disclaimer copy,
    // e.g. "not a mortgage application", does not false-positive).
    const codeOnly = stripStringLiterals(block);
    for (const forbidden of [
      'scenario',
      'transcript',
      'funds',
      'priceCents',
      'plannedDown',
      'snapshot',
      'ratePct',
      'income',
      'mortgage',
      'deposit',
      'ledger',
      'submission_id',
      'idempotency',
    ]) {
      expect(codeOnly.toLowerCase()).not.toContain(forbidden);
    }
  });

  it('details carries only a project reference + requested action; map_context only project id/title', () => {
    const block = extractJsonPayloadBlock(formSource, "fetch('/api/service-request'");
    const detailsAt = block.indexOf('details');
    expect(detailsAt).toBeGreaterThanOrEqual(0);
    const detailsBrace = block.indexOf('{', detailsAt);
    let depth = 0;
    let detailsBlock = '';
    for (let i = detailsBrace; i < block.length; i++) {
      if (block[i] === '{') depth++;
      if (block[i] === '}') {
        depth--;
        if (depth === 0) {
          detailsBlock = block.slice(detailsBrace, i + 1);
          break;
        }
      }
    }
    expect(topLevelKeys(detailsBlock).sort()).toEqual(['project', 'requestedAction'].sort());

    const ctxAt = block.indexOf('map_context');
    expect(ctxAt).toBeGreaterThanOrEqual(0);
    const ctxBrace = block.indexOf('{', ctxAt);
    let d2 = 0;
    let ctxBlock = '';
    for (let i = ctxBrace; i < block.length; i++) {
      if (block[i] === '{') d2++;
      if (block[i] === '}') {
        d2--;
        if (d2 === 0) {
          ctxBlock = block.slice(ctxBrace, i + 1);
          break;
        }
      }
    }
    expect(topLevelKeys(ctxBlock).sort()).toEqual(['projectId', 'projectTitle'].sort());
  });

  it('requestType is mortgage and the message states it is not a mortgage application and implies no approval', () => {
    expect(formSource).toContain("requestType: INTRODUCTIONS_ENABLED ? 'mortgage' : 'consultation'");
    expect(formSource).toContain('not a mortgage application and implies no approval');
  });

  it('CODE-VERIFIED ONLY — idempotency: the service-request payload carries no dedup key; dedup rests on the 24h guard in /api/service-request, while the intro-requests record is idempotent on submission_id', () => {
    // The form generates one submissionId per submit and posts it to
    // /api/finance/intro-requests (UNIQUE submission_id → repeat POST
    // returns deduped). The /api/service-request payload itself still has
    // no per-submission dedup key, so its duplicate guard (same email +
    // request type within 24h → 409) remains the CRM-side protection.
    // This test asserts that guard's code is present; a live double-submit
    // is NOT run here because it would create real CRM leads.
    const routeSource = fs.readFileSync(SERVICE_REQUEST_PATH, 'utf8');
    expect(routeSource).toContain('has_recent_service_request');
    expect(routeSource).toContain('409');
    expect(routeSource).toMatch(/Duplicate guard: same email \+ request type within 24h/);
    expect(formSource).toContain("fetch('/api/finance/intro-requests'");
    expect(formSource).toContain('submissionId');
    expect(formSource).toContain("PATCH");
    expect(formSource).toContain("'failed'");
    // Honest delivery states: the form NEVER marks a request delivered —
    // that happens only via admin/provider confirmation. No delivered
    // literal may appear in the form source.
    expect(formSource).not.toContain("'delivered'");
  });

  it('CODE-VERIFIED ONLY — finance_intro_requests writers are the intro + readiness routes (submission_id UNIQUE, 23505 → deduped)', () => {
    // The intro-requests table (recipient defaults to general-enquiry) is
    // read by the admin route and written by the new intro-requests API
    // route, which the live enquiry form calls before /api/service-request.
    const migration = fs.readFileSync(MIGRATION_PATH, 'utf8');
    expect(migration).toContain('submission_id text UNIQUE NOT NULL');
    const appFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(entry.name)) appFiles.push(p);
      }
    };
    walk(path.resolve(__dirname, '../app'));
    walk(path.resolve(__dirname, '../lib'));
    const inserters = appFiles.filter((f) => {
      const src = fs.readFileSync(f, 'utf8');
      return (
        src.includes("from('finance_intro_requests')") &&
        src.includes('.insert(') &&
        // Admin route selects only; a writer would insert.
        !f.endsWith('app/api/admin/finance/route.ts') &&
        !f.endsWith('lib/crm-phase6-engine.ts')
      );
    });
    expect(inserters.sort()).toEqual([
      path.resolve(__dirname, '../app/api/finance/intro-requests/route.ts'),
      path.resolve(__dirname, '../app/api/finance/readiness/route.ts'),
    ].sort());
    for (const file of inserters) {
      const writer = fs.readFileSync(file, 'utf8');
      expect(writer).toContain("'23505'");
      expect(writer).toContain('deduped');
      expect(writer).toContain('contactConsent');
      expect(writer).toContain("status: 'received'");
    }
  });
});

// ---------------------------------------------------------------------------
// (c) Dates / persistence
// ---------------------------------------------------------------------------

describe('guest draft persistence + snapshot hash + date boundaries', () => {
  // Minimal in-memory localStorage (vitest runs in node; no DOM storage).
  beforeAll(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
  });

  it('guest draft round-trips through writeDraft → readDraft identically', () => {
    const draft = emptyDraft();
    draft.planName = 'NGT integration test plan';
    draft.projectId = '13e7a826-deb5-4886-aa8f-1291f6367b89';
    draft.projectTitle = 'North Gate Trails';
    draft.city = 'Ajax';
    draft.priceCents = D(559990);
    draft.priceBasis = 'unknown';
    draft.fundsCents = D(200000);
    draft.fundsDate = '2026-11-06';
    draft.plannedDownPct = 20;
    draft.ratePct = 5;
    draft.amortYears = 25;
    draft.finalClosingDate = '2027-12-01';
    draft.occupancyDate = '2027-11-01';
    draft.startDate = '2026-11-06';
    draft.monthlyTaxCents = D(450);
    draft.monthlyCondoFeesCents = D(0);
    draft.monthlyUtilitiesCents = D(200);
    draft.monthlyInsuranceCents = D(150);
    draft.monthlyOtherCents = D(0);

    writeDraft(draft);
    const raw = (globalThis as unknown as { localStorage: Storage }).localStorage.getItem(FINANCE_DRAFT_KEY);
    expect(raw).not.toBeNull();
    const back = readDraft();
    expect(back).not.toBeNull();
    expect(back).toEqual(draft);
    clearDraft();
    expect(readDraft()).toBeNull();
  });

  it('snapshotHash is stable for identical inputs and changes when an input changes', () => {
    const base: PurchaseInput = {
      priceCents: D(800000),
      priceBasis: 'net',
      intent: 'END_USER',
      depositMilestones: [],
      fundsCents: D(200000),
      fundsDate: '2026-11-06',
      paidDeposits: [],
      plannedDownPct: 20,
      ratePct: 4.79,
      amortYears: 25,
      monthlyCosts: {
        taxCents: D(450),
        condoFeesCents: D(0),
        utilitiesCents: D(200),
        insuranceCents: D(150),
        otherCents: D(0),
      },
      closingAdjustments: {},
      firstTimeBuyer: false,
      occupancyDate: '2027-11-01',
      finalClosingDate: '2027-12-01',
      startDate: '2026-11-06',
    };
    const r1 = calculatePurchase(base);
    const r2 = calculatePurchase({ ...base });
    expect(snapshotHash(r1)).toBe(snapshotHash(r2));
    expect(snapshotHash(r1)).toMatch(/^fe-/);
    const r3 = calculatePurchase({ ...base, ratePct: 5.79 });
    expect(snapshotHash(r3)).not.toBe(snapshotHash(r1));
  });

  it('date boundaries NOT already covered by engine fixture 9: non-leap Feb, +13 months, leap-day +12 months', () => {
    // Engine fixture 9 already covers: Jan 31 + 30d, 2028 leap Feb 28/29,
    // Toronto DST spring/fall 2026, Jan 31 + 7d (no business-day shift),
    // Jan 31 + 1mo clamp, invalid dates. These are additional.
    expect(addCalendarDays('2026-02-28', 1)).toBe('2026-03-01'); // 2026 is not a leap year
    expect(addCalendarDays('2026-03-07', 1)).toBe('2026-03-08'); // day before DST spring-forward
    expect(addCalendarMonths('2026-01-31', 13)).toBe('2027-02-28'); // year+ clamp
    expect(addCalendarMonths('2024-02-29', 12)).toBe('2025-02-28'); // leap day + 12mo clamps
    expect(addCalendarMonths('2026-11-06', 0)).toBe('2026-11-06');
  });
});

// ---------------------------------------------------------------------------
// (d) Purchase Planning Report content
// ---------------------------------------------------------------------------
//
// Fixture uses the REAL North Gate Trails live row read 2026-11-06:
//   price_text "From $559,990" (no HST wording → basis 'unknown');
//   deposit_list (4 plans + payee). The task brief's "$799,990 net"
//   figure does NOT match the live row and is NOT used here.

const NGT_DEPOSIT_LINES = [
  'Back-to-Back Towns: $70,000 total — 7 × $10,000 (signing to 180 days)',
  'Dual Frontage & Street Towns: $80,000 total — 5 × $10,000 + 2 × $15,000 (to 180 days)',
  "30' Detached: $100,000 total — $10K + $15K + $15K + $20K × 3 (to 150 days)",
  "37' Detached: $120,000 total — $10K + $20K × 3 + $25K × 2 (to 150 days)",
  'Cheques payable to: ESTATES OF NORTHGATE INC.',
];

describe('purchase planning report (.md download content)', () => {
  it('contains every required section and no forbidden language', () => {
    const parsed = parseDepositLines(NGT_DEPOSIT_LINES);
    expect(parsed.plans.length).toBeGreaterThan(0);

    const draft = emptyDraft();
    draft.planName = 'NGT report test';
    draft.projectId = '13e7a826-deb5-4886-aa8f-1291f6367b89';
    draft.projectTitle = 'North Gate Trails';
    draft.city = 'Ajax';
    draft.priceCents = D(559990);
    draft.priceBasis = 'unknown';
    draft.priceSource = 'starting-price';
    draft.priceText = 'From $559,990';
    draft.depositPlans = parsed.plans;
    draft.selectedDepositPlan = 'Back-to-Back Towns'; // NGT publishes one
    // schedule per collection — the report test exercises the selected plan.
    draft.fundsCents = D(200000);
    draft.fundsDate = '2026-11-06';
    draft.plannedDownPct = 20;
    draft.ratePct = 5;
    draft.amortYears = 25;
    draft.monthlyTaxCents = D(450);
    draft.monthlyCondoFeesCents = D(0);
    draft.monthlyUtilitiesCents = D(200);
    draft.monthlyInsuranceCents = D(150);
    draft.monthlyOtherCents = D(0);
    draft.finalClosingDate = '2027-12-01';
    draft.closingStatus = 'estimated';
    draft.occupancyDate = '2027-11-01';
    draft.occupancyStatus = 'estimated';
    draft.startDate = '2026-11-06';

    const { result, shield } = calculateDraft(draft);
    expect(result.engineVersion).toBe(ENGINE_VERSION);
    expect(result.rulesVersion).toBe(RULES_VERSION);
    const report = buildPlanReport(draft, result, shield);

    // Required sections (headings as built by buildPlanReport).
    for (const heading of [
      '## Project',
      '## Key results (estimated)',
      '## Monthly ownership breakdown (estimated)',
      '## Deposit milestones',
      '## Closing costs (estimated)',
      '## Dated cash ledger',
      '## What-if scenarios — illustrative only (closing readiness)',
      '## Assumptions',
      '## Missing information',
      '## Warnings',
      '## Sources',
    ]) {
      expect(report).toContain(heading);
    }

    // Project / unit + price basis.
    expect(report).toContain('North Gate Trails');
    expect(report).toContain('Ajax');
    expect(report).toContain('$559,990.00');
    expect(report).toContain('Price basis not stated');

    // Inputs: funds/rate/down are reflected via the computed results and
    // the dated ledger; the report carries the price, dates and basis.
    expect(report).toContain('2027-12-01'); // final closing date
    expect(report).toContain('2027-11-01'); // occupancy date

    // Dated deposits: at least one dated milestone with a real date.
    expect(report).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(report).toContain('$70,000.00'); // Back-to-Back Towns total

    // Closing items + monthly breakdown. NOTE (finding for the
    // coordinator, not a failure): the "Monthly ownership breakdown"
    // section lists components but has no total line of its own — the
    // monthly total is present as "Estimated monthly ownership cost"
    // under Key results. Asserted as-built below.
    expect(report).toContain('Land transfer tax');
    expect(report).toContain('Legal and disbursements');
    expect(report).toContain('Mortgage payment');
    expect(report).toContain('Estimated monthly ownership cost');

    // Scenario differences: shield scenarios are present with their own
    // monthly figures, and the rate +1pp monthly exceeds the base monthly.
    // (The report renders each scenario's absolute figures, not a delta
    // column — the difference is asserted on the shield object itself.)
    expect(report).toContain('rate +1pp');
    expect(report).toContain('appraisal');
    const baseMonthly = result.monthlyOwnership.totalCents as number;
    const rateUp = shield.scenarios.find((s) => s.id === 'rate-plus-1pp');
    expect(rateUp).toBeDefined();
    expect(rateUp?.monthlyOwnershipCents).not.toBeNull();
    expect(rateUp?.monthlyOwnershipCents as number).toBeGreaterThan(baseMonthly);

    // Missing info + sources + timestamp/hash.
    expect(report).toContain('## Missing information');
    expect(report).toContain('Ontario Land Transfer Tax Act');
    expect(report).toContain('Snapshot hash: fe-');
    expect(report).toContain('Calculated ');
    expect(report).toContain(`Engine v${ENGINE_VERSION}`);

    // Forbidden language: no broker commission / co-op text, no approval
    // or "guaranteed affordable" language. ("approval" as a noun appears
    // only inside the "not an offer, approval or affordability
    // assessment" disclaimer — assert on the word "approved" instead.)
    expect(report.toLowerCase()).not.toContain('commission');
    expect(report.toLowerCase()).not.toContain('co-op');
    expect(report.toLowerCase()).not.toContain('co-op'.replace('-', ' '));
    expect(report).not.toMatch(/\bapproved\b/i);
    expect(report).not.toMatch(/guaranteed/i);
    expect(report).not.toMatch(/guaranteed affordable/i);
  });

  it('deposit milestones come from the parsed live deposit lines (no invented amounts)', () => {
    const plans = parseDepositLines(NGT_DEPOSIT_LINES).plans;
    // Four alternative schedules (one per collection) are NEVER summed:
    // without a selection there is no combined total and no milestone is
    // applied — the $370,000 sum of all four was the old, misleading total.
    const unselected = buildDepositMilestones(plans, D(559990), '2026-11-06');
    expect(unselected.alternativePlans).toBe(true);
    expect(unselected.milestones).toHaveLength(0);
    expect(unselected.totalCents).toBeNull();
    expect(unselected.totalKnown).toBe(false);
    expect(unselected.perPlanTotals).toEqual([
      { label: 'Back-to-Back Towns', totalCents: D(70000) },
      { label: 'Dual Frontage & Street Towns', totalCents: D(80000) },
      { label: "30' Detached", totalCents: D(100000) },
      { label: "37' Detached", totalCents: D(120000) },
    ]);
    expect(unselected.warnings.join(' ')).toMatch(/different deposit schedule/i);

    // With a collection picked, only that plan's schedule is applied.
    const selected = buildDepositMilestones(plans, D(559990), '2026-11-06', "30' Detached");
    expect(selected.selectedPlanLabel).toBe("30' Detached");
    expect(selected.totalCents).toBe(D(100000));
    expect(selected.totalKnown).toBe(true);
    expect(selected.milestones.length).toBeGreaterThan(0);
    // Every milestone amount is either a published figure or null — never guessed.
    for (const m of selected.milestones) {
      expect(m.amountCents === null || (typeof m.amountCents === 'number' && m.amountCents > 0)).toBe(true);
    }
    expect(selected.milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0)).toBe(D(100000));
  });

  it('zero plans is unknown, never a $0 deposit total', () => {
    const { milestones, totalCents, totalKnown } = buildDepositMilestones([], D(559990), null);
    expect(milestones).toHaveLength(0);
    expect(totalCents).toBeNull();
    expect(totalKnown).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// (e) Provider configuration, service selector, consent enforcement, SEO.
// ---------------------------------------------------------------------------
//
// Provider facts are verified (business card + independent FSRA check,
// 2026-11-06) and live in a single config source (lib/finance-provider.ts).
// These tests assert the config values, the form's service selector and
// commercial handling, server-side consent enforcement in the route, and
// the hub's SEO metadata. Live HTTP checks (no-consent 400, valid 201
// with service/propertyType stored, dedup 200) run in the smoke script
// ~/workspace/findle-finance/smoke_intro_requests.py against a local
// production build — vitest here never submits anything.

import {
  FINANCE_DISCLOSURE_VERSION,
  FINANCE_PROVIDER,
  INTRODUCTIONS_ENABLED,
  MORTGAGE_SERVICE_OPTIONS,
  PROVIDER_DISCLOSURE,
  PROVIDER_RECIPIENT,
} from '../lib/finance-provider';

const PROVIDER_PATH = path.resolve(__dirname, '../lib/finance-provider.ts');
const INTRO_FORM_PATH = path.resolve(
  __dirname,
  '../app/components/finance/IntroductionRequestForm.tsx',
);
const INTRO_ROUTE_PATH = path.resolve(__dirname, '../app/api/finance/intro-requests/route.ts');
const HUB_PATH = path.resolve(__dirname, '../app/finance/page.tsx');
const TEST_PAGE_PATH = path.resolve(__dirname, '../app/finance/test-my-purchase/page.tsx');
const LLMS_PATH = path.resolve(__dirname, '../public/llms.txt');
const MIGRATION_003_PATH = path.resolve(
  __dirname,
  '../supabase/migrations/finance/003_intro_consent_columns.sql',
);
const MIGRATION_004_PATH = path.resolve(
  __dirname,
  '../supabase/migrations/finance/004_intro_service_columns.sql',
);

describe('provider configuration (verified 2026-11-06)', () => {
  it('introductions are enabled and the provider facts match the verified card', () => {
    expect(INTRODUCTIONS_ENABLED).toBe(true);
    expect(PROVIDER_RECIPIENT).toBe('mortgage-alliance');
    expect(FINANCE_PROVIDER.brokerageLegalName).toBe('Mortgage Alliance Company of Canada Inc.');
    expect(FINANCE_PROVIDER.brokerageTradingName).toBe('Mortgage Alliance');
    expect(FINANCE_PROVIDER.brokerageLicence).toBe('10530');
    expect(FINANCE_PROVIDER.representativeName).toBe('Nidhi Sharma');
    expect(FINANCE_PROVIDER.representativeRole).toBe('Mortgage Agent Level 2');
    expect(FINANCE_PROVIDER.phone).toBe('437-580-0999');
    expect(FINANCE_PROVIDER.email).toBe('finance@findle.global');
    expect(FINANCE_PROVIDER.website).toBe('mortgagealliance.com/NidhiSharma');
    expect(FINANCE_PROVIDER.address).toBe('1410 - 5140 Yonge Street, Toronto, ON M2N 6L7');
    expect(FINANCE_PROVIDER.verifiedOn).toBe('2026-11-06');
  });

  it('personal agent licence number is NOT on file — never invented', () => {
    expect(FINANCE_PROVIDER.agentLicenceNumber).toBeNull();
    const src = fs.readFileSync(PROVIDER_PATH, 'utf8');
    expect(src).not.toMatch(/agentLicenceNumber:\s*'[0-9]/);
  });

  it('service options are exactly the ten Sam stated, in order (Nov 6 nine + First-Time Buyer, Sam Nov 27)', () => {
    expect([...MORTGAGE_SERVICE_OPTIONS]).toEqual([
      'Purchase',
      'Renewal',
      'Refinance',
      'Debt Consolidation',
      'First-Time Buyer',
      'Self-Employed',
      'New to Canada',
      'Home Renovation',
      'Investment',
      'Commercial',
    ]);
  });

  it('disclosure states the intermediary role, the provider disclosure documents, and the compensation line', () => {
    expect(PROVIDER_DISCLOSURE).toContain('Mortgage Alliance acts as an intermediary connecting borrowers with lenders');
    expect(PROVIDER_DISCLOSURE).toContain('You will receive Mortgage Alliance\u2019s own disclosure documents before proceeding.');
    expect(PROVIDER_DISCLOSURE).toContain('Your mortgage professional will explain how they are compensated.');
    expect(PROVIDER_DISCLOSURE).toContain('FSRA Mortgage Brokerage Licence #10530');
    expect(PROVIDER_DISCLOSURE).toContain(
      'Only your name, email, phone, project reference and the mortgage service and property type you selected are shared',
    );
    expect(PROVIDER_DISCLOSURE).toContain(
      'Findle and Sam Sharma Realty do not receive a referral fee or other benefit for these introductions.',
    );
    expect(FINANCE_DISCLOSURE_VERSION).toBe('mortgage-alliance-v3');
  });

  it('no commission / co-op wording anywhere in the provider config, the form, or the hub', () => {
    for (const p of [PROVIDER_PATH, INTRO_FORM_PATH, HUB_PATH]) {
      const src = fs.readFileSync(p, 'utf8');
      expect(src).not.toMatch(/commission/i);
      expect(src).not.toMatch(/co-op/i);
    }
  });
});

describe('introduction form — service selector + commercial handling', () => {
  const formSource = fs.readFileSync(INTRO_FORM_PATH, 'utf8');

  it('renders the service selector from the provider options and a property-type radio', () => {
    expect(formSource).toContain('MORTGAGE_SERVICE_OPTIONS');
    expect(formSource).toContain('What do you need help with?');
    expect(formSource).toContain('Property type');
    expect(formSource).toContain("'residential'");
    expect(formSource).toContain("'commercial'");
    expect(formSource).toContain("service: INTRODUCTIONS_ENABLED ? service : undefined");
    expect(formSource).toContain("propertyType: INTRODUCTIONS_ENABLED ? propertyType : undefined");
  });

  it('commercial property shows the residential-estimates-do-not-apply notice', () => {
    expect(formSource).toContain('do not apply to commercial purchases');
    expect(formSource).toContain('No commercial rates, products or estimates are shown or implied.');
  });

  it('the disclosure block names the provider, licence and contact', () => {
    expect(formSource).toContain('PROVIDER_DISCLOSURE');
    expect(formSource).toContain('Request a mortgage introduction');
    expect(formSource).toContain('FSRA Brokerage Licence #10530');
  });
});

describe('intro-requests route — server-side consent + service labels', () => {
  const routeSource = fs.readFileSync(INTRO_ROUTE_PATH, 'utf8');

  it('rejects submissions without service consent — no row is created', () => {
    expect(routeSource).toContain('b.contactConsent !== true');
    expect(routeSource).toContain('Service-contact permission is required to send a request.');
  });

  it('stores both consent choices with a server timestamp and the disclosure version from config', () => {
    expect(routeSource).toContain('contact_consent: true');
    expect(routeSource).toContain('marketing_consent: marketingConsent');
    expect(routeSource).toContain('consent_at: new Date().toISOString()');
    expect(routeSource).toContain('FINANCE_DISCLOSURE_VERSION');
    expect(fs.readFileSync(MIGRATION_003_PATH, 'utf8')).toContain('contact_consent boolean NOT NULL DEFAULT false');
    expect(fs.readFileSync(MIGRATION_003_PATH, 'utf8')).toContain('consent_at timestamptz');
  });

  it('validates the service + property type against the provider options and stores them', () => {
    expect(routeSource).toContain('MORTGAGE_SERVICE_OPTIONS');
    expect(routeSource).toContain('PROPERTY_TYPE_OPTIONS');
    expect(routeSource).toContain('Unknown mortgage service.');
    expect(routeSource).toContain('Unknown property type.');
    expect(routeSource).toContain('service,');
    expect(routeSource).toContain('property_type: propertyType,');
    expect(fs.readFileSync(MIGRATION_004_PATH, 'utf8')).toContain('ADD COLUMN IF NOT EXISTS service text');
    expect(fs.readFileSync(MIGRATION_004_PATH, 'utf8')).toContain('ADD COLUMN IF NOT EXISTS property_type text');
  });
});

describe('finance hub SEO (Sam standing rule: SEO-friendly + AI-intelligent)', () => {
  const hubSource = fs.readFileSync(HUB_PATH, 'utf8');

  it('title ≤ 60 chars, description ≤ 155 chars, self-referencing canonical, exactly one H1', () => {
    const title = /title:\s*'([^']+)'/.exec(hubSource)?.[1] ?? '';
    const desc = /description:\s*\n?\s*'([^']+)'/.exec(hubSource)?.[1] ?? '';
    expect(title.length).toBeGreaterThan(0);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(desc.length).toBeGreaterThan(0);
    expect(desc.length).toBeLessThanOrEqual(155);
    expect(hubSource).toContain("canonical: 'https://www.findle.global/finance'");
    expect((hubSource.match(/<h1/g) ?? []).length).toBe(1);
  });

  it('test-my-purchase is indexable with self-canonical (Dec 21, 2026)', () => {
    const src = fs.readFileSync(TEST_PAGE_PATH, 'utf8');
    expect(src).not.toContain('robots: { index: false');
    expect(src).toContain(
      "canonical: 'https://www.findle.global/finance/test-my-purchase'",
    );
  });

  it('hub has a Get mortgage help entry point and links /finance/mortgages consistently', () => {
    expect(hubSource).toContain('Get mortgage help');
    expect(hubSource).toContain("href: '#mortgage-help'");
    expect(hubSource).toContain('id="mortgage-help"');
    expect(hubSource).toContain('href="/finance/mortgages"');
  });

  it('llms.txt lists the /finance hub and its data sources', () => {
    const llms = fs.readFileSync(LLMS_PATH, 'utf8');
    expect(llms).toContain('https://www.findle.global/finance');
    expect(llms).toContain('FSRA Brokerage Licence');
    expect(llms).toContain('#10530');
  });
});

// ---------------------------------------------------------------------------
// (e) Licence display + automated provider delivery — go-live round 2026-11-06
// ---------------------------------------------------------------------------

describe('licence display on all Finance public surfaces + delivery job', () => {
  const HUB_PATH = path.resolve(__dirname, '../app/finance/page.tsx');
  const VERTICAL_PATH = path.resolve(__dirname, '../app/finance/mortgages/page.tsx');
  const PROVIDER_PATH = path.resolve(__dirname, '../lib/finance-provider.ts');
  const DELIVERY_SCRIPT = path.resolve(__dirname, '../finance_intro_delivery.py');
  const MIGRATION_005 = path.resolve(
    __dirname,
    '../supabase/migrations/finance/005_intro_delivery_columns.sql',
  );

  it('FSRA Brokerage Licence #10530 is visible on /finance, the intro form and /finance/mortgages', () => {
    // Single source of truth: lib/finance-provider.ts holds '10530'.
    const provider = fs.readFileSync(PROVIDER_PATH, 'utf8');
    expect(provider).toContain("brokerageLicence: '10530'");
    // No personal agent licence number is on file — it must stay null,
    // never invented.
    expect(provider).toContain('agentLicenceNumber: null');

    // /finance hub renders the licence from the provider config.
    const hub = fs.readFileSync(HUB_PATH, 'utf8');
    expect(hub).toContain('FINANCE_PROVIDER.brokerageLicence');
    expect(hub).toContain('FSRA Mortgage Brokerage');

    // Intro form disclosure + consent checkbox carry the licence.
    const form = fs.readFileSync(FORM_PATH, 'utf8');
    expect(form).toContain('FSRA Brokerage Licence #10530');
    expect(form).toContain('PROVIDER_DISCLOSURE');

    // /finance/mortgages vertical names the provider + licence (/FindleFinance 301s here).
    const vertical = fs.readFileSync(VERTICAL_PATH, 'utf8');
    expect(vertical).toContain('FINANCE_PROVIDER');
    expect(vertical).toContain('FSRA Mortgage Brokerage');
    expect(vertical).toContain('FINANCE_PROVIDER.brokerageLicence');
    // The vertical must not claim a personal licence number.
    expect(vertical).not.toMatch(/Agent Licence #[A-Z0-9]/);
  });

  it('delivery job exists, targets only provider introductions, sends permitted fields only', () => {
    const script = fs.readFileSync(DELIVERY_SCRIPT, 'utf8');
    // Only received mortgage-alliance rows are picked up; general
    // enquiries never go to the provider.
    expect(script).toContain("status=eq.received&recipient=eq.mortgage-alliance");
    expect(script).toContain('finance@findle.global');
    // One email per request; already-delivered/failed rows are skipped.
    expect(script).toContain("row.get(\"status\") != \"received\"");
    // Success flips to delivered with a timestamp; failure flips to
    // failed with the error recorded, never silently dropped.
    expect(script).toContain('"status": "delivered"');
    expect(script).toContain('"status": "failed"');
    expect(script).toContain('delivery_error');
    expect(script).toContain('delivered_at');
    // Test rows are marked TEST in subject and body.
    expect(script).toContain('[TEST] Findle Finance introduction request');
    expect(script).toContain('TEST — please ignore this message.');
    // Sends via the Gmail CLI, from the Findle mailbox
    // (connect@findle.global). Sam approved the sender switch from
    // realty@samsharma.homes on Nov 9, 2026; that switch added the
    // --account flag between "gmail" and "+send", so the pre-switch
    // contiguous pattern 'hatch_gws_cli", "gmail", "+send"' no longer
    // matches the script. These assertions pin the approved invocation.
    expect(script).toContain('hatch_gws_cli", "gmail",');
    expect(script).toContain('"--account", CONNECT_ACCOUNT_ID, "+send"');
    expect(script).toContain(
      'CONNECT_ACCOUNT_ID = "e81b007b18834ce1a5859946b5f3fc40"',
    );
    // Migration 005 adds the delivery columns the job writes.
    const migration = fs.readFileSync(MIGRATION_005, 'utf8');
    expect(migration).toContain('delivered_at timestamptz');
    expect(migration).toContain('delivery_error text');
  });
});
