import { describe, expect, it } from 'vitest';
import { automationEligible, canMutateLeads, dedupeKey, normPhone, sourceLabel, spamLike, stageOf, suggestAssignee } from '../lib/crm-unified';

describe('crm unified', () => {
  it('dedupes by email then phone', () => {
    expect(dedupeKey(' A@B.com ', '905-805-4955')).toBe('e:a@b.com');
    expect(dedupeKey('', '+1 (905) 805-4955')).toBe('p:9058054955');
    expect(normPhone('19058054955')).toBe('9058054955');
  });
  it('labels new sources', () => {
    expect(sourceLabel('showing_request')).toBe('Showing request');
    expect(sourceLabel('home_evaluation')).toBe('Home evaluation');
  });
  it('flags spam conservatively', () => {
    expect(spamLike('John Smith', 'john@gmail.com')).toBe(false);
    expect(spamLike('x', 'a.b.c.d.e@gmail.com')).toBe(true);
  });
  it('routing dry-run finance to broker, realty fallback owner', () => {
    const team = [
      { id: '1', email: 'sam@x', role: 'owner', vertical: 'both', openLeads: 9 },
      { id: '2', email: 'nidhi@x', role: 'broker', vertical: 'finance', openLeads: 3 },
    ];
    expect(suggestAssignee({ vertical: 'finance' }, team).member?.id).toBe('2');
    expect(suggestAssignee({ vertical: 'realty' }, team).member?.id).toBe('1');
  });
  it('automation gated by consent/spam/dnc', () => {
    expect(automationEligible({ contactConsent: true }).ok).toBe(true);
    expect(automationEligible({}).ok).toBe(false);
    expect(automationEligible({ contactConsent: true, spam: true }).ok).toBe(false);
    expect(automationEligible({ contactConsent: true, doNotContact: true }).ok).toBe(false);
  });
  it('A2: agent cannot mutate foreign lead, broker cannot touch realty', () => {
    const agent = { role: 'agent', email: 'a@x', user_id: 'u1' };
    expect(canMutateLeads(agent, [{ agent_id: 'u2', assigned_agent: 'b@x' }], 'stage').ok).toBe(false);
    expect(canMutateLeads(agent, [{ agent_id: 'u1' }], 'stage').ok).toBe(true);
    const broker = { role: 'broker', email: 'n@x', user_id: 'u3' };
    expect(canMutateLeads(broker, [{ source: 'website' }], 'assign').ok).toBe(false);
    expect(canMutateLeads(broker, [{ source: 'finance_intro' }], 'assign').ok).toBe(true);
    expect(canMutateLeads(broker, [{ source: 'finance_intro' }], 'stage').ok).toBe(false);
    expect(canMutateLeads({ role: 'owner' }, [{ source: 'website' }], 'stage').ok).toBe(true);
  });
  it('A3: legacy stages map to one vocabulary', () => {
    expect(stageOf('Contact requested')).toBe('New');
    expect(stageOf('Actively searching')).toBe('Qualified');
    expect(stageOf('Presentation')).toBe('Showing');
    expect(stageOf('Worksheet')).toBe('Offer');
    expect(stageOf('Signed (APS)')).toBe('Firm');
    expect(stageOf('Nurture')).toBe('Nurture');
  });
  it('maps stages', () => {
    expect(stageOf('Showing booked')).toBe('Showing');
    expect(stageOf(null)).toBe('New');
    expect(stageOf('Closed Won')).toBe('Closed');
  });
});
