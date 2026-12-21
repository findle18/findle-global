// CAPTCHA wiring for Supabase Auth (MFA + CAPTCHA hardening, Nov 26, 2026).
//
// Supabase verifies the token server-side when Auth → Bot protection is
// enabled in the Supabase dashboard; the client only has to SEND the token
// (supabase-js `captchaToken` option). Nothing here enables anything
// server-side — enabling CAPTCHA in the dashboard BEFORE this code ships
// would reject every sign-in, because the old clients send no token.
//
// Config is env-only so the provider is a config change, not a code change:
//   NEXT_PUBLIC_CAPTCHA_PROVIDER   'turnstile' (default) | 'hcaptcha' | 'none'
//   NEXT_PUBLIC_CAPTCHA_SITE_KEY   public site key for the chosen provider
//                                  (or NEXT_PUBLIC_TURNSTILE_SITE_KEY /
//                                  NEXT_PUBLIC_HCAPTCHA_SITE_KEY)
//   Secret key: entered in the Supabase dashboard (Auth → Bot protection),
//   never in Vercel env and never in this repo. Turnstile secret =
//   TURNSTILE_SECRET_KEY, hCaptcha secret = HCAPTCHA_SECRET_KEY.
//
// When no site key is configured the widget renders nothing and every auth
// call behaves exactly as before (no token sent) — the code degrades
// cleanly, so preview/production keep working until Sam supplies keys.

import type { SupabaseClient } from '@supabase/supabase-js';

export type CaptchaProvider = 'turnstile' | 'hcaptcha' | 'none';

export interface CaptchaConfig {
  provider: CaptchaProvider;
  siteKey: string;
  /** False when no site key is configured — widget hidden, no token sent. */
  enabled: boolean;
}

export function getCaptchaConfig(): CaptchaConfig {
  const providerRaw = (process.env.NEXT_PUBLIC_CAPTCHA_PROVIDER || '').trim().toLowerCase();
  const siteKey =
    process.env.NEXT_PUBLIC_CAPTCHA_SITE_KEY ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
    process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY ||
    '';
  const provider: CaptchaProvider =
    providerRaw === 'hcaptcha'
      ? 'hcaptcha'
      : providerRaw === 'none'
        ? 'none'
        : siteKey
          ? 'turnstile' // default provider when a site key is present
          : 'none';
  return { provider, siteKey, enabled: provider !== 'none' && siteKey.length > 0 };
}

/**
 * Options fragment for supabase.auth calls. Returns {} when no token is
 * available, so the call is identical to the pre-CAPTCHA behaviour.
 */
export function captchaOptions(token: string | null): { captchaToken?: string } {
  return token ? { captchaToken: token } : {};
}

/**
 * Password-reset helper with CAPTCHA support. No reset UI exists in the
 * app yet (Nov 26, 2026) — when one is built, render <CaptchaWidget />
 * and pass its token here. Kept beside the other auth calls so the reset
 * flow cannot ship later without the token.
 */
export async function resetPasswordWithCaptcha(
  sb: SupabaseClient,
  email: string,
  token: string | null,
  redirectTo?: string,
) {
  return sb.auth.resetPasswordForEmail(email.trim(), {
    ...(redirectTo ? { redirectTo } : {}),
    ...captchaOptions(token),
  });
}
