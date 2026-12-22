// lib/analytics.ts — guarded GA4 custom events (Dec 3, 2026).
//
// GA4 itself is rendered in app/layout.tsx only when
// NEXT_PUBLIC_GA_ID is set. This helper mirrors that gate: with no
// measurement ID configured (or on the server) every call is a no-op,
// so local-SEO instrumentation can never break a page or send data to
// a vendor that is not configured. No new vendor is introduced.
//
// Events (local-SEO rollout):
//   local_seo_landing_view  { city, combo }
//   project_open            { city, project }
//   check_availability_click{ city, project }
//   estimate_cash_click     { city, project }
// Events (Move 1 signup funnel, Dec 10, 2026) — coarse surface/path
// labels only, never email/name/client data:
//   signup_cta_view / signup_cta_click   { source, path }
//   signup_start / signup_complete       { source }
//   save_prompt_shown / save_prompt_clicked   { source?, path }
//   alert_prompt_shown / alert_prompt_clicked { path }
// `project` is the project slug (public URL identity, no client data).

import { sendGAEvent } from '@next/third-parties/google';
import { readConsent } from './consent';

export type AnalyticsEventName =
  | 'local_seo_landing_view'
  | 'project_open'
  | 'check_availability_click'
  | 'estimate_cash_click'
  | 'signup_cta_view'
  | 'signup_cta_click'
  | 'signup_start'
  | 'signup_complete'
  | 'save_prompt_shown'
  | 'save_prompt_clicked'
  | 'alert_prompt_shown'
  | 'alert_prompt_clicked'
  // Batch 3 unified conversion taxonomy (Dec 21, 2026) — see
  // CONVERSION_TAXONOMY + classifyConversion below.
  | 'whatsapp_click'
  | 'call_click'
  | 'pricing_click'
  | 'floorplan_click'
  | 'calculator_click'
  | 'calculator_run'
  | 'save_click'
  | 'compare_click'
  | 'cta_click'
  // Signup Phase 2 (Dec 22, 2026): GA4 standard names + page_type/method, no PII.
  | 'sign_up_start' | 'sign_up' | 'login' | 'save_project'
  | 'alert_created' | 'calculator_complete' | 'lead_form_submit';

export function trackEvent(
  name: AnalyticsEventName,
  params: Record<string, string | number | boolean>,
): void {
  try {
    if (typeof window === 'undefined') return;
    if (!process.env.NEXT_PUBLIC_GA_ID) return;
    // Consent gate (Batch 3): gtag only loads after Accept, and this
    // explicit check keeps every event — including the delegated
    // conversion tracker — silent for declined/undecided visitors.
    if (readConsent() !== 'granted') return;
    // Guard until GoogleAnalytics (app/layout) has initialized gtag:
    // sendGAEvent before init logs a console warning and drops the event.
    const w = window as unknown as { dataLayer?: unknown[] };
    if (!Array.isArray(w.dataLayer)) return;
    sendGAEvent('event', name, params);
  } catch {
    // Analytics must never break the page.
  }
}

// ---------------------------------------------------------------------
// Batch 3 (Dec 21, 2026): unified conversion taxonomy.
//
// One table maps each GA4 event to its first-party counterpart
// (lib/crm-phase2.ts SITE_EVENT_TYPES, emitted by SiteTracker) so the
// two systems report the same funnel under documented names instead
// of drifting. GA4 side is wired by the delegated, consent-gated
// click listener in app/components/ConversionTracker.tsx using the
// pure classifier below — no per-component wiring, no PII: params are
// coarse surface/path/label only, destination query strings (which can
// carry search terms) are never sent, and labels containing an email
// or a long digit run (phone/account-like) are dropped entirely.
// Marking these as GA4 "key events" is a GA4-admin action and still
// needs account access — `conversion: true` is the recommended set.

export interface ConversionSpec {
  /** First-party SITE_EVENT_TYPES name for the same action, if any. */
  firstParty: string | null;
  /** Recommended GA4 key-event (conversion) marking. */
  conversion: boolean;
  description: string;
}

export const CONVERSION_TAXONOMY: Record<string, ConversionSpec> = {
  whatsapp_click: { firstParty: 'finance_cta_click', conversion: true, description: 'WhatsApp deep-link click (wa.me)' },
  call_click: { firstParty: null, conversion: true, description: 'tel: click to Sales' },
  check_availability_click: { firstParty: null, conversion: true, description: 'Check availability / register CTA' },
  pricing_click: { firstParty: 'price_list_download', conversion: true, description: 'Pricing / price-list CTA or download' },
  floorplan_click: { firstParty: 'floor_plan_download', conversion: true, description: 'Floor-plan CTA or download' },
  estimate_cash_click: { firstParty: 'calculator_run', conversion: true, description: 'Cash-needed / estimate CTA' },
  calculator_click: { firstParty: null, conversion: false, description: 'Link into a calculator/tool' },
  calculator_run: { firstParty: 'calculator_run', conversion: true, description: 'Calculate/estimate action inside a tool' },
  save_click: { firstParty: 'project_saved', conversion: true, description: 'Save / favourite a home or project' },
  compare_click: { firstParty: null, conversion: false, description: 'Compare CTA / add-to-compare' },
  cta_click: { firstParty: null, conversion: false, description: 'Four-doors / contextual section CTA' },
  signup_complete: { firstParty: 'vip_registration', conversion: true, description: 'Account created (legacy funnel event)' },
  sign_up: { firstParty: 'vip_registration', conversion: true, description: 'Account created (GA4 standard, Phase 2)' },
  login: { firstParty: null, conversion: false, description: 'Sign-in completed (Phase 2)' },
  save_project: { firstParty: 'project_saved', conversion: true, description: 'Project saved (Phase 2)' },
  alert_created: { firstParty: null, conversion: true, description: 'Alert subscription created (Phase 2)' },
  calculator_complete: { firstParty: 'calculator_run', conversion: true, description: 'Calculator result shown (Phase 2)' },
  lead_form_submit: { firstParty: null, conversion: true, description: 'Lead form submitted (Phase 2)' },
  project_open: { firstParty: 'project_view', conversion: false, description: 'Project card open (existing event)' },
};

export type ConversionSurface = 'precon' | 'resale' | 'rent' | 'finance' | 'site';

export function surfaceForPath(pathname: string): ConversionSurface {
  if (/^\/(mls|my-listings|open-houses)(\/|$)/.test(pathname)) return 'resale';
  if (/^\/rentals(\/|$)/.test(pathname)) return 'rent';
  if (/^\/(finance|tools)(\/|$)/.test(pathname)) return 'finance';
  if (/^\/(directory|projects|cities|pre-construction|specials|developers)(\/|$)/.test(pathname)) return 'precon';
  return 'site';
}

/** Coarse label only; returns '' when the label looks like PII. */
export function sanitizeConversionLabel(raw: string): string {
  const label = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!label) return '';
  if (label.includes('@')) return '';
  if (/\d[\d\s().-]{6,}\d/.test(label)) return ''; // phone/account-like
  return label;
}

export interface ClassifiedConversion {
  name: AnalyticsEventName;
  params: Record<string, string>;
}

const DOOR_DESTINATIONS: Record<string, ConversionSurface> = {
  '/directory': 'precon',
  '/mls': 'resale',
  '/rentals': 'rent',
  '/finance': 'finance',
};

/**
 * Classify one click (href + visible/aria label + current pathname)
 * into the taxonomy, or null when it is not a tracked conversion.
 * Pure and unit-tested; the tracker component supplies DOM values.
 */
export function classifyConversion(input: {
  href: string;
  label: string;
  pathname: string;
}): ClassifiedConversion | null {
  const { pathname } = input;
  if (/^\/(crm|admin|sign-in|sign-up|auth)(\/|$)/.test(pathname)) return null;
  const href = (input.href || '').trim();
  const label = sanitizeConversionLabel(input.label || '');
  const text = label.toLowerCase();
  const destPath = href.startsWith('/') ? href.split(/[?#]/)[0] : '';
  if (/^\/(sign-in|sign-up|auth|crm|admin)(\/|$)/.test(destPath)) return null;
  const base: Record<string, string> = { surface: surfaceForPath(pathname), path: pathname };
  if (label) base.label = label;
  if (destPath) base.destination = destPath;
  const hit = (name: AnalyticsEventName, extra: Record<string, string> = {}) => ({
    name,
    params: { ...base, ...extra },
  });

  if (/wa\.me\/|whatsapp/i.test(href) || /whatsapp/.test(text)) return hit('whatsapp_click');
  if (href.startsWith('tel:')) return hit('call_click');
  if (/floor ?plans?/.test(text) || /floor[-_ ]?plan/i.test(href)) return hit('floorplan_click');
  if (/check availability|register (now|for)|book a (showing|tour|visit)/.test(text)) {
    return hit('check_availability_click');
  }
  if (/price list|pricing|view prices|see prices/.test(text) || /price[-_ ]?list/i.test(href)) {
    return hit('pricing_click');
  }
  if (/cash needed|cash-to-close|estimate (my |your )?cash/.test(text) || destPath.includes('cash-needed')) {
    return hit('estimate_cash_click');
  }
  if (/\bcompare\b|add to compare/.test(text) || destPath === '/compare' || destPath.startsWith('/tools/pre-construction-comparison')) {
    return hit('compare_click');
  }
  if (/^(save|saved|favourite|favorite)\b|save (this|home|project|search)|add to (saved|favourites|favorites)/.test(text)) {
    return hit('save_click');
  }
  if (/calculator/.test(destPath) || (/calculator/.test(text) && destPath)) return hit('calculator_click');
  if (/^(calculate|estimate|check my numbers|run)/.test(text) && surfaceForPath(pathname) === 'finance') {
    return hit('calculator_run');
  }
  if (destPath && DOOR_DESTINATIONS[destPath] && pathname !== destPath) {
    return hit('cta_click', { destination_surface: DOOR_DESTINATIONS[destPath] });
  }
  return null;
}
