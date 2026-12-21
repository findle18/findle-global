// app/mortgage/layout.tsx — mortgage CRM workspace shell (Nova kit).
//
// Server-side role gate (preview only):
//   signed out            → redirect to /sign-in
//   signed in + broker    → broker workspace (client rows allowed)
//   signed in + Findle admin (no broker row) → shell; the dashboard page
//                           renders counts only, never client rows
//   signed in + neither   → access-denied page (Nova empty-state style)
//
// Server Supabase client follows the repo pattern from
// app/auth/callback/route.ts: createServerClient from @supabase/ssr with
// the async cookies() store. The admin role is NOT read here —
// isFindleAdmin() in lib/mortgage-crm.ts owns that check.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Private mortgage CRM workspace: noindex override of the root
// index,follow default (Dec 21, 2026).
export const metadata: Metadata = {
  title: 'Mortgage Workspace | Findle',
  robots: { index: false, follow: false },
};
import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, isFindleAdmin } from '../../lib/mortgage-crm';
import { NovaButton, NovaSidebar, NovaTopbar, EmptyState } from '../components/nova-kit/NovaKit';
import '../components/nova-kit/nova-kit.css';
import '../fw-app.css';

async function serverSupabase() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Components cannot set cookies; @supabase/ssr's
            // documented pattern is to swallow here (route.ts callback).
          }
        },
      },
    },
  );
}

function NavGlyph({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const SECTIONS = [
  { label: 'Dashboard', href: '/mortgage', icon: <NavGlyph d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" /> },
  { label: 'Clients', href: '/mortgage/clients', icon: <NavGlyph d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /> },
  { label: 'Score', href: '/mortgage/score', icon: <NavGlyph d="M12 20a8 8 0 1 1 8-8M12 12l4-4M12 20v-4" /> },
  { label: 'Documents', href: '/mortgage/documents', icon: <NavGlyph d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6" /> },
  { label: 'Tasks', href: '/mortgage/tasks', icon: <NavGlyph d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /> },
  { label: 'Outbox', href: '/mortgage/outbox', icon: <NavGlyph d="M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11zM2 12h20" /> },
  { label: 'Renewals', href: '/mortgage/renewals', icon: <NavGlyph d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /> },
  { label: 'Newsletter', href: '/mortgage/newsletter', icon: <NavGlyph d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6" /> },
  { label: 'Nurture', href: '/mortgage/nurture', icon: <NavGlyph d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" /> },
  { label: 'Commissions', href: '/mortgage/commissions', icon: <NavGlyph d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /> },
  { label: 'Plans', href: '/mortgage/plans', icon: <NavGlyph d="M3 9l9-6 9 6v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10" /> },
];

export default async function MortgageLayout({ children }: { children: ReactNode }) {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);

  if (!broker && !admin) {
    return (
      <div className="nova-shell fw-app">
        <main className="nova-main">
          <div className="nova-content" style={{ maxWidth: 640, paddingTop: 80 }}>
            <EmptyState
              title="Mortgage workspace is not available for this account"
              description="This workspace is for mortgage brokers on Findle and Findle admins. If you should have access, ask Sam to set it up."
              action={<NovaButton href="/finance">Back to Findle Finance</NovaButton>}
            />
          </div>
        </main>
      </div>
    );
  }

  const displayName = broker?.displayName ?? user.email ?? 'Findle admin';
  const roleLabel = broker ? 'Mortgage broker' : 'Findle admin';

  return (
    <div className="nova-shell fw-app">
      <NovaSidebar sections={SECTIONS} user={{ name: displayName, role: roleLabel }} />
      <div className="nova-main">
        <nav className="nova-mobilebar" aria-label="Mortgage workspace">
          <Link href="/">← Findle</Link>
          {SECTIONS.map((s) => (
            <Link key={s.href} href={s.href}>
              {s.label}
            </Link>
          ))}
        </nav>
        <NovaTopbar
          searchPlaceholder="Search clients by name…"
          user={{ name: displayName, role: roleLabel }}
          actions={
            <NovaButton href="/mortgage/clients/new" icon={<span aria-hidden="true">+</span>}>
              Add client
            </NovaButton>
          }
        />
        {children}
      </div>
    </div>
  );
}
