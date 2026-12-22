'use client';

// Guest save prompt (Move 1, Dec 10, 2026). Signed-out saving already
// works on-device and stays that way — this only offers, after a save,
// to keep saved homes in a free account and set launch/price alerts.
// Dismissal is remembered for the browser session so it never nags.
// Futuristic White card, phone-first: full-width minus margins,
// capped at 420px, sitting above the compare tray.
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { trackEvent } from '../../lib/analytics';
import { GUEST_SAVE_EVENT, claimPrompt, releasePrompt } from '../../lib/signup-funnel';
import { promptSuppressed } from '../../lib/signup-phase2';
import CreateFreeAccountLink from './CreateFreeAccountLink';

const DISMISS_KEY = 'findle_signup_prompt_dismissed_at'; // Phase 2: closed = 30d suppress

export default function GuestSavePrompt() {
  const [open, setOpen] = useState(false);
  const shownFor = useRef<string | null>(null);

  useEffect(() => {
    const onSave = async (e: Event) => {
      try {
        const at = Number(localStorage.getItem(DISMISS_KEY) || '') || null;
        if (promptSuppressed(at, Date.now())) return;
      } catch {}
      if (!claimPrompt()) return; // never two prompts
      const { data } = await supabase.auth.getSession();
      if (data.session) return; // signed in: saves already sync
      const source =
        (e as CustomEvent<{ source?: string }>).detail?.source ?? 'save';
      setOpen(true);
      if (shownFor.current !== window.location.pathname) {
        shownFor.current = window.location.pathname;
        trackEvent('save_prompt_shown', { source, path: window.location.pathname });
      }
    };
    window.addEventListener(GUEST_SAVE_EVENT, onSave);
    return () => window.removeEventListener(GUEST_SAVE_EVENT, onSave);
  }, []);

  if (!open) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
    releasePrompt();
    setOpen(false);
  };

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 'calc(92px + var(--findle-cookie-offset, 0px))',
        zIndex: 60,
        maxWidth: 420,
        margin: '0 auto',
        background: '#ffffff',
        border: '1px solid #E5E7EB',
        borderRadius: 20,
        boxShadow: '0 16px 40px rgba(11,21,51,0.18)',
        padding: '16px 18px',
        color: '#101828',
        boxSizing: 'border-box',
      }}
    >
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismiss}
        style={{
          position: 'absolute',
          top: 6,
          right: 6,
          width: 40,
          height: 40,
          border: 0,
          background: 'none',
          color: '#475467',
          fontSize: 18,
          cursor: 'pointer',
        }}
      >
        ×
      </button>
      <p style={{ margin: '0 36px 6px 0', fontSize: 15, fontWeight: 700 }}>
        Saved on this device
      </p>
      <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.45, color: '#475467' }}>
        Create a free account to keep your saved homes on any device and set up
        price, deposit and launch alerts. Browsing and saving here stay free either way.
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'center',
        }}
        onClickCapture={() =>
          trackEvent('save_prompt_clicked', { path: window.location.pathname })
        }
      >
        <CreateFreeAccountLink source="save-prompt" trackView={false} />
        <button
          type="button"
          onClick={dismiss}
          style={{
            border: 0,
            background: 'none',
            color: '#475467',
            fontSize: 14,
            fontWeight: 600,
            minHeight: 40,
            cursor: 'pointer',
            padding: '8px 4px',
          }}
        >
          Keep browsing
        </button>
      </div>
    </div>
  );
}
