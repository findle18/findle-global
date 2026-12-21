import type { Metadata } from 'next';
import ProviderDashboardClient from './ProviderDashboardClient';

export const metadata: Metadata = {
  title: 'My provider dashboard — Findle',
  description: 'Your provider listing, enquiry inbox, monthly report and complaint status.',
  robots: { index: false, follow: false },
};

export default function ProviderDashboardPage() {
  return <ProviderDashboardClient />;
}
