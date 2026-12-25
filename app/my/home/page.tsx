import type { Metadata } from 'next';
import OwnerConsoleClient from './OwnerConsoleClient';

// Owner Console — private account page, never indexed.
export const metadata: Metadata = {
  title: 'Owner Console — My Home | Findle',
  description: 'Your monthly home value report, timeline and consent controls.',
  robots: { index: false, follow: false },
};

export default function OwnerConsolePage() {
  return <OwnerConsoleClient />;
}
