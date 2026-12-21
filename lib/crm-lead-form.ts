// Lead-form filter (Sam, Dec 11 2026 "Deploy both").
// Meta lead forms land in public.leads with lead_form/source_sheet written
// by meta-leads-sync.py. CRM contacts link to leads via lead_id, so the
// form is resolved through that link; contact.source is the fallback for
// contacts seeded before the columns existed. Anything that does not
// resolve to one of the known forms is "Other sources" — never guessed.
// Order matters (Dec 19 2026): 'Caledon Leads' is a substring of
// 'Brampton & Caledon Leads', so the longer name must match first.

export const LEAD_FORMS = [
  'Brampton & Caledon Leads',
  'GTA Resale Homes Leads',
  'Caledon Leads',
] as const;

export type LeadForm = (typeof LEAD_FORMS)[number];
export type LeadFormFilter = '' | LeadForm | 'other';

export const LEAD_FORM_FILTER_OPTIONS: { value: LeadFormFilter; label: string }[] = [
  { value: '', label: 'All lead forms' },
  { value: 'Brampton & Caledon Leads', label: 'Brampton & Caledon Leads' },
  { value: 'GTA Resale Homes Leads', label: 'GTA Resale Homes Leads' },
  { value: 'Caledon Leads', label: 'Caledon Leads' },
  { value: 'other', label: 'Other sources' },
];

/** Parse a known lead form out of a source/notes string, or null. */
export function parseLeadForm(text: string | null | undefined): LeadForm | null {
  if (!text) return null;
  for (const form of LEAD_FORMS) {
    if (text.includes(form)) return form;
  }
  return null;
}

export type LeadFormFacts = {
  lead_form?: string | null;
  source_sheet?: string | null;
  source?: string | null;
};

/** Resolve the lead form for a contact: linked lead row first, then the
 *  contact's own source string. Null = other/unknown source. */
export function leadFormOf(
  contactSource: string | null | undefined,
  lead: LeadFormFacts | null | undefined,
): LeadForm | null {
  return (
    parseLeadForm(lead?.lead_form) ||
    parseLeadForm(lead?.source) ||
    parseLeadForm(contactSource)
  );
}

export function matchesLeadFormFilter(
  filter: LeadFormFilter,
  form: LeadForm | null,
): boolean {
  if (!filter) return true;
  if (filter === 'other') return form === null;
  return form === filter;
}
