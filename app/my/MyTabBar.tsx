'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Findle Experts — Client app, Phase 1 (2026-11-25, design §6).
// Bottom tab bar: Home · Projects · Deal File · Messages · More.
// Messages lives at /messages (the Phase 2 chat inbox) — the tab links
// there rather than rebuilding chat.
const TABS = [
  { href: '/my', label: 'Home' },
  { href: '/my/home', label: 'My Home' },
  { href: '/my/projects', label: 'Projects' },
  { href: '/my/deal-file', label: 'Deal File' },
  { href: '/messages', label: 'Messages' },
  { href: '/my/more', label: 'More' },
];

export default function MyTabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Client app"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#263C6D] bg-[#0E144E]/95 backdrop-blur"
    >
      <div className="mx-auto grid max-w-xl grid-cols-6">
        {TABS.map((tab) => {
          const active =
            tab.href === '/my'
              ? pathname === '/my'
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[56px] flex-col items-center justify-center px-1 py-2 text-[11px] font-semibold ${
                active ? 'text-[#42E5F7]' : 'text-white/70 hover:text-white'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
