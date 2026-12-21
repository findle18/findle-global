// Findle Security Phase 2 — consent capture logic (Dec 20, 2026).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  CONSENT_TEXT_VERSION,
  consentLedgerFields,
  impliedConsentUntil,
  insertWithConsentFallback,
  isMissingColumnError,
  parseConsent,
  stripConsentLedger,
} from '../lib/consent-capture';
import { validateWaitlist } from '../lib/crm-workspace';
import { validateToolLead } from '../lib/seo-phase3';
import { gibberishNameScore } from '../lib/finance-spam-guard';
import { validateIntakePayload } from '../lib/mortgage-intake';

describe('parseConsent', () => {
  it('only literal true counts; marketing never inferred', () => {
    expect(parseConsent({ contactConsent: true })).toEqual({ contactConsent: true, marketingConsent: false });
    expect(parseConsent({ contactConsent: 'true', marketingConsent: 1 })).toEqual({ contactConsent: false, marketingConsent: false });
    expect(parseConsent(null)).toEqual({ contactConsent: false, marketingConsent: false });
    expect(parseConsent({ marketingConsent: true })).toEqual({ contactConsent: false, marketingConsent: true });
  });
});

describe('consentLedgerFields', () => {
  const now = new Date('2026-12-20T12:00:00.000Z');
  it('marketing timestamp only when marketing ticked', () => {
    const f = consentLedgerFields({ source: 'pricing_waitlist', contactConsent: true, marketingConsent: false, now });
    expect(f.marketing_consent_at).toBeNull();
    expect(f.consent_source).toBe('pricing_waitlist');
    expect(f.consent_text_version).toBe(CONSENT_TEXT_VERSION);
    expect(f.consent_channels).toEqual(['email']);
    expect(f.implied_consent_until).toBe('2027-06-20T12:00:00.000Z');
  });
  it('phone channel only with phone + service consent', () => {
    expect(consentLedgerFields({ source: 'x', contactConsent: true, marketingConsent: true, hasPhone: true, now }).consent_channels)
      .toEqual(['email', 'phone']);
    expect(consentLedgerFields({ source: 'x', contactConsent: false, marketingConsent: true, hasPhone: true, now }).consent_channels)
      .toEqual(['email']);
  });
  it('no implied window without service consent', () => {
    expect(consentLedgerFields({ source: 'x', contactConsent: false, marketingConsent: true, now }).implied_consent_until).toBeNull();
  });
  it('implied +6 months clamps month end', () => {
    expect(impliedConsentUntil(new Date('2026-08-31T00:00:00.000Z'))).toBe('2027-02-28T00:00:00.000Z');
    expect(impliedConsentUntil(new Date('2026-12-20T00:00:00.000Z'))).toBe('2027-06-20T00:00:00.000Z');
  });
});

describe('pre-migration fallback', () => {
  it('detects missing-column errors only', () => {
    expect(isMissingColumnError({ code: 'PGRST204', message: "Could not find the 'consent_source' column" })).toBe(true);
    expect(isMissingColumnError({ code: '42703', message: 'column x does not exist' })).toBe(true);
    expect(isMissingColumnError({ code: '23505', message: 'duplicate key' })).toBe(false);
    expect(isMissingColumnError(null)).toBe(false);
  });
  it('strips ledger columns but keeps consent flags', () => {
    const row = stripConsentLedger({
      email: 'a@b.com', contact_consent: true, marketing_consent: false,
      consent_at: 't', marketing_consent_at: null, consent_source: 'x',
      consent_text_version: 'v', consent_channels: ['email'], implied_consent_until: 'u',
    });
    expect(row).toEqual({ email: 'a@b.com', contact_consent: true, marketing_consent: false });
  });
  it('retries once without ledger columns on missing-column error', async () => {
    const seen: Record<string, unknown>[] = [];
    const res = await insertWithConsentFallback(
      { email: 'a@b.com', contact_consent: true, consent_source: 'x' },
      async (row) => {
        seen.push(row);
        return seen.length === 1
          ? { error: { code: 'PGRST204', message: "Could not find the 'consent_source' column of 'leads' in the schema cache" } }
          : { error: null };
      },
    );
    expect(res.error).toBeNull();
    expect(res.usedFallback).toBe(true);
    expect(seen[1]).toEqual({ email: 'a@b.com', contact_consent: true });
  });
  it('does not retry other errors', async () => {
    let calls = 0;
    const res = await insertWithConsentFallback({ email: 'a@b.com' }, async () => {
      calls += 1;
      return { error: { code: '23505', message: 'duplicate key' } };
    });
    expect(calls).toBe(1);
    expect(res.usedFallback).toBe(false);
  });
});

describe('pricing waitlist consent', () => {
  it('rejects without required box; marketing optional', () => {
    expect(validateWaitlist({ name: 'A', email: 'a@b.com' }).ok).toBe(false);
    const v = validateWaitlist({ name: 'A', email: 'a@b.com', contactConsent: true });
    expect(v.ok && v.marketingConsent).toBe(false);
    const route = readFileSync('app/api/pricing-waitlist/route.ts', 'utf8');
    expect(route).not.toContain('contact_consent: true');
    expect(route).toContain('contact_consent: v.contactConsent');
  });
});

describe('tool capture split', () => {
  const good = { tool: 'price-change-tracker', name: 'Priya Shah', email: 'priya@example.com', phone: '905-555-1234', city: 'Brampton' };
  it('service required, marketing separate', () => {
    expect(validateToolLead(good, gibberishNameScore).ok).toBe(false);
    const r = validateToolLead({ ...good, contactConsent: true }, gibberishNameScore);
    expect(r.ok && r.lead.marketingConsent).toBe(false);
    const r2 = validateToolLead({ ...good, contactConsent: true, marketingConsent: true }, gibberishNameScore);
    expect(r2.ok && r2.lead.marketingConsent).toBe(true);
  });
  it('legacy combined box counts as service only, never marketing', () => {
    const r = validateToolLead({ ...good, consent: true }, gibberishNameScore);
    expect(r.ok && r.lead.contactConsent && !r.lead.marketingConsent).toBe(true);
    const route = readFileSync('app/api/tool-leads/route.ts', 'utf8');
    expect(route).not.toContain('marketing_consent: true');
  });
});

describe('mortgage intake consent', () => {
  const body = {
    firstName: 'Test', lastName: 'Client', email: 't@example.invalid',
    phone: '555-010-0000', firstTimeBuyer: 'yes',
  };
  it('rejects without required box, records flags when ticked', () => {
    expect(validateIntakePayload(body).ok).toBe(false);
    const v = validateIntakePayload({ ...body, contactConsent: true });
    expect(v.ok && v.patch.contact_consent && !v.patch.marketing_consent).toBe(true);
    expect(v.ok && v.patch.marketing_consent_at).toBeNull();
    expect(v.ok && v.patch.consent_source).toBe('mortgage_intake');
  });
});

describe('surface wiring (source checks)', () => {
  it('service-request writes consent columns on leads + service_requests', () => {
    const route = readFileSync('app/api/service-request/route.ts', 'utf8');
    expect(route).toContain('contact_consent: true,\n        marketing_consent: marketingConsent,\n        consent_at: consentAt,');
    expect(route).toContain('...ledger');
  });
  it('five oaks no longer posts to Formspree', () => {
    const page = readFileSync('app/five-oaks/page.tsx', 'utf8');
    expect(page.toLowerCase()).not.toContain('formspree');
    expect(page).toContain('FiveOaksRegisterForm');
  });
  it('sign-up surfaces render unticked boxes + record consent', () => {
    for (const f of ['app/sign-in/page.tsx', 'app/agents/signup/page.tsx', 'app/providers/apply/ProviderApplyClient.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src).toContain('SignupConsentBoxes');
      expect(src).toContain('useState(false)');
      expect(src).toContain('recordSignupConsent');
    }
  });
  it('migration is additive and counsel-flagged', () => {
    const sql = readFileSync('supabase/migrations/20261220_security_phase2_consent.sql', 'utf8');
    expect(sql).toContain('DO NOT APPLY WITHOUT SAM');
    expect(sql).toContain('COUNSEL-CONFIRM');
    expect(sql.toLowerCase()).not.toContain('drop table');
    expect(sql).toContain('create table if not exists public.consent_records');
  });
});
