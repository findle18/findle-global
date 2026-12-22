// lib/signup-funnel.ts — Move 1 signup funnel (Dec 10, 2026, preview).
//
// One href builder for every "Create free account" CTA so the signup
// route (?mode=signup, verified in app/sign-in/page.tsx) and the
// return path (`next`, validated same-site there) stay consistent.
// `source` is a coarse surface label only (header/save-prompt/…) —
// never an email, name, or any client data.

export const GUEST_SAVE_EVENT = 'findle:guest-save';

export type SignupSource =
  | 'header'
  | 'header-menu'
  | 'save-prompt'
  | 'alert-prompt'
  | 'shortlist'
  | 'project'
  | 'hst-banner';

export function signupHref(next: string, source: SignupSource): string {
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/my-move';
  return `/sign-in?mode=signup&next=${encodeURIComponent(safeNext)}&src=${source}`;
}

/** Announce a signed-out save so GuestSavePrompt can offer an account.
 *  The save itself already happened on-device; this never blocks it. */
export function announceGuestSave(source: string): void {
  try {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(GUEST_SAVE_EVENT, { detail: { source } }));
  } catch {
    // A prompt must never break saving.
  }
}

/** Phase 2: never two prompts at once — first prompt to claim wins. */
export function claimPrompt(): boolean {
  try {
    const w = window as unknown as { __findlePromptOpen?: boolean };
    if (w.__findlePromptOpen) return false;
    w.__findlePromptOpen = true;
    return true;
  } catch { return true; }
}
export function releasePrompt(): void {
  try { (window as unknown as { __findlePromptOpen?: boolean }).__findlePromptOpen = false; } catch {}
}
