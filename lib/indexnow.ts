// lib/indexnow.ts — IndexNow key hosting ONLY (Principal SEO Batch 2,
// Dec 21, 2026). The key file is served at /<key>.txt from public/ so a
// future, separately approved submission can verify ownership.
// Pinging is DISABLED: no outreach to Bing/Yandex/IndexNow endpoints
// happens from this code, and enabling it needs its own approval.

export const INDEXNOW_KEY = 'f21f0f33cc05fae658d3966379841fb2';
export const INDEXNOW_KEY_URL = `https://www.findle.global/${INDEXNOW_KEY}.txt`;
export const INDEXNOW_PING_ENABLED = false;

/** Disabled by design — never performs a network request. */
export async function pingIndexNow(
  _urls: string[],
): Promise<{ sent: false; reason: string }> {
  return {
    sent: false,
    reason: 'IndexNow pinging is disabled; key file hosting only.',
  };
}
