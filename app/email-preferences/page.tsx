import type { Metadata } from 'next';
import PreferencesForm from './PreferencesForm';

// Public preference centre (Dec 11, 2026) — reached from the signed link
// in every marketing email footer. Always noindex.
export const metadata: Metadata = { title: 'Email preferences — Findle', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function EmailPreferencesPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <main className="min-h-screen bg-gradient-to-b from-white to-[#E6F7FA] px-4 py-10">
      <div className="mx-auto max-w-xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#0e7490]">Findle</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#060d36]">Email preferences</h1>
        <p className="mt-2 mb-5 text-[#5B6B8C]">Choose what Findle sends you. Changes apply right away.</p>
        <PreferencesForm token={token || ''} />
      </div>
    </main>
  );
}
