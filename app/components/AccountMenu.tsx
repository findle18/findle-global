// app/components/AccountMenu.tsx — the signed-in account menu shared by
// the homepage header and the SiteNavbar (navigation scenario plan,
// 2026-11-28, §2.2/§2.4).
//
// The items come from the server (lib/nav-menu.ts, resolved in
// lib/nav-roles.ts) — this component never decides what to show. It
// only renders what the server authorised. Sign out ends the session
// and refreshes the server render, so the header returns to the guest
// "Sign in" pill. ≥44px tap targets; the menu closes on selection,
// Escape, or an outside tap, and never overlaps the search field
// (it drops below the button, right-aligned).
'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { AccountMenuItem } from '../../lib/nav-menu';

const INK = '#101828';
const MUTED = '#667085';
const NAVY = '#060D36';

export default function AccountMenu({
  items,
  email,
  variant = 'pill',
}: {
  items: AccountMenuItem[];
  email: string;
  /** 'pill' = homepage header; 'nav' = SiteNavbar row. */
  variant?: 'pill' | 'nav';
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open ]);

  // Full reload (not just router.refresh): the homepage keeps signed-in
  // data in client state, and only a reload resets it — the old header
  // sign-out cleared it by hand. After the reload the menu fetch
  // resolves to no items and the header returns to the guest pill.
  const signOut = async () => {
    setOpen(false);
    await supabase.auth.signOut();
    window.location.reload();
  };

  const initial = (email?.[0] ?? 'S').toUpperCase();

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Account menu"
        style={
          variant === 'pill'
            ? {
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: '#fff',
                color: INK,
                border: '1px solid #D1D5DB',
                borderRadius: 999,
                padding: '4px 12px 4px 4px',
                cursor: 'pointer',
                fontSize: 13,
                minHeight: 44,
                whiteSpace: 'nowrap',
              }
            : {
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'none',
                color: INK,
                border: '1px solid #D1D5DB',
                borderRadius: 999,
                padding: '4px 12px 4px 4px',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 600,
                minHeight: 44,
                whiteSpace: 'nowrap',
              }
        }
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: NAVY,
            color: '#fff',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {initial}
        </span>
        Account
        <span aria-hidden="true" style={{ fontSize: 10, color: MUTED }}>
          {open ? '▲' : '▼'}
        </span>
      </button>
      {open && (
        <>
          <div aria-hidden onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 59 }} />
          <nav
            aria-label="Account"
            style={{
              position: 'absolute',
              right: 0,
              top: 'calc(100% + 6px)',
              zIndex: 60,
              minWidth: 248,
              // Never fall off-screen on phone: cap height, scroll inside.
              maxHeight: 'calc(100dvh - 96px)',
              overflowY: 'auto',
              background: '#fff',
              border: '1px solid #E5E7EB',
              borderRadius: 12,
              boxShadow: '0 8px 24px rgba(17,24,39,0.14)',
              padding: 6,
            }}
          >
            <div
              style={{
                padding: '8px 12px 4px',
                fontSize: 11,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: MUTED,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {email || 'Signed in'}
            </div>
            {items.map((item) => (
              <a
                key={`${item.href}-${item.label}`}
                href={item.href}
                onClick={() => setOpen(false)}
                style={{ display: 'block', padding: '9px 12px', borderRadius: 8, textDecoration: 'none', color: INK }}
              >
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{item.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: MUTED }}>{item.sub}</span>
              </a>
            ))}
            <div style={{ borderTop: '1px solid #E5E7EB', margin: '6px 0' }} />
            <button
              type="button"
              onClick={signOut}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '9px 12px',
                borderRadius: 8,
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                fontSize: 14,
                minHeight: 44,
                color: INK,
              }}
            >
              Sign out
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
