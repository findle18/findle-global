import { notFound } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import ChecklistClient from './ChecklistClient';

// "My reservation checklist" — token-gated guest page (2026-11-26).
// Reads through the SECURITY DEFINER function (no anon SELECT policy on
// the checklist tables). Noindex: a private plan, never indexed.
export const metadata = {
  title: 'My reservation checklist | Findle',
  description: 'Deposits, document review, appointments, occupancy and closing — one checklist for your reservation.',
  robots: { index: false, follow: true },
};

export default async function ChecklistPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data, error } = await supabase.rpc('get_reservation_checklist_by_token', { p_token: token });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) notFound();
  return <ChecklistClient token={token} initial={row} />;
}
