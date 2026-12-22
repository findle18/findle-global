'use client';
// Signup Phase 2: small bottom prompt on the 3rd distinct project
// visit. Closed = suppressed 30 days. Never full-screen, never locks
// content, never alongside another prompt or the cookie banner
// (sits above --findle-cookie-offset and the GPT launcher zone).
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { shouldShowThirdVisitPrompt } from '../../lib/signup-phase2';
import { claimPrompt, releasePrompt, signupHref } from '../../lib/signup-funnel';

const VISITS_KEY = 'findle_project_visits';
const DISMISS_KEY = 'findle_third_visit_dismissed_at';

export default function ThirdVisitPrompt() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const slug = window.location.pathname.replace(/^\/projects\//, '');
        if (!slug || slug.includes('/')) return;
        const visits: string[] = JSON.parse(localStorage.getItem(VISITS_KEY) || '[]');
        if (!visits.includes(slug)) { visits.push(slug); localStorage.setItem(VISITS_KEY, JSON.stringify(visits.slice(-50))); }
        const dismissed = Number(localStorage.getItem(DISMISS_KEY) || '') || null;
        if (!shouldShowThirdVisitPrompt(visits, dismissed, Date.now())) return;
        const { data } = await supabase.auth.getSession();
        if (data.session) return;
        if (!claimPrompt()) return;
        setOpen(true);
      } catch { /* prompt must never break the page */ }
    })();
  }, []);
  if (!open) return null;
  const close = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
    releasePrompt(); setOpen(false);
  };
  return (
    <div role="status" style={{ position: 'fixed', left: 12, right: 76, bottom: 'calc(84px + env(safe-area-inset-bottom) + var(--findle-cookie-offset, 0px))',
      zIndex: 59, maxWidth: 400, background: '#fff', border: '1px solid #E5E7EB', borderRadius: 20,
      boxShadow: '0 16px 40px rgba(11,21,51,0.18)', padding: '14px 16px', color: '#101828', boxSizing: 'border-box' }}>
      <button type="button" aria-label="Dismiss" onClick={close}
        style={{ position: 'absolute', top: 4, right: 4, width: 40, height: 40, border: 0, background: 'none', color: '#475467', fontSize: 18, cursor: 'pointer' }}>×</button>
      <p style={{ margin: '0 32px 6px 0', fontSize: 15, fontWeight: 700 }}>Comparing a few homes?</p>
      <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.45, color: '#475467' }}>
        Create a free account to save them in one place and set up price and deposit alerts.
      </p>
      <a href={signupHref(window.location.pathname, 'project')}
        style={{ display: 'inline-block', background: '#0B1533', color: '#fff', borderRadius: 999, padding: '10px 18px', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
        Create free account
      </a>
    </div>
  );
}
