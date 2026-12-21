import { describe, expect, it } from 'vitest';
import { autoTaskFor, pipelineSla, reports, todayQueue, validateStageMove } from '../lib/crm-professional';
const now = new Date('2026-12-15T15:00:00Z');
const L = (o: any) => ({ id: Math.random().toString(), createdAt: '2026-12-15T14:00:00Z', ...o });
describe('professional CRM phase1', () => {
  it('auto-task new lead 5min, spam/closed none', () => {
    expect(autoTaskFor(L({ stage: 'New', name: 'A' }), now)?.priority).toBe('High');
    expect(autoTaskFor(L({ stage: 'New', spam: true }), now)).toBeNull();
    expect(autoTaskFor(L({ stage: 'Closed' }), now)).toBeNull();
  });
  it('today queue overdue first, flags gaps', () => {
    const q = todayQueue([L({ stage: 'New' }), L({ stage: 'Contacted', dueAt: '2026-12-14T00:00:00Z', owner: 'sam', nextAction: 'Call' })], now);
    expect(q[0].overdue).toBe(true); expect(q[1].noNextAction).toBe(true); expect(q[1].unassigned).toBe(true);
  });
  it('sla breach + lost reason required', () => {
    expect(pipelineSla([L({ stage: 'New', createdAt: '2026-12-01T00:00:00Z' })], now).New.breached).toBe(1);
    expect(validateStageMove('Lost').ok).toBe(false);
    expect(validateStageMove('Lost', 'Has agent').ok).toBe(true);
  });
  it('reports conversion/response/source', () => {
    const r = reports([L({ stage: 'Closed', source: 'Meta Ads', firstContactAt: '2026-12-15T14:04:00Z' }),
      L({ stage: 'New', source: 'Meta Ads' }), L({ stage: 'New', spam: true })]);
    expect(r.total).toBe(2); expect(r.conversionPct).toBe(50); expect(r.within5MinPct).toBe(100);
    expect(r.bySource['Meta Ads'].closed).toBe(1);
  });
});
