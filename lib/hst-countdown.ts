// HST rebate countdown (Sam, Dec 12, 2026): temporary homepage banner
// counting down to the rebate deadline — March 31, 2027 at midnight
// Toronto time, i.e. the end of Mar 31 (Apr 1, 2027 00:00
// America/Toronto). Calendar months/days are computed on Toronto
// wall-clock time so the display reads naturally (3 mo 18 d …)
// regardless of the visitor's timezone.
export const HST_DEADLINE_LABEL = 'Mar 31, 2027 · midnight (Toronto)';

// Target wall-clock in Toronto, as a pseudo-UTC timestamp.
const TARGET_WALL = Date.UTC(2027, 3, 1, 0, 0, 0); // Apr 1 2027 00:00 Toronto

export interface CountdownParts {
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

/** Toronto wall-clock time of `now`, as a pseudo-UTC timestamp. */
function torontoWall(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
}

export function hstCountdown(now: Date = new Date()): CountdownParts {
  const wall = torontoWall(now);
  if (wall >= TARGET_WALL) {
    return { months: 0, days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  // Whole calendar months from now (Toronto wall) toward the target.
  const start = new Date(wall);
  let months = 0;
  const cursor = new Date(wall);
  for (;;) {
    const next = new Date(cursor);
    next.setUTCMonth(next.getUTCMonth() + 1);
    if (next.getTime() > TARGET_WALL) break;
    cursor.setTime(next.getTime());
    months += 1;
  }
  void start;
  let rest = TARGET_WALL - cursor.getTime();
  const days = Math.floor(rest / 86_400_000); rest -= days * 86_400_000;
  const hours = Math.floor(rest / 3_600_000); rest -= hours * 3_600_000;
  const minutes = Math.floor(rest / 60_000); rest -= minutes * 60_000;
  const seconds = Math.floor(rest / 1_000);
  return { months, days, hours, minutes, seconds, expired: false };
}
