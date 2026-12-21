/**
 * Structured deposit parsing for detail pages.
 *
 * deposit_list is free text written in many shapes across projects
 * (day-by-day schedules, "N x $X" groups, totals-only, percentages,
 * ranges). This parser turns each project's lines into presentable plans
 * WITHOUT inventing anything:
 *
 * - A payment TABLE is rendered only when every instalment has an explicit
 *   due point and amount AND the instalments sum to the builder-stated
 *   total (or, when no total is stated, the table footer says plainly
 *   "Total of listed instalments").
 * - Anything else renders as a clean SUMMARY line carrying the original
 *   wording (ranges, "greater of", "balance to X%", percentages).
 * - Lines that carry no deposit information ("See Documents",
 *   "More further", bare audience labels) are skipped from display only —
 *   the database text is untouched and `skipped` records what was left out.
 * - "Payable to" lines become the plan payee, not a plan.
 */

export interface DepositInstalment {
  /**
   * "With offer", "At signing", "30 days", "120 days" — the source's own
   * wording for the first instalment is preserved ("with offer" and
   * "at signing" are different moments; Dec 3, 2026 audit: the schedule
   * said one, finance said the other). Every surface reads this field,
   * so they can never disagree.
   */
  when: string;
  amount: number;
}

export interface DepositPlan {
  /** Home-type label, e.g. "38' & 41' Legacy/Horizon". Empty when the source gives none. */
  label: string;
  /** Builder-stated total, when the source states one. A range total is
   *  NEVER a scalar: ranges carry total null + totalText the range. */
  total: number | null;
  /** The total as written, e.g. "$80,000–$110,000" for a range. */
  totalText: string | null;
  /** Day-by-day instalments — only when every one is explicit. */
  instalments: DepositInstalment[] | null;
  /** Clean one-line summary for non-tabular plans. */
  summary: string | null;
  /** Qualifier kept verbatim-ish: "greater of $180K or 10%", "balance to 8%", source caveats. */
  note: string | null;
  /**
   * 'schedule' (default): a deposit schedule for a collection / home
   * type — an alternative for one purchase. 'supplement': an extra
   * charge on top of a base schedule (e.g. a lot supplement), applicable
   * only to the lots in `appliesTo`. Supplements are NEVER peer plans
   * and their totals are NEVER summed with schedule totals.
   */
  kind?: 'schedule' | 'supplement';
  /** Lots / conditions a supplement applies to, e.g. "lots 2–21". */
  appliesTo?: string | null;
}

export interface ParsedDeposits {
  plans: DepositPlan[];
  payee: string | null;
  payeeNote: string | null;
  skipped: string[];
}

const MONEY = /\$([\d,]+(?:\.\d{2})?)/g;

function moneyValues(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(MONEY)) out.push(Number(m[1].replace(/,/g, '')));
  return out;
}

function fmt(n: number): string {
  return '$' + n.toLocaleString('en-CA');
}

/** True for the day-0 instalment labels, in either published wording. */
export function isDayZeroWhen(when: string): boolean {
  return when === 'At signing' || when === 'With offer';
}

/** Due day for an instalment label: 0 for with-offer/at-signing, N for
 *  "N days", null when the label carries no day. One shared answer so
 *  compare / My Findle / finance never re-derive it differently. */
export function depositWhenDueDays(when: string): number | null {
  if (isDayZeroWhen(when)) return 0;
  const m = (when || '').match(/(\d+)\s*days?/i);
  return m ? Number(m[1]) : null;
}

/** "20K" / "20k" → 20000; "$20,000" → 20000. */
function parseAmountToken(token: string): number | null {
  const t = token.replace(/[$,\s]/g, '');
  const k = t.match(/^([\d.]+)k$/i);
  if (k) return Math.round(Number(k[1]) * 1000);
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Parse "$20,000 at signing; $4,000 at 30/60/90 days; ..." style schedules.
 * Returns instalments only when the whole string is day-by-day amounts.
 */
function parseDaySchedule(text: string): DepositInstalment[] | null {
  const found: DepositInstalment[] = [];
  // "at signing" first — including the builder wordings "with
  // offer/signing" (OPUS/DECO Bridgelands schedules), "on signing" and
  // "upon signing". Without the "with offer/signing" match the whole
  // schedule failed its sum check and fell to the segment path, which
  // collapsed a repeated-day group ("$15,000 at 30/60/120/180 days")
  // into a single instalment (F07, Nov 10, 2026). The bare "with
  // offer" form (Fieldgate, Crown of Caledon) hit the identical
  // failure and is matched by the second branch below (P1-NEW-1,
  // Nov 12, 2026).
  const signing = text.match(
    /\$([\d,]+)\s+(?:at|on|upon|with\s+offer\/)\s*signing/i,
  );
  // Fieldgate wording (Crown of Caledon): "$20,000 with offer" with no
  // "/signing" suffix. The terminator lookahead (clause end: ";", ")",
  // ".", a "+" joining the next instalment — the Queensville shape —
  // or end of line) keeps this branch phrase-final, so the "(with
  // offer, 30, 60 … days)" explicit-day-list shape (Vallybrooke) —
  // where "with offer" opens a parenthetical day list instead of
  // closing the clause — can never match here. The label stays
  // "With offer": it is what the builder published, and finance reads
  // the same field (Dec 3, 2026 audit).
  const withOffer = signing
    ? null
    : text.match(/\$([\d,]+)\s+with\s+offer(?=\s*(?:[;).+]|$))/i);
  if (signing) found.push({ when: 'At signing', amount: Number(signing[1].replace(/,/g, '')) });
  if (withOffer) found.push({ when: 'With offer', amount: Number(withOffer[1].replace(/,/g, '')) });
  // "$4,000 at 30/60/90 days" — grouped days repeat the amount
  const grouped = text.matchAll(/\$([\d,]+)\s+(?:at|in)\s+([\d]+(?:\/[\d]+)+)\s*days?/gi);
  for (const m of grouped) {
    const amount = Number(m[1].replace(/,/g, ''));
    for (const d of m[2].split('/')) found.push({ when: `${d} days`, amount });
  }
  // "$20,000 at 120 days" / "$10,000 in 60 days" — single day (the
  // Arbor Grove shape: "in N days" instalments previously fell out of
  // the table into a summary line while finance parsed them, so the
  // two modules presented the same schedule differently).
  const single = text.matchAll(/\$([\d,]+)\s+(?:at|in)\s+(\d+)\s*days?/gi);
  for (const m of single) {
    const amount = Number(m[1].replace(/,/g, ''));
    const when = `${m[2]} days`;
    if (!found.some((f) => f.when === when && f.amount === amount)) {
      found.push({ when, amount });
    }
  }
  if (found.length === 0) return null;
  // The line must be nothing but amounts + days + a total/count parenthetical.
  // If it contains "balance to", "greater of", "%" or "x $" multipliers, it is not
  // a clean day-by-day schedule.
  // "per <builder> price list" is a source citation, not a rate — only
  // per-period/unit wording disqualifies the day-by-day table.
  if (/balance to|greater of|%|\d\s*[x×]\s*\$|per\s+(?:month|year|annum|sq|unit|lot)|range/i.test(text)) return null;
  // Sort by due point: signing first, then ascending days.
  const dayOf = (w: string) => (isDayZeroWhen(w) ? -1 : Number(w.replace(' days', '')));
  found.sort((a, b) => dayOf(a.when) - dayOf(b.when));
  return found;
}

/** Stated total: "$120,000 total", "($90K total, to 210 days)", "($100K)",
 *  "$80,000 deposit program", "$125K staged". Returns the total + display text. */
function statedTotal(text: string): { total: number; text: string } | null {
  const withK = text.match(/\$([\d,]+)(K)\s*total/i) || text.match(/\(\$?([\d,]+)(K)\s*total/i);
  if (withK) return { total: Number(withK[1].replace(/,/g, '')) * 1000, text: fmt(Number(withK[1].replace(/,/g, '')) * 1000) };
  const plain = text.match(/\$([\d,]+)\s*total/i);
  if (plain) return { total: Number(plain[1].replace(/,/g, '')), text: fmt(Number(plain[1].replace(/,/g, ''))) };
  const paren = text.match(/\(\$([\d,]+)(K)\)/i);
  if (paren) {
    const total = Number(paren[1].replace(/,/g, '')) * (paren[2] ? 1000 : 1);
    return { total, text: fmt(total) };
  }
  const program = text.match(/\$([\d,]+)\s*deposit program/i);
  if (program) return { total: Number(program[1].replace(/,/g, '')), text: fmt(Number(program[1].replace(/,/g, ''))) };
  const staged = text.match(/^\s*[^:]*:\s*\$([\d,]+)(K)?\s+staged/i) || text.match(/^\s*\$([\d,]+)(K)?\s+staged/i);
  if (staged) {
    const total = Number(staged[1].replace(/,/g, '')) * (staged[2] ? 1000 : 1);
    return { total, text: fmt(total) };
  }
  return null;
}

/** Range total: "$80,000–$110,000 total" or a bare "$5,000–$10,000" range. */
function rangeTotal(text: string): string | null {
  const m = text.match(/\$([\d,]+)\s*[–-]\s*\$([\d,]+)/);
  return m ? `$${m[1]}–$${m[2]}` : null;
}

/** "$X × N" / "N × $X" groups, e.g. "5 × $20,000", "$20K × 6", "7 × $10,000". */
function multiplierGroups(text: string): { count: number; amount: number }[] {
  const out: { count: number; amount: number }[] = [];
  for (const m of text.matchAll(/(\d+)\s*[x×]\s*\$?([\d,]+)k?/gi)) {
    const amount = parseAmountToken(m[2] + (/k$/i.test(m[0]) ? 'K' : ''));
    if (amount) out.push({ count: Number(m[1]), amount });
  }
  for (const m of text.matchAll(/\$?([\d,]+)k?\s*[x×]\s*(\d+)/gi)) {
    const amount = parseAmountToken(m[1] + (/k$/i.test(m[0]) ? 'K' : ''));
    if (amount) out.push({ count: Number(m[2]), amount });
  }
  return out;
}

/** "with offer, 30, 60, 120, 180 days" style explicit day lists. */
function explicitDays(text: string): string[] | null {
  const m = text.match(/\(with offer,\s*([\d,\s]+)days\)/i);
  if (!m) return null;
  return ['With offer', ...m[1].split(',').map((d) => `${d.trim()} days`)];
}

function cleanLabel(text: string): string {
  if (!text.includes(':')) return '';
  return text.split(':')[0].trim();
}

function stripTotalSuffix(text: string): string {
  return text.replace(/\s*\([^)]*total[^)]*\)/i, '').trim();
}

/** Remove the total phrase and any note fragments from a summary so the
 *  header (which already shows the total / note) doesn't repeat them. */
function cleanSummary(text: string, total: { total: number; text: string } | null, range: string | null, noteBits: string[]): string | null {
  let s = text;
  if (range) s = s.replace(/\$[\d,]+\s*[–-]\s*\$[\d,]+\s*(total)?/i, '').trim();
  else if (total) {
    // "($90K total, to 210 days)" → "(to 210 days)" — keep the remainder.
    s = s.replace(/\(\$[\d,]+K?\s*total,?\s*([^)]*)\)/i, '($1)');
    s = s.replace(/\$[\d,]+K?\s*total/i, '').replace(/\(\$[\d,]+K?\)/, '').replace(/\$[\d,]+\s*deposit program/i, '').replace(/^\$[\d,]+K?\s+staged/i, '').trim();
  }
  for (const bit of noteBits) {
    const idx = s.toLowerCase().indexOf(bit.toLowerCase());
    if (idx >= 0) s = (s.slice(0, idx) + s.slice(idx + bit.length)).trim();
  }
  s = s.replace(/^[—–-]\s*/, '').replace(/^,+\s*/, '').replace(/\(\s*\)/g, '').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').replace(/,\s*$/, '').replace(/\s*[—–-]\s*$/, '').trim();
  return s || null;
}

export function parseDepositLines(lines: string[]): ParsedDeposits {
  const plans: DepositPlan[] = [];
  const skipped: string[] = [];
  let payee: string | null = null;
  let payeeNote: string | null = null;

  const remaining: string[] = [];
  for (const raw of lines) {
    const line = (raw || '').trim();
    if (!line) continue;
    // Payee lines — a trailing instruction-like parenthetical is a note
    // ("confirm business name before issuing cheques"); a parenthetical
    // inside the name ("BALLYMORE (UPTOWN MEADOWVALE) CORP.") is not.
    const payeeMatch = line.match(/payable to[:\s]+(.+)/i);
    if (payeeMatch) {
      const rest = payeeMatch[1].trim();
      const trailingNote = rest.match(/\(([^)]*(?:confirm|check|verify|before)[^)]*)\)\s*$/i);
      payee = trailingNote ? rest.replace(/\s*\([^)]*\)\s*$/, '').trim() : rest;
      if (trailingNote) payeeNote = trailingNote[1];
      continue;
    }
    // Lines with no deposit content at all
    if (/^see documents$/i.test(line) || /^more further$/i.test(line)) {
      skipped.push(line);
      continue;
    }
    if (!/\$|%|days?/i.test(line)) {
      skipped.push(line);
      continue;
    }
    remaining.push(line);
  }

  // Group consecutive single-instalment lines ("$10,000 upon signing",
  // "$5,000 in 60 days", ...) into one plan — the Bellaro shape.
  const instalmentOnly = /^[\s$]*[\d,]+k?\s+(?:upon signing|on signing|at signing|with offer|in \d+ days?|at \d+ days?)[\s.]*$/i;
  const grouped: string[][] = [];
  let i = 0;
  while (i < remaining.length) {
    if (instalmentOnly.test(remaining[i])) {
      const group: string[] = [];
      while (i < remaining.length && instalmentOnly.test(remaining[i])) {
        group.push(remaining[i]);
        i++;
      }
      grouped.push(group);
    } else {
      grouped.push([remaining[i]]);
      i++;
    }
  }

  for (const group of grouped) {
    if (group.length > 1) {
      // One plan from several instalment lines.
      const instalments: DepositInstalment[] = [];
      for (const line of group) {
        const m = line.match(/\$([\d,]+)k?\s+(?:upon signing|on signing|at signing|with offer|in (\d+) days?|at (\d+) days?)/i);
        if (!m) continue;
        const amount = parseAmountToken(m[1] + (/k$/i.test(line) ? 'K' : ''));
        if (!amount) continue;
        const when = /signing/i.test(line) ? 'At signing' : /with offer/i.test(line) ? 'With offer' : `${m[2] || m[3]} days`;
        instalments.push({ when, amount });
      }
      const dayOf = (w: string) => (isDayZeroWhen(w) ? -1 : Number(w.replace(' days', '')));
      instalments.sort((a, b) => dayOf(a.when) - dayOf(b.when));
      const sum = instalments.reduce((s, x) => s + x.amount, 0);
      plans.push({
        label: '',
        total: null,
        totalText: null,
        instalments: instalments.length > 0 ? instalments : null,
        summary: null,
        note: `Total of listed instalments: ${fmt(sum)} — confirm the full schedule with the builder.`,
        kind: 'schedule',
      });
      continue;
    }

    const line = group[0];
    const label = cleanLabel(line);
    const range = rangeTotal(line);
    const total = statedTotal(line);
    // Phase A (F02): a range total is NEVER a scalar total. The old code
    // let statedTotal() read the range HIGH end ("$110,000 total") into
    // plan.total, so a "$80,000–$110,000" range presented as a $110,000
    // deposit. With a range, total is null and totalText is the range.
    const effectiveTotal = range ? null : total;
    const noteBits: string[] = [];

    // Lot supplement (Five Oaks shape): "Additional $25,000 on lots
    // 2–21, payable at 365 days". This is an extra charge on specific
    // lots, NOT a peer deposit schedule — typing it as a plan made it
    // render as a third alternative with a $25,000 "total".
    const supplement = line.match(/^\s*additional\s+\$([\d,]+(?:\.\d{2})?)\s*(k)?\b/i);
    if (supplement) {
      const amount = Number(supplement[1].replace(/,/g, '')) * (supplement[2] ? 1000 : 1);
      const lots = line.match(/on\s+(lots?\s+[\d,\s–-]+)/i);
      plans.push({
        label: label || 'Lot supplement',
        total: amount,
        totalText: fmt(amount),
        instalments: null,
        summary: line.includes(':') ? line.split(':').slice(1).join(':').trim() : line,
        note: 'Lot supplement — applies only to the stated lots, on top of the base deposit schedule. Never a standalone deposit total.',
        kind: 'supplement',
        // Phase B (T12): the lots capture class includes commas, so
        // "on lots 2–21, payable..." captured a trailing comma. Strip
        // trailing punctuation — the lot range itself never ends in one.
        appliesTo: lots ? lots[1].trim().replace(/[,.\s]+$/, '') : null,
      });
      continue;
    }
    const greater = line.match(/greater of[^,)]+/i);
    if (greater) noteBits.push(greater[0].trim());
    const balance = line.match(/balance to[^,)]+/i);
    if (balance) noteBits.push(balance[0].trim());
    const caveat = line.match(/—\s*(third-party[^)]+|[^—]*unconfirmed[^—]*)/i);
    if (caveat) noteBits.push(caveat[1].trim());

    // Day-by-day schedule with a stated total that the instalments sum to.
    const schedule = parseDaySchedule(line);
    if (schedule && effectiveTotal) {
      const sum = schedule.reduce((s, x) => s + x.amount, 0);
      if (sum === effectiveTotal.total) {
        const countMatch = line.match(/\((\d+)\s*instalments?\)/i);
        // Remediation 2026-11-13 (Q3): qualifiers extracted above (an
        // "unconfirmed" / third-party caveat, a "greater of" or a
        // "balance to" bit) belong to this plan. This branch previously
        // discarded them, so a schedule whose own source line carries a
        // verification caveat rendered as a clean confirmed table while
        // other surfaces repeated the caveat. Never drop noteBits.
        const bits = [
          ...(countMatch ? [`${countMatch[1]} instalments`] : []),
          ...noteBits,
        ];
        plans.push({
          label,
          total: effectiveTotal.total,
          totalText: effectiveTotal.text,
          instalments: schedule,
          summary: null,
          note: bits.length > 0 ? bits.join(' · ') : null,
          kind: 'schedule',
        });
        continue;
      }
    }
    // "N × $X" across explicit days (Vallybrooke shape).
    const days = explicitDays(line);
    const groups = multiplierGroups(line);
    if (days && groups.length === 1 && effectiveTotal) {
      const g = groups[0];
      if (g.count === days.length && g.count * g.amount === effectiveTotal.total) {
        plans.push({
          label,
          total: effectiveTotal.total,
          totalText: effectiveTotal.text,
          instalments: days.map((when) => ({ when, amount: g.amount })),
          summary: null,
          // Remediation 2026-11-13 (Q3): keep extracted qualifiers here
          // too — see the day-schedule branch above.
          note: [`${g.count} instalments`, ...noteBits].join(' · '),
          kind: 'schedule',
        });
        continue;
      }
    }
    // Everything else: a clean summary line.
    let summaryText = line;
    // "Label: rest" → keep the rest; the label is shown separately.
    if (line.includes(':')) summaryText = line.split(':').slice(1).join(':').trim();
    const summary = cleanSummary(summaryText, effectiveTotal, range, noteBits);
    plans.push({
      label: line.includes(':') ? label : '',
      total: effectiveTotal ? effectiveTotal.total : null,
      totalText: range || (effectiveTotal ? effectiveTotal.text : null),
      instalments: null,
      // When the whole line was a qualifier (e.g. "Balance to 2.5% at
      // firming"), the note carries it — don't restore the raw line.
      summary: summary ?? (noteBits.length > 0 || effectiveTotal || range ? null : line),
      note: noteBits.length > 0 ? noteBits.join(' · ') : null,
      kind: 'schedule',
    });
  }

  return { plans, payee, payeeNote, skipped };
}

/** One-line header for a plan: total + span, used above the table. */
export function planSpan(plan: DepositPlan): string | null {
  if (!plan.instalments || plan.instalments.length === 0) return null;
  const n = plan.instalments.length;
  const last = plan.instalments[plan.instalments.length - 1];
  const span = isDayZeroWhen(last.when) ? last.when.toLowerCase() : `over ${last.when}`;
  return `${n} payment${n === 1 ? '' : 's'} ${span}`;
}

/** Money formatter shared with the component. */
export function formatMoney(n: number): string {
  return fmt(n);
}

// ---------------------------------------------------------------------------
// Deposit calendar (.ics) — date-only events, no timezone shifts.
// ---------------------------------------------------------------------------

export interface DepositCalendarEvent {
  /** Resolved calendar date, YYYY-MM-DD. Only dated events are exported:
   *  an event-based milestone without a date is NEVER given an invented
   *  date — the caller excludes it (pass only events with a real date). */
  date: string;
  label: string;
  amountCents: number;
}

/**
 * Build a minimal .ics calendar from dated deposit events only.
 * Dates are exported as date-only values (DTSTART;VALUE=DATE) so no
 * timezone — Toronto DST included — can ever shift them. Returns null
 * when there is nothing dated to export. The payee, when known, is
 * carried in the event description as published; a missing payee stays
 * missing (no placeholder payee is invented).
 */
export function buildDepositCalendarIcs(
  events: DepositCalendarEvent[],
  projectTitle: string,
  payee?: string | null,
): string | null {
  const dated = events.filter(
    (e) =>
      typeof e.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
      Number.isFinite(e.amountCents) &&
      e.amountCents > 0,
  );
  if (dated.length === 0) return null;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  // The payee is rendered with a trailing period appended — strip one
  // the payee already carries ("ESTATES OF NORTHGATE INC." ended up as
  // "INC.." in the export). The template's period is the only one.
  const cleanPayee = payee ? payee.replace(/\.+\s*$/, '') : null;
  const blocks = dated.map((e, i) => {
    const date = e.date.replace(/-/g, '');
    const lines = [
      'BEGIN:VEVENT',
      `UID:findle-deposit-${i}-${date}@findle.global`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date}`,
      `SUMMARY:Deposit due — ${projectTitle}`,
      `DESCRIPTION:Deposit ${e.label}: $${(e.amountCents / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. Planning date from Findle — confirm with the builder.${cleanPayee ? ` Cheques payable to: ${cleanPayee}.` : ''}`,
      'END:VEVENT',
    ];
    return lines.join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Findle Global//Finance//EN', ...blocks, 'END:VCALENDAR'].join('\r\n');
}
