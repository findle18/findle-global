import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Private/personal surface: noindex override of the root
// index,follow default (Dec 21, 2026).
export const metadata: Metadata = {
  title: 'My Findle | Findle',
  robots: { index: false, follow: false },
};
import SiteChrome from '../components/SiteChrome';
import Footer from '../components/Footer';
import MyTabBar from './MyTabBar';
import '../fw-app.css';

// Findle Experts — Client app, Phase 1 (2026-11-25, design §6).
// Every /my page gets the public SiteNavbar (with the "Sign in" entry)
// plus the client bottom-tab bar. Bottom padding keeps page content
// clear of the fixed tab bar.
export default function MyLayout({ children }: { children: ReactNode }) {
  return (
    <div className="fw-app">
    <SiteChrome>
      {/* Futuristic White app batch (2026-12-03): .fw-app override
          layer recolours the navy cards/text; pb-20 keeps content
          clear of the fixed tab bar. */}
      <div className="min-h-screen pb-20">{children}</div>
      {/* Symmetry fix (2026-11-27): /my had no footer. The white site
          footer sits below the navy shell; the pb-20 wrapper keeps its
          lowest row clear of the fixed bottom tab bar. */}
      <div className="bg-white pb-20">
        <Footer />
      </div>
      <MyTabBar />
    </SiteChrome>
    </div>
  );
}
