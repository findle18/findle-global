// Lead-form filter (Dec 11 2026 "Deploy both"): resolution + filtering.
import { describe, expect, it } from 'vitest';
import {
  LEAD_FORM_FILTER_OPTIONS, leadFormOf, matchesLeadFormFilter, parseLeadForm,
} from '../lib/crm-lead-form';

describe('parseLeadForm', () => {
  it('parses sync source strings', () => {
    expect(parseLeadForm('Meta Ads – Brampton & Caledon Leads')).toBe('Brampton & Caledon Leads');
    expect(parseLeadForm('Meta Organic – GTA Resale Homes Leads')).toBe('GTA Resale Homes Leads');
    expect(parseLeadForm('Lead form: GTA Resale Homes Leads')).toBe('GTA Resale Homes Leads');
    expect(parseLeadForm('Meta Ads – Caledon Leads')).toBe('Caledon Leads');
    // Longer name wins: 'Caledon Leads' is a substring of this one.
    expect(parseLeadForm('Meta Ads – Brampton & Caledon Leads')).toBe('Brampton & Caledon Leads');
  });
  it('never guesses other sources', () => {
    expect(parseLeadForm('Meta Ads')).toBeNull();
    expect(parseLeadForm('South Cal Caledon New Leads Campaign')).toBeNull();
    expect(parseLeadForm('')).toBeNull();
    expect(parseLeadForm(null)).toBeNull();
    expect(parseLeadForm(undefined)).toBeNull();
  });
});

describe('leadFormOf', () => {
  it('prefers the linked lead row over contact source', () => {
    expect(leadFormOf('Meta Ads – GTA Resale Homes Leads',
      { lead_form: 'Brampton & Caledon Leads', source: null })).toBe('Brampton & Caledon Leads');
  });
  it('falls back to lead source, then contact source', () => {
    expect(leadFormOf(null, { lead_form: null, source: 'Meta Ads – GTA Resale Homes Leads' }))
      .toBe('GTA Resale Homes Leads');
    expect(leadFormOf('Meta Ads – Brampton & Caledon Leads', null))
      .toBe('Brampton & Caledon Leads');
    expect(leadFormOf('website', { lead_form: null, source: 'website' })).toBeNull();
  });
});

describe('matchesLeadFormFilter', () => {
  const rows = [
    { name: 'a', form: leadFormOf(null, { lead_form: 'Brampton & Caledon Leads' }) },
    { name: 'b', form: leadFormOf(null, { lead_form: 'GTA Resale Homes Leads' }) },
    { name: 'c', form: leadFormOf('website', null) },
    { name: 'd', form: leadFormOf('Meta Ads', null) },
    { name: 'e', form: leadFormOf(null, { lead_form: 'Caledon Leads' }) },
  ];
  const pick = (f: Parameters<typeof matchesLeadFormFilter>[0]) =>
    rows.filter((r) => matchesLeadFormFilter(f, r.form)).map((r) => r.name);
  it('filters each option exactly', () => {
    expect(pick('')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(pick('Brampton & Caledon Leads')).toEqual(['a']);
    expect(pick('GTA Resale Homes Leads')).toEqual(['b']);
    expect(pick('Caledon Leads')).toEqual(['e']);
    expect(pick('other')).toEqual(['c', 'd']);
  });
  it('exposes All / all three forms / Other sources', () => {
    expect(LEAD_FORM_FILTER_OPTIONS.map((o) => o.label)).toEqual([
      'All lead forms', 'Brampton & Caledon Leads', 'GTA Resale Homes Leads',
      'Caledon Leads', 'Other sources',
    ]);
  });
});
