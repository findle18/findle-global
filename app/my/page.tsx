import type { Metadata } from 'next';
import MyHomeClient from './MyHomeClient';

// Client app home — a private account page: never indexed, never in
// the sitemap. Auth is the existing /sign-in page (email + password,
// real Supabase session); the client component below sends signed-out
// visitors there.
export const metadata: Metadata = {
  title: 'My Findle — Findle',
  description: 'Your Findle home: deal reminders, saved projects and messages.',
  robots: { index: false, follow: false },
};

export default function MyHomePage() {
  return <MyHomeClient />;
}
