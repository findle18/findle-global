// Findle Experts — Weekly digest unsubscribe tokens (2026-11-25).
// Pure helpers, unit-tested in tests/social-layer.test.ts. No I/O here.
//
// A digest email carries a one-click unsubscribe link:
//   /agents/unsubscribe?token=<token>
// The token binds one follower to one agent. It is an HMAC-SHA256
// signature over "follower_user_id:agent_id", keyed by a domain-separated
// derivation of the server's service-role key (the raw key is never used
// directly as an HMAC key, and no secret ever appears in the token).
// weekly_digest.py implements the identical construction in Python; the
// two must stay in sync — the shared test vector below pins it.
//
// A token authorizes exactly one action: recording that (follower, agent)
// pair as unsubscribed. It reveals nothing else and cannot be reused for
// any other pair.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const DIGEST_UNSUBSCRIBE_DOMAIN = 'findle-digest-unsubscribe-v1';

/** Derive the HMAC key from the service-role key (domain-separated). */
export function deriveDigestKey(serviceRoleKey: string): string {
  return createHash('sha256')
    .update(`${DIGEST_UNSUBSCRIBE_DOMAIN}:${serviceRoleKey}`)
    .digest('hex');
}

function signPayload(derivedKeyHex: string, followerUserId: string, agentId: string): string {
  return createHmac('sha256', derivedKeyHex)
    .update(`${followerUserId}:${agentId}`)
    .digest('hex');
}

/** Build the unsubscribe token for one (follower, agent) pair. */
export function makeDigestUnsubscribeToken(
  serviceRoleKey: string,
  followerUserId: string,
  agentId: string,
): string {
  const derived = deriveDigestKey(serviceRoleKey);
  const sig = signPayload(derived, followerUserId, agentId);
  const raw = `${followerUserId}:${agentId}:${sig}`;
  return Buffer.from(raw, 'utf8').toString('base64url');
}

/**
 * Verify a token. Returns the (followerUserId, agentId) pair, or null
 * when the token is malformed or the signature does not match.
 */
export function verifyDigestUnsubscribeToken(
  serviceRoleKey: string,
  token: string,
): { followerUserId: string; agentId: string } | null {
  let raw: string;
  try {
    raw = Buffer.from(token, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const parts = raw.split(':');
  if (parts.length !== 3) return null;
  const [followerUserId, agentId, sig] = parts;
  if (!followerUserId || !agentId || !sig || !/^[0-9a-f]{64}$/.test(sig)) return null;
  const derived = deriveDigestKey(serviceRoleKey);
  const expected = signPayload(derived, followerUserId, agentId);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expBuf)) return null;
  return { followerUserId, agentId };
}

/** Public unsubscribe URL for one (follower, agent) pair. */
export function digestUnsubscribeUrl(
  serviceRoleKey: string,
  followerUserId: string,
  agentId: string,
): string {
  const token = makeDigestUnsubscribeToken(serviceRoleKey, followerUserId, agentId);
  return `https://www.findle.global/agents/unsubscribe?token=${token}`;
}
