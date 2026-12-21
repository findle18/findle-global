'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import AdminNavLink from './AdminNavLink';
import LogoutButton from './LogoutButton';
import AccountMenu from './AccountMenu';
import { useAccountMenu } from './AuthHeaderSlot';
import CreateFreeAccountLink from './CreateFreeAccountLink';
import { supabase } from '../../lib/supabase';
import type { AccountMenuItem } from '../../lib/nav-menu';
import { vipTalkUrl } from '../../lib/enquiry-intent';

const NAV_ITEMS: { href: string; label: string; highlight?: boolean; accent?: boolean; desktopOnly?: 'wide' }[] = [
  { href: '/directory', label: 'Projects' },
  { href: '/cities', label: 'Cities' },
  { href: '/ask', label: 'FindleGPT', highlight: true },
  { href: '/finance', label: 'Finance', accent: true },
  { href: '/my', label: 'Saved homes' },
];

export default function SiteNavbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Account menu (navigation plan, 2026-11-28, D3): the items come from
  // GET /api/nav/menu, resolved server-side from the session — this
  // component never decides roles. Until the server answers, everyone
  // sees the plain "Sign in" link. Fetched here, NOT resolved in
  // SiteChrome: a server-side cookies() call in the chrome opted the
  // whole app dynamic (128 routes ○→ƒ, Nov 28).
  const accountState = useAccountMenu();
  const accountMenu = accountState.status === 'member' ? accountState : null;

  // Mobile sign-out mirrors AccountMenu: full reload so every surface
  // re-renders as guest.
  const handleSignOut = async () => {
    setMobileOpen(false);
    await supabase.auth.signOut();
    window.location.reload();
  };

  // Light header (symmetry pass, 2026-11-27): white on the smooth-white
  // theme — the navy header retired with the page backgrounds. Cyan
  // text on white uses the darker #0E7490 so it stays readable.
  return (
    <header className="sticky top-0 z-50 bg-white border-b border-[#E5E7EB] shadow-sm">
      {/* Cyan hairline — token colour (design-tokens.css) */}
      <div className="h-[2px] bg-gradient-to-r from-transparent via-[var(--findle-cyan)] to-transparent" />
      <nav className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-3 shrink-0" aria-label="Findle Global home">
          {/* Official Findle mark (light variant — real navy/cyan mark on
              white; reads on the navy header where the gold tile fought the
              blue theme). Enlarged 40px → 60px (2026-11-11, Sam's
              direction); the span crops the file's white margins via zoom
              so the mark itself renders large. File used as-is. */}
          <span className="block h-[60px] w-[60px] rounded-xl overflow-hidden shrink-0">
            <Image
              src="/images/findle-logo-light.jpg"
              alt="Findle Global"
              width={120}
              height={120}
              className="h-full w-full object-cover scale-[1.55]"
            />
          </span>
          <span className="hidden lg:block shrink-0">
            <span className="block type-brand whitespace-nowrap">
              Findle Global
            </span>
          </span>
        </Link>

        {/* Desktop nav — whitespace-nowrap + shrink-0 on every item: with a
         *  session active (ADMIN + LOGOUT) the row must still hold one line
         *  at 72px, never wrap or overlap the tagline (fix 2026-11-06). */}
        <div className="hidden md:flex items-center gap-4 lg:gap-5 shrink-0">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === '/directory'
                ? pathname === '/directory'
                : pathname.startsWith(item.href.split('?')[0]) && item.href.split('?')[0] !== '/directory';
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`whitespace-nowrap shrink-0 text-[13px] font-semibold tracking-wide transition-colors ${
                  item.desktopOnly === 'wide' ? 'max-[1439px]:hidden' : ''
                } ${
                  item.highlight
                    ? 'text-[#0E7490] hover:text-[#101828]'
                    : item.accent
                      ? 'text-[#0E7490] hover:text-[#101828]'
                      : active
                        ? 'text-[#101828] underline decoration-[var(--findle-cyan)] decoration-2 underline-offset-8'
                        : 'text-[#475467] hover:text-[#101828]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          {/* Phase C (§15 L04): "Get VIP Access" carries VIP intent —
              it opens Talk to a Findle Expert with type=vip, so the
              request arrives as a VIP-access request, not a generic
              callback. Project-level VIP buttons open the project
              modal instead and keep their project context. */}
          <Link
            href={vipTalkUrl()}
            className="whitespace-nowrap shrink-0 rounded-full bg-[var(--findle-cyan)] px-5 py-2.5 text-[13px] font-bold text-[var(--findle-navy)] hover:bg-[var(--findle-cyan-soft)] transition-colors shadow-sm"
          >
            Get VIP Access
          </Link>
          {accountMenu ? (
            <AccountMenu items={accountMenu.items} email={accountMenu.email} variant="nav" />
          ) : accountState.status === 'loading' ? (
            <span aria-hidden="true" className="inline-block w-[52px] min-h-[40px] shrink-0" />
          ) : (
            <>
              <Link
                href="/sign-in"
                className="whitespace-nowrap shrink-0 text-[13px] font-semibold tracking-wide text-[#475467] hover:text-[#101828]"
              >
                Sign in
              </Link>
              <CreateFreeAccountLink source="header" />
            </>
          )}
          <AdminNavLink />
          <LogoutButton />
        </div>

        {/* Mobile toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="md:hidden p-3 text-[#101828] min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Toggle menu"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            {mobileOpen ? (
              <path d="M6 18L18 6M6 6l12 12" />
            ) : (
              <path d="M3 6h18M3 12h18M3 18h18" />
            )}
          </svg>
        </button>
      </nav>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E5E7EB] bg-white px-4 py-4 space-y-1">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`block rounded-lg px-4 py-3 text-[15px] font-semibold ${
                item.highlight || item.accent ? 'text-[#0E7490]' : 'text-[#344054]'
              } hover:bg-[#ECFEFF]`}
            >
              {item.label}
            </Link>
          ))}
          {/* Finance entry point in the mobile menu (2026-11-26): a
              full-width action so it cannot be missed on mobile. */}
          <Link
            href="/finance"
            onClick={() => setMobileOpen(false)}
            className="block rounded-full border border-[#42E5F7] px-4 py-3.5 text-center text-[15px] font-bold text-[#0E7490] mt-2"
          >
            Plan the numbers
          </Link>
          <Link
            href={vipTalkUrl()}
            onClick={() => setMobileOpen(false)}
            className="block rounded-full bg-[#42E5F7] px-4 py-3.5 text-center text-[15px] font-bold text-[#060D36] mt-2"
          >
            Get VIP Access
          </Link>
          {/* Account entry (navigation plan, 2026-11-28, D3): the same
              role-filtered items as the homepage menu, as plain links —
              guests see "Sign in". */}
          <div className="border-t border-[#E5E7EB] mt-2 pt-2">
            {accountMenu ? (
              <>
                {accountMenu.items.map((item) => (
                  <Link
                    key={`${item.href}-${item.label}`}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-lg px-4 py-3 text-[15px] font-semibold text-[#344054] hover:bg-[#ECFEFF]"
                  >
                    {item.label}
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="block w-full text-left rounded-lg px-4 py-3 text-[15px] font-semibold text-[#344054] hover:bg-[#ECFEFF]"
                >
                  Sign out
                </button>
              </>
            ) : accountState.status === 'loading' ? (
              <span aria-hidden="true" className="block min-h-[44px]" />
            ) : (
              <>
                <Link
                  href="/sign-in"
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-4 py-3 text-[15px] font-semibold text-[#0E7490] hover:bg-[#ECFEFF]"
                >
                  Sign in
                </Link>
                <CreateFreeAccountLink
                  source="header-menu"
                  onNavigate={() => setMobileOpen(false)}
                  style={{ margin: '8px 16px 4px' }}
                />
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
