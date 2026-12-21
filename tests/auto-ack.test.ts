import { describe, it, expect, vi } from 'vitest';
import {
  AUTO_ACK_FROM,
  buildAutoAck,
  isAutoAckEnabled,
  maybeSendAutoAck,
  type AutoAckMessage,
} from '../lib/auto-ack';

const lead = { name: 'Asha Patel', email: 'Asha@Gmail.com', context: 'Maya Urban Towns' };

describe('auto-ack flag (default OFF)', () => {
  it('is off when unset or any value other than exact "1"', () => {
    expect(isAutoAckEnabled({})).toBe(false);
    expect(isAutoAckEnabled({ FINDLE_AUTO_ACK: '' })).toBe(false);
    expect(isAutoAckEnabled({ FINDLE_AUTO_ACK: '0' })).toBe(false);
    expect(isAutoAckEnabled({ FINDLE_AUTO_ACK: 'true' })).toBe(false);
    expect(isAutoAckEnabled({ FINDLE_AUTO_ACK: '1' })).toBe(true);
  });

  it('sends nothing and never calls the sender when disabled', async () => {
    const sender = vi.fn(async (_m: AutoAckMessage) => {});
    await expect(maybeSendAutoAck(lead, { env: {}, sender })).resolves.toEqual({
      sent: false,
      reason: 'disabled',
    });
    expect(sender).not.toHaveBeenCalled();
  });

  it('flag on but no relay endpoint = no_transport, no pretend-send', async () => {
    await expect(
      maybeSendAutoAck(lead, { env: { FINDLE_AUTO_ACK: '1' } }),
    ).resolves.toEqual({ sent: false, reason: 'no_transport' });
  });

  it('rejects synthetic/invalid emails even when enabled', async () => {
    const sender = vi.fn(async (_m: AutoAckMessage) => {});
    await expect(
      maybeSendAutoAck(
        { ...lead, email: 'x@example.invalid' },
        { env: { FINDLE_AUTO_ACK: '1' }, sender },
      ),
    ).resolves.toEqual({ sent: false, reason: 'invalid_email' });
    expect(sender).not.toHaveBeenCalled();
  });
});

describe('auto-ack message (acknowledgement only)', () => {
  it('pins from/reply-to to connect@ and carries no marketing or prices', () => {
    const msg = buildAutoAck(lead);
    expect(msg.from).toBe(AUTO_ACK_FROM);
    expect(msg.from).toBe('connect@findle.global');
    expect(msg.replyTo).toBe('connect@findle.global');
    expect(msg.to).toBe('asha@gmail.com');
    expect(msg.subject).toContain('Maya Urban Towns');
    expect(msg.text).toContain('Hi Asha,');
    expect(msg.text).toContain('acknowledgement only');
    expect(msg.text).not.toMatch(/\$\d|floor plan|price list|VIP package|unsubscribe/i);
  });

  it('sends exactly once via the injected sender when enabled', async () => {
    const sender = vi.fn(async (_m: AutoAckMessage) => {});
    await expect(
      maybeSendAutoAck(lead, { env: { FINDLE_AUTO_ACK: '1' }, sender }),
    ).resolves.toEqual({ sent: true });
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender.mock.calls[0][0].from).toBe('connect@findle.global');
  });

  it('never throws when the sender fails', async () => {
    const sender = vi.fn(async (_m: AutoAckMessage) => {
      throw new Error('relay down');
    });
    await expect(
      maybeSendAutoAck(lead, { env: { FINDLE_AUTO_ACK: '1' }, sender }),
    ).resolves.toEqual({ sent: false, reason: 'send_failed' });
  });
});
