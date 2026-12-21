// tests/finance-plan-download.test.ts — regression tests for Issue 2
// (Nov 10, 2026): the .md plan download would not open on Windows.
// The browser download path (Blob + <a download>) needs a DOM, so these
// tests assert on the pure encoding (encodeTextDownload) and on the
// report content itself; the Playwright browser probe covers the click.
import { describe, it, expect } from 'vitest';

// Dummy env so lib/supabase.ts can construct its client (same pattern as
// tests/finance-streamline.test.ts: env BEFORE the dynamic import below).
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';
const {
  emptyDraft,
  calculateDraft,
  buildPlanReport,
  buildDepositIcs,
  encodeTextDownload,
} = await import('../app/components/finance/finance-ui');

describe('plan .md download encoding (Issue 2)', () => {
  it('encodes the .md as UTF-8 with BOM, CRLF endings and a charset MIME', () => {
    const { parts, type } = encodeTextDownload('# Title — test\nline two\n', 'text/markdown', { bom: true });
    expect(type).toBe('text/markdown;charset=utf-8');
    const bytes = Buffer.from(parts.join(''), 'utf8');
    // UTF-8 BOM first — Windows apps use it to detect the encoding.
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const text = bytes.toString('utf8');
    expect(text).toContain('# Title — test\r\nline two\r\n');
    expect(text).not.toMatch(/(?<!\r)\n/); // no bare LF anywhere
  });

  it('encodes the .ics WITHOUT a BOM (a BOM breaks iCalendar parsers)', () => {
    const { parts, type } = encodeTextDownload('BEGIN:VCALENDAR\r\nEND:VCALENDAR', 'text/calendar');
    expect(type).toBe('text/calendar;charset=utf-8');
    expect(parts.join('')).toBe('BEGIN:VCALENDAR\r\nEND:VCALENDAR');
  });

  it('the built report is non-empty valid Markdown with all sections', () => {
    const draft = emptyDraft();
    draft.projectTitle = 'Navera at Mayfield Village';
    draft.city = 'Brampton';
    draft.priceCents = 99999900;
    draft.priceSource = 'starting-price';
    draft.priceBasis = 'net';
    draft.fundsCents = 25000000;
    draft.fundsDate = '2026-11-10';
    draft.plannedDownPct = 20;
    draft.ratePct = 4.79;
    draft.amortYears = 25;
    const { result, shield } = calculateDraft(draft);
    const report = buildPlanReport(draft, result, shield);
    expect(report.length).toBeGreaterThan(1000);
    expect(report.startsWith('# Purchase Planning Report — Navera at Mayfield Village')).toBe(true);
    for (const heading of [
      '## Project', '## Key results (estimated)', '## Deposit milestones',
      '## Closing costs (estimated)', '## Dated cash ledger', '## Sources',
    ]) {
      expect(report).toContain(heading);
    }
    // The report text itself is LF-joined; the download encoder converts
    // it to CRLF — so the encoder must handle the real report, not just
    // a toy string.
    const encoded = encodeTextDownload(report, 'text/markdown', { bom: true });
    const bytes = Buffer.from(encoded.parts.join(''), 'utf8');
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(bytes.toString('utf8')).not.toMatch(/(?<!\r)\n/);
  });

  it('the .ics builder emits CRLF, valid VCALENDAR content', async () => {
    const draft = emptyDraft();
    draft.projectTitle = 'Navera at Mayfield Village';
    draft.priceCents = 99999900;
    draft.priceSource = 'starting-price';
    draft.priceBasis = 'net';
    draft.fundsCents = 25000000;
    draft.fundsDate = '2026-11-10';
    draft.plannedDownPct = 20;
    draft.ratePct = 4.79;
    draft.amortYears = 25;
    const { parseDepositLines } = await import('../lib/deposits');
    draft.depositPlans = parseDepositLines([
      'Back-to-Back Towns: $70,000 total — 7 × $10,000 (signing to 180 days)',
    ]).plans;
    draft.selectedDepositPlan = 'Back-to-Back Towns';
    draft.startDate = '2026-11-10';
    const { result } = calculateDraft(draft);
    const ics = buildDepositIcs(result, draft.projectTitle);
    expect(ics).not.toBeNull();
    expect(ics as string).toContain('BEGIN:VCALENDAR');
    expect(ics as string).toContain('BEGIN:VEVENT');
    expect(ics as string).not.toMatch(/(?<!\r)\n/);
  });
});
