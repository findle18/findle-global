import type { Metadata } from 'next';
import AlertsClient from './AlertsClient';

// Saved searches + price-drop alerts — a private account page: never
// indexed, never in the sitemap. Auth is the existing /sign-in page
// (email + password, real Supabase session); the client component below
// sends signed-out visitors there.
export const metadata: Metadata = {
  title: 'My alerts — Findle',
  description: 'Your saved searches and price-drop alerts on Findle.',
  robots: { index: false, follow: false },
};

export default function AlertsPage() {
  return <AlertsClient />;
}
