// My Findle — fallback route (2026-11-27).
//
// The experience now lives at / (app/page.tsx). /my-findle 308-redirects
// to / in next.config.ts, so this page only ever serves if that redirect
// is removed. It renders the identical experience from the shared loader
// (app/my-findle/loadMyFindleData.ts) — no separate query, no drift.
// Kept noindex: / is the one canonical homepage.
import type { Metadata } from 'next';
import { loadMyFindleData } from './loadMyFindleData';
import MyFindleClient from './MyFindleClient';

export const metadata: Metadata = {
  title: 'My Findle — Buy, Rent & Finance in one place',
  description:
    'One search bar for buying, renting and finance. Compare floor plans, request a rental viewing, and compare renting vs buying — one account.',
  robots: { index: false, follow: false },
};

export default async function MyFindlePage() {
  const { projects, unitsByProject, liveCount } = await loadMyFindleData();
  return (
    <MyFindleClient
      projects={projects}
      unitsByProject={unitsByProject}
      liveCount={liveCount}
    />
  );
}
