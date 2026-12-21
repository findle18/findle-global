// lib/finance-events.ts — minimal client-side Findle Finance event log.
//
// localStorage-backed only. No network, no third-party analytics, no
// financial values ever recorded. Events carry coarse metadata only:
// entry surface, pilot status, completeness category, engine version.
// Read with readFinanceEvents() (newest first); the log is capped at
// 200 entries so it cannot grow without bound on a shared device.

export type FinanceEventName =
  | 'finance_hub_view'
  | 'purchase_test_started'
  | 'purchase_test_completed'
  | 'finance_plan_saved'
  | 'finance_comparison_completed'
  | 'closing_readiness_viewed'
  | 'planning_report_downloaded'
  | 'introduction_requested'
  | 'introduction_delivered'
  | 'introduction_failed';

export const FINANCE_EVENTS: FinanceEventName[] = [
  'finance_hub_view',
  'purchase_test_started',
  'purchase_test_completed',
  'finance_plan_saved',
  'finance_comparison_completed',
  'closing_readiness_viewed',
  'planning_report_downloaded',
  'introduction_requested',
  'introduction_delivered',
  'introduction_failed',
];

/** Coarse metadata only — never a price, deposit, rate, date or balance. */
export interface FinanceEventMeta {
  /** Where the event fired: 'hub' | 'test-my-purchase' | 'my-move' | 'comparison' | 'directory' | 'ask'. */
  surface?: string;
  /** Whether the project is in the finance pilot (lib/finance-pilot.ts). */
  pilot?: boolean;
  /** Completeness category from the engine: 'complete' | 'partial' | 'incomplete'. */
  completeness?: string;
  /** Engine version stamp, e.g. '1.0.0'. */
  engineVersion?: string;
  /** Step reached in the Test My Purchase flow (1–4), when relevant. */
  step?: number;
  /** Non-identifying plan count bucket, e.g. '0' | '1' | '2+'. */
  planCount?: string;
}

export interface FinanceEvent {
  event: FinanceEventName;
  at: string;
  meta: FinanceEventMeta;
}

const STORAGE_KEY = 'findle_finance_events';
const MAX_EVENTS = 200;

export function logFinanceEvent(event: FinanceEventName, meta: FinanceEventMeta = {}): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const existing: FinanceEvent[] = raw ? JSON.parse(raw) : [];
    const next = [
      { event, at: new Date().toISOString(), meta },
      ...(Array.isArray(existing) ? existing : []),
    ].slice(0, MAX_EVENTS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Event logging must never break the flow it measures.
  }
}

export function readFinanceEvents(): FinanceEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as FinanceEvent[]) : [];
  } catch {
    return [];
  }
}
