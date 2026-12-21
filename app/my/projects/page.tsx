import type { Metadata } from 'next';
import MyProjectsClient from './MyProjectsClient';

export const metadata: Metadata = {
  title: 'My projects — Findle',
  description: 'Your saved pre-con projects with live prices and alerts.',
  robots: { index: false, follow: false },
};

export default function MyProjectsPage() {
  return <MyProjectsClient />;
}
