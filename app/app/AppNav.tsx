// Findle app shell v1 (2026-11-26) — bottom navigation.
// Fixed to the thumb zone, safe-area aware, three destinations only.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/app', label: 'Home', match: (p: string) => p === '/app' },
  { href: '/app/queue', label: 'Call list', match: (p: string) => p.startsWith('/app/queue') },
  { href: '/', label: 'Browse', match: () => false },
] as const;

export default function AppNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Findle app"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-[#263C6D] bg-[#0E144E]/95 backdrop-blur"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto grid w-full max-w-[640px] grid-cols-3">
        {ITEMS.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 px-2 py-3 text-[13px] font-bold ${
                active ? 'text-[#42E5F7]' : 'text-[#9A9CA8] hover:text-[#FFFFFF]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-8 rounded-full ${active ? 'bg-[#42E5F7]' : 'bg-transparent'}`}
              />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
