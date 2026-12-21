// App shell v1 (2026-11-26) — pure-logic tests for lib/app-shell.ts.
// No network, no Supabase, no live data: synthetic DashLeads only.
// lib/app-shell imports lib/supabase, whose module-level client needs a
// URL/key at import time, so dummy values are set first and the module
// is loaded with a dynamic import (the auth-callback.test.ts pattern).
import { describe, expect, it } from 'vitest';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';

const {
  buildQueuePayload,
  buildTouchIndex,
  phoneDigits,
  reasonLabel,
  whatsappGreeting,
  whatsappHref,
} = await import('../lib/app-shell');
import type { DashLead } from '../lib/app-shell';

const TODAY = '2026-11-26';

function lead(partial: Partial<DashLead> & { id: string }): DashLead {
  return {
    full_name: 'Test Lead',
    email: 'test@example.invalid',
    phone: '9055550100',
    target_property: 'Test Project',
    source: 'vip-modal',
    stage: 'New',
    status: 'New',
    created_at: '2026-11-20T12:00:00Z',
    notes: null,
    next_action: null,
    next_action_due: null,
    ...partial,
  } as DashLead;
}

describe('phoneDigits', () => {
  it('adds +1 to a bare 10-digit North American number', () => {
    expect(phoneDigits('9055550100')).toBe('19055550100');
    expect(phoneDigits('(905) 555-0100')).toBe('19055550100');
  });
  it('keeps an 11-digit number as-is', () => {
    expect(phoneDigits('+1 905-555-0100')).toBe('19055550100');
  });
  it('returns empty for a missing phone', () => {
    expect(phoneDigits(null)).toBe('');
    expect(phoneDigits(undefined)).toBe('');
  });
});

describe('whatsapp greeting', () => {
  it('greets by first name and names the property', () => {
    expect(whatsappGreeting({ full_name: 'Naman Gola', target_property: 'Maya Towns' })).toBe(
      'Hi Naman, Findle here — following up on your enquiry about Maya Towns. How can we help?',
    );
  });
  it('works with no name and no property', () => {
    expect(whatsappGreeting({ full_name: null })).toBe(
      'Hi, Findle here — following up on your enquiry. How can we help?',
    );
  });
  it('builds a wa.me link with the normalized phone', () => {
    expect(
      whatsappHref({ full_name: 'Naman Gola', phone: '9055550100', target_property: 'Maya Towns' }),
    ).toBe(
      'https://wa.me/19055550100?text=' +
        encodeURIComponent(
          'Hi Naman, Findle here — following up on your enquiry about Maya Towns. How can we help?',
        ),
    );
  });
});

describe('reasonLabel', () => {
  it('maps every follow-up-health reason to a short badge', () => {
    expect(reasonLabel('Follow-up overdue')).toBe('Overdue');
    expect(reasonLabel('No contact yet')).toBe('Never contacted');
    expect(reasonLabel('No next action')).toBe('No next step');
    expect(reasonLabel('Awaiting follow-up')).toBe('Follow-up');
  });
});

describe('buildQueuePayload', () => {
  it('returns the at-risk leads worst first, with notes stripped', () => {
    const overdue = lead({
      id: 'overdue-1',
      full_name: 'Overdue One',
      stage: 'Contacted',
      next_action: 'Call back',
      next_action_due: '2026-11-20',
      notes: '[2026-11-20] Next: Call back — by 2026-11-20\nInternal: do not share',
      created_at: '2026-11-10T12:00:00Z',
    });
    const neverContacted = lead({
      id: 'new-1',
      full_name: 'New One',
      stage: 'New',
      created_at: '2026-11-20T12:00:00Z',
    });
    const healthy = lead({
      id: 'healthy-1',
      full_name: 'Healthy One',
      stage: 'Contacted',
      next_action: 'Call next week',
      next_action_due: '2026-12-03',
      created_at: '2026-11-25T12:00:00Z',
    });
    const touched = lead({
      id: 'touched-1',
      full_name: 'Touched One',
      stage: 'Contacted',
      next_action: 'Call next week',
      next_action_due: '2026-12-03',
      created_at: '2026-11-25T12:00:00Z',
    });
    const touch = buildTouchIndex(
      [{ lead_id: 'touched-1', created_at: '2026-11-26T09:00:00Z' }],
      [],
    );
    const payload = buildQueuePayload(
      [overdue, neverContacted, healthy, touched],
      touch,
      TODAY,
      'agent',
    );
    expect(payload.scope).toBe('agent');
    expect(payload.total).toBe(2);
    // Overdue first, then never-contacted; healthy + recently-touched stay off.
    expect(payload.queue.map((r) => r.lead.id)).toEqual(['overdue-1', 'new-1']);
    expect(payload.queue[0].reason).toBe('Follow-up overdue');
    expect(payload.queue[0].daysWaiting).toBeGreaterThanOrEqual(0);
    expect(payload.queue[1].reason).toBe('No contact yet');
    // No notes leak into the API payload.
    for (const row of payload.queue) {
      expect('notes' in row.lead).toBe(false);
      expect(row.lead.id).toBeTruthy();
    }
    expect(payload.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('returns an empty queue when nothing is at risk', () => {
    const payload = buildQueuePayload([], buildTouchIndex([], []), TODAY, 'admin');
    expect(payload.queue).toEqual([]);
    expect(payload.total).toBe(0);
    expect(payload.scope).toBe('admin');
  });

  it('respects the limit', () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      lead({ id: `l${i}`, stage: 'New', created_at: '2026-11-20T12:00:00Z' }),
    );
    const payload = buildQueuePayload(rows, buildTouchIndex([], []), TODAY, 'agent', 3);
    expect(payload.queue).toHaveLength(3);
  });
});
