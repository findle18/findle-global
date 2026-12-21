import type { Metadata } from 'next';
import MoneyPage from './MoneyPage';

// Admin-only page: no SEO, no public links. The root layout defaults to
// index:true, so this page opts out explicitly.
export const metadata: Metadata = {
  title: 'Money — Admin — Findle',
  robots: { index: false, follow: false },
};

export default function AdminMoneyPage() {
  return <MoneyPage />;
}
