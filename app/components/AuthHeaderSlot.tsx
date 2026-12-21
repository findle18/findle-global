'use client';

// Shared auth slot for every public header (Sam, Dec 3, 2026).
// One session read (same Supabase browser client/provider everywhere),
// role items resolved server-side by GET /api/nav/menu. While the
// session is loading render a neutral placeholder — never a Sign-in
// flash for a signed-in visitor. Signed in: Account menu (role links).
// Signed out: Sign in (styled by the host header) + Create free account.
import { useEffect, useState } from 'react';
import AccountMenu from './AccountMenu';
import CreateFreeAccountLink from './CreateFreeAccountLink';
import { supabase } from '../../lib/supabase';
import type { AccountMenuItem } from '../../lib/nav-menu';

export type AccountMenuState =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'member'; items: AccountMenuItem[]; email: string };

export function useAccountMenu(): AccountMenuState {
  const [state, setState] = useState<AccountMenuState>({ status: 'loading' });
  useEffect(() => {
    let mounted = true;
    const fetchMenu = () => {
      fetch('/api/nav/menu')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!mounted) return;
          if (d?.items) setState({ status: 'member', items: d.items, email: d.email ?? '' });
          else setState({ status: 'guest' });
        })
        .catch(() => {
          if (mounted) setState({ status: 'guest' });
        });
    };
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data.session) fetchMenu();
      else setState({ status: 'guest' });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!mounted) return;
      if (session) fetchMenu();
      else setState({ status: 'guest' });
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

export default function AuthHeaderSlot({
  signInClassName,
  variant = 'pill',
  onNavigate,
}: {
  signInClassName?: string;
  variant?: 'pill' | 'nav';
  onNavigate?: () => void;
}) {
  const state = useAccountMenu();
  if (state.status === 'loading') {
    return (
      <span
        aria-hidden="true"
        style={{ display: 'inline-block', width: 72, minHeight: 40, flexShrink: 0 }}
      />
    );
  }
  if (state.status === 'member') {
    return <AccountMenu items={state.items} email={state.email} variant={variant} />;
  }
  // Move 1 (Dec 10, 2026): guests get "Create free account" alongside
  // Sign in. In a top bar (host class given) Sign in hides below
  // 480px so logo + CTA + menu never overflow a 360px phone — Sign in
  // stays in the mobile menu sheet (no host class there, both show).
  const inTopBar = Boolean(signInClassName);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: inTopBar ? 'nowrap' : 'wrap',
        minWidth: 0,
      }}
    >
      <a
        className={`${signInClassName ?? ''}${inTopBar ? ' max-[479px]:hidden' : ''}`}
        href="/sign-in"
        onClick={onNavigate}
      >
        Sign in
      </a>
      <CreateFreeAccountLink
        source={inTopBar ? 'header' : 'header-menu'}
        onNavigate={onNavigate}
      />
    </span>
  );
}
