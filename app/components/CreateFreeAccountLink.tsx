'use client';

// "Create free account" CTA (Move 1, Dec 10, 2026). One component so
// every public header/prompt uses the same label, signup href and
// funnel events. View fires once per mount; click fires on tap.
// Params are coarse surface labels only — no PII.
import { useEffect, useRef, type CSSProperties } from 'react';
import { trackEvent } from '../../lib/analytics';
import { signupHref, type SignupSource } from '../../lib/signup-funnel';

const PILL: CSSProperties = {
  background: '#42E5F7',
  color: '#060D36',
  borderRadius: 999,
  padding: '8px 14px',
  fontSize: 13,
  fontWeight: 700,
  textDecoration: 'none',
  minHeight: 40,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  whiteSpace: 'nowrap',
  flexShrink: 0,
};

export default function CreateFreeAccountLink({
  source = 'header',
  next,
  className,
  style,
  onNavigate,
  trackView = true,
}: {
  source?: SignupSource;
  /** Same-site return path; defaults to the current page at click time. */
  next?: string;
  className?: string;
  style?: CSSProperties;
  onNavigate?: () => void;
  trackView?: boolean;
}) {
  const viewed = useRef(false);
  useEffect(() => {
    if (!trackView || viewed.current) return;
    viewed.current = true;
    trackEvent('signup_cta_view', { source, path: window.location.pathname });
  }, [source, trackView]);

  return (
    <a
      className={className}
      style={className ? style : { ...PILL, ...style }}
      href={signupHref(next ?? '/my-move', source)}
      onClick={(e) => {
        trackEvent('signup_cta_click', { source, path: window.location.pathname });
        if (!next) {
          // Return to the page the guest was on, not a generic landing.
          e.currentTarget.href = signupHref(
            `${window.location.pathname}${window.location.search}`,
            source,
          );
        }
        onNavigate?.();
      }}
    >
      Create free account
    </a>
  );
}
