// Findle Agent Mentoring Programme — waitlist validation (Dec 25, 2026).
// Landing + waitlist only: no enrolment, no pricing, no charge, no send.
// Sam approved the preview ("Looks good", Dec 25, 2026); cohort dates,
// pricing and Stripe stay gated until he decides.

export const MENTORING_TRACKS = ['new-agent', 'pre-con-pro', 'team-leader'] as const;
export type MentoringTrack = (typeof MENTORING_TRACKS)[number];

export const MENTORING_TRACK_LABELS: Record<MentoringTrack, string> = {
  'new-agent': 'New Agent',
  'pre-con-pro': 'Pre-Con Pro',
  'team-leader': 'Team Leader',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateMentoringWaitlist(input: {
  name?: unknown;
  email?: unknown;
  track?: unknown;
  brokerage?: unknown;
  website?: unknown;
  contactConsent?: unknown;
  marketingConsent?: unknown;
}):
  | {
      ok: true;
      spam: boolean;
      name: string;
      email: string;
      track: MentoringTrack;
      brokerage: string;
      contactConsent: boolean;
      marketingConsent: boolean;
    }
  | { ok: false; error: string } {
  // Honeypot: silent success, nothing stored (spam rule).
  if (typeof input.website === 'string' && input.website.trim())
    return {
      ok: true,
      spam: true,
      name: '',
      email: '',
      track: 'new-agent',
      brokerage: '',
      contactConsent: false,
      marketingConsent: false,
    };
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase().slice(0, 200) : '';
  const track = (MENTORING_TRACKS as readonly string[]).includes(input.track as string)
    ? (input.track as MentoringTrack)
    : 'new-agent';
  const brokerage =
    typeof input.brokerage === 'string' ? input.brokerage.trim().slice(0, 160) : '';
  // Separate unticked boxes — service contact REQUIRED, marketing
  // OPTIONAL. Consent is never defaulted true (CASL Phase 2 rule).
  const contactConsent = input.contactConsent === true;
  const marketingConsent = input.marketingConsent === true;
  if (!name) return { ok: false, error: 'Your name is required.' };
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'A valid email is required.' };
  if (!contactConsent)
    return {
      ok: false,
      error: 'Please tick the required box so we may contact you about the waitlist.',
    };
  return { ok: true, spam: false, name, email, track, brokerage, contactConsent, marketingConsent };
}
