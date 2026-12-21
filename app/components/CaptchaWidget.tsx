// CAPTCHA widget (Nov 26, 2026). Renders nothing when no CAPTCHA is
// configured — every auth form keeps working exactly as before until Sam
// supplies a site key (see lib/captcha.ts).
//
// Turnstile is the default provider (smoother UX, free Cloudflare
// account); hCaptcha is the fallback. The provider script is loaded once
// per page; the token is single-use, so forms remount the widget (via
// `key`) after a failed attempt to get a fresh token.
'use client';

import { useEffect, useRef } from 'react';
import { getCaptchaConfig } from '../../lib/captcha';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
      reset: (id: string) => void;
    };
    hcaptcha?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
      reset: (id: string) => void;
    };
  }
}

const SCRIPT_URLS = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/api.js',
  hcaptcha: 'https://js.hcaptcha.com/1/api.js',
} as const;

// One load promise per provider per page — two forms never double-load.
const loadedScripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const existing = loadedScripts.get(src);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load CAPTCHA script: ${src}`));
    document.head.appendChild(script);
  });
  loadedScripts.set(src, promise);
  return promise;
}

interface CaptchaWidgetProps {
  /** Called with the token when solved, and null when it expires/errors. */
  onToken: (token: string | null) => void;
  className?: string;
}

export default function CaptchaWidget({ onToken, className }: CaptchaWidgetProps) {
  const config = getCaptchaConfig();
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!config.enabled) return;
    // Narrowed by the guard above: 'none' never reaches this point.
    const provider = config.provider as Exclude<typeof config.provider, 'none'>;
    let cancelled = false;

    loadScript(SCRIPT_URLS[provider])
      .then(() => {
        if (cancelled || !containerRef.current) return;
        const callbacks = {
          callback: (token: string) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        };
        if (provider === 'turnstile' && window.turnstile) {
          widgetIdRef.current = window.turnstile.render(containerRef.current, {
            sitekey: config.siteKey,
            theme: 'dark',
            ...callbacks,
          });
        } else if (provider === 'hcaptcha' && window.hcaptcha) {
          widgetIdRef.current = window.hcaptcha.render(containerRef.current, {
            sitekey: config.siteKey,
            theme: 'dark',
            ...callbacks,
          });
        }
      })
      .catch(() => {
        // Script blocked/failed (offline, ad-blocker, CSP): leave the
        // form usable — the auth call goes out without a token, exactly
        // as it does today. Do not block sign-in on a widget failure.
        onTokenRef.current(null);
      });

    return () => {
      cancelled = true;
      try {
        if (widgetIdRef.current) {
          if (provider === 'turnstile') window.turnstile?.remove(widgetIdRef.current);
          else window.hcaptcha?.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
      } catch {
        // Cleanup failure is harmless — the container unmounts anyway.
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!config.enabled) return null;
  return <div ref={containerRef} className={className} aria-label="Bot check" />;
}
