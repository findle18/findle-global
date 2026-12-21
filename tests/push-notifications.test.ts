// Findle Experts — Push notification trigger tests, Capacitor
// milestone 4 (2026-11-26).
// SYNTHETIC data only: no live rows, no live Auth, no network, no
// FCM credentials. The missing-credentials path is tested with an
// injected fetch spy to prove NO network call is attempted — the
// failure must be LOUD (returned + logged), never a silent pass and
// never a fake success.
import { describe, it, expect, vi } from 'vitest';
import {
  buildLeadAssignedMessage,
  deliverViaFcm,
  getPushConfig,
  notifyLeadAssigned,
  type LeadAssignedPush,
  type PushDeliveryResult,
} from '../lib/push-send';

const ASSIGNMENT: LeadAssignedPush = {
  lead_id: 'lead-123',
  agent_profile_id: 'agent-a-id',
  agent_handle: 'agent-a',
  target_property: 'Sunstone Towns',
};

const ASSIGNMENT_NO_PROJECT: LeadAssignedPush = {
  lead_id: 'lead-456',
  agent_profile_id: 'agent-b-id',
  agent_handle: 'agent-b',
  target_property: null,
};

describe('getPushConfig', () => {
  it('reports not-configured when both FCM vars are missing', () => {
    const config = getPushConfig({});
    expect(config).toEqual({ configured: false, missing: ['FCM_PROJECT_ID', 'FCM_SERVICE_ACCOUNT_JSON'] });
  });

  it('names exactly the var that is missing', () => {
    const config = getPushConfig({ FCM_PROJECT_ID: 'findle-global' });
    expect(config).toEqual({ configured: false, missing: ['FCM_SERVICE_ACCOUNT_JSON'] });
  });

  it('reports configured only when both vars are present', () => {
    const config = getPushConfig({
      FCM_PROJECT_ID: 'findle-global',
      FCM_SERVICE_ACCOUNT_JSON: '{"client_email":"x","private_key":"y"}',
    });
    expect(config.configured).toBe(true);
  });
});

describe('buildLeadAssignedMessage', () => {
  it('names the project and deep-links to the queue, with no lead PII', () => {
    const msg = buildLeadAssignedMessage('token-abc', ASSIGNMENT);
    expect(msg.token).toBe('token-abc');
    expect(msg.title).toBe('New lead assigned');
    expect(msg.body).toBe('A new lead for Sunstone Towns is on your call list.');
    expect(msg.data).toEqual({ type: 'lead-assigned', leadId: 'lead-123', url: '/app/queue' });
    // No name, phone, or email may ever ride in the payload.
    expect(msg.body).not.toMatch(/@/);
    expect(JSON.stringify(msg)).not.toMatch(/905|647|437/);
  });

  it('falls back to a generic body when the project is unknown', () => {
    const msg = buildLeadAssignedMessage('token-abc', ASSIGNMENT_NO_PROJECT);
    expect(msg.body).toBe('A new lead is on your call list.');
    expect(msg.data.leadId).toBe('lead-456');
  });
});

describe('notifyLeadAssigned (the routing trigger hook)', () => {
  it('resolves the agent tokens and attempts the send with the right agent + lead', async () => {
    const fetchTokens = vi.fn(async (agentProfileId: string) => {
      expect(agentProfileId).toBe('agent-a-id');
      return ['token-1', 'token-2'];
    });
    const deliver = vi.fn(
      async (tokens: string[], assignment: LeadAssignedPush): Promise<PushDeliveryResult> => {
        expect(tokens).toEqual(['token-1', 'token-2']);
        expect(assignment.lead_id).toBe('lead-123');
        expect(assignment.agent_profile_id).toBe('agent-a-id');
        return { ok: true, sent: 2, failed: 0 };
      },
    );
    const result = await notifyLeadAssigned(ASSIGNMENT, { fetchTokens, deliver });
    expect(fetchTokens).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      attempted: true,
      tokens: 2,
      delivery: { ok: true, sent: 2, failed: 0 },
    });
  });

  it('reports no-devices loudly and never calls deliver when the agent has no tokens', async () => {
    const fetchTokens = vi.fn(async () => [] as string[]);
    const deliver = vi.fn();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await notifyLeadAssigned(ASSIGNMENT, { fetchTokens, deliver });
    expect(deliver).not.toHaveBeenCalled();
    expect(result.attempted).toBe(false);
    if (!result.attempted) {
      expect(result.reason).toBe('no-devices');
      expect(result.error).toContain('agent-a');
      expect(result.error).toContain('lead-123');
    }
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('surfaces a delivery failure loudly instead of swallowing it', async () => {
    const fetchTokens = vi.fn(async () => ['token-1']);
    const deliver = vi.fn(
      async (): Promise<PushDeliveryResult> => ({
        ok: false,
        reason: 'delivery-failed',
        error: 'FCM delivery partially failed for lead lead-123: 0 sent, 1 failed (HTTP 500).',
        sent: 0,
        failed: 1,
      }),
    );
    const result = await notifyLeadAssigned(ASSIGNMENT, { fetchTokens, deliver });
    expect(result.attempted).toBe(true);
    if (result.attempted) {
      expect(result.delivery.ok).toBe(false);
      if (!result.delivery.ok) {
        expect(result.delivery.reason).toBe('delivery-failed');
        expect(result.delivery.error).toContain('lead-123');
      }
    }
  });
});

describe('deliverViaFcm — the missing-credentials loud failure', () => {
  it('fails LOUDLY with not-configured and makes NO network call when FCM is unconfigured', async () => {
    const fetchSpy = vi.fn();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await deliverViaFcm(['token-1'], ASSIGNMENT, {
      config: { configured: false, missing: ['FCM_PROJECT_ID', 'FCM_SERVICE_ACCOUNT_JSON'] },
      fetchFn: fetchSpy as never,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('not-configured');
      expect(result.error).toContain('PUSH NOT CONFIGURED');
      expect(result.error).toContain('FCM_PROJECT_ID');
      expect(result.error).toContain('FCM_SERVICE_ACCOUNT_JSON');
      expect(result.failed).toBe(1);
    }
    // The failure is logged, not swallowed.
    expect(errorSpy).toHaveBeenCalled();
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain('PUSH NOT CONFIGURED');
    errorSpy.mockRestore();
  });

  it('never reports a fake success: sent stays 0 when unconfigured', async () => {
    const result = await deliverViaFcm(['token-1', 'token-2'], ASSIGNMENT, {
      config: { configured: false, missing: ['FCM_SERVICE_ACCOUNT_JSON'] },
      fetchFn: vi.fn() as never,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.sent).toBe(0);
  });

  it('rejects an invalid service-account JSON loudly instead of crashing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await deliverViaFcm(['token-1'], ASSIGNMENT, {
      config: { configured: true, projectId: 'findle-global', serviceAccountJson: 'not-json' },
      fetchFn: vi.fn() as never,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('delivery-failed');
      expect(result.error).toContain('not valid JSON');
    }
    errorSpy.mockRestore();
  });
});
