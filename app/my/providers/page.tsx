import type { Metadata } from 'next';
import MyProvidersClient from './MyProvidersClient';

export const metadata: Metadata = {
  title: 'Providers — Findle',
  description: 'Mortgage, legal, moving and home-service providers listed on Findle.',
  robots: { index: false, follow: false },
};

export default function MyProvidersPage() {
  return <MyProvidersClient />;
}
