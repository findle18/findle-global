import type { Metadata } from 'next';
import MyFinanceClient from './MyFinanceClient';

export const metadata: Metadata = {
  title: 'My finance plan — Findle',
  description: 'Your Findle Finance plan, with assumptions shown beside the results.',
  robots: { index: false, follow: false },
};

export default function MyFinancePage() {
  return <MyFinanceClient />;
}
