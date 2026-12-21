// lib/compare-notice.ts — navigation-surviving compare toast (Phase 3
// defect fix round 2, 2026-11-27).
//
// Why this exists: adding a PROJECT to Compare navigates away immediately
// — the project-page button does window.location.href = /compare?ids=…,
// and the directory / ask "Compare (n)" links are plain hrefs to /compare.
// The in-app notice state in MyFindleClient unmounts with the page, so a
// project toast could never render there. Round 1 only fixed the copy,
// not the delivery — this is why the project toast was missing while the
// floor-plan toast (which stays on the homepage) worked.
//
// The add surface queues the notice in sessionStorage before navigating;
// /compare takes it on mount and renders it. Floor-plan adds stay on the
// homepage and keep their existing in-page toast — this path never touches
// them. Copy is shared with MyFindleClient.compareAddedNotice so the two
// toasts can never drift apart.

export const COMPARE_NOTICE_KEY = 'findle_compare_notice';
export const DUPLICATE_COMPARE_NOTICE = 'Already in your comparison.';
export const COMPARE_FULL_NOTICE =
  'Compare already holds 3 homes, so nothing was replaced. Remove one in the tray, then add this home.';

// A queued notice older than this is stale (ticked, browsed for a while,
// then opened /compare) and is dropped silently instead of shown late.
export const COMPARE_NOTICE_MAX_AGE_MS = 5 * 60 * 1000;

export type CompareNoticeKind = 'project' | 'floor plan';

// One copy source for every "added to compare" toast, in-page or after a
// navigation. countAfter is the tray size once the item is in.
export function compareAddedNoticeText(kind: CompareNoticeKind, countAfter: number): string {
  if (countAfter >= 2) {
    return `Added to compare. Two ${kind}s ready — open Compare to view them side by side.`;
  }
  return `Added to compare. Pick a second ${kind} to compare side by side.`;
}

export interface CompareNoticeStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStore(): CompareNoticeStore | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch {
    // Storage unavailable (SSR, private mode) — no toast, never a crash.
  }
  return null;
}

// Queue a notice for the NEXT /compare visit. Overwrites any earlier
// queued notice — the latest add is the one the buyer just made.
export function queueCompareNotice(
  text: string,
  store: CompareNoticeStore | null = defaultStore(),
): void {
  if (!store) return;
  try {
    store.setItem(COMPARE_NOTICE_KEY, JSON.stringify({ text, at: Date.now() }));
  } catch {
    // Never break the add flow over a toast.
  }
}

// Take the queued notice for display. Consumes it, so a refresh or a
// later unrelated /compare visit never shows it again. Stale or malformed
// entries are dropped silently.
export function takeCompareNotice(
  store: CompareNoticeStore | null = defaultStore(),
): string | null {
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(COMPARE_NOTICE_KEY);
  } catch {
    return null;
  }
  try {
    store.removeItem(COMPARE_NOTICE_KEY);
  } catch {
    // Already gone — nothing to consume.
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { text?: unknown; at?: unknown };
    if (typeof parsed.text !== 'string' || !parsed.text) return null;
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > COMPARE_NOTICE_MAX_AGE_MS) {
      return null;
    }
    return parsed.text;
  } catch {
    return null;
  }
}
