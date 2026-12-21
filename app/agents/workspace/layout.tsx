// Findle Experts — Agent side, Phase 2 (2026-11-25, design §6).
// Agent app tab bar: Today · Pipeline · Deals · Inbox · More.
// Inbox is the existing agent↔client chat (/agents/messages) —
// linked, not rebuilt. More holds Tasks, Launches, Billing, Studio.
'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/agents/workspace', label: 'Today', exact: true },
  { href: '/agents/workspace/pipeline', label: 'Pipeline', exact: false },
  { href: '/agents/workspace/deals', label: 'Deals', exact: false },
  { href: '/agents/messages', label: 'Inbox', exact: false },
  { href: '/agents/workspace/more', label: 'More', exact: false },
];

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-white">
      {/* Way home (navigation plan, 2026-11-28, D9): the workspace had
          no navbar and no home link — agents could only reach the
          homepage by typing the URL. */}
      <div className="mb-4">
        <Link href="/" className="text-[14px] font-semibold text-white/80 hover:text-white">
          ← Findle
        </Link>
      </div>
      <nav className="flex gap-1 overflow-x-auto rounded-2xl border border-[#263C6D] bg-[#0E144E] p-1" aria-label="Agent workspace">
        {TABS.map((t) => {
          const active = t.exact ? pathname === t.href : pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-center text-[14px] font-semibold ${
                active ? 'bg-[#42E5F7] text-[#060D36]' : 'text-white/80 hover:text-white'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </main>
  );
}
