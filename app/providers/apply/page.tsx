import type { Metadata } from 'next';
import ProviderApplyClient from './ProviderApplyClient';

export const metadata: Metadata = {
  title: 'Apply as a provider — Findle',
  description: 'Apply to list your mortgage, legal, moving, home-service, inspection or insurance business on Findle.',
  alternates: { canonical: 'https://www.findle.global/providers/apply' },
};

export default function ProviderApplyPage() {
  return <ProviderApplyClient />;
}
