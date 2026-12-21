import type { Metadata } from 'next';
import MyDealFileClient from './MyDealFileClient';

export const metadata: Metadata = {
  title: 'My deal file — Findle',
  description: 'Your deposit schedule, key dates and documents for your purchase.',
  robots: { index: false, follow: false },
};

export default function MyDealFilePage() {
  return <MyDealFileClient />;
}
