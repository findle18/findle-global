// Server-side repeat-throttle lookup for the Finance spam guard.
// Uses only existing finance_intro_requests columns (contact_email,
// contact_phone, created_at, submission_id) — no schema change.
// Fails open: a lookup error never blocks a legitimate submission.
// Logs reason codes only, never contact details.

import { evaluateRepeatThrottle, type FinanceSpamVerdict } from './finance-spam-guard';

type SupabaseLike = {
  from: (table: string) => any;
};

async function recentCounts(
  sb: SupabaseLike,
  column: 'contact_email' | 'contact_phone',
  value: string,
  submissionId: string,
  now: number,
): Promise<{ lastHour: number; lastDay: number }> {
  const sinceDay = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  let query = sb
    .from('finance_intro_requests')
    .select('created_at, submission_id')
    .gte('created_at', sinceDay)
    .order('created_at', { ascending: false })
    .limit(20);
  query =
    column === 'contact_email'
      ? query.ilike(column, value.replace(/[%_]/g, '\\$&'))
      : query.eq(column, value);
  const { data, error } = await query;
  if (error || !Array.isArray(data)) return { lastHour: 0, lastDay: 0 };
  const rows = data.filter((r: any) => r.submission_id !== submissionId);
  const hourAgo = now - 60 * 60 * 1000;
  return {
    lastHour: rows.filter((r: any) => new Date(r.created_at).getTime() >= hourAgo).length,
    lastDay: rows.length,
  };
}

export async function checkFinanceRepeatThrottle(
  sb: SupabaseLike,
  input: { email: string; phone?: string | null; submissionId: string; now?: number },
): Promise<FinanceSpamVerdict> {
  const now = input.now ?? Date.now();
  try {
    const byEmail = await recentCounts(sb, 'contact_email', input.email.trim(), input.submissionId, now);
    let counts = byEmail;
    if (input.phone?.trim()) {
      const byPhone = await recentCounts(sb, 'contact_phone', input.phone.trim(), input.submissionId, now);
      counts = {
        lastHour: Math.max(byEmail.lastHour, byPhone.lastHour),
        lastDay: Math.max(byEmail.lastDay, byPhone.lastDay),
      };
    }
    return evaluateRepeatThrottle(counts);
  } catch {
    return { blocked: false, reasons: [], score: 0, gibberishScore: 0 };
  }
}

export function logFinanceSpamBlock(route: string, verdict: FinanceSpamVerdict): void {
  // Reason codes + score only — no names, emails, phones or IPs.
  console.warn(
    JSON.stringify({
      event: 'finance_spam_blocked',
      route,
      reasons: verdict.reasons,
      score: verdict.score,
    }),
  );
}
