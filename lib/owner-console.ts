// Owner Console (Sam approved Dec 25, 2026): monthly home value report
// to consented contacts + seller-intent tagging in CRM.
// CASL: monthly report is a marketing email. Eligibility is ONLY a
// fresh explicit opt-in (marketing_consent=true recorded with wording
// + timestamp) AND not suppressed/opted out, re-checked at send time.
// Legacy no-consent leads are never enrolled. Sending is OFF unless
// OWNER_REPORTS_ENABLED=true (plus CASL address + Resend) — Sam turns
// it on separately; deploying this code sends nothing.
// Estimate: same neighbourhood CMA engine as every listing
// (lib/home-report -> lib/purchase-test): same area/<=2km, never
// citywide, same type, beds/baths +/-1, size +/-35%, withheld under
// 8 comps. Asking basis labelled; sold is VOW sign-in only, never
// emailed. No equity/net-proceeds figure (unknown).

export const OWNER_REPORT_CONSENT_TEXT =
  'Email me a monthly home value report for this home. I understand it is a marketing email, I can unsubscribe anytime, and I may withdraw consent at any time.';
export const OWNER_REPORT_CONSENT_VERSION = '2026-12-25.v1';

export type SellTimeline = '0-3mo' | '3-6mo' | '6-12mo' | 'watching';

export function parseSellTimeline(raw: unknown): SellTimeline {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('ready') || s.includes('0-3') || s.includes('1-3') || s.includes('now')) return '0-3mo';
  if (s.includes('3-6')) return '3-6mo';
  if (s.includes('6-12')) return '6-12mo';
  return 'watching';
}

export interface SellerSignals {
  timeline?: SellTimeline | string | null;
  reportOpens?: number;
  compsViewed?: boolean;
  bookCallTap?: boolean;
  valuationReruns?: number;
  monthlyOptIn?: boolean;
}

/** Deterministic seller-intent score /100 from real signals only. */
export function sellerIntentScore(sig: SellerSignals): number {
  const t = parseSellTimeline(sig.timeline);
  let score = t === '0-3mo' ? 40 : t === '3-6mo' ? 25 : t === '6-12mo' ? 10 : 0;
  if (sig.monthlyOptIn) score += 10;
  score += Math.min(20, Math.max(0, Math.floor(sig.reportOpens ?? 0)) * 7);
  if (sig.compsViewed) score += 15;
  if (sig.bookCallTap) score += 25;
  score += Math.min(20, Math.max(0, Math.floor(sig.valuationReruns ?? 0)) * 10);
  return Math.min(100, score);
}

export function sellerIntentTags(sig: SellerSignals): string[] {
  const tags = [`seller:${parseSellTimeline(sig.timeline)}`];
  if (sig.monthlyOptIn) tags.push('owner:monthly-report');
  if (sellerIntentScore(sig) >= 70) tags.push('seller:hot');
  return tags;
}

/** Merge tags, replacing any prior seller:/owner: tags (opt-out strips). */
export function mergeSellerTags(existing: string[] | null | undefined, sig: SellerSignals): string[] {
  const kept = (existing ?? []).filter((t) => !t.startsWith('seller:') && !t.startsWith('owner:'));
  return [...kept, ...sellerIntentTags(sig)];
}

export function stripSellerTags(existing: string[] | null | undefined): string[] {
  return (existing ?? []).filter((t) => !t.startsWith('seller:') && !t.startsWith('owner:'));
}

export interface OwnerReportGate { sendingEnabled: boolean; blockers: string[] }

export function ownerReportGateStatus(
  env: Record<string, string | undefined>,
): OwnerReportGate {
  const blockers: string[] = [];
  if (env.OWNER_REPORTS_ENABLED !== 'true')
    blockers.push('OWNER_REPORTS_ENABLED is not true (sending OFF until Sam turns it on)');
  if (!env.MKT_CASL_MAILING_ADDRESS?.trim()) blockers.push('CASL mailing address not set');
  if (!env.RESEND_API_KEY) blockers.push('RESEND_API_KEY not configured');
  return { sendingEnabled: blockers.length === 0, blockers };
}

export interface OwnerReportRow {
  id: string;
  email: string;
  status: string;
  marketing_consent: boolean;
}

/** Send-time eligibility. Fail closed on every unknown. */
export function ownerReportEligible(
  row: OwnerReportRow,
  suppressedEmails: ReadonlySet<string>,
): boolean {
  return row.status === 'active'
    && row.marketing_consent === true
    && !!row.email
    && !suppressedEmails.has(row.email.toLowerCase());
}

export interface ComposedOwnerEmail { subject: string; text: string; headers: Record<string, string> }

const money = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;

/**
 * Monthly report email. `estimate` null (under 8 neighbourhood comps)
 * => no number anywhere in the email, said plainly.
 */
export function composeOwnerReportEmail(opts: {
  address: string;
  city: string;
  estimate: { low: number; high: number; compsUsed: number; confidence: string } | null;
  caslAddress: string;
  unsubscribeUrl: string;
  consoleUrl: string;
}): ComposedOwnerEmail {
  const lines = [
    `Your monthly home report — ${opts.address}, ${opts.city}`,
    '',
  ];
  if (opts.estimate) {
    lines.push(
      `Asking-price range: ${money(opts.estimate.low)} – ${money(opts.estimate.high)}`,
      `From ${opts.estimate.compsUsed} comparable active listings in your neighbourhood ` +
      `(same area, same home type). Confidence: ${opts.estimate.confidence}.`,
      'This is what comparable homes are asking — not closed sale prices, not market ' +
      'value, and not an appraisal. Sold history is registered-client data and is ' +
      'never emailed; sign in to view it.',
    );
  } else {
    lines.push(
      'Not enough verified data this month — no number is shown.',
      'Findle compares within your neighbourhood only and needs at least 8 comparable ' +
      'active listings before showing any range, rather than using homes from other areas.',
    );
  }
  lines.push(
    '',
    `See your report, update your timeline, or pause anytime: ${opts.consoleUrl}`,
    'Talk to Sales Team: 905-805-4955',
    '',
    '— Sales, Findle',
    'Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage',
    opts.caslAddress,
    `Unsubscribe: ${opts.unsubscribeUrl}`,
    'You are receiving this because you asked for a monthly home value report. ' +
    'You can unsubscribe anytime.',
  );
  return {
    subject: `Your monthly home report — ${opts.city}`,
    text: lines.join('\n'),
    headers: {
      'List-Unsubscribe': `<${opts.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
