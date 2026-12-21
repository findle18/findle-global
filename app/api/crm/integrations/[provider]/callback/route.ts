// OAuth callback for Google / Zoom (Dec 13, 2026). Verifies signed state,
// exchanges code server-side, stores AES-GCM encrypted tokens owner-only,
// redirects back to /crm/integrations. No tokens ever reach the client.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../../../lib/supabase';
import { verifyState, exchangeCode, encryptToken } from '../../../../../../lib/crm-integrations-server';
import type { ProviderId } from '../../../../../../lib/crm-integrations';

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: raw } = await params;
  const provider = raw as ProviderId;
  const back = (q: string) => NextResponse.redirect(new URL(`/crm/integrations?${q}`, req.url));
  if (provider !== 'google' && provider !== 'zoom') return back('error=unknown-provider');
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = verifyState(process.env, url.searchParams.get('state') || '');
  if (!code || !state || state.provider !== provider) return back('error=invalid-state');
  const svc = serviceRoleClient();
  if (!svc) return back('error=server-not-configured');
  try {
    const tokens = await exchangeCode(process.env, provider, code);
    const { error } = await svc.from('crm_integration_tokens').upsert({
      owner_id: state.userId, provider, status: 'connected',
      payload: {
        access: encryptToken(process.env, tokens.accessToken),
        refresh: tokens.refreshToken ? encryptToken(process.env, tokens.refreshToken) : '',
        expiresAt: tokens.expiresAt,
      },
      updated_at: new Date().toISOString(),
    }, { onConflict: 'owner_id,provider' });
    if (error) return back('error=store-failed');
    return back(`connected=${provider}`);
  } catch {
    return back('error=exchange-failed');
  }
}
