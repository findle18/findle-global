import type { Metadata } from 'next';
import MyMoreClient from './MyMoreClient';

export const metadata: Metadata = {
  title: 'More — Findle',
  description: 'Your Findle account: finance, providers, alerts, settings.',
  robots: { index: false, follow: false },
};

export default function MyMorePage() {
  return <MyMoreClient />;
}
