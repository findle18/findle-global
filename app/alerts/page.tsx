import type { Metadata } from 'next';
import AlertsClient from './AlertsClient';

// Saved searches + price-drop alerts. Index,follow + self-canonical
// per Sam Dec 21, 2026 (index everything) — NOTE the signed-in body is
// still account-only; signed-out visitors are sent to /sign-in. Auth
// is the existing /sign-in page
// (email + password, real Supabase session); the client component below
// sends signed-out visitors there.
export const metadata: Metadata = {
  title: 'My alerts — Findle',
  description:
    'Your saved searches and price-drop alerts on Findle — save a search, watch a project, and hear when a new launch matches or a published price drops.',
  alternates: { canonical: 'https://www.findle.global/alerts' },
};

export default function AlertsPage() {
  return <AlertsClient />;
}
