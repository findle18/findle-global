// lib/enquiry-intent.ts — VIP / enquiry intent carried in the URL (Phase C, §15 L04).
//
// The header "Get VIP Access" used to link to the generic Talk page
// with no intent at all, while project-level VIP buttons open a
// project-specific modal. The intent now travels in the query string
// so the destination knows what the buyer asked for:
//
//   /talk-to-sam?type=vip&project=<project title>&model=<model/collection>
//
// Dec 3, 2026 (Ontario local SEO): "Check availability" cards also
// carry &city=<city name>&slug=<project slug> (+ model=<plan label> on
// plan-verified pages), so the Talk prefill names the exact project in
// the exact city — title alone was ambiguous across duplicate titles.
//
// Only non-sensitive intent travels this way — a project title/slug,
// city and a model/collection name. No names, emails, phone numbers,
// budgets or any client data ever go in the URL. The Talk page reads
// these on mount and prefills its (existing) form state; no form is
// cloned.

export const TALK_REQUEST_TYPES = [
  'showing',
  'consultation',
  'callback',
  'valuation',
  'commercial',
  'mortgage',
  'vip',
] as const;

export type TalkRequestType = (typeof TALK_REQUEST_TYPES)[number];

export function isTalkRequestType(v: string | null | undefined): v is TalkRequestType {
  return typeof v === 'string' && (TALK_REQUEST_TYPES as readonly string[]).includes(v);
}

export interface VipIntent {
  /** Project title as shown on the project page. */
  projectTitle?: string | null;
  /** Project URL slug — disambiguates duplicate titles. */
  projectSlug?: string | null;
  /** City the buyer was browsing (display name). */
  city?: string | null;
  /** Model / collection / plan label where the buyer picked one. */
  model?: string | null;
  /** Request type the buyer chose; defaults to 'vip' for VIP entry points. */
  requestType?: string | null;
}

/**
 * Build a Talk-page URL that preserves VIP intent + project context.
 * No sensitive client data is ever included — only the project title
 * and model/collection the buyer was looking at.
 */
export function vipTalkUrl(intent: VipIntent = {}): string {
  const ps = new URLSearchParams();
  ps.set('type', isTalkRequestType(intent.requestType) ? intent.requestType : 'vip');
  if (intent.projectTitle && intent.projectTitle.trim()) ps.set('project', intent.projectTitle.trim());
  if (intent.projectSlug && intent.projectSlug.trim()) ps.set('slug', intent.projectSlug.trim());
  if (intent.city && intent.city.trim()) ps.set('city', intent.city.trim());
  if (intent.model && intent.model.trim()) ps.set('model', intent.model.trim());
  return `/talk-to-sam?${ps.toString()}`;
}

/** Parse an enquiry intent back out of a query string (Talk page mount). */
export function parseEnquiryIntent(search: string): {
  type: TalkRequestType | null;
  project: string | null;
  projectSlug: string | null;
  city: string | null;
  model: string | null;
} {
  let q: URLSearchParams;
  try {
    q = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  } catch {
    return { type: null, project: null, projectSlug: null, city: null, model: null };
  }
  const clean = (key: string): string | null => {
    const v = q.get(key);
    return v && v.trim() ? v.trim() : null;
  };
  const typeRaw = q.get('type');
  return {
    type: isTalkRequestType(typeRaw) ? typeRaw : null,
    project: clean('project'),
    projectSlug: clean('slug'),
    city: clean('city'),
    model: clean('model'),
  };
}
