// Findle app shell v1 (2026-11-26) — /app layout.
// Mobile-web-first chrome: bottom navigation, thumb-reachable, max width
// keeps every screen clean at 390px with no horizontal overflow.
// Private workspace surface: noindex, nofollow.
import type { Metadata, Viewport } from 'next';
import AppNav from './AppNav';
import PushSetup from './PushSetup';
import '../fw-app.css';

export const metadata: Metadata = {
  title: 'Findle App',
  description: 'Findle Experts agent app — your call list, on the go.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function AppShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-app min-h-screen">
      <PushSetup />
      <main className="mx-auto w-full max-w-[640px] px-4 pb-28 pt-4">{children}</main>
      <AppNav />
    </div>
  );
}
